import { fingerprint } from '../app/checkpoint.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { deepSessions } from '../app/deep-session.js';
import { activeRules, createProfile } from '../domain/profiles.js';
import { RequestError } from '../domain/request-error.js';

function fixture(intercept = () => {}, store) {
    const sessions = deepSessions(store);
    const card = {
        description: 'A traveler arrives.',
        character_book: {
            entries: Array.from({ length: 499 }, (_, id) => ({
                id,
                keys: ['place' + id],
                content: 'Place ' + id + '.',
            })),
        },
    };
    const book = { entries: { 900: { uid: 900, key: ['outside'], content: 'Outside.' } } };
    const calls = [];
    const options = {
        selection: { avatar: 'card.png', embedded: true, books: ['external'] },
        rules: [activeRules(createProfile('test', 1))[0]],
        policy: {},
        strictness: 'standard',
        reader: { card: () => structuredClone(card), book: () => structuredClone(book) },
        signal: new AbortController().signal,
        route: {
            identity: 'test',
            model: 'mock',
            reportLanguage: 'zh',
            client: async (body, signal, stage) => {
                const { targets, materials, rules } = JSON.parse(body.messages[1].content);
                const ids = targets ?? [];
                const response =
                    stage === 'insights'
                        ? { overview: 'intro', overviewRefs: ['N1'], sections: {}, impacts: [] }
                        : {
                              rows: ids.map((id) => [
                                  id,
                                  'read',
                                  materials.find((m) => m.id === id).fields[0][1][0][0],
                                  [],
                              ]),
                              hits: [],
                              clear: rules.map((r) => r.id),
                          };
                if (!targets && materials) response.checked = materials.map((m) => m.id);
                calls.push({ stage, ids });
                await intercept(response, stage, calls.length, options);
                return {
                    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(response) } }],
                    usage: { prompt_tokens: 42, completion_tokens: 8 },
                };
            },
        },
    };
    async function run(resume = false) {
        await sessions.ready;
        const job = await sessions.prepare(options, resume);
        return sessions.run(job, options);
    }
    return { sessions, options, card, book, calls, run };
}
test('501 targets: pause after a fill, resume only the remaining seven', async () => {
    let pause = false;
    const { sessions, run, calls, options } = fixture((r, stage, n) => {
        if (stage === 'overview') r.rows.splice(-13);
        if (n === 2) pause = true;
    });
    options.paused = () => pause;
    assert.equal(await run(), null);
    assert.equal(sessions.info().verified, 494);
    pause = false;
    const r = await run(true);
    assert.equal(r.complete, true);
    assert.equal(r.reused, 494);
    assert.equal(r.previousCalls, 2);
    assert.deepEqual(
        calls.map((c) => c.ids.length),
        [501, 6, 6, 1],
    );
    assert.equal(new Set(calls.slice(1).flatMap((c) => c.ids)).size, 13);
    assert.equal(sessions.info(), null);
});

test('recovery after a stopped fill keeps the other 500 rows', async () => {
    const { run, calls } = fixture((r, stage, n) => {
        if (stage === 'overview') r.rows.pop();
        if (n === 2) throw RequestError.http(503, '30');
    });
    const failed = await run();
    assert.equal(failed.complete, false);
    assert.equal(failed.reviewed, 500);
    const r = await run(true);
    assert.equal(r.complete, true);
    assert.equal(r.usage.calls, 1);
    assert.deepEqual(
        calls.map((c) => c.ids.length),
        [501, 1, 1],
    );
    assert.deepEqual(calls[1].ids, calls[2].ids);
});

test('panel close aborts an unacknowledged request but retains the verified batch', async () => {
    const stop = new AbortController();
    const { options, run, calls, sessions } = fixture((r, stage, n) => {
        if (stage === 'overview') r.rows.splice(-7);
        if (n === 3) stop.abort();
    });
    options.signal = stop.signal;
    await assert.rejects(run(), { name: 'AbortError' });
    assert.equal(sessions.info().verified, 500);
    options.signal = new AbortController().signal;
    assert.equal((await run(true)).complete, true);
    assert.deepEqual(
        calls.map((c) => c.ids.length),
        [501, 6, 1, 1],
    );
});

