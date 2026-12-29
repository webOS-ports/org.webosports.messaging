/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/pagedFind.js - a find's records past db8's first 500, and with them the channels
 * of every thread of the Chats list.
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var bootstrap = require('./bootstrap');

var pf = bootstrap.load('util/pagedFind.js');
var ct = bootstrap.load('util/chatsThreads.js');

function ids(from, count) {
    var out = [];
    for (var i = from; i < from + count; i++) {
        out.push({ _id: 'c' + i });
    }
    return out;
}

describe('pagedFind.nextQuery', function () {
    var query = { from: 'com.palm.imchannel:1', select: ['_id'] };

    it('asks for the page a reply names, in a copy of the query', function () {
        var next = pf.nextQuery(query, { results: [], next: 'key2' });
        assert.deepEqual(next, { from: 'com.palm.imchannel:1', select: ['_id'], page: 'key2' });
        assert.equal(query.page, undefined, 'the first query is not changed');
        assert.deepEqual(pf.nextQuery(next, { next: 'key3' }).page, 'key3');
    });

    it('is null at the last page, and for a reply that names none', function () {
        assert.equal(pf.nextQuery(query, { results: [] }), null);
        assert.equal(pf.nextQuery(query, { next: '' }), null);
        assert.equal(pf.nextQuery(query, { next: 7 }), null);
        assert.equal(pf.nextQuery(query, null), null);
    });
});

describe('pagedFind.pager', function () {
    it('gives the records of every page, in order, and the query of each next page', function () {
        var pages = pf.pager({ from: 'k', where: [{ prop: 'a', op: '=', val: 1 }] });
        assert.deepEqual(pages.results(), []);
        assert.deepEqual(pages.add({ results: ids(0, 500), next: 'p2' }),
            { from: 'k', where: [{ prop: 'a', op: '=', val: 1 }], page: 'p2' });
        assert.equal(pages.add({ results: ids(500, 500), next: 'p3' }).page, 'p3');
        assert.equal(pages.add({ results: ids(1000, 178) }), null);
        assert.equal(pages.results().length, 1178);
        assert.equal(pages.results()[0]._id, 'c0');
        assert.equal(pages.results()[1177]._id, 'c1177');
        assert.equal(pages.pages(), 3);
    });

    it('takes a page without records, and a reply without any', function () {
        var pages = pf.pager({ from: 'k' });
        assert.equal(pages.add({ results: [], next: 'p2' }).page, 'p2');
        assert.equal(pages.add({ next: 'p3' }).page, 'p3');
        assert.equal(pages.add(null), null);
        assert.deepEqual(pages.results(), []);
    });

    it('stops at maxPages though the db names another page', function () {
        var pages = pf.pager({ from: 'k' }, 2);
        assert.equal(pages.add({ results: ids(0, 1), next: 'p2' }).page, 'p2');
        assert.equal(pages.add({ results: ids(1, 1), next: 'p3' }), null);
        assert.equal(pages.results().length, 2);
        var byDefault = pf.pager({ from: 'k' });
        for (var i = 0; i < 39; i++) {
            assert.ok(byDefault.add({ results: [], next: 'n' }), 'page ' + i);
        }
        assert.equal(byDefault.add({ results: [], next: 'n' }), null);
    });
});

describe('pagedFind: a Teams group chat whose channel is past the first 500', function () {
    var servers = [{ _id: 's-teams', name: 'Teams', serviceName: 'type_teams' }];
    function meetings(from, count) {
        var out = [];
        for (var i = from; i < from + count; i++) {
            out.push({ _id: 'm' + i, serverId: 's-teams', remoteId: '19:meeting_' + i + '@thread.v2', name: 'Meeting ' + i });
        }
        return out;
    }
    var group = { _id: 'c-group', serverId: 's-teams', remoteId: '19:eeef@thread.v2', name: 'The group' };
    var thread = { _id: 't-group', channelId: 'c-group', displayName: 'The group' };

    function chats(channels) {
        return ct.chatsThreads([thread], ct.deliveredChannels(channels, servers), ct.chatChannels(channels, servers));
    }

    it('is left out with the first page alone, and among the chats with every page', function () {
        var first = { results: meetings(0, 500), next: 'p2' };
        var last = { results: meetings(500, 200).concat([group]) };
        assert.deepEqual(chats(first.results), [], 'what the list did: the first 500 channels only');

        var pages = pf.pager({ from: 'com.palm.imchannel:1' });
        assert.ok(pages.add(first));
        assert.equal(pages.add(last), null);
        var out = chats(pages.results());
        assert.equal(out.length, 1);
        assert.equal(out[0]._id, 't-group');
        assert.equal(out[0].channelLabel, 'The group');
    });
});
