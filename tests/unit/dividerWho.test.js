/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/dividerWho.js - who a message was with, on its divider: the address as the legacy
 * app showed it, but the name where the address is an id of the service's own that nobody knows
 * the person by (Teams "orgid:<guid>").
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var bootstrap = require('./bootstrap');

var dividerWho = bootstrap.load('util/dividerWho.js');

var TEAMS = 'orgid:0c833404-e85b-4e40-ad3c-a17dc21af921';

describe('dividerWho.isServiceId', function () {
    it('knows the ids services give', function () {
        [TEAMS, '8:orgid:0c833404-e85b-4e40-ad3c-a17dc21af921', '19:meeting_abc@thread.v2', 'live:someone',
            '123456789012345@lid', '31612345678-1500000000@g.us', '0c833404-e85b-4e40-ad3c-a17dc21af921',
            '123456789012345678'].forEach(function (a) { assert.equal(dividerWho.isServiceId(a), true, a); });
    });

    it('leaves the addresses people are known by', function () {
        ['someone@example.org', 'nick', '+31612345678', '31612345678@s.whatsapp.net', '4915112345678',
            '', null, undefined].forEach(function (a) { assert.equal(dividerWho.isServiceId(a), false, String(a)); });
    });
});

describe('dividerWho.who', function () {
    it('names the person an answer went to, for a service id', function () {
        assert.equal(dividerWho.who({ folder: 'outbox', to: [{ addr: TEAMS, name: 'Teams' }] }, 'Frederic Hornung', false),
            'Frederic Hornung');
    });

    it('names the sender of a received message', function () {
        assert.equal(dividerWho.who({ folder: 'inbox', from: { addr: TEAMS } }, 'Frederic Hornung', false), 'Frederic Hornung');
        assert.equal(dividerWho.who({ folder: 'inbox', from: { addr: TEAMS, name: 'Darya' } }, 'The team', true), 'Darya');
    });

    it('does not give a group\'s name for one of its senders', function () {
        assert.equal(dividerWho.who({ folder: 'inbox', from: { addr: TEAMS } }, 'The team', true), TEAMS);
        assert.equal(dividerWho.who({ folder: 'outbox', to: [{ addr: '19:abc@thread.v2' }] }, 'The team', true), 'The team');
    });

    it('keeps an address a person is known by', function () {
        assert.equal(dividerWho.who({ folder: 'inbox', from: { addr: 'someone@example.org', name: 'Some One' } }, 'Some One', false),
            'someone@example.org');
        assert.equal(dividerWho.who({ folder: 'outbox', to: [{ addr: 'someone@example.org' }] }, 'Some One', false),
            'someone@example.org');
    });

    it('keeps the id when no name is known', function () {
        assert.equal(dividerWho.who({ folder: 'outbox', to: [{ addr: TEAMS }] }, '', false), TEAMS);
        assert.equal(dividerWho.who({ folder: 'inbox', from: { addr: TEAMS } }, undefined, false), TEAMS);
    });

    it('gives a name as text: no escapes, the emoji as a character', function () {
        assert.equal(dividerWho.who({ folder: 'outbox', to: [{ addr: TEAMS }] }, 'Tom &amp; Co &#128578;', false),
            'Tom & Co ' + String.fromCodePoint(128578));
    });

    it('is empty for a message with nobody on it', function () {
        assert.equal(dividerWho.who(null, 'x', false), '');
        assert.equal(dividerWho.who({ folder: 'outbox', to: [] }, 'x', false), '');
        assert.equal(dividerWho.who({ folder: 'inbox' }, 'x', false), '');
        assert.equal(dividerWho.who({ folder: 'system', from: { addr: TEAMS } }, 'x', false), '');
    });
});
