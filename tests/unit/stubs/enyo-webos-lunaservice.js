/*
 * Copyright (c) 2026 Herman van Hazendonk <github.com@herrie.org>
 *
 * SPDX-License-Identifier: Apache-2.0
 *
 * Stand-in for enyo-webos/LunaService (and enyo/Component, which only has to exist): each
 * component enyo-kind.js builds records what it was asked to send, so a test can read back the
 * exact payload a call would have put on the bus.
 */

"use strict";

/*
 * The request lists are kept as the real LunaService keeps them (app/lib/enyo-webos/src/
 * LunaService.js): a request of a component declared with subscribe goes on
 * activeSubscriptionRequests, any other on activeRequests, and cancel(request) takes it off the
 * list it is on. cancelRequests.test.js holds this to the library's own source.
 */
exports.instance = function (decl) {
    return {
        name: decl.name,
        service: decl.service,
        method: decl.method,
        subscribe: !!decl.subscribe,
        activeRequests: [],
        activeSubscriptionRequests: [],
        sent: [],
        cancelled: [],
        send: function (params) {
            var request = { params: params };
            this.sent.push(params);
            (this.subscribe ? this.activeSubscriptionRequests : this.activeRequests).push(request);
            return request;
        },
        cancel: function (request) {
            // As the real one: it dereferences the request, so no argument throws.
            var list = this.activeRequests, i = list.indexOf(request);
            if (i === -1) {
                list = this.activeSubscriptionRequests;
                i = list.indexOf(request);
            }
            if (i !== -1) {
                list.splice(i, 1);
            }
            request.cancelled = true;
            this.cancelled.push(request);
        }
    };
};
