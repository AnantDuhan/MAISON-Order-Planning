const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startDb, stopDb, DAY } = require('./setup');

const mailer = require('../utils/sendEmail');
const sent = [];
mailer.sendEmail = async email => { sent.push(email); };
const User = require('../models/user');
const runWishlistReminders = require('../wishlistJob');

before(startDb);
after(stopDb);

test('wishlist reminders go out once a month, to confirmed addresses that haven\'t opted out', async () => {
    const wishlist = [{ _id: 'w1', product: 'p1', name: 'Lamp', description: 'A lamp', price: 400 }];
    const user = (_id, more) => ({ _id, name: 'Riya', email: `${_id}@example.com`, avatar: '/p.png', isEmailVerified: true, wishlist, ...more });
    await User.create([user('yes'), user('unconfirmed', { isEmailVerified: false }), user('demo', { isDemo: true }), user('stopped', { cartRemindersOptOut: true })]);

    await runWishlistReminders();
    await runWishlistReminders(); // the job runs every day
    assert.deepEqual(sent.map(m => m.email), ['yes@example.com']);
    assert.match(sent[0].html, /\/api\/v1\/cart\/reminders\/unsubscribe\//);

    await User.updateOne({ _id: 'yes' }, { wishlistReminderSentAt: new Date(Date.now() - 31 * DAY) });
    await runWishlistReminders();
    assert.equal(sent.length, 2);
});
