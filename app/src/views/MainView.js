/**
 * The app shell: the messaging pane on the left, the conversation pane on the right, plus the app
 * menu, preferences, first launch and launch-parameter handling.
 * Ported from com.palm.app.messaging/app/MessagingApp.js.
 */

var kind = require('enyo/kind'),
    FittableRows = require('./widgets/FitRows'),
    Panels = require('layout/Panels'),
    CollapsingArranger = require('layout/CollapsingArranger'),
    CardArranger = require('layout/CardArranger'),
    Signals = require('enyo/Signals'),
    Popup = require('onyx/Popup'),
    EnyoPopup = require('enyo/Popup'),
    Button = require('onyx/Button'),
    Menu = require('onyx/Menu'),
    MenuItem = require('onyx/MenuItem'),
    LunaService = require('enyo-webos/LunaService'),
    Messaging = require('./Messaging'),
    ChatView = require('./ChatView'),
    PreferencesView = require('./PreferencesView'),
    FirstLaunch = require('./FirstLaunch'),
    AddBuddyDialog = require('./AddBuddyDialog'),
    GroupDialog = require('./GroupDialog'),
    messagingUtils = require('../util/messagingUtils'),
    appState = require('../util/appState'),
    openThread = require('../util/openThread'),
    urlTarget = require('../util/urlTarget'),
    imageViewer = require('../util/imageViewer'),
    typeToCompose = require('../util/typeToCompose'),
    formFactor = require('../util/formFactor'),
    firstUse = require('../util/firstUse'),
    mockDb = require('../data/mockDb'),
    chatPresence = require('../util/chatPresence'),
    ServiceFollower = require('../util/serviceFollower').ServiceFollower,
    fileCarrier = require('../util/fileCarrier'),
    mms = require('../util/mms'),
    $L = require('enyo/i18n').$L;

var DB_SERVICE = 'luna://com.webos.service.db';

// Before any Panels instance exists, so the first arrangement is already the right one: this
// points Panels' narrow-screen test at the form factor rather than at the viewport width.
formFactor.install();

