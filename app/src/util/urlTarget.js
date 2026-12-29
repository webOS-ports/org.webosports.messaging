/**
 * The compose parameters for the im: and sms: URLs the app is opened with (see the README).
 *
 * The Contacts app opens an IM address as "im:<address>?personId=<id>&type=<service>", with the
 * "type_" prefix of the contact's IM type taken off (type_teams becomes type=teams), the form
 * webOS has always used. The transports' accounts are known by the full service name, so the
 * prefix goes back on here; without it no account matches and the compose view reports that no
 * IM account of the type is set up.
 *
 * A link to a Teams meeting ("https://teams.microsoft.com/l/meetup-join/19%3ameeting_...%40thread.v2/0
 * ?context=...", as an invitation carries it) names the meeting's chat: its first path part is the
 * address purple-teams knows that chat by. The system hands such links to this app, which opens
 * the chat. The call itself is not something a chat can join.
 */

/** Splits "scheme:path?query" without a DOM; the query values come back decoded. */
function parse(url) {
    var colon = url.indexOf(':');
    if (colon < 1) {
        return null;
    }
    var rest = url.slice(colon + 1);
    var mark = rest.indexOf('?');
    var path = mark === -1 ? rest : rest.slice(0, mark);
    var query = {};
    if (mark !== -1) {
        rest.slice(mark + 1).split('&').forEach(function (pair) {
            var eq = pair.indexOf('=');
            if (eq > 0 && eq < pair.length - 1) {
                query[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1));
            }
        });
    }
    return {
        protocol: url.slice(0, colon + 1).toLowerCase(),
        path: decodeURIComponent(path),
        query: query
    };
}

/** The IM service name for a URL's type: "teams" -> "type_teams"; already prefixed stays. */
function serviceName(type) {
    if (!type) {
        return type;
    }
    return type.indexOf('type_') === 0 ? type : 'type_' + type;
}

/** The parameters for ChatView.preHandleLaunch(), or null for a URL the app does not handle. */
function composeParams(target) {
    var parsed = typeof target === 'string' ? parse(target) : null;
    if (!parsed) {
        return null;
    }
    switch (parsed.protocol) {
        case 'im:':
            return {
                ims: [{ value: parsed.path, type: serviceName(parsed.query.type) }],
                messageText: parsed.query.body
            };
        case 'sms:':
            // Several numbers can be given; the compose view takes the first.
            return {
                phoneNumbers: [{ value: parsed.path.split(',')[0], type: 'sms' }],
                messageText: parsed.query.body
            };
        default:
            return null;
    }
}

/**
 * The chat of the Teams meeting a link leads to, as { serviceName, channel } (the fields of the
 * transport's openChannel and of an imchannel's serviceName and remoteId), or null for any other URL.
 */
function teamsMeetingChat(target) {
    var match = typeof target === 'string' &&
        /^https:\/\/teams\.(?:microsoft|live)\.com\/l\/meetup-join\/([^\/?#]+)/i.exec(target);
    if (!match) {
        return null;
    }
    var address;
    try {
        address = decodeURIComponent(match[1]);
    } catch (err) {
        return null;    // a stray "%"
    }
    if (!/^19:[A-Za-z0-9_\-]+@thread\.(?:v2|skype|tacv2)$/.test(address)) {
        return null;
    }
    return { serviceName: 'type_teams', channel: address };
}

module.exports = {
    parse: parse,
    teamsMeetingChat: teamsMeetingChat,
    serviceName: serviceName,
    composeParams: composeParams
};