test('review queue keeps completed reviews when resuming another batch', async () => {
    let pause = false;
    const { run, options, calls, sessions } = fixture((r, stage, n, opts) => {
        if (stage === 'overview')
            for (const row of r.rows.slice(0, 8)) row[3].push([opts.rules[0].id, 'pending', '', 'other']);
        if (n === 2) pause = true;
    });
    options.paused = () => pause;
    assert.equal(await run(), null);
    assert.equal(sessions.info().reviewed, 6);
    pause = false;
    const r = await run(true);
    assert.equal(r.complete, true);
    assert.equal(r.findings.length, 8);
    assert.deepEqual(
        calls.map((c) => c.ids.length),
        [501, 6, 2],
    );
    assert.equal(new Set(calls.slice(1).flatMap((c) => c.ids)).size, 8);
});
test('paused before synthesis reuses notes and a repaired global receipt', async () => {
    let pause = false;
    const { run, calls, options } = fixture((r, stage) => {
        if (stage === 'overview') {
            r.notes = [{ text: 'note', refs: [1] }];
            r.clear = [];
        }
        if (stage === 'fill') pause = true;
    });
    options.paused = () => pause;
    assert.equal(await run(), null);
    pause = false;
    const r = await run(true);
    assert.equal(r.insights.overview, 'intro');
    assert.deepEqual(
        calls.map((c) => c.stage),
        ['overview', 'fill', 'insights'],
    );
});
async function paused() {
    const f = fixture((r, stage) => {
        if (stage === 'overview') r.rows.pop();
    });
    f.options.paused = () => f.calls.length > 0;
    assert.equal(await f.run(), null);
    f.options.paused = () => false;
    return f;
}
for (const [name, change] of Object.entries({
    card: (f) => (f.card.description += '!'),
    embedded: (f) => (f.card.character_book.entries[341].content += '!'),
    external: (f) => (f.book.entries[900].disable = true),
    ruby: (f) => (f.card.extensions = { RubyAnalyzer: { activePresetId: 'other' } }),
    selection: (f) => (f.options.selection.books = []),
    rules: (f) => (f.options.rules[0] = { ...f.options.rules[0], severity: 'info', label: 'new' }),
    exceptions: (f) => (f.options.policy = { playerHistory: true }),
    language: (f) => (f.options.route.reportLanguage = 'en'),
    model: (f) => (f.options.route.model = 'other'),
    connection: (f) => (f.options.route.identity = 'other'),
    unreadable: (f) =>
        (f.options.reader.book = () => {
            throw Error('secret');
        }),
})) {
    test('no model call after change to ' + name, async () => {
        const f = await paused();
        change(f);
        await assert.rejects(f.run(true), /变化|无法核对/);
        assert.equal(f.calls.length, 1);
        assert.equal(f.sessions.info().verified, 500);
    });
}
test('discard, concurrent resumes and late reuse are guarded', async () => {
    const f = await paused();
    const job = await f.sessions.prepare(f.options, true);
    const resume = f.sessions.run(job, f.options);
    await assert.rejects(f.sessions.run(job, f.options), /正在运行/);
    assert.ok((await resume).complete);
    await assert.rejects(f.sessions.run(job, f.options));
    assert.equal(f.calls.length, 2);
    const other = await paused();
    other.sessions.discard();
    assert.equal(other.sessions.info(), null);
    await assert.rejects(other.run(true));
    assert.equal(other.calls.length, 1);
});

test('three approvals restore a large gap without repeating any verified row', async () => {
    const f = fixture((r, stage) => {
        if (stage === 'overview') r.rows.splice(-400);
    });
    const totals = [];
    for (let i = 0; i < 4; i++) {
        const result = await f.run(i > 0);
        totals.push(result.reviewed);
        if (result.complete) break;
        assert.ok(f.sessions.info());
    }
    assert.deepEqual(totals, [293, 491, 501]);
    const fills = f.calls.filter((c) => c.stage === 'fill').flatMap((c) => c.ids);
    assert.equal(fills.length, 400);
    assert.equal(new Set(fills).size, 400);
    assert.equal(f.calls.filter((c) => c.stage === 'overview').length, 1);
});

