const Order = require('../models/order');
const Return = require('../models/return');
const Product = require('../models/product');
const { sendEmailInBackground } = require('../utils/sendEmail');
const User = require('../models/user');
const cache = require('../utils/cache');
const Reorder = require('../models/reorder');
const generateId = require('../utils/generateId');
const ejs = require('ejs');
const path = require('path');
const { getCashfreeOrder } = require('../utils/cashfree');
const { sendPushNotification } = require('../utils/pushNotifications');
const { priceOrder } = require('../utils/orderPricing');
const { getMembershipTier } = require('../utils/membership');
const { sendOrderConfirmationWithInvoice } = require('../services/invoiceService');
const inventory = require('../services/inventoryService');
const shipments = require('../services/shipmentService');
const cartRecovery = require('../services/cartRecoveryService');
const { hasVariants, findVariant, variantLabel } = require('../utils/productVariants');
const { renderPackingSlip } = require('../utils/packingSlipPdf');
const logger = require('../config/logger');
const guestOrders = require('../services/guestOrders');
const orderListing = require('../services/orderListing');
const { orderContact, signOrderViewToken, trackingLink } = require('../utils/orderAccess');
// Which status may follow which: lifecycle/orderLifecycle.js.
const { orderLifecycle, estimateDeliveryDate } = require('../lifecycle/orderLifecycle');
const { refundLifecycle } = require('../lifecycle/refundLifecycle');
const Refund = require('../models/refund');

const invalidateOrderCaches = (orderId, userId) =>
    cache.del(orderId && `order:${orderId}`, 'orders', userId && `orders:${userId}`);

// The demo admin is open to anyone, so it only sees demo orders.
const canViewOrder = (order, user) =>
    user && (String(order.user?._id || order.user) === String(user._id) || (user.role === 'admin' && (!user.isDemo || order.isDemo)));

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/**
 * The part of placing an order that account and guest checkouts share:
 * reprice on the server, check Cashfree says PAID for exactly that amount,
 * take the held stock and create the order. A payment can only ever make one
 * order; a repeat returns the existing one with `deduped`.
 *
 * @param {{cashfreeOrderId: string, provider: string, orderItems, couponCode, shippingInfo,
 *          tier: ('essential'|'plus'|null), owner: ({userId: string}|{guest: {email, name, phone}}),
 *          checkout?: {pricing}}} input  checkout: what the stock hold kept from when payment started
 * @returns {Promise<{order, deduped: boolean, estimatedDeliveryDate?: Date}>}
 */
const placePaidOrder = async ({ cashfreeOrderId, provider, orderItems, couponCode, shippingInfo, tier, owner, checkout }) => {
    // Stock isn't checked here: it was held for this payment at checkout
    // (and may now read 0 because this customer holds the last unit).
    // Items and prices are the ones agreed then, so an edited price or an ended
    // coupon can't refuse an order that has already been paid.
    const pricing = checkout?.pricing || await priceOrder(orderItems, couponCode, { checkStock: false, freeShipping: Boolean(tier), tier });

    const cashfreeOrder = await getCashfreeOrder(cashfreeOrderId);
    if (cashfreeOrder.order_status !== 'PAID') {
        throw httpError(402, 'Cashfree payment has not been completed');
    }
    if (Math.abs(Number(cashfreeOrder.order_amount) - pricing.totalPrice) > 0.01) {
        throw httpError(409, 'The amount paid does not match the order total. Please contact support.');
    }
    const paymentId = String(cashfreeOrder.cf_order_id || cashfreeOrderId);

    // Prevent duplicate orders for the same completed payment
    // (protects against double-submit / client retries).
    const findPlaced = () => Order.findOne({ 'paymentInfo.id': paymentId })
        .select('orderItems shippingInfo itemsPrice shippingPrice discountedAmount totalPrice estimatedDeliveryDate createdAt');
    const existingOrder = await findPlaced();
    if (existingOrder) return { order: existingOrder, deduped: true };

    const estimatedDeliveryDate = estimateDeliveryDate();
    const orderId = generateId();

    // Take the stock that was held when the customer started paying. If the
    // hold expired meanwhile, take it now; if it has gone, the order is
    // still created (the customer has paid) and flagged for admin review.
    const stock = await inventory.commitForOrder({
        cashfreeOrderId,
        orderId,
        items: pricing.orderItems,
    });
    if (stock.shortfall) {
        logger.error({ orderId, payment: paymentId, reason: stock.message },
            'order paid but stock ran out — needs admin review');
    }

    let order;
    try {
        order = await Order.create({
            _id: orderId,
            shippingInfo,
            orderItems: pricing.orderItems,
            paymentInfo: { id: paymentId, cashfreeOrderId, status: 'PAID', provider },
            itemsPrice: pricing.itemsPrice,
            taxPrice: pricing.taxPrice,
            shippingPrice: pricing.shippingPrice,
            totalPrice: pricing.totalPrice,
            discountedAmount: pricing.discount,
            paidAt: Date.now(),
            ...(owner.guest ? { user: null, guest: owner.guest } : { user: owner.userId }),
            couponUsed: Boolean(pricing.coupon),
            couponCode: pricing.coupon ? pricing.coupon.code : undefined,
            estimatedDeliveryDate,
            memberTier: tier || null,
            stockCommittedAt: stock.committed ? new Date() : null,
            stockShortfall: stock.shortfall,
        });
    } catch (error) {
        // The browser and the webhook can place the same payment at once. One of
        // them makes the order, and keeps the stock held for it.
        const beaten = error.code === 11000;
        // Don't keep stock for an order that doesn't exist.
        if (stock.committed && stock.source !== 'already-consumed' && !(beaten && stock.source === 'hold')) {
            await inventory.restoreStock(pricing.orderItems).catch(() => {});
        }
        if (beaten) return { order: await findPlaced(), deduped: true };
        throw error;
    }
    return { order, deduped: false, estimatedDeliveryDate };
};

