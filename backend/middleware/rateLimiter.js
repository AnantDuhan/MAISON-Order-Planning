const { rateLimit: limitBy, ipKeyGenerator } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const IORedis = require('ioredis');
const { setTimeout: wait } = require('node:timers/promises');

const json429 = message => (req, res) =>
    res.status(429).json({ success: false, message });

// One shared ioredis CLIENT is fine; what must not be shared is the RedisStore
// wrapper. So we make a factory that returns a new store (with a unique prefix)
// per limiter. Falls back to the in-memory store when REDIS_UPSTASH_URL is unset.
let makeStore = () => undefined;

if (process.env.REDIS_UPSTASH_URL) {
    const client = new IORedis(process.env.REDIS_UPSTASH_URL, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
    });
    client.on('error', err => console.error('Rate-limit Redis error:', err.message));

    makeStore = prefix => {
        const store = new RedisStore({
            sendCommand: (...args) => client.call(...args),
            prefix,
        });
        // Don't keep a request waiting when Redis is down. Only requests are timed:
        // what the limiters send while the server starts may take as long as it needs.
        const increment = store.increment.bind(store);
        store.increment = key => Promise.race([increment(key), wait(2000).then(() => { throw new Error('No answer from Redis'); })]);
        return store;
    };
    console.info('Rate limiter: using shared Redis store');
} else {
    console.info('Rate limiter: using in-memory store (single instance)');
}

// Every request arrives from a proxy (Netlify, Cloudflare, Render), so counting
// by req.ip gave all visitors one shared allowance. Netlify names the visitor in
// its own header. A script calling the API directly can fake that header but not
// Cloudflare's, so whoever Cloudflare saw is capped too, at `callerLimit`.
// If Redis fails, requests go through uncounted instead of failing.
const caller = req => ipKeyGenerator(req.get('cf-connecting-ip') || req.ip);
const visitor = req => ipKeyGenerator(req.get('x-nf-client-connection-ip') || req.get('cf-connecting-ip') || req.ip);
const rateLimit = ({ callerLimit, ...options }) => {
    const perVisitor = limitBy({ keyGenerator: visitor, passOnStoreError: true, ...options });
    const perCaller = limitBy({ ...options, keyGenerator: caller, limit: callerLimit || options.limit * 10, store: undefined });
    return (req, res, next) => perCaller(req, res, err => (err ? next(err) : perVisitor(req, res, next)));
};

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many requests - please slow down and try again shortly.'),
    store: makeStore('rl:api:'),
});

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    callerLimit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many attempts - please wait a few minutes and try again.'),
    store: makeStore('rl:auth:'),
});

// Endpoints that send an email to an arbitrary address (contact form,
// newsletter, verification resend). Separate counter so they can't be used
// to burn through the login budget, or to spam inboxes.
const emailLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many requests - please try again later.'),
    store: makeStore('rl:email:'),
});

// Authenticated account changes (password, 2FA) and the demo login.
const accountLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many attempts - please wait a few minutes and try again.'),
    store: makeStore('rl:account:'),
});

// Sending a sign-in code (email or SMS). SMS costs money per message, so this
// is tighter than authLimiter; the controller also enforces a 30s cooldown
// per email/number.
const otpSendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many codes requested - please wait a few minutes and try again.'),
    store: makeStore('rl:otp:'),
});

// Public invoice verification: anyone can call it, so keep it tight per IP to
// make brute-forcing verification codes pointless.
const invoiceVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many verification attempts. Please try again in a few minutes.'),
    store: makeStore('rl:invoice-verify:'),
});

// AI calls cost money per request, so they get their own budget per signed-in
// user (must run after isAuthUser). Also caps a stolen admin session's spend.
const aiLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: Number(process.env.AI_REQUESTS_PER_HOUR) || 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: req => `user:${req.user?._id}`,
    handler: json429('AI drafting limit reached for this hour. Please try again later.'),
    store: makeStore('rl:ai:'),
});

// Public order lookup (order number + email). Tight per IP so order
// numbers and emails can't be guessed in bulk.
const trackLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many lookups. Please try again in a few minutes.'),
    store: makeStore('rl:track:'),
});

// Starting a guest checkout holds stock for HOLD_MINUTES without an account,
// so cap how many one IP can start (it would otherwise lock up stock).
const guestCheckoutLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: json429('Too many checkout attempts. Please wait a few minutes and try again.'),
    store: makeStore('rl:guest-checkout:'),
});

// Web Vitals beacons: one per page view, so generous, but capped per IP so
// nobody can fill the collection.
const vitalsLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 150,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(204).end(),
    store: makeStore('rl:vitals:'),
});

module.exports = {
    vitalsLimiter,
    guestCheckoutLimiter,
    aiLimiter,
    apiLimiter,
    authLimiter,
    emailLimiter,
    accountLimiter,
    otpSendLimiter,
    invoiceVerifyLimiter,
    trackLimiter,
};