test('the global receipt alone can be repaired without asking for verified rows', async () => {
    const f = fixture((r, stage) => {
        if (stage === 'overview') delete r.hits;
    });
    const initial = await f.run();
    assert.equal(initial.complete, false);
    assert.equal(initial.reviewed, 501);
    const resumed = await f.run(true);
    assert.equal(resumed.complete, true);
    assert.equal(resumed.reused, 501);
    assert.deepEqual(
        f.calls.map((c) => c.ids.length),
        [501, 0],
    );
});

test('pause during backoff preserves the initial result and sends no retry until authorized', async () => {
    let pause = false;
    const f = fixture((r, stage, n) => {
        if (stage === 'overview') r.rows.pop();
        if (n === 2) throw RequestError.http(503);
    });
    f.options.progress = (stage) => {
        if (stage === 'retry') pause = true;
    };
    f.options.paused = () => pause;
    assert.equal(await f.run(), null);
    assert.equal(f.calls.length, 2);
    pause = false;
    assert.equal((await f.run(true)).complete, true);
    assert.deepEqual(
        f.calls.map((c) => c.ids.length),
        [501, 1, 1],
    );
});

test('an interrupted first request creates no fictitious progress', async () => {
    const stop = new AbortController();
    const f = fixture(() => stop.abort());
    f.options.signal = stop.signal;
    await assert.rejects(f.run(), { name: 'AbortError' });
    assert.equal(f.sessions.info(), null);
});

test('changes after preparation but before confirmation block a fresh run without destroying an older checkpoint', async () => {
    const f = await paused();
    const next = await f.sessions.prepare(f.options);
    f.book.entries[900].content = 'Changed';
    await assert.rejects(f.sessions.run(next, f.options), /变化/);
    assert.equal(f.calls.length, 1);
    assert.equal(f.sessions.info().verified, 500);
    f.book.entries[900].content = 'Outside.';
    assert.ok((await f.run(true)).complete);
});
test('timeout on the last fill resumes only that target', async () => {
    const keepAlive = setInterval(() => {}, 500);
    try {
        const f = fixture((r, stage, n) => {
            if (stage === 'overview') r.rows.pop();
            if (n === 2) return new Promise(() => {});
        });
        f.options.timeout = 15;
        const incomplete = await f.run();
        assert.match(incomplete.errors.join(), /超时/);
        assert.equal(incomplete.complete, false);
        assert.equal(f.sessions.info().verified, 500);
        assert.ok((await f.run(true)).complete);
        assert.deepEqual(
            f.calls.map((c) => c.ids.length),
            [501, 1, 1],
        );
    } finally {
        clearInterval(keepAlive);
    }
});

