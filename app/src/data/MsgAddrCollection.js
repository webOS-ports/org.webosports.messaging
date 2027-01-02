/**
 * Collection of messaging addresses & phone numbers (for SMS), from user's contacts.
 * Copyright © 2017 by P. Douglas Reeder under the Apache 2.0 license.
 */

var kind = require('enyo/kind'),
    Collection = require('enyo/Collection'),
    MsgAddrModel = require('./MsgAddrModel'),
    PersonCollection = require('./PersonCollection'),
    showErrorBanner = require('../util/showErrorBanner');


module.exports = kind({
    name: "MsgAddrCollection",
    kind: Collection,
    published: {
        searchText: ""
    },
    model: MsgAddrModel,
    personCollection: new PersonCollection(),
    // Which entries to list, when not every address will do (a group's members): entry -> bool.
    accept: null,
    extractSuccess: null,

    fetch: function (opts) {
        this.log(opts);
        this.extractSuccess = opts && opts.success;

        this.personCollection.fetch({
                success: this.extract.bind(this),
                error: opts && opts.error || showErrorBanner,
                modelOptions:{parse:true},
                orderBy: 'sortKey'
        });
    },

    searchTextChanged: function (oldValue, newValue, propertyChanged, opts) {
        this.log(">>"+this.get('searchText')+"<<", arguments);
        this.extract(this, opts, this.personCollection);
    },

    extract: function (sender, opts, people, sourceName) {
        this.log(people.length, "   people instanceof Array:", people instanceof Array);
        var searchText = this.searchText.trim().toLowerCase();
        var searchLength = searchText.length;
        var msgAddrData = [];
        people.forEach(function (person) {
            var allSearchTerms = person.get("allSearchTerms") || [""];
            var matches = false, i;
            for (i = 0; i < allSearchTerms.length && !matches; ++i) {
                matches = allSearchTerms[i].slice(0, searchLength) === searchText;
            }
            if (!matches) {
                return;
            }
            // Any search term matches: all the person's addresses.
            var displayName = person.get('displayName');
            var personId = person.get('_id');
            if (person.get('ims')) {
                person.get('ims').forEach(function (imAddr) {
                    console.log(displayName, imAddr.value, imAddr.type);
                    msgAddrData.push({
                        displayName: displayName,
                        personId: personId,
                        value: imAddr.value,
                        isPhone: false,
                        type: imAddr.type
                    });
                });
            }
            if (person.get('phoneNumbers')) {
                person.get('phoneNumbers').forEach(function (phoneNumber) {
                    console.log(displayName, phoneNumber.value, phoneNumber.type);
                    msgAddrData.push({
                        displayName: displayName,
                        personId: personId,
                        value: phoneNumber.value,
                        isPhone: true,
                        type: phoneNumber.type
                    });
                });
            }
        });

        if (this.accept instanceof Function) {
            msgAddrData = msgAddrData.filter(this.accept);
        }
        this.log("replacing with " + msgAddrData.length + " models");
        this.empty(msgAddrData);

        if (this.extractSuccess instanceof Function) {
            this.extractSuccess(people.length, msgAddrData.length);
        }
    }
});
