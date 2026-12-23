const User = require('./models/user');
const ejs = require('ejs');
const path = require('path');
const { sendEmail } = require('./utils/sendEmail');
const { makeToken } = require('./services/cartRecoveryService');

const REMIND_EVERY_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Email every user who has items sitting in their wishlist a gentle reminder.
 * Mirrors the weekly-newsletter job: best-effort per user, failures logged and
 * never abort the batch. Wired in server.js on a daily interval.
 */
const runWishlistReminders = async () => {
    const users = await User.find({
        'wishlist.0': { $exists: true },
        isEmailVerified: true,
        isDemo: { $ne: true },
        cartRemindersOptOut: { $ne: true },
        // The job runs daily; each person hears from it once a month at most.
        $or: [{ wishlistReminderSentAt: null }, { wishlistReminderSentAt: { $lte: new Date(Date.now() - REMIND_EVERY_MS) } }],
    }).select('name email wishlist');
    if (!users.length) return;

    for (const user of users) {
        if (!user.email) continue;
        try {
            const items = (user.wishlist || []).slice(0, 4); // keep the email short
            const emailMessage = await ejs.renderFile(
                path.join(__dirname, 'mails/wishlist-reminder.ejs'),
                {
                    name: user.name,
                    items,
                    unsubscribeLink: `${process.env.FRONTEND_URL}/api/v1/cart/reminders/unsubscribe/${makeToken('optout', user._id)}`,
                }
            );
            await sendEmail({
                email: user.email,
                sender: "support",
                subject: 'Still thinking it over? Your wishlist awaits',
                html: emailMessage,
            });
            await User.updateOne({ _id: user._id }, { wishlistReminderSentAt: new Date() });
        } catch (error) {
            console.error(`Wishlist reminder failed for ${user.email}:`, error.message);
        }
    }
};

module.exports = runWishlistReminders;
