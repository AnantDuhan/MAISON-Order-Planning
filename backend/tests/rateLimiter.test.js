const { test } = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const express = require('express');

// The limiters are built when the module loads, with or without Redis.
const load = redisUrl => {
    process.env.REDIS_UPSTASH_URL = redisUrl;
    delete require.cache[require.resolve('../middleware/rateLimiter')];
    return require('../middleware/rateLimiter');
};

// Calls the limited route once per set of headers; resolves to the statuses.
const hit = async (limiter, requests, path = '/') => {
    const app = express().set('trust proxy', 1).use(limiter, (req, res) => res.sendStatus(200));
    const server = app.listen(0);
    const statuses = [];
    for (const headers of requests) statuses.push((await fetch(`http://localhost:${server.address().port}${path}`, { headers })).status);
    server.close();
    return statuses;
};
const NETLIFY = { 'cf-connecting-ip': '63.176.8.218' };
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

test('shoppers behind the same proxy each have their own allowance', async () => {
    const asha = { ...NETLIFY, 'x-nf-client-connection-ip': '49.36.1.10' };
    const vikram = { ...NETLIFY, 'x-nf-client-connection-ip': '103.21.5.77' };
    const statuses = await hit(load('').authLimiter, [...times(11, () => asha), vikram]);
    assert.deepEqual(statuses.slice(9), [200, 429, 200]);
});

test('inventing a new visitor for every request still hits the cap on the real caller', async () => {
    const statuses = await hit(load('').authLimiter, times(31, i => ({ 'cf-connecting-ip': '185.9.9.9', 'x-nf-client-connection-ip': `1.2.3.${i}` })));
    assert.deepEqual(statuses.slice(29), [200, 429]);
});

test('the API keeps answering when the limiter\'s Redis is down', async () => {
    assert.deepEqual(await hit(load('redis://127.0.0.1:1').apiLimiter, [NETLIFY]), [200]);
});

test('an address that mentions /health is counted like any other', async () => {
    const statuses = await hit(load('').apiLimiter, times(301, () => NETLIFY), '/?/health');
    assert.deepEqual(statuses.slice(299), [200, 429]);
});

test('a server that takes seconds to start still gets its limits into Redis', async t => {
    const errors = t.mock.method(console, 'error', () => {});
    // Answers like Redis: a script's id when one is loaded, a count of 1 when one is run.
    const redis = net.createServer(socket => socket.on('data', data => {
        for (const command of String(data).split(/^(?=\*\d)/m)) {
            socket.write(command.includes('EVALSHA') ? '*2\r\n:1\r\n:900000\r\n' : `$40\r\n${'a'.repeat(40)}\r\n`);
        }
    }));
    await new Promise(listening => redis.listen(0, listening));
    const { apiLimiter } = load(`redis://127.0.0.1:${redis.address().port}`);
    for (const started = Date.now(); Date.now() - started < 2500;); // the rest of the app loading
    assert.deepEqual(await hit(apiLimiter, [NETLIFY]), [200]);
    assert.deepEqual(errors.mock.calls.filter(call => String(call.arguments).includes('express-rate-limit')), []);
    redis.close();
});
