/**
 * Cancel every outstanding request on an enyo-webos LunaService.
 *
 * LunaService.cancel() takes the request to cancel and dereferences it immediately, so calling it
 * with no argument throws — including on a service that has never sent anything. The ported code
 * re-arms watched queries by cancelling first (otherwise every watch fire leaks a subscription), so
 * it needs a form that is safe to call at any point, including before the first send.
 *
 * LunaService keeps two lists: activeRequests for one-shot calls, and activeSubscriptionRequests
 * for the ones sent with subscribe set - which is every watched find. Both are cancelled. Walking
 * only the first, as this did, cancelled nothing of a watched find: its subscription stayed on the
 * bus and, for a find that had not fired yet (the other pages of a paged find, the messages of the
 * chat that was open before this one), so did its watch in db8. db8 counted over a hundred watches
 * of this app on one index and logged every one of them.
 */

function cancelAll(service, list) {
    if (!list || !list.length) {
        return;
    }
    // cancel() splices the request out of the list, so iterate a copy.
    var pending = list.slice();
    for (var i = 0; i < pending.length; i++) {
        try {
            service.cancel(pending[i]);
        } catch (e) {
            // A request that already completed is not worth failing the caller over.
        }
    }
}

module.exports = function cancelRequests(service) {
    if (!service) {
        return;
    }
    cancelAll(service, service.activeRequests);
    cancelAll(service, service.activeSubscriptionRequests);
};
