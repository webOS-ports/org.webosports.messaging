/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/firstUse.js - the first-run screen is for someone who opens the app with nothing in it.
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var bootstrap = require('./bootstrap');

var firstUse = bootstrap.load('util/firstUse.js');

describe('firstUse', function () {
    var first = { firstUseMode: true };

    it('shows the first-run screen with no IM account and no chat, the app opened for itself', function () {
        assert.equal(firstUse(first, true, 0, 0, false), "show");
    });
    it('clears the flag when an IM account already exists', function () {
        assert.equal(firstUse(first, true, 1, 0, false), "clear");
        assert.equal(firstUse(first, true, 1, null, true), "clear");
    });
    it('clears the flag for someone with chats: a text came in before the app was opened', function () {
        assert.equal(firstUse(first, true, 0, 1, false), "clear");
        assert.equal(firstUse(first, true, 0, 3, true), "clear");
    });
    it('leaves it for the next time when this launch asked for something', function () {
        assert.equal(firstUse(first, true, 0, 0, true), "later");
    });
    it('does nothing once first use is over, whatever else', function () {
        assert.equal(firstUse({ firstUseMode: false }, true, 0, 0, false), "none");
        assert.equal(firstUse({ firstUseMode: false }, true, 2, 5, true), "none");
    });
    it('waits for the account list before deciding', function () {
        assert.equal(firstUse(first, false, 0, 0, false), "wait");
    });
    it('waits for the prefs before deciding', function () {
        assert.equal(firstUse(null, true, 0, 0, false), "wait");
    });
    it('waits for the chats before deciding, with no IM account', function () {
        assert.equal(firstUse(first, true, 0, null, false), "wait");
        assert.equal(firstUse(first, true, 0, undefined, true), "wait");
    });
});