// create new order
// Prices, totals and the coupon discount are all recomputed on the server and
// the Cashfree payment must be PAID for exactly that amount.
exports.newOrder = async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(401).json({ success: false, message: 'Please log in to place an order' });
        }

        if (user.isDemo) {
            return res.status(403).json({
                success: false,
                isDemoUser: true,
                message: "Demo accounts cannot place real orders. This is a demonstration account.",
            });
        }

        const { shippingInfo, orderItems, paymentInfo, couponCode } = req.body;

        const provider = paymentInfo?.provider;
        if (provider !== 'cashfree' || typeof paymentInfo.id !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'A completed payment is required to place an order',
            });
        }
        if (!paymentInfo.id.startsWith(`order_${req.user._id}_`)) {
            return res.status(403).json({
                success: false,
                message: 'You cannot use this payment for the order',
            });
        }

        // The membership tier at checkout is recorded on the checkout's hold.
        const hold = await inventory.getHold(paymentInfo.id);
        if (hold && String(hold.user) !== String(req.user._id)) {
            return res.status(403).json({ success: false, message: 'You cannot use this payment for the order' });
        }
        // The tier at checkout is kept on the hold, so the order matches what was paid.
        const tier = hold
            ? (hold.memberTier || (hold.memberFreeShipping ? 'plus' : null))
            : await getMembershipTier(req.user._id);

        const { order, deduped, estimatedDeliveryDate } = await placePaidOrder({
            cashfreeOrderId: paymentInfo.id,
            provider,
            orderItems,
            couponCode,
            shippingInfo,
            tier,
            owner: { userId: req.user._id },
            checkout: hold?.checkout,
        });
        if (deduped) {
            return res.status(200).json({ success: true, order, deduped: true });
        }

        await invalidateOrderCaches(order._id, req.user._id);

        // Credit a recent cart reminder, if there was one.
        cartRecovery.markRecovered(req.user._id, order).catch(() => {});

        sendPushNotification(
            user.pushToken,
            'Order Placed',
            `We've received your order. Estimated delivery: ${estimatedDeliveryDate.toDateString()}.`,
            { orderId: order._id, type: 'order-status' }
        ).catch(() => {});

        const emailMessage = await ejs.renderFile(
            path.join(__dirname, '../mails/order-confirmation.ejs'),
            {
                order,
                user,
                status: 'placed',
                estimatedDeliveryDate: estimatedDeliveryDate.toDateString(),
                orderLink: `${process.env.BACKEND_URL}/go/order/${order._id}`
            }
        );

        // Generates the invoice and sends the confirmation with the PDF attached,
        // after the response has gone out.
        sendOrderConfirmationWithInvoice({
            order,
            user,
            sender: "support",
            subject: `Your Order📦 has been placed successfully`,
            html: emailMessage
        });

        res.status(200).json({
            success: true,
            order
        });
    } catch (error) {
        logger.error({ err: error, userId: req.user?._id }, 'Order creation failed');
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode ? error.message : 'Could not place the order'
        });
    }
};

