const generateId = require('../utils/generateId');
const inventory = require('../services/inventoryService');
const featureFlags = require('../services/featureFlags');
const { priceOrder } = require('../utils/orderPricing');
const { getMembershipTier } = require('../utils/membership');
const guestOrders = require('../services/guestOrders');
const { placeOrderFromHold } = require('./order');
const {
    cashfreeRequest,
    getCashfreeOrder,
    verifyCashfreeWebhook,
} = require('../utils/cashfree');

// Cashfree stops taking a payment when its stock hold ends (it needs at least 15 minutes).
const payBy = () => `${new Date(Date.now() + Math.max(inventory.HOLD_MINUTES, 16) * 60 * 1000).toISOString().slice(0, 19)}Z`;

exports.createCashfreeOrder = async (req, res) => {
    try {
        if(req.user?.isDemo) {
            return res.status(403).json({
                success: false,
                isDemoUser: true,
                message: "Demo mode — payments are disabled. This is a demonstration account.",
            });
        }

        // The amount is computed on the server from DB prices. Any `amount`
        // the client sends is ignored.
        const { orderItems, couponCode } = req.body;

        // Admin feature switches (/admin/features).
        if (couponCode && !(await featureFlags.isEnabled('coupons'))) {
            return res.status(403).json({ success: false, code: 'FEATURE_DISABLED', feature: 'coupons', message: featureFlags.offMessage('coupons') });
        }

        // Housekeeping: return stock from checkouts that were never paid.
        inventory.releaseExpiredHolds({ limit: 20, placeIfPaid: placeOrderFromHold }).catch(() => {});
        // A retry must not compete with this user's own earlier attempt.
        await inventory.releaseUserHolds(req.user._id, 'superseded by a new checkout');

        // Members (Essential or Plus) get complimentary shipping on every order;
        // the tier also decides members-only coupons and Plus early access.
        const tier = await getMembershipTier(req.user._id);
        const pricing = await priceOrder(orderItems, couponCode, { freeShipping: Boolean(tier), tier });
        const { totalPrice: orderAmount, orderItems: pricedItems } = pricing;
        if (!(orderAmount > 0)) {
            return res.status(400).json({ success: false, message: 'Order total must be greater than zero' });
        }

        const cashfreeOrderId = `order_${req.user._id}_${generateId()}`;

        // Hold the stock for the duration of the payment. If anyone else gets the
        // last unit first, this fails before the customer is asked to pay.
        await inventory.reserveForCheckout({
            userId: req.user._id,
            cashfreeOrderId,
            items: pricedItems,
            checkout: { pricing, shippingInfo: req.body.shippingInfo },
        });
        // Remember the member price on the hold, so placing the order later
        // charges the same amount even if the membership changes meanwhile.
        if (tier) await inventory.setHoldMember(cashfreeOrderId, tier);

        const payload = {
            order_id: cashfreeOrderId,
            order_amount: Number(orderAmount.toFixed(2)),
            order_currency: 'INR',
            order_expiry_time: payBy(),
            customer_details: {
                customer_id: String(req.user._id),
                customer_name: req.user.name,
                customer_email: req.user.email,
                customer_phone: String(req.user.whatsappNumber || req.body.phoneNumber || '9999999999'),
            },
            order_meta: {
                return_url: `${process.env.FRONTEND_URL}/api/v1/cashfree/return?cashfree_order_id=${cashfreeOrderId}`,
            },
        };

        if (process.env.CASHFREE_WEBHOOK_URL) {
            payload.order_meta.notify_url = process.env.CASHFREE_WEBHOOK_URL;
        }

        let cashfreeOrder;
        try {
            cashfreeOrder = await cashfreeRequest('/orders', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
        } catch (error) {
            await inventory.releaseHoldForPayment(cashfreeOrderId, 'payment session failed').catch(() => {});
            throw error;
        }

        res.status(200).json({
            success: true,
            orderId: cashfreeOrder.order_id,
            paymentSessionId: cashfreeOrder.payment_session_id,
            amount: payload.order_amount,
            holdMinutes: inventory.HOLD_MINUTES,
        });
    } catch (error) {
        console.error(error);
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.message,
        });
    }
};

