/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/urlTarget.js - the im: and sms: URLs the app is opened with. Tapping a Teams
 * address in Contacts opened "im:herrie.1982?personId=...&type=teams", which found no account
 * because the accounts are known as type_teams. And the link to a Teams meeting, which the system
 * hands to the app for the meeting's chat.
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var bootstrap = require('./bootstrap');

var urlTarget = bootstrap.load('util/urlTarget.js');

describe('urlTarget.composeParams', function () {
    it('puts the type_ prefix back on the IM type Contacts sends', function () {
        assert.deepEqual(urlTarget.composeParams('im:herrie.1982?personId=OTtO2BQNLQw&type=teams'), {
            ims: [{ value: 'herrie.1982', type: 'type_teams' }],
            messageText: undefined
        });
    });

    it('leaves a type that already has the prefix, and a missing one, alone', function () {
        assert.equal(urlTarget.composeParams('im:a?type=type_aim').ims[0].type, 'type_aim');
        assert.equal(urlTarget.composeParams('im:fred@aim.com').ims[0].type, undefined);
    });

    it('decodes the address and the body', function () {
        // Contacts encodes the address with encodeURIComponent.
        assert.deepEqual(urlTarget.composeParams('im:user%40herrie.org?type=teams&body=Let%27s%20go'), {
            ims: [{ value: 'user@herrie.org', type: 'type_teams' }],
            messageText: "Let's go"
        });
    });

    it('takes the first of several sms numbers', function () {
        assert.deepEqual(urlTarget.composeParams('sms:1-501-555-1212,123?body=Hey%20babe'), {
            phoneNumbers: [{ value: '1-501-555-1212', type: 'sms' }],
            messageText: 'Hey babe'
        });
    });

    it('ignores other schemes and junk', function () {
        assert.equal(urlTarget.composeParams('mailto:a@b.c'), null);
        assert.equal(urlTarget.composeParams('no scheme here'), null);
        assert.equal(urlTarget.composeParams(undefined), null);
    });
});

describe('urlTarget.teamsMeetingChat', function () {
    // As Exchange writes it into an invitation's note.
    var LINK = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_MTIzNDkwNmQtNDc0My00ZTdj%40thread.v2/0' +
        '?context=%7b%22Tid%22%3a%22e6170c30%22%2c%22Oid%22%3a%22f39042fa%22%7d';

    it('names the chat the way the transport and its imchannel do', function () {
        assert.deepEqual(urlTarget.teamsMeetingChat(LINK),
            { serviceName: 'type_teams', channel: '19:meeting_MTIzNDkwNmQtNDc0My00ZTdj@thread.v2' });
        assert.deepEqual(urlTarget.teamsMeetingChat('HTTPS://Teams.Live.com/l/meetup-join/19:abc-_1@thread.skype'),
            { serviceName: 'type_teams', channel: '19:abc-_1@thread.skype' });
    });

    it('is not a compose URL', function () {
        assert.equal(urlTarget.composeParams(LINK), null);
    });

    it('nothing for other links, and for an address that is no chat', function () {
        // The short link of the same invitation does not say which chat.
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com/meet/34796600121239?p=TdG077'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com/meetingOptions/?threadId=19_meeting_x@thread.v2'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://example.com/l/meetup-join/19%3ameeting_x%40thread.v2/0'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com.example.org/l/meetup-join/19%3ax%40thread.v2/0'), null);
        assert.equal(urlTarget.teamsMeetingChat('http://teams.microsoft.com/l/meetup-join/19%3ax%40thread.v2/0'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com/l/meetup-join/'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com/l/meetup-join/someone%40example.org/0'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com/l/meetup-join/19%3ax%40thread.v2%22%7d%2c/0'), null);
        assert.equal(urlTarget.teamsMeetingChat('https://teams.microsoft.com/l/meetup-join/19%3a%ZZ%40thread.v2/0'), null);
        assert.equal(urlTarget.teamsMeetingChat('im:19:x@thread.v2?type=teams'), null);
        assert.equal(urlTarget.teamsMeetingChat(undefined), null);
        assert.equal(urlTarget.teamsMeetingChat({}), null);
    });
});
