const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, clearDb, productDoc } = require('./setup');
const { stubs, mockRes } = require('../tests/helpers');

// Controllers destructure these at load time, so swap them before requiring.
const cashfree = require('../utils/cashfree');
const invoiceService = require('../services/invoiceService');
let paidOrders = {}; // our order id -> amount paid
let emails = [];
cashfree.getCashfreeOrder = async id => ({ order_status: id in paidOrders ? 'PAID' : 'ACTIVE', order_amount: paidOrders[id], cf_order_id: `cf_${id}` });
invoiceService.sendOrderConfirmationWithInvoice = email => emails.push(email);

const Coupon = require('../models/coupon');
const Order = require('../models/order');
const Product = require('../models/product');
const StockHold = require('../models/stockHold');
const User = require('../models/user');
const inventory = require('../services/inventoryService');
const { priceOrder } = require('../utils/orderPricing');
const { newOrder, placeOrderFromHold } = require('../controllers/order');

const s = stubs();
before(startDb);
after(stopDb);
afterEach(() => s.restore());
beforeEach(async () => {
    await clearDb();
    paidOrders = {};
    emails = [];
    s.set(inventory, 'afterStockIncrease', () => {});
    s.set(inventory, 'checkLowStock', async () => {});
    await User.create({ _id: 'u1', name: 'Riya', email: 'riya@example.com', avatar: '/p.png' });
    await Product.create(productDoc({ _id: 'lamp', price: 400, Stock: 5 }));
});

const items = [{ product: 'lamp', quantity: 1 }];
const shippingInfo = { address: '1 Street', city: 'Chennai', state: 'TN', country: 'IN', pinCode: 600001, phoneNumber: 9876543210 };

// What POST /cashfree/order leaves behind, then the payment itself.
const checkout = async (cashfreeOrderId, { couponCode, guest, paid = true } = {}) => {
    const pricing = await priceOrder(items, couponCode);
    await inventory.reserveForCheckout({ userId: guest ? `guest:${cashfreeOrderId}` : 'u1', cashfreeOrderId, items: pricing.orderItems, checkout: { pricing, shippingInfo, guest } });
    if (paid) paidOrders[cashfreeOrderId] = pricing.totalPrice;
};
const fromBrowser = async id => {
    const res = mockRes();
    await newOrder({ user: { _id: 'u1' }, body: { shippingInfo, orderItems: items, paymentInfo: { provider: 'cashfree', id } } }, res);
    return res;
};
const stock = async () => (await Product.findById('lamp').lean()).Stock;

test('browser and webhook reporting the same payment at once make one order', async () => {
    await checkout('order_u1_a');
    const [first, , second] = await Promise.all([fromBrowser('order_u1_a'), placeOrderFromHold('order_u1_a'), fromBrowser('order_u1_a')]);
    assert.deepEqual([first.statusCode, second.statusCode], [200, 200]);
    assert.equal(first.body.order.orderItems.length, 1); // the receipt needs the items
    assert.equal(await Order.countDocuments(), 1);
    assert.equal(await stock(), 4);
    assert.equal(emails.length, 1);
});

test('a paid order keeps the price and coupon it was paid at', async () => {
    await Coupon.create({ _id: 'c1', code: 'TEN', discount: 10, expiresAt: new Date(Date.now() + 60000) });
    await checkout('order_u1_b', { couponCode: 'TEN' });
    await Coupon.updateOne({ _id: 'c1' }, { expiresAt: new Date(0) });
    await Product.updateOne({ _id: 'lamp' }, { price: 999 });
    assert.equal((await fromBrowser('order_u1_b')).statusCode, 200);
    const order = await Order.findOne().lean();
    assert.equal(order.totalPrice, 510); // 400 + 150 shipping − 40
    assert.equal(order.couponCode, 'TEN');
});

test('an expired hold that was paid becomes an order; an unpaid one gives its stock back', async () => {
    await checkout('order_guest_c', { guest: { email: 'g@example.com', name: 'Guest', phone: '9876543210' } });
    await checkout('order_u1_d', { paid: false });
    await StockHold.updateMany({}, { expiresAt: new Date(0) });
    await inventory.releaseExpiredHolds({ placeIfPaid: placeOrderFromHold });
    const order = await Order.findOne().lean();
    assert.equal(await Order.countDocuments(), 1);
    assert.equal(order.guest.email, 'g@example.com');
    assert.match(emails[0].html, /\/track\//); // guests have no account page
    assert.equal(await stock(), 4);
});
