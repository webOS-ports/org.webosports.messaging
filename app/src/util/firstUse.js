/**
 * What to do about the first-run screen, which asks for an instant messaging account.
 *
 * It is for someone who opens the app for the first time with nothing in it. As the Mojo app
 * did, it shows once, and only when the app was opened for itself: a launch that asks for
 * something (an alert's chat, a new message for another app) is never covered by it. Nor does
 * it show to someone who has an IM account, set up in the Accounts app, or who has chats
 * already: on a phone a text can have come in before the app was ever opened.
 *
 * @param {Object} prefs - the app prefs record, or null while it loads
 * @param {boolean} accountsLoaded - whether the account list has answered yet
 * @param {number} imAccountCount - IM accounts (SMS alone does not count)
 * @param {?number} chatCount - the chats there are; null while the list has not answered
 * @param {boolean} busy - this launch asked for something, or something is open already
 * @returns {string} "wait" (not enough known yet), "none" (first use is over), "clear" (there
 *     is an account or a chat: clear the flag), "later" (not over this: leave the flag for the
 *     next time the app is opened) or "show" (show the first-run screen, and clear the flag)
 */
module.exports = function firstUse(prefs, accountsLoaded, imAccountCount, chatCount, busy) {
    if (!prefs || !accountsLoaded) {
        return "wait";
    }
    if (!prefs.firstUseMode) {
        return "none";
    }
    if (imAccountCount > 0) {
        return "clear";
    }
    if (chatCount === null || chatCount === undefined) {
        return "wait";
    }
    if (chatCount > 0) {
        return "clear";
    }
    return busy ? "later" : "show";
};
