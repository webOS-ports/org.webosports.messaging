/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/quoteText.js - the words on a reply's quote card. The db holds a message escaped,
 * with <br> and a numeric entity for an astral emoji; the quote is plain text with the emoji as a
 * character, and a quote stored with the entity in it is still shown as the emoji.
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var bootstrap = require('./bootstrap');

var quoteText = bootstrap.load('util/quoteText.js');
var messagingUtils = bootstrap.load('util/messagingUtils.js');

var SMILE = String.fromCodePoint(128578);

describe('quoteText.from', function () {
    it('gives the emoji, not its code', function () {
        assert.equal(quoteText.from({ messageText: 'a relaxing holiday &#128578;<br>I asked' }),
            'a relaxing holiday ' + SMILE + ' I asked');
        assert.equal(quoteText.from({ messageText: 'hex &#x1F642; too' }), 'hex ' + SMILE + ' too');
    });

    it('is one line of plain text', function () {
        assert.equal(quoteText.from({ messageText: 'one<br>two<br/>three\r\nfour   five' }), 'one two three four five');
        assert.equal(quoteText.from({ messageText: '<b>bold</b> &amp; 1 &lt; 2 &quot;q&quot;' }), 'bold & 1 < 2 "q"');
    });

    it('is empty for a message with no text', function () {
        assert.equal(quoteText.from({}), '');
        assert.equal(quoteText.from({ messageText: '' }), '');
        assert.equal(quoteText.from(null), '');
    });
});

describe('quoteText.html', function () {
    it('shows a quote stored with the code in it as the emoji', function () {
        var stored = quoteText.html('holiday &#128578; I asked');
        assert.equal(stored.indexOf('&#128578;'), -1);
        assert.equal(stored.indexOf('&amp;#128578;'), -1);
        assert.equal(stored, quoteText.html('holiday ' + SMILE + ' I asked'));
        assert.equal(stored, messagingUtils.message.emojify('holiday ' + SMILE + ' I asked'));
    });

    it('escapes what is quoted', function () {
        assert.equal(quoteText.html('1 < 2 & <b>x</b>'), '1 &lt; 2 &amp; &lt;b&gt;x&lt;/b&gt;');
    });

    it('keeps line breaks', function () {
        assert.equal(quoteText.html('one\ntwo'), 'one<br>two');
    });
});
