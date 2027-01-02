/*
 * Copyright (c) 2027 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/cancelRequests.js - a watched find is really cancelled before it is asked again.
 *
 * LunaService keeps subscribed requests on a list of their own, and cancelRequests only walked
 * the other one. Nothing of a watched find was ever cancelled: on a phone with 1548 channels
 * (four pages of 500, each page with its watch) db8 counted 124 watches of this app on one index
 * where the app has 4, and 44 on the messages of a chat where it has 1.
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var bootstrap = require('./bootstrap');

// Look like a device, so the services talk to the bus stand-ins rather than the mock db.
global.window.PalmSystem = {};

var cancelRequests = bootstrap.load('util/cancelRequests.js');
var LunaStub = require('./stubs/enyo-webos-lunaservice.js');
var ServerServices = bootstrap.load('data/ServerService.js');
var ConversationService = bootstrap.load('data/ConversationService.js');
var AccountService = bootstrap.load('data/AccountService.js');

/** The watched finds a service still holds: what db8 counts for this app. */
function live(service) {
    return service.activeRequests.length + service.activeSubscriptionRequests.length;
}

describe('cancelRequests', function () {
    it('cancels the subscribed requests, which is what a watched find is', function () {
        var service = LunaStub.instance({ name: 'find', subscribe: true });
        var first = service.send({ watch: true });
        var second = service.send({ watch: true });
        assert.equal(service.activeSubscriptionRequests.length, 2);

        cancelRequests(service);
        assert.equal(service.activeSubscriptionRequests.length, 0);
        assert.ok(first.cancelled && second.cancelled);
    });

    it('cancels the one-shot requests', function () {
        var service = LunaStub.instance({ name: 'get' });
        var request = service.send({});
        cancelRequests(service);
        assert.equal(service.activeRequests.length, 0);
        assert.ok(request.cancelled);
    });

    it('is safe on no service, on one that never sent, and on one already destroyed', function () {
        cancelRequests(undefined);
        cancelRequests(LunaStub.instance({ name: 'idle', subscribe: true }));
        // LunaService.destroy() deletes both lists.
        cancelRequests({ cancel: function () { throw new Error('nothing to cancel'); } });
    });

    it('goes on to the next request when cancelling one throws', function () {
        var service = LunaStub.instance({ name: 'find', subscribe: true });
        var first = service.send({});
        var second = service.send({});
        var cancel = service.cancel;
        service.cancel = function (request) {
            if (request === first) { throw new Error('already complete'); }
            cancel.call(this, request);
        };
        cancelRequests(service);
        assert.ok(second.cancelled);
    });

    // The stand-in above is only worth something while the library keeps its lists this way.
    it('matches where the real LunaService keeps a subscribed request', function () {
        var source = fs.readFileSync(
            path.join(bootstrap.APP, 'lib', 'enyo-webos', 'src', 'LunaService.js'), 'utf8');
        assert.match(source,
            /if\s*\(this\.subscribe && !this\.mock\)\s*\{\s*this\.activeSubscriptionRequests\.push\(request\);\s*\}\s*else\s*\{\s*this\.activeRequests\.push\(request\);/);
        assert.match(source, /i = this\.activeSubscriptionRequests\.indexOf\(request\);/);
    });
});

describe('a watched find that is asked again', function () {
    function page(next) {
        var response = { returnValue: true, results: [{ _id: 'c' + next }] };
        if (next) { response.next = next; }
        return response;
    }

    /** One full read of a four-page kind, as the phone's 1548 channels are. */
    function readAllPages(channels) {
        channels.call({ query: {}, all: true });
        channels.gotResults(null, page('p2'));
        channels.gotResults(null, page('p3'));
        channels.gotResults(null, page('p4'));
        channels.gotResults(null, page(null));
    }

    it('holds one watch per page, however often a watch fires', function () {
        var channels = new ServerServices.ChannelService();
        channels.doResults = function () {};
        // The views answer a fired watch by asking again (ChannelList.channelsWatch).
        channels.doWatch = function () { readAllPages(channels); };

        readAllPages(channels);
        assert.equal(live(channels.$.find), 4, 'a watch for each of the four pages');

        for (var i = 0; i < 30; i++) {
            channels.gotResults(null, { returnValue: true, fired: true });
            assert.equal(live(channels.$.find), 4, 'after fire ' + (i + 1));
        }
        assert.equal(channels.$.find.sent.length, 4 * 31);
        assert.equal(channels.$.find.cancelled.length, 4 * 30);
    });

    it('holds nothing once it is cancelled', function () {
        var channels = new ServerServices.ChannelService();
        channels.doResults = function () {};
        readAllPages(channels);
        channels.cancel();
        assert.equal(live(channels.$.find), 0);
    });

    it('watches the messages of the open chat only', function () {
        var conversation = new ConversationService();
        for (var i = 0; i < 44; i++) {
            conversation.call({ query: { where: [{ prop: 'conversations', op: '=', val: 't' + i }] } });
        }
        assert.equal(live(conversation.$.messages), 1);
        conversation.cancel();
        assert.equal(live(conversation.$.messages), 0);
    });

    it('keeps one login-state watch and one account request over many fires', function () {
        var accounts = new AccountService();
        accounts.getAccounts();
        for (var i = 0; i < 20; i++) {
            accounts.gotLoginStates(null, { fired: true });
            accounts.gotLoginStates(null, { returnValue: true, results: [{ accountId: 'a' + i }] });
        }
        assert.equal(live(accounts.$.loginWatch), 1);
        assert.equal(live(accounts.$.listAccounts), 1);
    });
});