function interruptedReview(missing = false) {
    return fixture((r, stage, n, opts) => {
        if (stage === 'overview') {
            r.notes = [{ text: 'note', refs: [1] }];
            for (const row of r.rows.slice(0, 8)) row[3].push([opts.rules[0].id, 'pending', '', 'other']);
            if (missing) r.clear = [];
        }
        if (n === 3) throw RequestError.http(503, '30');
    });
}
test('review and synthesis are separately approved and skip verified IDs', async () => {
    const f = interruptedReview();
    assert.equal((await f.run()).complete, false);
    assert.equal(f.sessions.info().pendingReviews, 2);
    f.options.only = 'review';
    const r = await f.run(true);
    assert.equal(r.complete, true);
    assert.equal(r.findings.length, 8);
    assert.equal(r.usage.calls, 1);
    assert.deepEqual(f.calls[3], f.calls[2]);
    assert.ok(f.sessions.info().guidePending);
    await assert.rejects(f.run(true));
    f.options.only = 'insights';
    const guide = await f.run(true);
    assert.equal(guide.insights.overview, 'intro');
    assert.deepEqual(guide.findings, r.findings);
    assert.equal(guide.usage.calls, 1);
    assert.deepEqual(
        f.calls.map((c) => c.ids.length),
        [501, 6, 2, 2, 0],
    );
    assert.equal(f.sessions.info(), null);
});
test('review alone never repairs a missing label or declares a clean result', async () => {
    const f = interruptedReview(true);
    await f.run();
    f.options.only = 'review';
    assert.equal((await f.run(true)).complete, false);
    assert.equal(f.calls.length, 4);
    assert.equal(f.sessions.info().pendingReviews, 0);
    delete f.options.only;
    assert.equal((await f.run(true)).complete, true);
    assert.deepEqual(
        f.calls.slice(4).map((c) => c.stage),
        ['fill', 'insights'],
    );
});
test('review retains partial receipts and skips automatic retries', async () => {
    const f = interruptedReview();
    await f.run();
    const client = f.options.route.client;
    f.options.only = 'review';
    f.options.route.client = async (...args) => {
        const reply = await client(...args);
        if (f.calls.length === 4) throw RequestError.http(429, '1');
        if (f.calls.length === 5) {
            const m = reply.choices[0].message;
            const data = JSON.parse(m.content);
            data.rows[1][2] = 9999999;
            m.content = JSON.stringify(data);
        }
        return reply;
    };
    for (const left of [2, 1]) {
        assert.equal((await f.run(true)).complete, false);
        assert.equal(f.sessions.info().pendingReviews, left);
    }
    assert.equal((await f.run(true)).complete, true);
    assert.deepEqual(f.calls[5].ids, f.calls[2].ids.slice(1));
});
test('guide survives invalid receipts, route and source changes without replaying the audit', async () => {
    const f = fixture((r, stage) => {
        if (stage === 'overview') r.notes = [{ text: 'note', refs: [1] }];
    });
    const client = f.options.route.client;
    const errors = [
        (c) => (c.finish_reason = 'length'),
        (c) => (c.message.content = '{'),
        (c) => (c.message.refusal = 'no'),
        (c) => (c.message.content = '{}'),
        (c) => {
            throw RequestError.http(503, '1');
        },
    ];
    f.options.route.client = async (...args) => {
        const reply = await client(...args);
        if (args[2] === 'insights') errors.shift()?.(reply.choices[0]);
        return reply;
    };
    const first = await f.run();
    assert.equal(first.usage.calls, 2);
    f.options.only = 'insights';
    f.book.entries[900].content = 'changed';
    await assert.rejects(f.run(true));
    f.book.entries[900].content = 'Outside.';
    f.options.route.model = 'changed';
    await assert.rejects(f.run(true));
    f.options.route.model = 'mock';
    assert.equal(f.calls.length, 2);
    for (let i = 0; i < 4; i++) {
        const r = await f.run(true);
        assert.ok(r.complete && r.insights.notice && f.sessions.info().guidePending);
        assert.equal(r.usage.calls, 1);
    }
    assert.equal((await f.run(true)).insights.overview, 'intro');
    assert.equal(f.sessions.info(), null);
    assert.deepEqual(
        f.calls.map((c) => c.stage),
        ['overview', ...Array(6).fill('insights')],
    );
});

test('closing during guide generation preserves the audit and prevents concurrent replay', async () => {
    const close = new AbortController();
    const f = fixture(async (r, stage, n, opts) => {
        if (stage === 'overview') r.notes = [{ text: 'note', refs: [1] }];
        if (n === 2) {
            const job = await f.sessions.prepare(opts, true);
            await assert.rejects(f.sessions.run(job, { ...opts, only: 'insights' }), /正在运行/);
            close.abort();
        }
    });
    f.options.signal = close.signal;
    await assert.rejects(f.run(), { name: 'AbortError' });
    assert.ok(f.sessions.info().guidePending);
    f.options.signal = new AbortController().signal;
    f.options.only = 'insights';
    assert.equal((await f.run(true)).insights.overview, 'intro');
    assert.deepEqual(
        f.calls.map((c) => c.stage),
        ['overview', 'insights', 'insights'],
    );
    await assert.rejects(f.run(true));
    assert.equal(f.calls.length, 3);
});