// POST /api/v1/order/guest/new   (X-Guest-Token header from the guest checkout)
// Places a paid guest order. The guest's contact details come from the
// signed checkout token, not the request body, so they match what Cashfree
// was told at payment time. Answers with a tracking token for the order.
exports.newGuestOrder = async (req, res) => {
    try {
        const checkout = guestOrders.readGuestCheckoutToken(req.get('x-guest-token'));
        const { shippingInfo, orderItems, paymentInfo, couponCode } = req.body || {};
        if (!checkout) {
            return res.status(403).json({ success: false, message: 'Your checkout has expired. Please contact support with your payment details if you were charged.' });
        }
        if (paymentInfo?.provider !== 'cashfree' || paymentInfo?.id !== checkout.cashfreeOrderId
            || !guestOrders.isGuestPaymentId(paymentInfo.id)) {
            return res.status(403).json({ success: false, message: 'You cannot use this payment for the order' });
        }
        const hold = await inventory.getHold(paymentInfo.id);
        if (hold && String(hold.user) !== guestOrders.holdOwnerFor(paymentInfo.id)) {
            return res.status(403).json({ success: false, message: 'You cannot use this payment for the order' });
        }

        const { order, deduped, estimatedDeliveryDate } = await placePaidOrder({
            cashfreeOrderId: paymentInfo.id,
            provider: 'cashfree',
            orderItems,
            couponCode,
            shippingInfo,
            tier: null,
            owner: { guest: checkout.guest },
            checkout: hold?.checkout,
        });

        const reply = {
            success: true,
            order: { _id: order._id, totalPrice: order.totalPrice, estimatedDeliveryDate: order.estimatedDeliveryDate },
            trackingToken: signOrderViewToken(order._id),
            email: checkout.guest.email,
            ...(deduped && { deduped: true }),
        };
        if (deduped) return res.status(200).json(reply);

        await invalidateOrderCaches(order._id, null);

        const buyer = { name: checkout.guest.name, email: checkout.guest.email };
        const emailMessage = await ejs.renderFile(
            path.join(__dirname, '../mails/order-confirmation.ejs'),
            {
                order,
                user: buyer,
                status: 'placed',
                estimatedDeliveryDate: estimatedDeliveryDate.toDateString(),
                orderLink: trackingLink(order._id),
            }
        );
        sendOrderConfirmationWithInvoice({
            order,
            user: buyer,
            sender: 'support',
            subject: 'Your Order📦 has been placed successfully',
            html: emailMessage,
        });

        res.status(200).json(reply);
    } catch (error) {
        logger.error({ err: error }, 'Guest order creation failed');
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode ? error.message : 'Could not place the order',
        });
    }
};

/**
 * Place a paid order from what its checkout saved, without the shopper's
 * browser: Cashfree's webhook, its return link and the stock-holds job.
 * Safe to repeat. Resolves to the order, or null if no address was saved.
 */
exports.placeOrderFromHold = async cashfreeOrderId => {
    const hold = await inventory.getHold(cashfreeOrderId);
    const { shippingInfo, guest } = hold?.checkout || {};
    if (!shippingInfo) return null;

    const { order, deduped, estimatedDeliveryDate } = await placePaidOrder({
        cashfreeOrderId,
        provider: 'cashfree',
        shippingInfo,
        tier: hold.memberTier,
        owner: guest ? { guest } : { userId: hold.user },
        checkout: hold.checkout,
    }).catch(error => {
        // 402 = not paid. Anything else may be a customer who paid for nothing.
        if (error.statusCode !== 402) logger.error({ err: error, cashfreeOrderId }, 'could not place a paid order');
        throw error;
    });
    if (deduped) return order;

    const buyer = guest || await User.findById(hold.user);
    await invalidateOrderCaches(order._id, order.user);
    if (!guest) cartRecovery.markRecovered(hold.user, order).catch(() => {});
    const html = await ejs.renderFile(path.join(__dirname, '../mails/order-confirmation.ejs'), {
        order,
        user: buyer,
        status: 'placed',
        estimatedDeliveryDate: estimatedDeliveryDate.toDateString(),
        orderLink: guest ? trackingLink(order._id) : `${process.env.BACKEND_URL}/go/order/${order._id}`,
    });
    sendOrderConfirmationWithInvoice({ order, user: buyer, sender: 'support', subject: 'Your Order📦 has been placed successfully', html });
    return order;
};

