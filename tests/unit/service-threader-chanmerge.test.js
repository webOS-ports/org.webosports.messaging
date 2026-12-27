/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * service/lib/threader.js flush(): the imchannel lastMessageTimestamp ("Rooms ordering") update
 * carries ONLY channels loaded this run, so a stale/foreign channel id can never enter the merge.
 *
 * The bug: flush() merges the per-imchannel lastMessageTimestamp updates in with the chatthread
 * updates. db8 resolves each merged object's kind from its _id; if a chatthread still carried a
 * channelId for an imchannel that no longer exists (deleted or re-enumerated with a new _id after a
 * roster re-sync), db8 could not resolve that id's kind and rejected the WHOLE batch with -3969
 * "db: kind not specified". That lost every thread update in the run and left threading stalled
 * (new 1:1 chats and announcement channels never appeared).
 *
 * The fix: a `chanBase.has(cid)` filter - carry the time only for a channel we actually loaded this
 * run, so a stale id just forgoes its cosmetic ordering instead of poisoning the batch. The update
 * stays folded in with the thread writes (no extra db8 round-trip); the filter is what keeps the
 * batch resolvable.
 *
 * This drives threader.js createRun() directly (the smallest unit that exercises the split) over
 * the in-memory db8, with db.merge wrapped to (a) record every batch and (b) reject -3969 whenever
 * a batch contains an _id whose kind db8 cannot resolve (no live record), as db8 does.
 */

"use strict";

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');

var { createFakeDb } = require('./service/fakedb');
var seed = require('./service/seed');
var { createRun } = require(path.resolve(__dirname, '..', '..', 'service', 'lib', 'threader.js'));

var quiet = { log: function () {}, error: function () {} };
var CHANNEL = "com.palm.imchannel:1";
var THREAD = "com.palm.chatthread:1";
// An imchannel id that no live record backs: the stale channelId a thread keeps after its
// imchannel was deleted / re-enumerated. db8 cannot resolve its kind.
var GHOST = CHANNEL + ":ghost-deleted";

// Wrap db.merge: record the _ids of every batch, and reject the whole batch with db8's -3969
// "kind not specified" if any object's _id has no live record (so db8 cannot resolve its kind),
// exactly as a stale/foreign imchannel id does on the device. Otherwise delegate to the real merge.
function recordMerges(db) {
    var batches = [];
    var realMerge = db.merge.bind(db);
    function liveKind(id) {
        var r = db.records.get(id);
        return r && !r._del ? r._kind : null;
    }
    db.merge = function (objects) {
        batches.push(objects.map(function (o) { return o._id; }));
        var orphan = objects.find(function (o) { return !liveKind(o._id); });
        if (orphan) {
            var e = new Error("db: kind not specified");
            e.errorCode = -3969;
            e.errorText = "db: kind not specified";
            return Promise.reject(e);
        }
        return realMerge(objects);
    };
    return { batches: batches, has: function (id) { return batches.some(function (b) { return b.indexOf(id) !== -1; }); } };
}

// Store the records the transports / a prior threading run would have left, then hand back a run.
async function setup() {
    var db = createFakeDb();
    var tempdb = createFakeDb({ name: "tmp" });

    // A real, current imchannel (loaded this run through its message) and its thread.
    var liveChan = { _kind: CHANNEL, serviceName: "type_discord", remoteId: "live-room",
        serverId: "srv-1", displayName: "general", lastMessageTimestamp: 1000 };
    // A thread from an earlier run still pointing at an imchannel that has since gone away: it
    // carries GHOST as channelId, but no imchannel record backs GHOST anymore.
    var staleThread = { _kind: THREAD, displayName: "oldroom", normalizedAddress: "stale-room",
        replyAddress: "stale-room", replyService: "type_discord", channelId: GHOST,
        unreadCount: 0, summary: "", timestamp: 0, flags: { visible: true, outgoing: false } };
    await seed.putAll(db, [liveChan, staleThread]);

    return { db: db, tempdb: tempdb, liveChan: liveChan, staleThread: staleThread };
}

function threadFor(db, id) { return db.all(THREAD).find(function (t) { return t._id === id; }); }

describe('flush() filters a stale channel id out of the imchannel ordering update', function () {
    it('still writes the threads when a thread carries a stale (deleted) channelId, and never fails on it', async function () {
        var env = await setup();
        var rec = recordMerges(env.db);
        var run = createRun({ db: env.db, tempdb: env.tempdb, log: quiet });

        // A message in the live channel (loads liveChan, advances its thread).
        var live = seed.imIn("alice", "hi general", { service: "type_discord", account: "me",
            channelName: "live-room", channelDisplayName: "general", serverName: "LuneOS", at: 5000 });
        // A message in the channel whose imchannel is gone: it threads onto staleThread (found by
        // its address), which keeps its stale GHOST channelId because no imchannel is loaded for it.
        var stale = seed.imIn("bob", "hi oldroom", { service: "type_discord", account: "me",
            channelName: "stale-room", serverName: "LuneOS", at: 7000 });

        await run.thread(live);
        var staleIds = await run.thread(stale);
        // Sanity: the stale message really landed on the pre-existing thread carrying GHOST.
        assert.deepEqual(staleIds, [env.staleThread._id]);
        assert.equal(run.threads.get(env.staleThread._id).channelId, GHOST, 'test precondition: the thread still carries the stale channelId');

        // (b) flush must resolve - the stale channelId must not make it throw/reject.
        var res;
        await assert.doesNotReject(async function () { res = await run.flush(); });
        assert.notEqual(res, undefined, 'flush returned its run summary');

        // (a) both thread updates landed in db8.
        var liveT = threadFor(env.db, run.threads.get(live.conversations[0])._id);
        var staleT = threadFor(env.db, env.staleThread._id);
        assert.equal(liveT.summary, "hi general", 'live channel thread was written');
        assert.equal(liveT.timestamp, 5000);
        assert.equal(staleT.summary, "hi oldroom", 'stale-channel thread was written despite the bad channelId');
        assert.equal(staleT.timestamp, 7000);
        assert.equal(staleT.unreadCount, 1);

        // (c) the loaded channel's lastMessageTimestamp is carried as the max (1000 -> 5000).
        var liveChan = env.db.all(CHANNEL).find(function (c) { return c._id === env.liveChan._id; });
        assert.equal(liveChan.lastMessageTimestamp, 5000, 'loaded channel got its lastMessageTimestamp');

        // The fix is the chanBase.has(cid) filter: a channel we did not load this run (GHOST) must
        // never enter the merge - folded in with the thread writes, its unresolvable kind would
        // reject the whole batch (-3969) and lose the thread updates above. A channel we DID load is
        // still carried, so Rooms ordering keeps working.
        assert.equal(rec.has(GHOST), false, 'the stale channelId must never be merged');
        assert.equal(rec.has(env.liveChan._id), true, 'the loaded channel id is carried');
    });
});
