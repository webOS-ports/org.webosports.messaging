/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * app/src/util/scrollBounds.js - reading where a list is does not stop it scrolling.
 */

var { describe, it } = require('node:test');
var assert = require('node:assert/strict');
var bootstrap = require('./bootstrap');

var scrollBounds = bootstrap.load('util/scrollBounds.js');

/** A scroller whose touch strategy stops on getScrollBounds(), as enyo's TouchScrollStrategy does. */
function touchScroller() {
    var strategy = {
        stops: 0,
        _getScrollBounds: function () { return { top: 400, maxTop: 900 }; },
        getScrollBounds: function () { this.stops++; return this._getScrollBounds(); }
    };
    return {
        strategy: strategy,
        getStrategy: function () { return strategy; },
        getScrollBounds: function () { return strategy.getScrollBounds(); }
    };
}

describe('scrollBounds', function () {
    it('reads the bounds without stopping the scroll', function () {
        var scroller = touchScroller();
        assert.deepEqual(scrollBounds(scroller), { top: 400, maxTop: 900 });
        assert.equal(scroller.strategy.stops, 0);
    });
    it('falls back to getScrollBounds() for a scroller without a strategy', function () {
        var scroller = { getScrollBounds: function () { return { top: 1, maxTop: 2 }; } };
        assert.deepEqual(scrollBounds(scroller), { top: 1, maxTop: 2 });
    });
    it('falls back when the strategy has no private reader', function () {
        var scroller = {
            getStrategy: function () { return {}; },
            getScrollBounds: function () { return { top: 3, maxTop: 4 }; }
        };
        assert.deepEqual(scrollBounds(scroller), { top: 3, maxTop: 4 });
    });
    it('gives null for no scroller', function () {
        assert.equal(scrollBounds(null), null);
    });
});

describe('enyo TouchScrollStrategy', function () {
    // What the helper relies on: the public reader stops the scroll, the private one does not.
    var src = require('fs').readFileSync(require('path').join(__dirname, '../../app/lib/enyo/src/TouchScrollStrategy.js'), 'utf8');
    it('stops in getScrollBounds()', function () {
        assert.match(src, /getScrollBounds: kind\.inherit\(function \(sup\) \{\s*return function\(\) \{\s*this\.stop\(true\);/);
    });
    it('does not stop in _getScrollBounds()', function () {
        var body = src.slice(src.indexOf('_getScrollBounds: kind.inherit'), src.indexOf('getScrollBounds: kind.inherit(function (sup) {\n\t\treturn function() {\n\t\t\tthis.stop'));
        assert.ok(body.length > 0);
        assert.doesNotMatch(body, /stop\(/);
    });
});
