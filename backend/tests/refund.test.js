const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { stubs, mockRes } = require('./helpers');

const Order = require('../models/order');
const Refund = require('../models/refund');
const Product = require('../models/product');
const cache = require('../utils/cache');
const { updateRefundStatus } = require('../controllers/refund');
const cashfree = require('../utils/cashfree');
const invoiceService = require('../services/invoiceService');
const inventory = require('../services/inventoryService');

const s = stubs();
afterEach(() => s.restore());

function setup(orderOverrides = {}) {
    const order = {
        _id: 'o1',
        user: 'u1',
        orderStatus: 'Delivered',
        isRefunded: false,
        stockRestoredAt: null,
        paymentInfo: { cashfreeOrderId: 'order_u1_abc' },
        orderItems: [
            { product: 'lamp', quantity: 2 },
            { product: 'rug', quantity: 1 },
        ],
        save: async () => {},
        ...orderOverrides,
    };
    const refund = { _id: 'r1', order: 'o1', amount: 550, status: 'Initiated', save: async () => {} };
    const bulkWrites = [];

    s.set(Order, 'findById', async () => order);
    s.set(Refund, 'findById', async () => refund);
    s.set(Refund, 'exists', async () => null);
    const sent = [];
    s.set(cashfree, 'cashfreeRequest', async (path, init) => { sent.push([path, init && JSON.parse(init.body)]); return {}; });
    s.set(Product, 'bulkWrite', async ops => { bulkWrites.push(ops); });
    s.set(cache, 'del', async () => {});
    s.set(inventory, 'afterStockIncrease', () => {});
    const creditNotes = [];
    s.set(invoiceService, 'setOrderInvoiceStatus', async () => true);
    s.set(invoiceService, 'issueCreditNoteInBackground', (o, r, opts) => creditNotes.push([o._id, r._id, opts]));

    const call = async status => {
        const res = mockRes();
        await updateRefundStatus(
            { params: { refundId: 'r1', orderId: 'o1' }, body: { refundStatus: status } },
            res
        );
        return res;
    };
    return { order, bulkWrites, call, creditNotes, sent };
}

test('a completed refund puts every item back into stock', async () => {
    const { order, bulkWrites, call } = setup();
    const res = await call('Refunded');
    assert.equal(res.statusCode, 200);
    assert.equal(bulkWrites.length, 1);
    assert.deepEqual(
        bulkWrites[0].map(op => [op.updateOne.filter._id, op.updateOne.update.$inc.Stock]),
        [['lamp', 2], ['rug', 1]]
    );
    assert.ok(order.stockRestoredAt instanceof Date);
});

test('a completed refund sends the money through Cashfree', async () => {
    const { call, sent } = setup();
    await call('Approved');
    assert.equal(sent.length, 0);
    await call('Refunded');
    assert.deepEqual(sent, [['/orders/order_u1_abc/refunds', { refund_id: 'r1', refund_amount: 550 }]]);
});

test('a refund Cashfree refuses is not marked as refunded', async () => {
    const { order, bulkWrites, creditNotes, call } = setup();
    s.set(cashfree, 'cashfreeRequest', async () => { throw Object.assign(new Error('Insufficient balance'), { statusCode: 400 }); });
    const res = await call('Refunded');
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, 'Insufficient balance');
    assert.equal(order.isRefunded, false);
    assert.equal(bulkWrites.length + creditNotes.length, 0);
});

test('a refund whose answer was lost is not sent twice', async () => {
    const { order, call } = setup();
    // The request fails, but looking the refund up finds it.
    s.set(cashfree, 'cashfreeRequest', async (path, init) => { if (init) throw new Error('timed out'); return { refund_id: 'r1' }; });
    assert.equal((await call('Refunded')).statusCode, 200);
    assert.equal(order.isRefunded, true);
});

test('stock is restored only once', async () => {
    const { bulkWrites, call } = setup();
    await call('Refunded');
    await call('Refunded');
    assert.equal(bulkWrites.length, 1);
});

test('no restock if stock was never taken out (order not shipped)', async () => {
    const { bulkWrites, call } = setup({ orderStatus: 'Processing' });
    await call('Refunded');
    assert.equal(bulkWrites.length, 0);
});

test('a completed refund cannot be moved back to another status', async () => {
    const { call } = setup({ isRefunded: true, stockRestoredAt: new Date() });
    const res = await call('Rejected');
    assert.equal(res.statusCode, 409);
});

test('a completed refund issues one credit note', async () => {
    const { call, creditNotes } = setup();
    await call('Approved');
    assert.equal(creditNotes.length, 0);
    await call('Refunded');
    assert.deepEqual(creditNotes, [['o1', 'r1', { refundMethod: 'original' }]]);
});

test('refunds go to the original payment method only (no store credit)', async () => {
    const { order } = setup();
    const res = mockRes();
    await updateRefundStatus(
        { params: { refundId: 'r1', orderId: 'o1' }, body: { refundStatus: 'Refunded', refundMethod: 'store-credit' } },
        res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(order.isRefunded, false);
});

test('a completed refund is recorded as going to the original payment method', async () => {
    const { call, creditNotes } = setup();
    await call('Refunded');
    assert.deepEqual(creditNotes[0][2], { refundMethod: 'original' });
});
