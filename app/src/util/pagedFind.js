/**
 * Every record of a db8 find, not only its first page.
 *
 * db8 answers a find with at most 500 records, and with "next", the key of the page after them,
 * when there are more. A list that stopped at the first page lost the rest without a word: with
 * more than 500 channels (a Teams account brings one for every meeting's chat) the Chats list no
 * longer knew the channels of some of its threads, and left those threads out.
 *
 *   var pages = pagedFind.pager(query);
 *   var next = pages.add(response);    // the query for the page after this one, or null at the end
 *   pages.results();                   // the records of all the pages added, in order
 *
 * The page's query is a copy of the first with "page" set; a watch is asked for with each page by
 * whoever sends it, as a change shows up on the watch of the page it falls in.
 */

/** A copy of query that asks for the page after response, or null when response is the last. */
function nextQuery(query, response) {
    var next = response && response.next;
    if (typeof next !== "string" || !next) {
        return null;
    }
    var copy = {};
    for (var k in query) {
        if (Object.prototype.hasOwnProperty.call(query, k)) {
            copy[k] = query[k];
        }
    }
    copy.page = next;
    return copy;
}

/** Collects the pages of query: see the top of this file. maxPages guards against a db that pages for ever. */
function pager(query, maxPages) {
    var records = [];
    var pages = 0;
    var limit = maxPages > 0 ? maxPages : 40;
    return {
        add: function (response) {
            var results = response && response.results;
            if (results && results.length) {
                records = records.concat(results);
            }
            pages++;
            return pages < limit ? nextQuery(query, response) : null;
        },
        results: function () {
            return records;
        },
        pages: function () {
            return pages;
        }
    };
}

module.exports = { nextQuery: nextQuery, pager: pager };