function disk() {
    return {
        record: null,
        read() {
            return structuredClone(this.record);
        },
        write(data) {
            this.record = structuredClone(data);
        },
    };
}
test('fresh sessions rebind citations, resume seven rows and delete completed data', async () => {
    const store = disk();
    const f = fixture((r, stage) => {
        if (stage === 'overview') r.rows.splice(-7);
    }, store);
    f.options.route.identity = 'secret-placeholder';
    f.options.paused = () => f.calls.length === 1;
    await f.run();
    assert.ok(store.record);
    assert.doesNotMatch(store.record.payload, /secret-placeholder|A traveler arrives|Place 490/);
    const g = fixture(undefined, store);
    g.options.route.identity = f.options.route.identity;
    await g.sessions.ready;
    assert.equal(g.sessions.info().verified, 494);
    g.book.entries[900].content = 'changed';
    await assert.rejects(g.run(true), /变化/);
    g.book.entries[900].content = 'Outside.';
    g.options.route.model = 'different';
    await assert.rejects(g.run(true), /变化/);
    assert.equal(g.calls.length, 0);
    g.options.route.model = 'mock';
    assert.equal((await g.run(true)).complete, true);
    assert.deepEqual(
        g.calls.map((c) => c.ids.length),
        [6, 1],
    );
    assert.equal(store.record, null);
});
test('restart twice: resume review, then guide only, preserving source identity', async () => {
    const store = disk();
    const f = fixture((r, stage, n, opts) => {
        if (stage === 'overview') {
            r.notes = [{ text: 'note', refs: [1] }];
            for (const row of r.rows.slice(0, 8)) row[3].push([opts.rules[0].id, 'pending', '', 'other']);
        }
        if (n === 3) throw RequestError.http(503, '30');
    }, store);
    await f.run();
    const g = fixture(undefined, store);
    g.options.only = 'review';
    assert.equal((await g.run(true)).findings.length, 8);
    assert.deepEqual(g.calls, [f.calls[2]]);
    const h = fixture(undefined, store);
    h.options.only = 'insights';
    const r = await h.run(true);
    assert.equal(r.insights.overview, 'intro');
    assert.equal(r.findings.length, 8);
    assert.deepEqual(
        h.calls.map((c) => c.stage),
        ['insights'],
    );
    assert.equal(store.record, null);
});
test('unavailable storage preserves live resume and discard', async () => {
    const f = fixture(
        (r, stage) => {
            if (stage === 'overview') r.rows.pop();
        },
        {
            read() {
                throw Error('blocked');
            },
            write() {
                throw Error('quota');
            },
        },
    );
    f.options.paused = () => f.calls.length === 1;
    await f.run();
    assert.equal(f.sessions.storageFailed(), true);
    assert.equal(f.sessions.info().verified, 500);
    delete f.options.paused;
    assert.ok((await f.run(true)).complete);
    assert.deepEqual(
        f.calls.map((c) => c.ids.length),
        [501, 1],
    );
});
test('corrupt records and explicit discard cannot restore a checkpoint', async () => {
    const store = disk();
    const f = fixture((r, stage) => {
        if (stage === 'overview') r.rows.pop();
    }, store);
    f.options.paused = () => f.calls.length === 1;
    await f.run();
    const good = store.read();
    store.record.payload += 'x';
    const g = deepSessions(store);
    await g.ready;
    assert.equal(g.info(), null);
    assert.equal(store.record, null);
    store.write(good);
    const h = deepSessions(store);
    await h.ready;
    assert.ok(h.info());
    await h.discard();
    assert.equal(store.record, null);
});

test('expired and incompatible snapshots are evicted without a request', async () => {
    for (const invalid of [{ schema: -1 }, { expires: 0 }]) {
        const store = disk();
        const payload = JSON.stringify({
            schema: 1,
            expires: Date.now() + 60000,
            info: { selection: { avatar: 'card.png', books: [] } },
            ...invalid,
        });
        store.write({ payload, checksum: await fingerprint(payload) });
        const f = fixture(undefined, store);
        await f.sessions.ready;
        assert.equal(store.record, null);
        await assert.rejects(f.run(true));
        assert.equal(f.calls.length, 0);
    }
});
test('cancel while a commit is in flight cannot resurrect a checkpoint', async () => {
    const store = disk();
    const started = Promise.withResolvers(),
        release = Promise.withResolvers();
    const write = store.write.bind(store);
    store.write = async (data) => {
        if (data) {
            started.resolve();
            await release.promise;
        }
        write(data);
    };
    const f = fixture((r, stage) => {
        if (stage === 'overview') r.rows.pop();
    }, store);
    const controller = new AbortController();
    f.options.signal = controller.signal;
    const running = f.run();
    await started.promise;
    controller.abort();
    const cleared = f.sessions.discard();
    release.resolve();
    await assert.rejects(running, { name: 'AbortError' });
    await cleared;
    assert.equal(f.calls.length, 1);
    assert.equal(store.record, null);
});
