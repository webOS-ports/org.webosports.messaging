/**
 * A scroller's bounds, read without stopping it.
 *
 * Scroller.getScrollBounds() asks its strategy, and TouchScrollStrategy's getScrollBounds()
 * stops the scroll first: a flick in progress ends where it is. Called from a handler of the
 * scroller's own onScroll, it ended every flick at its first frame, and between the moves of a
 * drag it stopped the list until the next move started it again, so a drag moved it on every
 * other frame, behind the finger. The strategy's _getScrollBounds() is the same measurement
 * without the stop; while the list moves, its top is the position the animation has reached.
 *
 * For reads only. Code that sets the scroll position from what it measures wants the stop.
 *
 * @param {Object} scroller - an enyo/Scroller
 * @returns {Object|null} the bounds, as getScrollBounds() gives them
 */
module.exports = function scrollBounds(scroller) {
    if (!scroller) {
        return null;
    }
    var strategy = typeof scroller.getStrategy === 'function' ? scroller.getStrategy() : null;
    if (strategy && typeof strategy._getScrollBounds === 'function') {
        return strategy._getScrollBounds();
    }
    return scroller.getScrollBounds();
};
