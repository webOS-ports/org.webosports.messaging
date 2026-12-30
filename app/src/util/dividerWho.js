/**
 * Who a message was with, as its divider says it.
 *
 * The divider shows the address the message went to or came from, as the legacy app did: a phone
 * number, a Jabber id. Some services address a person by an id nobody knows them by (Teams
 * "orgid:0c833404-...", a WhatsApp "...@lid", a Discord number), and the divider then showed
 * that. For such an address the name is shown when there is one.
 */

var messagingUtils = require('./messagingUtils');

var UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** True for an address that is an id of the service's own, not something a person is known by. */
function isServiceId(addr) {
    var a = String(addr || "");
    return UUID.test(a) ||
        /^(orgid|live|gid|teamsvisitor|\d+):/i.test(a) ||      // Teams
        /@(lid|g\.us|thread\.[a-z0-9]+)$/i.test(a) ||           // WhatsApp, Teams chats
        /^\d{16,}(@|$)/.test(a);                                // Discord: longer than a phone number
}

/**
 * The address a message was with, or the name for an address that is a service id.
 * threadName is the conversation's name; in a group it is the group's, so it stands for the
 * sender of a received message only in a chat with one person.
 */
function who(message, threadName, isGroup) {
    var m = messagingUtils.message;
    var addr = "", name = "";
    if (!message) {
        return "";
    }
    if (message.folder === "inbox" && message.from) {
        addr = message.from.addr || "";
        name = message.from.name || (isGroup ? "" : threadName) || "";
    } else if (message.folder === "outbox" && message.to && message.to[0]) {
        addr = message.to[0].addr || "";
        name = threadName || "";
    }
    if (addr && name && isServiceId(addr)) {
        return m.decodeNumericEntities(m.unescapeText(String(name)));
    }
    return addr;
}

module.exports = {
    isServiceId: isServiceId,
    who: who
};
