import { escapeHtml, requireElement } from '../core/util.js';
import { QUESTS, LANDMARKS, BOND_RANKS } from '../systems/QuestManager.js';
import { BEAR_COLORS, BEAR_ACCESSORIES, applyBearColor, applyBearAccessory } from '../characters/Bear.js';
import { applySettings } from './Settings.js';

// Mock directory used by the friend search (no server yet).
const DIRECTORY = ['Mochi', 'Pip', 'Luna', 'Clover', 'Bubbles', 'Maple', 'Sunny', 'Biscuit', 'Honey Bear'];
const TITLES = { quests: '📜 Daily quests', journal: '📖 Journal & Bond', friends: '👥 Friends & Chat', multiplayer: '🌐 Multiplayer World', settings: '⚙️ Settings & Wardrobe' };
const QUICK_CHATS = ['Hi! 🐻', 'Explore? 🌸', 'Meet at pond! 🪷', 'Campfire? 🔥'];
const MOCHI_REPLIES = [
  'Yay, I am right behind you! 🐾',
  'The meadow looks so pretty today! 🌸',
  'Ooh, let us check the pond ducks! 🦆',
  'Warm berries and cosy vibes! 🍓',
];

// The side sheet with the Daily quests, Journal, Friends and Settings panels.
// Every name that reaches innerHTML goes through escapeHtml.
export class Menus {
  constructor(game) {
    this.game = game;
    this.current = null;
    this._chat = [{ from: 'Mochi', text: 'Welcome to Bear Meadow! Tap a quick reply or type a message. 🐻', me: false }];
    this.sheet = requireElement('sheet');
    this.body = requireElement('sh-b');
    this.title = requireElement('sh-t');
    this.tools = typeof document !== 'undefined' ? document.getElementById('tools') : null;
    const d = game.disposer;
    d.on(requireElement('sh-x'), 'click', () => this.close());
    d.on(this.sheet, 'click', (e) => this._onClick(e));
    d.on(this.sheet, 'input', (e) => this._onInput(e));
    d.on(this.sheet, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && e.target && e.target.id === 'chat-in') {
        e.preventDefault();
        this._sendChat(e.target.value);
        e.target.value = '';
      } else if (e.key === 'Escape') {
        this.close();
      }
    });
    d.on(this.sheet, 'pointerdown', (e) => e.stopPropagation());
    if (typeof window !== 'undefined' && window.addEventListener) {
      d.on(window, 'pointerdown', (e) => {
        if (!this.current || this.sheet.hidden) return;
        const target = e.target;
        if (this.sheet.contains && this.sheet.contains(target)) return;
        if (this.tools && this.tools.contains && this.tools.contains(target)) return;
        this.close();
      });
    }
  }

  _syncTools() {
    if (!this.tools || !this.tools.querySelectorAll) return;
    this.tools.querySelectorAll('[data-p]').forEach((btn) => {
      if (btn.classList) btn.classList.toggle('active', btn.dataset.p === this.current);
    });
  }

  open(panel) {
    this.current = panel;
    this.sheet.hidden = false;
    this.title.textContent = TITLES[panel];
    this._syncTools();
    this.render();
  }

  close() {
    this.current = null;
    this.sheet.hidden = true;
    this._syncTools();
  }

  render() {
    if (this.current === 'quests') this.body.innerHTML = this._quests();
    else if (this.current === 'journal') this.body.innerHTML = this._journal();
    else if (this.current === 'friends' && this.game.online?.enabled) this.body.innerHTML = this._multiplayer();
    else if (this.current === 'friends') this.body.innerHTML = this._friends();
    else if (this.current === 'multiplayer') this.body.innerHTML = this._multiplayer();
    else if (this.current === 'settings') this.body.innerHTML = this._settings();
  }

  _quests() {
    const Q = this.game.save.data;
    return QUESTS.map((q) => {
      const v = Math.min(q.n, Q.p[q.k] || 0), done = v >= q.n, claimed = Q.c[q.id];
      return '<div class="row"><div class="rt"><b>' + q.t + '</b><span>' + (claimed ? '✓ Done' : '+' + q.r + ' 🌸') + '</span></div>'
        + '<div class="bar"><i style="width:' + v / q.n * 100 + '%"></i></div>'
        + '<div class="rs"><small>' + v + '/' + q.n + '</small>'
        + (done && !claimed ? '<button class="pill" data-a="claim" data-id="' + q.id + '">Claim</button>' : '') + '</div></div>';
    }).join('') + '<small>Quests reset every day.</small>';
  }

  _journal() {
    const g = this.game, Q = g.save.data;
    const bond = Q.bond || 0;
    const rank = g.quests.bondRank();
    const nextRank = BOND_RANKS.find((r) => r.min > bond);
    const bondPct = nextRank ? Math.min(100, ((bond - rank.min) / (nextRank.min - rank.min)) * 100) : 100;
    const disc = Q.disc || {};
    const foundCount = LANDMARKS.filter((l) => disc[l.id]).length;
    const today = new Date().toDateString();
    const mailDone = !!(Q.mail && Q.mail[today]);
    const card = g.interaction ? g.interaction.todayPostcard() : null;

    return '<div class="row"><div class="rt"><b>🐻‍❄️ Companion Bond</b><span>' + escapeHtml(rank.label) + '</span></div>'
      + '<div class="bar"><i style="width:' + bondPct + '%"></i></div>'
      + '<small>' + bond + (nextRank ? ' / ' + nextRank.min + ' bond to ' + escapeHtml(nextRank.label) : ' bond (Max rank!)') + ' · Pet or feed berries to Mochi &amp; Bunny!</small></div>'
      + '<div class="row"><div class="rt"><b>📬 Today\'s Postcard</b><span>' + (mailDone ? '✓ Checked' : 'Unread!') + '</span></div>'
      + (mailDone && card
        ? '<small>From <b>' + escapeHtml(card.from) + '</b>: “' + escapeHtml(card.text) + '”</small>'
        : '<small>Visit the blue mailbox outside Bear Home and press F to read today\'s postcard (+3 🌸).</small>')
      + '</div>'
      + '<b>🗺️ Meadow Landmarks (' + foundCount + '/' + LANDMARKS.length + ')</b>'
      + LANDMARKS.map((lm) => {
        const ok = !!disc[lm.id];
        return '<div class="row"><div class="rt"><span>' + lm.icon + ' <b>' + lm.name + '</b></span><span>' + (ok ? '✓ Found' : '+' + lm.reward + ' 🌸') + '</span></div>'
          + '<small>' + (ok ? 'Discovered!' : lm.hint) + '</small></div>';
      }).join('');
  }

  _searchResults(query) {
    const Q = this.game.save.data;
    const found = DIRECTORY.filter((n) => n.toLowerCase().includes(query.toLowerCase()) && !Q.fr.includes(n) && n !== Q.name).slice(0, 5);
    if (!found.length) return '<div class="row">No bears found</div>';
    return found.map((n) => '<div class="row rt"><span>🐻 ' + escapeHtml(n) + '</span>'
      + (Q.sent[n] ? '<span>Requested ✓</span>' : '<button class="pill" data-a="add" data-n="' + escapeHtml(n) + '">Add</button>') + '</div>').join('');
  }

  _chatMsgHtml(m) {
    return '<div class="chat-msg' + (m.me ? ' me' : '') + '"><b>' + escapeHtml(m.from) + '</b><span>' + escapeHtml(m.text) + '</span></div>';
  }

  _sendChat(raw) {
    const text = (raw || '').trim().slice(0, 120);
    if (!text) return;
    const g = this.game, me = { from: g.save.data.name || 'Bear', text, me: true };
    this._chat.push(me);
    if (this._chat.length > 40) this._chat.shift();
    this._appendChatDom(me);
    g.audio.tone(740, .05, .04);
    g.disposer.timeout(() => {
      const reply = { from: 'Mochi', text: MOCHI_REPLIES[this._chat.length % MOCHI_REPLIES.length], me: false };
      this._chat.push(reply);
      if (this._chat.length > 40) this._chat.shift();
      if (this.current === 'friends') this._appendChatDom(reply);
    }, 320);
  }

  _appendChatDom(m) {
    if (typeof document === 'undefined') return;
    const log = document.getElementById('chat-log');
    if (!log) return;
    if (typeof log.insertAdjacentHTML === 'function') {
      log.insertAdjacentHTML('beforeend', this._chatMsgHtml(m));
    } else {
      log.innerHTML += this._chatMsgHtml(m);
    }
    log.scrollTop = log.scrollHeight;
  }

  _friends() {
    const Q = this.game.save.data;
    return '<div class="chat-box">'
      + '<div id="chat-log" class="chat-log">' + this._chat.map((m) => this._chatMsgHtml(m)).join('') + '</div>'
      + '<div class="chat-quick">' + QUICK_CHATS.map((q) => '<button type="button" class="pill g chat-q" data-a="qchat" data-t="' + escapeHtml(q) + '">' + escapeHtml(q) + '</button>').join('') + '</div>'
      + '<div class="chat-row"><input type="text" id="chat-in" placeholder="Type fast to friends... (Enter)" maxlength="120" autocomplete="off"><button type="button" class="pill" data-a="chat">Send</button></div>'
      + '</div>'
      + '<input type="search" id="fs" placeholder="Search players" autocomplete="off"><div id="fres">' + this._searchResults('') + '</div>'
      + (Q.rq.length ? '<b>Friend requests</b>' + Q.rq.map((n) => '<div class="row rt"><span>🐻 ' + escapeHtml(n) + '</span><span>'
        + '<button class="pill" data-a="acc" data-n="' + escapeHtml(n) + '">Accept</button> '
        + '<button class="pill g" data-a="dec" data-n="' + escapeHtml(n) + '">✕</button></span></div>').join('') : '')
      + '<b>Friends</b>'
      + (Q.fr.length ? Q.fr.map((n) => '<div class="row rt"><span>🐻 ' + escapeHtml(n) + '</span><small>' + (n === 'Mochi' ? '🟢 online' : '⚪ offline') + '</small></div>').join('') : '<div class="row">No friends yet</div>')
      + '<small>Local companion chat preview · real-time server sync arrives with multiplayer.</small>';
  }

  _multiplayer() {
    const online = this.game.online;
    if (!online?.enabled) {
      return '<div class="row"><b>Online features unavailable</b><p>Check your connection and reload Bear-Friend.</p></div>';
    }
    if (!online.user) {
      return '<div class="row"><b>Meet your friends in Bear-Friend</b><p>Sign in or create an account to join shared worlds.</p></div>'
        + (online.message ? '<div class="mp-error">' + escapeHtml(online.message) + '</div>' : '')
        + '<label class="mp-label" for="mp-username">Username</label><input id="mp-username" type="text" maxlength="20" autocomplete="username" placeholder="your_username">'
        + '<label class="mp-label" for="mp-password">Password</label><input id="mp-password" type="password" maxlength="72" autocomplete="current-password" placeholder="At least 8 characters">'
        + '<div class="mp-actions"><button class="pill" data-a="mp-login">Sign in</button><button class="pill g" data-a="mp-signup">Create account</button></div>'
        + '<small>Passwords are handled by Supabase Auth. Do not share your password with other players.</small>';
    }

    const profile = online.profile || {};
    const room = online.worldRoom;
    const roomId = online.worldRoomId;
    const inviteRows = online.invites.filter((item) => item.guest_id === online.user.id && item.status === 'pending' && Date.parse(item.expires_at) > Date.now());
    const members = this.roomMembers || [];
    const publicRooms = this.publicRooms || [];
    const friends = online.friends || [];
    let html = '<div class="mp-account"><div><b>@' + escapeHtml(profile.username || 'bear') + '</b><small> · ' + (online.onlineIds.size || 1) + ' online friends</small></div><button class="pill g" data-a="mp-signout">Sign out</button></div>';
    if (online.message) html += '<div class="mp-notice">' + escapeHtml(online.message) + '</div>';

    if (inviteRows.length) {
      html += '<b>Room invitations</b>' + inviteRows.map((item) => {
        const host = friends.find((friend) => friend.id === item.host_id);
        return '<div class="row mp-room"><span>🏡 @' + escapeHtml(host?.username || 'friend') + ' invited you</span>'
          + '<button class="pill" data-a="mp-accept" data-id="' + escapeHtml(item.id) + '">Join</button></div>';
      }).join('');
    }

    if (roomId) {
      html += '<div class="row"><div class="mp-room-head"><b>🏡 ' + escapeHtml(room?.name || 'Shared world') + '</b><span class="mp-live">● Connected</span></div>'
        + '<div class="mp-code-row"><div><small>Room invitation code</small><strong class="mp-code">' + escapeHtml(room?.room_code || '------') + '</strong></div>'
        + '<button class="pill g" data-a="mp-copy-code">Copy code</button></div>'
        + '<small>' + escapeHtml(room?.visibility || 'private') + ' · ' + members.length + '/' + (room?.capacity || 8) + ' players</small>'
        + '<button class="pill g" data-a="mp-refresh-members">Refresh players</button> '
        + '<button class="pill g" data-a="mp-leave">Leave world</button></div>';
      html += '<b>Players in this world</b>' + (members.length ? members.map((member) => {
        const self = member.user_id === online.user.id;
        return '<div class="row mp-player"><span>🐻 <b>@' + escapeHtml(member.username || 'bear') + '</b> ' + (member.role === 'owner' ? '👑' : '') + (self ? ' <small>(you)</small>' : '') + '</span>'
          + (!self && room?.owner_id === online.user.id ? '<button class="pill g" data-a="mp-kick" data-id="' + escapeHtml(member.user_id) + '">Remove</button>' : '')
          + '</div>';
      }).join('') : '<div class="row">No member list loaded yet.</div>');
      html += '<div class="mp-chat"><div class="mp-section-head"><b>Room chat</b><small>Stored for this room</small></div><div class="mp-chat-log">'
        + (this.game.chat?.roomMessages || []).map((message) => '<div class="chat-msg' + (message.sender_id === online.user.id ? ' me' : '') + '"><b>' + escapeHtml(message.username || 'Bear') + '</b><span>' + escapeHtml(message.message) + '</span><small class="mp-time">' + escapeHtml(new Date(message.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})) + '</small></div>').join('')
        + '</div><div class="chat-row"><input id="mp-room-chat" type="text" maxlength="240" placeholder="Say something kind…"><button class="pill" data-a="mp-room-send">Send</button></div></div>';
    } else {
      html += '<b>Create a world</b><div class="row"><label class="mp-label" for="mp-room-name">Room name</label><input id="mp-room-name" type="text" maxlength="32" value="' + escapeHtml((profile.username || 'Bear') + '’s Meadow') + '">'
        + '<div class="mp-fields"><label>Visibility<select id="mp-visibility"><option value="private">Private · invite code</option><option value="public">Public · discoverable</option></select></label>'
        + '<label>Players<select id="mp-capacity"><option>4</option><option selected>8</option><option>12</option><option>16</option></select></label></div>'
        + '<button class="pill" data-a="mp-create">Create room</button></div>'
        + '<b>Join a world</b><div class="row"><div class="chat-row"><input id="mp-room-code" type="text" maxlength="6" placeholder="Six-character code" autocapitalize="characters"><button class="pill" data-a="mp-join">Join</button></div></div>'
        + '<div class="mp-section-head"><b>Public rooms</b><button class="pill g" data-a="mp-public">Refresh</button></div>'
        + (publicRooms.length ? publicRooms.map((item) => '<div class="row mp-room"><span><b>' + escapeHtml(item.name) + '</b><small>@' + escapeHtml(item.owner_name || 'Bear') + ' · ' + item.player_count + '/' + item.capacity + ' · ' + escapeHtml(item.world_id) + '</small></span><button class="pill" data-a="mp-join-public" data-code="' + escapeHtml(item.room_code) + '">Join</button></div>').join('') : '<div class="row"><small>No public rooms loaded. Tap Refresh to discover active rooms.</small></div>');
    }

    html += '<b>Friends</b><div class="chat-row"><input id="mp-search" type="search" placeholder="Find a player by username" autocomplete="off"><button class="pill g" data-a="mp-search">Search</button></div>';
    html += (this.searchResults || []).map((friend) => {
      const known = friends.some((item) => item.id === friend.id);
      const onlineNow = online.onlineIds.has(friend.id);
      return '<div class="row mp-player"><span>🐻 <b>@' + escapeHtml(friend.username || friend.display_name || 'Bear') + '</b><small> · ' + (onlineNow ? 'online' : 'offline') + '</small></span>'
        + (known ? (roomId ? '<button class="pill g" data-a="mp-invite" data-id="' + escapeHtml(friend.id) + '">Invite</button>' : '') : '<button class="pill" data-a="mp-add-friend" data-id="' + escapeHtml(friend.id) + '">Add friend</button>') + '</div>';
    }).join('');
    html += friends.length ? friends.map((friend) => '<div class="row mp-player"><span>🐻 <b>@' + escapeHtml(friend.username || 'Bear') + '</b><small> · ' + (online.onlineIds.has(friend.id) ? 'online' : 'offline') + '</small></span>'
      + (roomId ? '<button class="pill g" data-a="mp-invite" data-id="' + escapeHtml(friend.id) + '">Invite</button>' : '') + '</div>').join('') : '<div class="row"><small>Send friend requests by searching for a username above.</small></div>';

    if (online.incoming.length) {
      html += '<b>Incoming friend requests</b>' + online.incoming.map((request) => {
        const sender = online.requestProfiles?.find((item) => item.id === request.sender_id);
        return '<div class="row mp-player"><span>@' + escapeHtml(sender?.username || 'Bear') + '</span><span><button class="pill" data-a="mp-friend-accept" data-id="' + escapeHtml(request.id) + '">Accept</button> <button class="pill g" data-a="mp-friend-decline" data-id="' + escapeHtml(request.id) + '">Decline</button></span></div>';
      }).join('');
    }

    if (this.game.chat?.activeFriend) {
      const active = this.game.chat.activeFriend;
      html += '<div class="mp-chat"><div class="mp-section-head"><b>Private chat · @' + escapeHtml(active.username || 'friend') + '</b><button class="pill g" data-a="mp-dm-close">Close</button></div>'
        + '<div class="mp-chat-log">' + this.game.chat.messages.map((message) => '<div class="chat-msg' + (message.sender_id === online.user.id ? ' me' : '') + '"><b>' + (message.sender_id === online.user.id ? 'You' : escapeHtml(active.username || 'Friend')) + '</b><span>' + escapeHtml(message.message) + '</span></div>').join('') + '</div>'
        + '<div class="chat-row"><input id="mp-dm-input" type="text" maxlength="60" placeholder="Private message"><button class="pill" data-a="mp-dm-send">Send</button></div></div>';
    }
    return html;
  }

  async _runMultiplayerAction(action, button) {
    const online = this.game.online;
    const roomService = this.game.rooms;
    const value = (id) => typeof document !== 'undefined' ? document.getElementById(id)?.value : '';
    const setMessage = (message) => { online.message = message; };
    try {
      if (action === 'mp-login') await online.signIn({ username: value('mp-username'), password: value('mp-password') });
      else if (action === 'mp-signup') await online.signUp({ username: value('mp-username'), password: value('mp-password') });
      else if (action === 'mp-signout') await online.signOut();
      else if (action === 'mp-create') {
        const visibility = value('mp-visibility') || 'private';
        await roomService.create({ name: value('mp-room-name'), visibility, capacity: Number(value('mp-capacity') || 8), worldId: 'meadow' });
        this.roomMembers = await roomService.members();
      } else if (action === 'mp-join') {
        await roomService.join(value('mp-room-code'));
        this.roomMembers = await roomService.members();
      } else if (action === 'mp-join-public') {
        await roomService.join(button.dataset.code);
        this.roomMembers = await roomService.members();
      } else if (action === 'mp-public') {
        this.publicRooms = await roomService.listPublic();
      } else if (action === 'mp-leave') {
        await roomService.leave();
        this.roomMembers = [];
        this.publicRooms = [];
      } else if (action === 'mp-refresh-members') {
        this.roomMembers = await roomService.members();
      } else if (action === 'mp-kick') {
        await roomService.kick(button.dataset.id);
        this.roomMembers = await roomService.members();
      } else if (action === 'mp-invite') {
        await online.inviteToWorld(button.dataset.id);
      } else if (action === 'mp-accept') {
        const invite = online.invites.find((item) => item.id === button.dataset.id);
        if (!invite) throw new Error('Invitation has expired or is no longer available.');
        await online.respondWorldInvite(invite, 'accepted');
        this.roomMembers = await roomService.members();
      } else if (action === 'mp-add-friend') {
        await online.sendFriendRequest(button.dataset.id);
      } else if (action === 'mp-friend-accept') {
        await online.respondFriendRequest(button.dataset.id, 'accepted');
      } else if (action === 'mp-friend-decline') {
        await online.respondFriendRequest(button.dataset.id, 'declined');
      } else if (action === 'mp-search') {
        this.searchResults = await online.search(value('mp-search'));
      } else if (action === 'mp-room-send') {
        await this.game.chat.sendRoom(value('mp-room-chat'));
      } else if (action === 'mp-dm-open') {
        const friend = online.friends.find((item) => item.id === button.dataset.id);
        if (!friend) throw new Error('Friend not found.');
        await this.game.chat.open(friend);
      } else if (action === 'mp-dm-close') {
        this.game.chat.activeFriend = null;
        this.game.chat.messages = [];
      } else if (action === 'mp-dm-send') {
        await this.game.chat.send(value('mp-dm-input'));
      } else if (action === 'mp-copy-code') {
        const code = online.worldRoom?.room_code;
        if (!code) throw new Error('No room code is available.');
        await navigator.clipboard?.writeText(code);
        setMessage('Room code copied.');
      }
      online.message = '';
    } catch (error) {
      setMessage(error?.message || 'That multiplayer action failed.');
    }
    this.render();
  }

  _settings() {
    const Q = this.game.save.data;
    const currentAcc = Q.acc || 0;
    const toggle = (k, l) => '<label class="row rt"><span>' + l + '</span><input type="checkbox" data-s="' + k + '" ' + (Q.set[k] ? 'checked' : '') + '></label>';
    const range = (k, l, a, b, st) => '<div class="row"><span>' + l + '</span><input type="range" data-s="' + k + '" min="' + a + '" max="' + b + '" step="' + st + '" value="' + Q.set[k] + '" style="width:100%"></div>';
    return '<div class="row"><span>Name</span><input type="text" data-name maxlength="12" value="' + escapeHtml(Q.name) + '"></div>'
      + '<div class="row"><span>Bear colour</span><br>' + BEAR_COLORS.map((f, i) => '<span class="sw' + (Q.fur === i ? ' on' : '') + '" data-a="fur" data-i="' + i + '" style="background:' + f[0] + '"></span>').join('') + '</div>'
      + '<div class="row"><span>Bear accessory (unlock with 🌸)</span><div class="acc-grid">'
      + BEAR_ACCESSORIES.map((acc, i) => {
        const unlocked = Q.cp >= acc.req;
        const cls = 'acc-btn' + (currentAcc === i ? ' on' : '') + (!unlocked ? ' lock' : '');
        return '<button type="button" class="' + cls + '" data-a="acc" data-i="' + i + '"' + (!unlocked ? ' disabled' : '') + '>'
          + '<span>' + acc.icon + ' ' + acc.name + '</span>'
          + '<small>' + (unlocked ? (currentAcc === i ? '✓' : '') : '🔒 ' + acc.req) + '</small></button>';
      }).join('')
      + '</div></div>'
      + toggle('snd', 'Sound effects') + toggle('mus', 'Music') + range('vol', 'Volume', 0, 1, .05) + range('sens', 'Camera speed', .5, 2, .1)
      + toggle('cyc', 'Day and night cycle') + range('tod', 'Time of day', 0, 1, .01) + toggle('sh', 'Shadows') + toggle('hq', 'Sharp graphics');
  }

  _onClick(e) {
    const g = this.game, Q = g.save.data, b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a, n = b.dataset.n;
    if (a === 'chat') {
      const inp = typeof document !== 'undefined' ? document.getElementById('chat-in') : null;
      if (inp) { this._sendChat(inp.value); inp.value = ''; inp.focus(); }
      return;
    }
    if (a === 'qchat') {
      this._sendChat(b.dataset.t || '');
      return;
    }
    if (a.startsWith('mp-')) {
      void this._runMultiplayerAction(a, b);
      return;
    }
    g.audio.tone(660, .06, .04);
    if (a === 'claim') g.quests.claim(b.dataset.id);
    else if (a === 'add') Q.sent[n] = 1;
    else if (a === 'acc' && b.dataset.i !== undefined) {
      const idx = +b.dataset.i;
      const spec = BEAR_ACCESSORIES[idx];
      if (spec && Q.cp >= spec.req) {
        Q.acc = idx;
        applyBearAccessory(g.playerBear, idx);
      }
    }
    else if (a === 'acc') { Q.rq = Q.rq.filter((x) => x !== n); Q.fr.push(n); g.audio.notes([659, 784, 988], .1, .05); }
    else if (a === 'dec') Q.rq = Q.rq.filter((x) => x !== n);
    else if (a === 'fur') { Q.fur = +b.dataset.i; applyBearColor(g.playerBear, Q.fur); }
    g.save.save();
    g.hud.refresh();
    this.render();
  }

  _onInput(e) {
    const g = this.game, Q = g.save.data, t = e.target;
    if (t.id === 'fs') requireElement('fres').innerHTML = this._searchResults(t.value);
    else if (t.id === 'mp-dm-input') g.chat?.sendTyping();
    else if (t.dataset.s) {
      Q.set[t.dataset.s] = t.type === 'checkbox' ? (t.checked ? 1 : 0) : +t.value;
      applySettings(g);
      g.save.save();
    } else if (t.dataset.name !== undefined) {
      Q.name = t.value.slice(0, 12) || 'Bear';
      g.save.save();
      g.hud.refresh();
    }
  }
}
