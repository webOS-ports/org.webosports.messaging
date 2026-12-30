/**
 * The words on a reply's quote card.
 *
 * A message is stored as the HTML its transport gave, with an emoji as a numeric entity
 * ("&#128578;"). The quote is kept as plain text (quotedText), so the entity has to become the
 * character again when a message is quoted; left as it was, the card showed the code. Cards
 * stored that way, or given so by a transport, are put right when they are shown.
 */

var messagingUtils = require('./messagingUtils');

/** The text of the message being answered, on one line: no markup, no escapes. "" for none. */
function from(message) {
    var m = messagingUtils.message;
    var raw = message && message.messageText;
    if (!raw) {
        return "";
    }
    var plain = m.removeHtml(String(raw).replace(/<br\s*\/?>/gi, " "));
    return m.decodeNumericEntities(m.unescapeText(plain))
        .replace(/[\r\n]+/g, " ").replace(/\s+/g, " ");
}

/** A stored quotedText as the HTML of the card's text. */
function html(quotedText) {
    var m = messagingUtils.message;
    return m.emojify(m.escapeHtml(m.decodeNumericEntities(String(quotedText)))
        .replace(/\r|\n|\\r|\\n/g, "<br>"));
}

module.exports = {
    from: from,
    html: html
};