exports.verifyCashfreePayment = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!orderId.startsWith(`order_${req.user._id}_`)) {
            return res.status(403).json({ success: false, message: 'You cannot verify this payment' });
        }

        const cashfreeOrder = await getCashfreeOrder(orderId);
        res.status(200).json({
            success: true,
            orderId,
            status: cashfreeOrder.order_status,
            paymentId: cashfreeOrder.cf_order_id || orderId,
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};

// ---- Guest checkout -----------------------------------------------------------

// POST /api/v1/cashfree/guest/order   { orderItems, couponCode?, guest: { email, name, phone } }
// Same as the account checkout, without membership benefits. Returns a
// guestToken that the client sends back to verify and place the order.
exports.createGuestCashfreeOrder = async (req, res) => {
    try {
        const { orderItems, couponCode } = req.body;
        const guest = guestOrders.cleanGuestDetails(req.body?.guest);

        if (couponCode && !(await featureFlags.isEnabled('coupons'))) {
            return res.status(403).json({ success: false, code: 'FEATURE_DISABLED', feature: 'coupons', message: featureFlags.offMessage('coupons') });
        }

        inventory.releaseExpiredHolds({ limit: 20, placeIfPaid: placeOrderFromHold }).catch(() => {});

        // Guests aren't members: standard shipping, no members-only coupons
        // and no Plus early access (priceOrder enforces the last two).
        const pricing = await priceOrder(orderItems, couponCode, { freeShipping: false, tier: null });
        const { totalPrice: orderAmount, orderItems: pricedItems } = pricing;
        if (!(orderAmount > 0)) {
            return res.status(400).json({ success: false, message: 'Order total must be greater than zero' });
        }

        const cashfreeOrderId = `${guestOrders.GUEST_PREFIX}${generateId()}${generateId()}`;
        await inventory.reserveForCheckout({
            userId: guestOrders.holdOwnerFor(cashfreeOrderId),
            cashfreeOrderId,
            items: pricedItems,
            checkout: { pricing, shippingInfo: req.body.shippingInfo, guest },
        });

        const payload = {
            order_id: cashfreeOrderId,
            order_amount: Number(orderAmount.toFixed(2)),
            order_currency: 'INR',
            order_expiry_time: payBy(),
            customer_details: {
                customer_id: cashfreeOrderId.replace(/^order_/, ''),
                customer_name: guest.name,
                customer_email: guest.email,
                customer_phone: guest.phone,
            },
            order_meta: {
                return_url: `${process.env.FRONTEND_URL}/api/v1/cashfree/return?cashfree_order_id=${cashfreeOrderId}`,
            },
        };
        if (process.env.CASHFREE_WEBHOOK_URL) {
            payload.order_meta.notify_url = process.env.CASHFREE_WEBHOOK_URL;
        }

        let cashfreeOrder;
        try {
            cashfreeOrder = await cashfreeRequest('/orders', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
        } catch (error) {
            await inventory.releaseHoldForPayment(cashfreeOrderId, 'payment session failed').catch(() => {});
            throw error;
        }

        res.status(200).json({
            success: true,
            orderId: cashfreeOrder.order_id,
            paymentSessionId: cashfreeOrder.payment_session_id,
            amount: payload.order_amount,
            holdMinutes: inventory.HOLD_MINUTES,
            guestToken: guestOrders.signGuestCheckoutToken({ cashfreeOrderId, guest }),
        });
    } catch (error) {
        if (!error.statusCode) console.error(error);
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};

// GET /api/v1/cashfree/guest/order/:orderId/verify   (X-Guest-Token header)
exports.verifyGuestCashfreePayment = async (req, res) => {
    try {
        const { orderId } = req.params;
        const checkout = guestOrders.readGuestCheckoutToken(req.get('x-guest-token'));
        if (!checkout || checkout.cashfreeOrderId !== orderId) {
            return res.status(403).json({ success: false, message: 'You cannot verify this payment' });
        }
        const cashfreeOrder = await getCashfreeOrder(orderId);
        res.status(200).json({
            success: true,
            orderId,
            status: cashfreeOrder.order_status,
            paymentId: cashfreeOrder.cf_order_id || orderId,
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({ success: false, message: error.message });
    }
};

exports.cashfreeWebhook = async (req, res) => {
    const check = await verifyCashfreeWebhook(req);
    if (!check.ok && !check.duplicate) {
        return res.status(check.status).json({ success: false, message: check.message });
    }

    // Shoppers can pay and never come back to the page, so the order is placed
    // from here too. Repeats are harmless, and an error makes Cashfree try again.
    if (req.body.type === 'PAYMENT_SUCCESS_WEBHOOK') {
        await placeOrderFromHold(req.body.data.order.order_id);
    }
    res.status(200).json({ success: true });
};

// GET /api/v1/cashfree/return?cashfree_order_id=
// Where Cashfree sends shoppers who had to leave the page to pay (in-app browsers).
exports.cashfreeReturn = async (req, res) => {
    const order = await placeOrderFromHold(String(req.query.cashfree_order_id)).catch(() => null);
    res.redirect(303, `${process.env.FRONTEND_URL}/${order ? 'success' : 'payment'}`);
};
