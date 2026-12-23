const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { stubs, mockRes } = require('./helpers');

const Subscription = require('../models/plusMembership');
const { getMembershipTier, hasActiveMembership, BENEFITS } = require('../utils/membership');
const { planFor, tierOf, PLANS } = require('../utils/membershipPlans');

const s = stubs();
afterEach(() => s.restore());

const found = doc => ({ sort() { return this; }, select() { return this; }, lean: async () => doc });

test('plans: Essential ₹600/year, Plus ₹199/month or ₹1,799/year, ids carry the price', () => {
    assert.equal(PLANS['essential-yearly'].amount, 600);
    assert.equal(PLANS['plus-monthly'].amount, 199);
    assert.equal(PLANS['plus-yearly'].amount, 1799);
    assert.equal(PLANS['plus-yearly'].planId, 'maison-plus-yearly-1799');
    assert.equal(planFor({ interval: 'yearly' }).key, 'plus-yearly'); // older clients
    assert.equal(planFor({ plan: 'essential-yearly' }).tier, 'essential');
    assert.equal(planFor({ plan: 'nope' }), null);
});

test('memberships from before tiers count as Plus', () => {
    assert.equal(tierOf({ planId: 'maison-yearly' }), 'plus');
    assert.equal(tierOf({ planId: 'maison-essential-yearly-600' }), 'essential');
    assert.equal(tierOf({ tier: 'essential', planId: 'maison-yearly' }), 'essential');
});

test('only an ACTIVE membership gives a tier', async () => {
    let query;
    s.set(Subscription, 'findOne', q => { query = q; return found({ planId: 'maison-essential-yearly-600', tier: 'essential' }); });
    assert.equal(await getMembershipTier('u1'), 'essential');
    assert.deepEqual(query, { user: 'u1', isActive: true, status: 'ACTIVE' });
    assert.equal(await hasActiveMembership('u1'), true);

    s.set(Subscription, 'findOne', () => found(null));
    assert.equal(await getMembershipTier('u1'), null);
    assert.equal(await getMembershipTier(undefined), null);
});

test('Essential has the three everyday perks; Plus has everything', () => {
    const on = b => Object.keys(b).filter(k => b[k] === true).sort();
    assert.deepEqual(on(BENEFITS.essential), ['freeShipping', 'memberCoupons']);
    assert.equal(BENEFITS.essential.returnDays, 14);
    assert.deepEqual(on(BENEFITS.plus), ['earlyAccess', 'freeShipping', 'memberCoupons', 'priorityDispatch', 'prioritySupport', 'restockHeadStart']);
});

test('a customer with an active membership can\'t be deleted, or Cashfree would go on charging them', async () => {
    const User = require('../models/user');
    const { deleteUser } = require('../controllers/user');
    let deleted = false;
    s.set(User, 'findById', async () => ({ _id: 'u1', email: 'u1@example.com' }));
    s.set(User, 'deleteOne', async () => { deleted = true; });
    const remove = async active => {
        s.set(Subscription, 'exists', async () => active);
        const res = mockRes();
        await deleteUser({ params: { id: 'u1' }, user: { _id: 'a1' } }, res);
        return res.statusCode;
    };
    assert.equal(await remove({ _id: 's1' }), 409);
    assert.equal(deleted, false);
    assert.equal(await remove(null), 200);
    assert.equal(deleted, true);
});