// get single order
exports.getSingleOrder = async (req, res, next) => {
    let order;
    const cacheKey = `order:${req.params.id}`;

    order = await cache.getJSON(cacheKey);
    if (!order) {
        order = await Order.findById(req.params.id).populate(
            'user',
            'name email'
        ).lean();
        if (order) await cache.setJSON(cacheKey, order, 600);
    }

    // A guest order for this account's verified email: claim it, then show it.
    if (order && !order.user && order.guest?.email && req.user?.isEmailVerified
        && order.guest.email === String(req.user.email || '').toLowerCase()) {
        await guestOrders.claimGuestOrders(req.user);
        order = { ...order, user: { _id: req.user._id, name: req.user.name, email: req.user.email } };
    }

    // Return 404 (not 403) for other users' orders so ids can't be probed.
    if (!order || !canViewOrder(order, req.user)) {
        return res.status(404).json({
            success: false,
            message: 'Order📦 not found with this Id'
        });
    }

    // The latest return request, read fresh (not cached) so the customer's
    // tracker reflects an admin's decision straight away.
    const returnId = order.return?.length ? order.return[order.return.length - 1] : null;
    const returnInfo = returnId
        ? await Return.findById(returnId).select('status reason details requestedAt approvedAt resolvedAt').lean()
        : null;

    // Admins: the latest refund and the statuses it may move to, so the
    // refund menu offers only what the server will accept.
    let refundState = null;
    if (req.user?.role === 'admin' && order.refund?.length) {
        const refundId = order.refund[order.refund.length - 1];
        const refund = await Refund.findById(refundId).select('status').lean();
        if (refund) {
            refundState = { id: refund._id, status: refund.status, nextStatuses: refundLifecycle.next(refund.status, { by: 'admin' }) };
        }
    }

    res.status(200).json({
        success: true,
        order: {
            ...order,
            ...(returnInfo && { returnInfo }),
            ...(refundState && { refundState }),
        }
    });
};

// get logged in user order
// GET /api/v1/orders/me?page=&limit=   newest first, 20 a page
exports.myOrders = async (req, res, next) => {
    // Guest orders placed with this (verified) email join the account first.
    await guestOrders.claimGuestOrders(req.user).catch(error =>
        logger.error({ err: error.message, userId: req.user._id }, 'claiming guest orders failed'));

    // Not cached: one indexed query ({user, createdAt}), and always current.
    const result = await orderListing.customerOrders(req.user._id, req.query);
    res.status(200).json({ success: true, ...result });
};

// GET /api/v1/admin/orders?view=all|late&page=&limit=
// One page of orders, plus (page 1) the orders that need action now.
exports.getAllOrders = async (req, res, next) => {
    try {
        const view = req.query.view === 'late' ? 'late' : 'all';
        const result = await orderListing.adminOrders({
            view,
            page: req.query.page,
            limit: req.query.limit,
            // Demo admin must only see the synthetic demo orders.
            demo: Boolean(req.user?.isDemo),
        });
        res.status(200).json({
            success: true,
            view,
            ...(req.user?.isDemo && { demoMode: true }),
            ...result,
        });
    } catch (error) {
        logger.error({ err: error }, 'Error fetching all orders');
        res.status(500).json({ success: false, message: "Server Error" });
    }
};