module.exports = kind({
    name: "messaging.MainView",
    kind: FittableRows,

    // Any panel switch - opening another chat, going back to the list, preferences - takes the
    // conversation off screen, so close its floating reaction picker and menus first.
    handlers: {
        onTransitionStart: "panelTransitionStart",
        onTransitionFinish: "panelTransitionFinish"
    },

    components: [
        // What the app menu opens against when the status bar asks for it: the top left corner
        // of the app, just under the app's name in the status bar.
        //
        // It has to come before "views", not after it. FittableRows sizes its fit child from the
        // last showing child below it: the room left is the container's height less the distance
        // from the fit child's bottom edge to that child's. An absolutely placed anchor at the top
        // sits above the fit child's bottom, so that distance came out as minus the fit child's
        // own height, and every reflow made "views" a screen taller than it already was. The
        // lists then grew to their content and had nothing left to scroll.
        { name: "appMenuAnchor", style: "position: absolute; top: 0; left: 0; width: 0; height: 0;" },
        {
            // CardArranger, not CollapsingArranger: these are alternative whole-screen views, so
            // exactly one shows at a time. A collapsing arranger lays its panels side by side,
            // which put first launch and preferences on screen next to the app.
            // animate:false matches Mojo, whose Pane used transitions.Simple - an instant swap.
            // Enyo 2 defaults to an animated cross-fade, which reads as a flicker on every switch.
            name: "views", kind: Panels, arrangerKind: CardArranger, fit: true,
            draggable: false, animate: false, classes: "app-panels",
            components: [
                {
                    // narrowFit is left at its default: it adds the class that makes each panel
                    // fill the width once the screen is narrow, which is how the conversation
                    // takes over the screen on a small display. Forcing it off kept the
                    // conversation pinned to its wide-layout width.
                    name: "slidingGroup", kind: Panels, arrangerKind: CollapsingArranger,
                    fit: true, draggable: false, classes: "app-panels",
                    components: [
                        {
                            name: "messaging", kind: Messaging,
                            onSelectThread: "threadSelected",
                            onDeleteThread: "deleteThread",
                            onThreadLocked: "threadLocked",
                            onThreadLinked: "threadLinked",
                            onOpenComposeView: "openComposeView",
                            onNewBuddy: "addBuddy",
                            onNewFavorite: "showAddFavoriteList",
                            onLoginStatesChange: "loginStatesChange",
                            onAddAccount: "showAddAccountDialog",
                            onClearUnreadCount: "clearUnreadCount",
                            onThreadsLoaded: "threadsLoaded"
                        },
                        {
                            name: "chatView", kind: ChatView, fit: true,
                            onSelectThread: "chatViewSelectedThread",
                            onClearUnreadCount: "clearUnreadCount"
                        }
                    ]
                },
                { name: "firstLaunch", kind: FirstLaunch, onFirstLaunchDone: "doneFirstLaunch" },
                {
                    name: "preferencesView", kind: PreferencesView,
                    onClosePreferences: "closePreferences"
                }
            ]
        },
        {
            kind: Signals,
            onbackgesture: "goBack",
            onwebOSRelaunch: "handleRelaunch",
            onmenubutton: "toggleAppMenu",
            // What webos-lib sends for WAM's Mojo.stageActivated/stageDeactivated (its document
            // "activate"/"deactivate" events). The enyo-1 names this listened for, which nothing
            // sends, left the app taken as in the foreground for as long as it ran.
            onactivate: "windowActivatedHandler",
            ondeactivate: "windowDeactivatedHandler",
            onwindowhidden: "windowHiddenHandler",
            onwindowshown: "windowShownHandler"
        },

        { name: "buddyDialog", kind: AddBuddyDialog },
        { name: "groupDialog", kind: GroupDialog },
        {
            name: "appMenu", kind: Menu, floating: true, scrolling: false, classes: "app-menu", components: [
                { name: "addBuddyMenuItem", kind: MenuItem, content: $L("Add Buddy"), ontap: "addBuddy" },
                // Only with an account whose service makes groups (util/chatActions).
                { name: "newGroupMenuItem", kind: MenuItem, content: $L("New Group"), ontap: "newGroup" },
                {
                    // The chat shown, on a service that can give its older messages (WhatsApp): ask
                    // for those before the oldest it has. They come in as old messages, read.
                    name: "loadOlderMenuItem", kind: MenuItem, content: $L("Load Older Messages"),
                    ontap: "loadOlderMessages", showing: false
                },
                {
                    name: "showOfflineMenuItem", kind: MenuItem,
                    content: $L("Show Offline Buddies"), ontap: "updateOfflinePrefs"
                },
                {
                    name: "prefsAccntsMenuItem", kind: MenuItem,
                    content: $L("Preferences & Accounts"), ontap: "openPreferences"
                },
                { name: "helpMenuItem", kind: MenuItem, content: $L("Help"), ontap: "openHelp" }
            ]
        },
        {
            name: "noAccountDialog", kind: Popup, centered: true, floating: true, modal: true,
            components: [
                {
                    content: $L("Add a messaging account to set your online status."),
                    style: "padding-bottom: 22px; text-align: center;"
                },
                {
                    classes: "flex-row", components: [
                        { kind: Button, content: $L("OK"), ontap: "closeNoAccountDialog" },
                        { classes: "flex-auto" },
                        {
                            kind: Button, content: $L("Add an Account"),
                            ontap: "addAccountClicked"
                        }
                    ]
                }
            ]
        },

        {
            name: "noMeetingChatDialog", kind: Popup, centered: true, floating: true, modal: true,
            components: [
                {
                    content: $L("This meeting's chat is not among the chats of a Teams account on this device."),
                    style: "padding-bottom: 22px; text-align: center;"
                },
                {
                    classes: "flex-row", components: [
                        { classes: "flex-auto" },
                        { kind: Button, content: $L("OK"), ontap: "closeNoMeetingChatDialog" },
                        { classes: "flex-auto" }
                    ]
                }
            ]
        },

        {
            name: 'threadFinder', kind: LunaService, service: DB_SERVICE, method: 'get',
            onResponse: 'gotThread', onError: 'serviceErr'
        },
        {
            name: 'meetingChatFinder', kind: LunaService, service: DB_SERVICE, method: 'find',
            onResponse: 'gotMeetingChat', onError: 'serviceErr'
        },
        {
            name: 'threadMerge', kind: LunaService, service: DB_SERVICE, method: 'merge',
            onError: 'serviceErr'
        },
        {
            name: 'readMessageMerger', kind: LunaService, service: DB_SERVICE, method: 'merge',
            onError: 'serviceErr'
        },
        {
            name: 'launchApp', kind: LunaService,
            service: 'luna://com.webos.applicationManager', method: 'launch', onError: 'serviceErr'
        },
        {
            name: 'openApp', kind: LunaService,
            service: 'luna://com.palm.applicationManager', method: 'open', onError: 'serviceErr'
        },
        // Who is typing to us: the transport's typers, then each change (util/chatPresence).
        // Made again each time the transport comes up (util/serviceFollower): a restart of
        // imlibpurpleservice ended it without a word.
        {
            name: 'typingWatch', kind: LunaService, service: 'luna://com.palm.imlibpurple',
            method: 'watchTyping', subscribe: true,
            onResponse: 'gotTyping', onError: 'typingWatchFailed'
        },
        {
            name: 'transportStatus', kind: LunaService, service: 'luna://com.webos.service.bus',
            method: 'signal/registerServerStatus', subscribe: true,
            onResponse: 'gotTransportStatus', onError: 'typingWatchFailed'
        },
        // Whether an SMS chat can send files, as an MMS: telephonyd answers whether mmsd has a
        // service (a SIM with an MMS context) and posts each change. Made again whenever
        // telephonyd comes up; until it has answered, files are not offered for SMS.
        {
            name: 'mmsWatch', kind: LunaService, service: 'luna://com.palm.telephony',
            method: 'mmsStatusQuery', subscribe: true,
            onResponse: 'gotMmsStatus', onError: 'mmsWatchFailed'
        },
        {
            name: 'telephonyStatus', kind: LunaService, service: 'luna://com.webos.service.bus',
            method: 'signal/registerServerStatus', subscribe: true,
            onResponse: 'gotTelephonyStatus', onError: 'mmsWatchFailed'
        }
    ],

    create: function () {
        this.inherited(arguments);
        this.launchParamsHandled = false;
        // For the first-run screen (checkFirstUse): whether the launch that started the app was
        // read yet, whether it asked for something, and whether the screen was decided on.
        this.launchRead = false;
        this.launchAsked = false;
        this.firstUseSettled = false;
        this.prefs = null;

        this.$.views.setIndex(0);

        if (window.PalmSystem && PalmSystem.keepAlive) {
            // Mark the card cacheable off-screen, so throwing it away usually does not close it.
            PalmSystem.keepAlive(true);
        }

        if (appState.prefsHandler) {
            appState.prefsHandler.register(this, this.prefsUpdated.bind(this));
        }
        if (appState.accountService) {
            appState.accountService.register(this, this.accountsChanged.bind(this));
        }
        this.checkFirstUse();

        formFactor.apply(this);

        appState.typers = new chatPresence.Typers();
        var self = this;
        this.typingFollower = new ServiceFollower(function () {
            return self.$.typingWatch.send({ subscribe: true });
        }, function () {
            // The transport went: whoever was typing through it is not any more.
            self.gotTyping(null, { typing: [] });
        }, function (request) {
            self.$.typingWatch.cancel(request);
        });
        this.mmsFollower = new ServiceFollower(function () {
            return self.$.mmsWatch.send({ subscribe: true });
        }, function () {
            fileCarrier.setMmsAvailable(false);
        }, function (request) {
            self.$.mmsWatch.cancel(request);
        });
        if (!mockDb.enabled) {
            this.$.transportStatus.send({ serviceName: "com.palm.imlibpurple", subscribe: true });
            this.$.telephonyStatus.send({ serviceName: "com.palm.telephony", subscribe: true });
        }
    },

    /** An mmsStatusQuery reply: whether files for an SMS chat can go out as an MMS now. */
    gotMmsStatus: function (inSender, inResponse) {
        fileCarrier.setMmsAvailable(mms.availableFrom(inResponse));
        return true;
    },

    gotTelephonyStatus: function (inSender, inResponse) {
        this.mmsFollower.status(inResponse);
        return true;
    },

    /** A telephonyd without MMS (an older one) or none at all: SMS stays text only. */
    mmsWatchFailed: function () {
        fileCarrier.setMmsAvailable(false);
        return true;
    },

    /** A watchTyping reply: keep it, and tell the open chat when it changed what it shows. */
    gotTyping: function (inSender, inResponse) {
        if (appState.typers && appState.typers.apply(inResponse, Date.now())) {
            Signals.send("onTypingChanged", {});
        }
        return true;
    },

    /** The transport came or went (registerServerStatus). */
    gotTransportStatus: function (inSender, inResponse) {
        this.typingFollower.status(inResponse);
        return true;
    },

    /** No typing from a transport that cannot be reached; nothing else depends on it. */
    typingWatchFailed: function () {
        return true;
    },

    /**
     * A rotation changes the answer on a tablet, so re-apply it. The narrow class is picked once
     * when the Panels is built, so re-pick it here too. The tab strip does not change - all four
     * tabs are offered on every device - only the number of panes does.
     *
     * handleResize, not resize: resize() is what *sends* the onresize waterfall from
     * enyo/master, and overriding it here only runs if somebody calls this control's resize()
     * directly, which nothing does. handleResize is the end that receives it.
     */
    handleResize: function () {
        this.inherited(arguments);
        var wide = formFactor.apply(this);
        if (this.$.slidingGroup && this.$.slidingGroup.narrowFitChanged) {
            this.$.slidingGroup.removeClass('enyo-panels-fit-narrow');
            this.$.slidingGroup.removeClass('enyo-panels-force-narrow');
            this.$.slidingGroup.narrowFitChanged();
            this.$.slidingGroup.reflow();
        }
        // Coming back to one pane with the conversation showing would otherwise leave the list
        // unreachable, since there is no Back affordance until a thread is open. Not while the
        // pane shows New Conversation, which has no thread either: the keyboard its "To" field
        // brings up resizes the window, and that took the phone back to the list, hiding it.
        if (!wide && this.$.slidingGroup && !appState.selectedThread &&
                !(this.$.chatView && this.$.chatView.hasContent())) {
            this.$.slidingGroup.setIndex(0);
        }
    },

    destroy: function () {
        if (appState.prefsHandler) {
            appState.prefsHandler.unregister(this);
        }
        if (appState.accountService) {
            appState.accountService.unregister(this);
        }
        if (this._typeToComposeListener) {
            document.removeEventListener("keydown", this._typeToComposeListener);
            this._typeToComposeListener = null;
        }
        this.inherited(arguments);
    },

    rendered: function () {
        this.inherited(arguments);
        if (!this._typeToComposeListener) {
            this._typeToComposeListener = this.bindSafely("keyToComposer");
            document.addEventListener("keydown", this._typeToComposeListener);
        }
        // Again here, not only in create(): FittableLayout reflows this control as it renders,
        // and the class has to be on the node the stylesheet will match against.
        formFactor.apply(this);
        this.handleLaunchParam();
    },

    // --- hardware keyboard ------------------------------------------------------------------

    /**
     * Typing on a hardware keyboard with nothing focused goes to the message field of the
     * conversation (or New Conversation) on screen, as Mojo's did. Focus moves on the keydown,
     * so the key's own character then lands in the field: nothing is prevented or re-typed.
     */
    keyToComposer: function (event) {
        if (!typeToCompose(event, event.target)) {
            return;
        }
        var field = this.composerOnScreen();
        if (field) {
            field.focus();
        }
    },

    /** The message field the user is looking at, or null when there is none to type into. */
    composerOnScreen: function () {
        // Preferences / first launch, or a menu, dialog or picture over the conversation.
        if (this.$.views.getIndex() !== 0 || EnyoPopup.count > 0 || imageViewer.isOpen()) {
            return null;
        }
        // On a phone the thread list and the conversation take turns at the screen.
        if (Panels.isScreenNarrow() && this.$.slidingGroup.getIndex() !== 1) {
            return null;
        }
        var chatView = this.$.chatView;
        var name = chatView.getViewName();
        var view = (name === "composeView" || name === "conversationList") && chatView.$[name];
        var field = view && view.$.richText;
        var node = field && !field.disabled && field.hasNode();
        // offsetParent is null while the composer is hidden: selecting messages swaps it out.
        return node && node.offsetParent !== null ? field : null;
    },

    // --- preferences -----------------------------------------------------------------------

    prefsUpdated: function (prefs) {
        this.prefs = prefs;
        if (!prefs) {
            return;
        }
        this.setOfflineMenuItem();
        this.$.messaging.setOfflinePrefs(prefs);

        this.checkFirstUse();
    },

    updateOfflinePrefs: function () {
        if (!this.prefs) {
            return true;
        }
        this.prefs.showOnlineBuddiesOnly = !this.prefs.showOnlineBuddiesOnly;
        if (appState.prefsHandler) {
            appState.prefsHandler.setPrefs(this.prefs);
        }
        return true;
    },

    setOfflineMenuItem: function () {
        if (!this.$.showOfflineMenuItem || !this.prefs) {
            return;
        }
        this.$.showOfflineMenuItem.setContent(this.prefs.showOnlineBuddiesOnly ?
            $L("Show Offline Buddies") : $L("Hide Offline Buddies"));
    },

    // --- accounts --------------------------------------------------------------------------

    accountsChanged: function () {
        // The presence bar and every list re-read their own data when accounts change. Keep the
        // menu labels current, and let an open chat offer what can be sent on now.
        this.setOfflineMenuItem();
        this.checkFirstUse();
        // An account added from the first-run screen: it has nothing left to ask for.
        var accounts = appState.accountService;
        if (this.$.views.getIndex() === 1 && accounts && accounts.loaded &&
                accounts.getImAccounts().length > 0) {
            this.$.views.setIndex(0);
        }
        this.$.chatView.accountsChanged();
    },

    threadsLoaded: function () {
        this.checkFirstUse();
        return true;
    },

    /**
     * Decide on the first-run screen, once for each time the app is started, when the prefs, the
     * accounts, the chats and the launch are all known; see util/firstUse. Shown, it is not shown
     * again: the flag is cleared then, not at Done, which a card thrown away never reaches.
     */
    checkFirstUse: function () {
        if (!window.PalmSystem || this.firstUseSettled || !this.launchRead) {
            return;
        }
        var accounts = appState.accountService;
        var busy = this.launchAsked || this.$.chatView.hasContent() || this.$.views.getIndex() !== 0;
        var action = firstUse(this.prefs, !!(accounts && accounts.loaded),
            accounts && accounts.loaded ? accounts.getImAccounts().length : 0,
            this.$.messaging.chatCount(), busy);
        if (action === "wait") {
            return;
        }
        this.firstUseSettled = true;
        if (action === "show") {
            this.handleFirstLaunch();
        }
        if (action === "show" || action === "clear") {
            this.clearFirstUse();
        }
    },

    clearFirstUse: function () {
        if (this.prefs && this.prefs.firstUseMode && appState.prefsHandler) {
            this.prefs.firstUseMode = false;
            appState.prefsHandler.setPrefs(this.prefs);
        }
    },

    showAddAccountDialog: function () {
        this.$.noAccountDialog.show();
        return true;
    },

    closeNoAccountDialog: function () {
        this.$.noAccountDialog.hide();
        return true;
    },

    addAccountClicked: function () {
        this.$.noAccountDialog.hide();
        this.openPreferences();
        return true;
    },

    // --- thread selection --------------------------------------------------------------------

    threadSelected: function (inSender, inEvent) {
        this.selectThread(this.$.messaging, inEvent && inEvent.thread);
        return true;
    },

    chatViewSelectedThread: function (inSender, inEvent) {
        this.selectThread(this.$.chatView, inEvent && inEvent.thread);
        return true;
    },

    selectThread: function (source, thread) {
        this._closeAfterSlide = false;

        // The thread already open: only make sure it is in view, without reloading it.
        if (source === this.$.messaging && thread && appState.selectedThread &&
                appState.selectedThread._id === thread._id) {
            if (Panels.isScreenNarrow()) {
                this.$.slidingGroup.setIndex(1);
            }
            return;
        }

        appState.setSelectedThread(thread);

        if (source === this.$.messaging) {
            this.$.chatView.setChatThread(thread);
        } else if (source === this.$.chatView) {
            this.$.messaging.setSelection(thread);
        } else {
            this.$.chatView.setChatThread(thread);
            this.$.messaging.setSelection(thread);
        }

        if (thread && Panels.isScreenNarrow()) {
            this.$.slidingGroup.setIndex(1);
        }
    },

    deleteThread: function (inSender, inEvent) {
        var thread = inEvent && inEvent.thread;
        var backToList = openThread.backToList(thread, appState.selectedThread, Panels.isScreenNarrow(),
            this.$.slidingGroup.getIndex());
        this.$.chatView.setDeletedChatThread(thread);
        if (backToList) {
            this.leaveThread();   // clears the selection too
        } else if (appState.selectedThread && thread && appState.selectedThread._id === thread._id) {
            appState.setSelectedThread(null);
        }
        return true;
    },

    threadLocked: function (inSender, inEvent) {
        this.$.chatView.threadLocked(inEvent && inEvent.thread);
        return true;
    },

    threadLinked: function (inSender, inEvent) {
        this.$.chatView.threadLinked(inEvent && inEvent.thread);
        return true;
    },

    openComposeView: function () {
        if (appState.selectedThread) {
            this.selectThread(null, null);
        }
        this.$.chatView.openComposeView(this, {});
        if (Panels.isScreenNarrow()) {
            this.$.slidingGroup.setIndex(1);
        }
        return true;
    },

    loginStatesChange: function (inSender, inEvent) {
        this.$.chatView.set('loginStates', (inEvent && inEvent.loginStates) || []);
        return true;
    },

    // --- unread counts -----------------------------------------------------------------------

    clearUnreadCount: function (inSender, inEvent) {
        var threadId = inEvent && inEvent.threadId;
        if (!threadId) {
            return true;
        }
        this.clearUnreadCountForThread(threadId);
        this.setThreadMessagesRead(threadId);
        return true;
    },

    clearUnreadCountForThread: function (threadId) {
        // Opening a chat also takes off a "Mark as Unread" (util/chatFlags).
        var record = {
            _id: threadId, _kind: messagingUtils.thread.dbKind, unreadCount: 0,
            flags: { markedUnread: false }
        };
        if (mockDb.enabled) {
            mockDb.merge([record]);
            return;
        }
        this.$.threadMerge.send({ objects: [record] });
    },

    setThreadMessagesRead: function (threadId) {
        if (mockDb.enabled) {
            var messages = mockDb.store[messagingUtils.message.dbKind] || [];
            for (var i = 0; i < messages.length; i++) {
                if (messages[i].conversations && messages[i].conversations.indexOf(threadId) >= 0 &&
                        messages[i].folder === messagingUtils.message.FOLDERS.INBOX) {
                    messages[i].flags = messages[i].flags || {};
                    messages[i].flags.read = true;
                }
            }
            return;
        }
        this.$.readMessageMerger.send({
            query: {
                from: messagingUtils.message.dbKind,
                where: [
                    { prop: "conversations", op: "=", val: threadId },
                    { prop: "folder", op: "=", val: messagingUtils.message.FOLDERS.INBOX }
                ]
            },
            props: { flags: { read: true } }
        });
    },

    // --- buddies & favorites -------------------------------------------------------------------

    addBuddy: function () {
        this.$.buddyDialog.show();
        return true;
    },

    newGroup: function () {
        this.$.groupDialog.openCreate();
        return true;
    },

    loadOlderMessages: function () {
        this.$.chatView.loadOlder();
        return true;
    },

    showAddFavoriteList: function () {
        // Favorites are a Contacts concept, so adding one hands off to that app.
        this.$.launchApp.send({
            id: "com.palm.app.contacts", params: { launchType: "pickPerson", mode: "noFavoritesOnly" }
        });
        return true;
    },

    // --- menus & views ---------------------------------------------------------------------

    // The app's name in the status bar. Tapping it relaunches the app with
    // palm-command "open-app-menu", which webos-lib passes on as `menubutton` rather than as a
    // relaunch. The menu opens at the top left, under the name, and a second tap closes it, as
    // Mojo's did.
    toggleAppMenu: function () {
        if (this.$.appMenu.showing) {
            this.$.appMenu.hide();
        } else {
            this.showAppMenu(this.$.appMenuAnchor);
        }
        return true;
    },

    // onyx's floating Menu places itself against the control that opened it, and measures that
    // control again while it sizes itself. Opened with showAtEvent() or showAtPosition() it has
    // none: it threw while hidden for sizing, and stayed invisible.
    showAppMenu: function (activator) {
        this.setOfflineMenuItem();
        this.$.newGroupMenuItem.setShowing(!!this.$.groupDialog.creatingAccount());
        this.$.loadOlderMenuItem.setShowing(this.$.chatView.canLoadOlder());
        this.$.appMenu.requestMenuShow(this, { activator: activator });
    },

    openHelp: function () {
        this.$.openApp.send({ target: "https://help.luneos.org/messaging/index.html" });
        return true;
    },

    openPreferences: function () {
        this.$.views.setIndex(2);
        return true;
    },

    closePreferences: function () {
        this.$.views.setIndex(0);
        return true;
    },

    handleFirstLaunch: function () {
        this.$.views.setIndex(1);
        // Land on the buddies tab after first launch, as the Mojo app did.
        this.$.messaging.menuToggle(this, 1);
        this.$.messaging.highlightTabButton(1);
    },

    doneFirstLaunch: function () {
        this.clearFirstUse();
        // Only leave the first-run screen: this must not close preferences.
        if (this.$.views.getIndex() === 1) {
            this.$.views.setIndex(0);
        }
        return true;
    },

    // --- launch parameters ---------------------------------------------------------------------

    handleRelaunch: function () {
        this.launchParamsHandled = false;
        this.handleLaunchParam();
        return true;
    },

    handleLaunchParam: function () {
        setTimeout(this.processParams.bind(this), 0);
    },

    processParams: function () {
        if (this.launchParamsHandled) {
            return;
        }
        this.launchParamsHandled = true;

        var asked = this.openLaunchParams();
        if (asked && this.$.views.getIndex() === 1) {
            this.$.views.setIndex(0);   // what was asked for is under the first-run screen
        }
        if (!this.launchRead) {
            this.launchRead = true;
            this.launchAsked = asked;
            this.checkFirstUse();
        }
    },

    /** Do what the launch asks for; false for a launch that only opens the app. */
    openLaunchParams: function () {
        var params;
        try {
            if ('PalmSystem' in window && PalmSystem.launchParams) {
                params = JSON.parse(PalmSystem.launchParams);
            } else {
                return false;
            }
        } catch (err) {
            this.error(err);
            return false;
        }
        if (!params) {
            return false;
        }

        // Asked for, also when it then cannot be done: what says so is not to be covered either.
        var asked = true;
        try {
            if (params.cameraCapture) {
                // The Camera app, back with the photo Take Photo asked for (util/cameraCapture).
                Signals.send("onCameraCapture", params.cameraCapture);
            } else if (params.threadId !== undefined) {
                this.findThread(params.threadId);
            } else if (params.message && params.message.conversations) {
                // Tapped a notification: open the thread the message belongs to.
                this.findThread(params.message.conversations[0]);
            } else if (params.compose) {
                this.composeForLaunch(params.compose);
            } else if (params.personId || params.messageText ||
                    (params.composeRecipients && params.composeRecipients.length)) {
                this.composeForLaunch(params);
            } else if (params.target) {
                var meetingChat = urlTarget.teamsMeetingChat(params.target);
                var composeParams = meetingChat ? null : urlTarget.composeParams(params.target);
                if (meetingChat) {
                    this.findMeetingChat(meetingChat);
                } else if (composeParams) {
                    this.composeForLaunch(composeParams);
                } else {
                    asked = false;
                }
            } else {
                asked = false;
            }
        } catch (err) {
            this.error(err);
        }
        return asked;
    },

    // A new message another app asks for. Into view too: on a phone the pane is beside the list,
    // and the message was ready there with the list still showing. One that cannot be written,
    // for want of an account, leaves the chat that is open as it is.
    composeForLaunch: function (params) {
        if (!params || this.$.chatView.refuseLaunch(params)) {
            return;
        }
        if (appState.selectedThread) {
            this.selectThread(null, null);
        }
        this.$.chatView.preHandleLaunch(params);
        this.$.views.setIndex(0);   // from the preferences or the first-run screen
        if (Panels.isScreenNarrow()) {
            this.$.slidingGroup.setIndex(1);
        }
    },

    // A link to a Teams meeting (util/urlTarget): open the meeting's chat, which the account's
    // chat list has as a channel once the account is in the meeting.
    findMeetingChat: function (chat) {
        var query = {
            from: "com.palm.imchannel:1",
            where: [
                { prop: "serviceName", op: "=", val: chat.serviceName },
                { prop: "remoteId", op: "=", val: chat.channel }
            ],
            limit: 1
        };
        if (mockDb.enabled) {
            this.gotMeetingChat(null, mockDb.find(query));
            return;
        }
        this.$.meetingChatFinder.send({ query: query });
    },

    gotMeetingChat: function (inSender, inResponse) {
        var channel = inResponse && inResponse.results && inResponse.results[0];
        if (channel) {
            // As a tap on its row: join it for its history, and open (or make) its thread.
            this.$.messaging.openChannel(channel);
        } else {
            this.$.noMeetingChatDialog.show();
        }
        return true;
    },

    closeNoMeetingChatDialog: function () {
        this.$.noMeetingChatDialog.hide();
        return true;
    },

    findThread: function (threadId) {
        if (mockDb.enabled) {
            this.gotThread(null, mockDb.get([threadId]));
            return;
        }
        this.$.threadFinder.send({ ids: [threadId] });
    },

    gotThread: function (inSender, inResponse) {
        var thread = inResponse && inResponse.results && inResponse.results[0];
        if (thread) {
            this.selectThread(null, thread);
        }
        return true;
    },

    // --- window lifecycle ----------------------------------------------------------------------

    windowActivatedHandler: function () {
        appState.setAppDeactivated(false);
        if (appState.selectedThread) {
            this.clearUnreadCount(this, { threadId: appState.selectedThread._id });
        }
        return true;
    },

    windowDeactivatedHandler: function () {
        appState.setAppDeactivated(true);
        if (appState.selectedThread) {
            this.clearUnreadCount(this, { threadId: appState.selectedThread._id });
        }
        return true;
    },

    windowHiddenHandler: function () {
        if (this.$.views.getIndex() === 1) {   // the first-run screen
            return true;
        }
        this.$.messaging.windowHiddenHandler();
        this.$.chatView.windowHiddenHandler();
        this.$.appMenu.hide();
        appState.setSelectedThread(null);
        return true;
    },

    windowShownHandler: function () {
        if (this.$.views.getIndex() === 1) {   // the first-run screen
            return true;
        }
        this.$.slidingGroup.setIndex(0);
        this.$.views.setIndex(0);
        this.$.messaging.windowShownHandler();
        return true;
    },

    panelTransitionStart: function () {
        this.$.chatView.dismissPopups();
    },

    goBack: function () {
        // A picture full screen sits over everything: back closes it first.
        if (imageViewer.close()) {
            return true;
        }
        // Group Info and its menus sit over the chat: back closes them one at a time first.
        if (this.$.chatView.closeGroupInfo()) {
            return true;
        }
        // The file picker sits over the chat: back closes it, not the chat underneath.
        if (this.$.chatView.closeAttachmentPicker()) {
            return true;
        }
        if (this.$.chatView.closeSearch()) {
            return true;
        }
        if (this.$.chatView.endSelection()) {
            return true;
        }
        if (this.$.views.getIndex() !== 0) {
            this.$.views.setIndex(0);
            return true;
        }
        // On one pane, an open conversation covers the list: back leaves the conversation first.
        if (Panels.isScreenNarrow() && this.$.slidingGroup.getIndex() !== 0) {
            this.leaveThread();
            return true;
        }
        // Then out of a server's channels, as the Servers button does, or out of the archive.
        if (this.$.messaging.backToServers() || this.$.messaging.closeArchive()) {
            return true;
        }
        if (Panels.isScreenNarrow()) {
            this.leaveThread();
        }
        return true;
    },

    /**
     * Back to the list on one pane: the conversation is no longer on screen, so it must not stay
     * selected. Left selected, tapping the same thread again did nothing, and its new messages
     * got no unread badge and no alert, as it still counted as on screen.
     *
     * The selection is dropped at once so new messages count as unread; the conversation itself
     * is closed once the slide has finished, so it does not go blank while still in view.
     */
    leaveThread: function () {
        if (this.$.slidingGroup.getIndex() === 0) {
            this.closePane();   // nothing to slide, so no transition to wait for
            return;
        }
        appState.setSelectedThread(null);
        this.$.messaging.setSelection(null);
        this._closeAfterSlide = true;
        this.$.slidingGroup.setIndex(0);
    },

    panelTransitionFinish: function (inSender, inEvent) {
        if (this._closeAfterSlide && inEvent && inEvent.originator === this.$.slidingGroup &&
                this.$.slidingGroup.getIndex() === 0) {
            this.closePane();
        }
    },

    // The pane, left for the list: no chat selected, and no New Conversation kept in it either.
    // Kept, the pane went on counting as showing one, with the cursor still in its message.
    closePane: function () {
        this.selectThread(null, null);
        this.$.chatView.leaveCompose();
    },

    serviceErr: function (inSender, inError) {
        this.error("shell service failed:", inError && (inError.errorText || inError));
        return true;
    }
});