// update order status --admin
exports.updateOrder = async (req, res, next) => {
    try {
        const orderId = req.params.id;
        const { status, courier, awb, trackingUrl } = req.body;
        const order = await Order.findById(orderId);

        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order📦 not found with this Id'
            });
        }

        const auditBefore = { orderStatus: order.orderStatus, awb: order.shipment?.awb, courier: order.shipment?.courier };
        // Checked before anything changes (stock, shipment).
        orderLifecycle.assertCan(order, status, { by: 'admin' });

        // Orders placed since checkout holds took their stock at payment time.
        // Older orders (no stockCommittedAt) still take it here, exactly once.
        if (status === 'Shipped' && !order.stockCommittedAt) {
            await Promise.all(
                order.orderItems.map(item => updateStock(item.product, item.quantity))
            );
            order.stockCommittedAt = new Date();
        }

        if (status === 'Shipped') {
            shipments.applyShipped(order, { courier, awb, trackingUrl });
        }
        if (status === 'Delivered') {
            // Keep the timeline complete when an admin marks delivery by hand.
            order.shipment = order.shipment || { events: [] };
            order.shipment.events = [...(order.shipment.events || []),
                { status: 'Delivered', at: new Date(), source: 'admin' }];
            order.shipment.lastStatus = 'Delivered';
            order.shipment.lastEventAt = new Date();
        }

        // Sets the status plus DeliveredAt / the delivery estimate.
        orderLifecycle.transition(order, status, { by: 'admin' });
        const estimatedDeliveryDate = order.estimatedDeliveryDate || null;

        await order.save({ validateBeforeSave: false });
        res.locals.audit = {
            before: auditBefore,
            after: { orderStatus: order.orderStatus, awb: order.shipment?.awb, courier: order.shipment?.courier },
            summary: `Order ${order._id}: ${auditBefore.orderStatus} → ${order.orderStatus}`,
        };

        // Push the new status to the owner viewing this order in real time.
        const io = req.app.get('socketio');
        if (io) {
            io.to(`order:${orderId}`).emit('orderStatusUpdate', {
                orderId,
                orderStatus: order.orderStatus,
                shipment: order.shipment
            });
        }

        await invalidateOrderCaches(orderId, order.user);

        // Notify the customer who placed the order (not the admin making the change):
        // the account holder, or the guest's email for a guest order.
        const orderOwner = order.user ? await User.findById(order.user) : null;
        const recipient = orderContact(order, orderOwner);
        if (orderOwner) {
            sendPushNotification(
                orderOwner.pushToken,
                'Order Update',
                `Your order is now ${order.orderStatus}.`,
                { orderId: order._id, type: 'order-status' }
            ).catch(() => {});
        }
        if (recipient?.email) {
            const emailMessage = await ejs.renderFile(
                path.join(__dirname, '../mails/order-confirmation.ejs'),
                {
                    order,
                    user: orderOwner || { name: recipient.name, email: recipient.email },
                    status: order.orderStatus,
                    estimatedDeliveryDate: estimatedDeliveryDate ? estimatedDeliveryDate.toDateString() : '',
                    // Guests have no account page: their link opens tracking.
                    orderLink: orderOwner ? `${process.env.BACKEND_URL}/go/order/${order._id}` : trackingLink(order._id)
                }
            );
            sendEmailInBackground({
                email: recipient.email,
                sender: "support",
                subject: `Your Order📦 Status Update: ${order.orderStatus}`,
                html: emailMessage
            });
        }

        res.status(200).json({
            success: true,
            message: 'Order updated and customer notified',
            order
        });
    } catch (error) {
        console.error(error);
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode ? error.message : 'Internal Server Error'
        });
    }
};

async function updateStock(id, quantity) {
    const result = await Product.updateOne(
        { _id: id, Stock: { $gte: quantity } },
        { $inc: { Stock: -quantity } }
    );
    if (result.matchedCount === 0) {
        const error = new Error(`Not enough stock for product ${id} to ship this order`);
        error.statusCode = 409;
        throw error;
    }
}

// delete Order -- Admin
exports.deleteOrder = async (req, res, next) => {
    const order = await Order.findById(req.params.id);

    if (!order) {
        return res.status(404).json({
            success: false,
            message: 'Order📦 not found with this Id'
        });
    }

    // An unshipped order's stock goes back on the shelf.
    if (order.stockCommittedAt && !order.stockRestoredAt && !order.isRefunded
        && order.orderStatus === 'Processing') {
        await inventory.restoreStock(order.orderItems);
    }

    await order.deleteOne();
    await invalidateOrderCaches(order._id, order.user);
    res.locals.audit = {
        before: { orderStatus: order.orderStatus, totalPrice: order.totalPrice, user: String(order.user) },
        summary: `Deleted order ${order._id} (₹${order.totalPrice}, ${order.orderStatus})`,
    };

    res.status(200).json({
        success: true,
        message: 'Order📦 deleted successfully'
    });
};

// Reorder: return the items of a past order (at current prices, in stock)
// so the client can put them back in the cart and go through checkout.
// It deliberately does NOT create an order — the old one's payment can't be
// reused.
// POST /api/v1/order/reorder/:orderId
exports.reorder = async (req, res, next) => {
    try {
        const originalOrder = await Order.findById(req.params.orderId).lean();

        // Same 404 for missing and not-yours so ids can't be probed.
        if (!originalOrder || String(originalOrder.user) !== String(req.user._id)) {
            return res.status(404).json({
                success: false,
                message: 'Original order not found'
            });
        }

        const ids = originalOrder.orderItems.map(item => String(item.product));
        const products = await Product.find({ _id: { $in: ids } }).select('name price Stock images options variants');
        const byId = new Map(products.map(p => [String(p._id), p]));

        const items = [];
        const unavailable = [];
        for (const item of originalOrder.orderItems) {
            const product = byId.get(String(item.product));
            // Same size/colour as last time, if it still exists and is in stock.
            const variant = item.variant ? findVariant(product, item.variant) : null;
            const needsVariant = product && hasVariants(product);
            const available = needsVariant ? (variant && variant.active !== false ? variant.Stock : 0) : product?.Stock;
            if (!product || !(available >= 1)) {
                unavailable.push({ product: String(item.product), name: item.name, ...(item.variantLabel && { variantLabel: item.variantLabel }) });
                continue;
            }
            items.push({
                product: String(product._id),
                ...(variant && { variant: String(variant._id), variantLabel: variantLabel(product, variant) }),
                quantity: Math.min(item.quantity, available),
            });
        }

        await Reorder.create({
            _id: generateId(),
            originalOrder: originalOrder._id
        });

        res.status(200).json({
            success: true,
            items,
            unavailable
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Internal Server Error'
        });
    }
};

// ---- Shipment tracking -------------------------------------------------------

// POST /api/v1/admin/order/:id/tracking   { status, location?, note?, at? }
exports.addTrackingEvent = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order📦 not found with this Id' });
        }
        const result = await shipments.addTrackingEvent(order, req.body || {}, {
            source: 'admin',
            io: req.app?.get('socketio'),
        });
        res.locals.audit = { summary: `Tracking: ${req.body?.status}${req.body?.location ? ` at ${req.body.location}` : ''}` };
        res.status(200).json({
            success: true,
            added: result.added,
            delivered: result.delivered,
            shipment: order.shipment,
            orderStatus: order.orderStatus,
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.statusCode ? error.message : 'Could not add the tracking event',
        });
    }
};

// PATCH /api/v1/admin/order/:id/shipment   { courier?, awb?, trackingUrl? }
exports.updateShipment = async (req, res) => {
    const { courier, awb, trackingUrl } = req.body || {};
    const order = await shipments.updateShipmentDetails(req.params.id, { courier, awb, trackingUrl });
    if (!order) {
        return res.status(404).json({ success: false, message: 'Order📦 not found with this Id' });
    }
    res.status(200).json({ success: true, shipment: order.shipment });
};

// GET /api/v1/admin/order/:id/packing-slip
exports.packingSlip = async (req, res) => {
    const order = await Order.findById(req.params.id).populate('user', 'name').lean();
    if (!order || !canViewOrder(order, req.user)) {
        return res.status(404).json({ success: false, message: 'Order📦 not found with this Id' });
    }
    const pdf = await renderPackingSlip(order);
    // The strict API policy is for JSON; a PDF opened in the browser's viewer
    // shouldn't be subject to it.
    res.removeHeader('Content-Security-Policy');
    res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdf.length,
        'Content-Disposition': `inline; filename="packing-slip-${order._id}.pdf"`,
        'Cache-Control': 'private, no-store',
    });
    res.send(pdf);
};
