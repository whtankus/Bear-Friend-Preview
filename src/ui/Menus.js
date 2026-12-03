import { escapeHtml, requireElement } from '../core/util.js';
import { QUESTS, LANDMARKS, BOND_RANKS } from '../systems/QuestManager.js';
import { BEAR_COLORS, BEAR_ACCESSORIES, applyBearColor, applyBearAccessory } from '../characters/Bear.js';
import { applySettings } from './Settings.js';
import { QUICK_CHAT } from '../features/chat/ChatSystem.js';

// Mock directory used by the friend search (no server yet).
const DIRECTORY = ['Mochi', 'Pip', 'Luna', 'Clover', 'Bubbles', 'Maple', 'Sunny', 'Biscuit', 'Honey Bear'];
const TITLES = { quests: '📜 Daily quests', journal: '📖 Journal & Bond', friends: '👥 Friends', chat: '💬 Bear Friends Chat', settings: '⚙️ Settings & Wardrobe' };

// The side sheet with the Daily quests, Journal, Friends and Settings panels.
// Every name that reaches innerHTML goes through escapeHtml.
export class Menus {
  constructor(game) {
    this.game = game;
    this.online = game.online;
    if (this.online) this.online.onChange = () => { if (this.current === 'friends' || this.current === 'chat') this.render(); };
    this.current = null;
    this.sheet = requireElement('sheet');
    this.body = requireElement('sh-b');
    this.title = requireElement('sh-t');
    const d = game.disposer;
    d.on(requireElement('sh-x'), 'click', () => this.close());
    d.on(this.sheet, 'click', (e) => this._onClick(e));
    d.on(this.sheet, 'input', (e) => this._onInput(e));
    d.on(this.sheet, 'keydown', (e) => {
      if (e.key === 'Enter' && e.target.id === 'chat-input') {
        e.preventDefault();
        void this._sendChat(e.target.value);
      }
    });
  }

  open(panel) {
    this.current = panel;
    this.sheet.hidden = false;
    this.title.textContent = TITLES[panel];
    this.render();
    if (panel === 'friends' && this.online?.user) void this.online.refreshSocial();
  }

  close() {
    this.current = null;
    this.sheet.hidden = true;
  }

  render() {
    const draft = this.current === 'chat' ? this.body.querySelector?.('#chat-input')?.value : null;
    if (this.current === 'quests') this.body.innerHTML = this._quests();
    else if (this.current === 'journal') this.body.innerHTML = this._journal();
    else if (this.current === 'friends') this.body.innerHTML = this._friends();
    else if (this.current === 'chat') this.body.innerHTML = this._chat();
    else if (this.current === 'settings') this.body.innerHTML = this._settings();
    if (this.current === 'chat') {
      const input = this.body.querySelector?.('#chat-input');
      if (input && draft) input.value = draft;
      const history = this.body.querySelector?.('#chat-history');
      if (history) history.scrollTop = history.scrollHeight;
    }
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

  _onlineSearchResults() {
    const online = this.online;
    if (!online.searchResults.length) return '<div class="row">No matching players found</div>';
    return online.searchResults.map((p) => '<div class="row rt"><span>🐻 <b>' + escapeHtml(p.username) + '</b></span>'
      + '<button class="pill" data-a="friend-add" data-id="' + escapeHtml(p.id) + '">Add friend</button></div>').join('');
  }

  _onlineFriends() {
    const online = this.online;
    if (!online?.enabled) return '<div class="row"><b>Online services unavailable</b><small>The game is still playable offline. Check your connection and reload to enable accounts and friends.</small></div>';
    if (!online.user) {
      return '<div class="row"><b>Sign in required</b><small>Return to the welcome screen to log in before entering Bear-Friend.</small></div>';
    }
    const profile = online.profile || {};
    const incoming = online.incoming.length
      ? '<b>Friend requests</b>' + online.incoming.map((r) => {
        const p = online.requestProfiles?.find((x) => x.id === r.sender_id);
        return '<div class="row rt"><span>🐻 <b>' + escapeHtml(p?.username || 'Player') + '</b></span><span><button class="pill" data-a="friend-accept" data-id="' + r.id + '">Accept</button> <button class="pill g" data-a="friend-decline" data-id="' + r.id + '">Decline</button></span></div>';
      }).join('')
      : '<small>No pending friend requests.</small>';
    const friends = online.friends.length
      ? online.friends.map((p) => {
        const nearby = this.game.chat?.isNear(p.id);
        const muted = this.game.chat?.muted.has(p.id);
        const hosting = online.onlineWorlds?.get(p.id);
        const statusText = nearby ? '🟢 nearby' : (hosting ? '🏡 hosting world' : (online.onlineIds?.has(p.id) ? '🟢 online' : '⚪ offline'));
        const actionBtn = nearby
          ? '<button class="pill" data-a="chat-open" data-id="' + p.id + '">' + (muted ? 'Chat (muted)' : 'Chat') + '</button>'
          : (hosting && !online.worldChannel
            ? '<button class="pill" data-a="world-join" data-id="' + p.id + '">Join world</button>'
            : (online.worldRole === 'guest' ? '' : '<button class="pill" data-a="world-invite" data-id="' + p.id + '">Invite to world</button>'));
        return '<div class="row"><div class="rt"><span>🐻 <b>' + escapeHtml(p.username) + '</b> <small>' + statusText + '</small></span>' + actionBtn + '</div></div>';
      }).join('')
      : '<div class="row">No friends yet. Search for a username above.</div>';
    const invitations = online.invites.filter((i) => i.guest_id === online.user.id && i.status === 'pending' && Date.parse(i.expires_at) > Date.now());
    const inviteHtml = invitations.length
      ? '<b>World invitations</b>' + invitations.map((i) => '<div class="row rt"><span>🏡 Invitation to join a friend</span><span><button class="pill" data-a="world-accept" data-id="' + i.id + '">Join</button> <button class="pill g" data-a="world-decline" data-id="' + i.id + '">Decline</button></span></div>').join('')
      : '';
    const outgoing = online.outgoing.length ? '<small>' + online.outgoing.length + ' friend request(s) awaiting a reply.</small>' : '';
    const worldStatus = online.worldChannel
      ? '<div class="row rt"><span>🌍 ' + (online.worldRole === 'host' ? 'Hosting a shared world' : 'Visiting a friend’s world') + '</span><button class="pill g" data-a="world-leave">Leave world</button></div>'
      : '<div class="row rt"><span>🌍 Playing solo</span><button class="pill" data-a="world-host">Open world to friends</button></div>';
    return '<div class="row rt"><span>Signed in as <b>@' + escapeHtml(profile.username || 'loading') + '</b></span><button class="pill g" data-a="auth-signout">Log out</button></div>' + worldStatus
      + '<input type="search" id="fs" placeholder="Search by username…" autocomplete="off"><div id="fres"><small>Enter at least 2 characters to search.</small></div>'
      + incoming + outgoing + '<b>Friends</b>' + friends + inviteHtml
      + '<div id="online-msg" class="row">' + escapeHtml(online.message || '') + '</div>'
      + '<small>World invitations expire after five minutes. Joining a friend places your bear in their current room or meadow.</small>';
  }

  _friends() {
    return this.online ? this._onlineFriends() : '<div class="row">Online services are unavailable.</div>';
  }

  _chat() {
    const chat = this.game.chat, friend = chat.activeFriend;
    if (!friend) return '<div class="row">Choose a nearby Bear Friend to start chatting.</div><button class="pill g" data-a="chat-back">Back to friends</button>';
    const messages = chat.messages.map((m) => {
      const own = m.sender_id === this.online.user?.id;
      return '<div class="chat-line ' + (own ? 'own' : 'theirs') + '"><small>' + (own ? 'You' : escapeHtml(friend.username)) + '</small><div>' + escapeHtml(m.message) + '</div></div>';
    }).join('') || '<div class="chat-empty">Say hello to your friend!</div>';
    const near = chat.isNear(friend.id);
    const muted = chat.muted.has(friend.id);
    return '<div class="chat-head"><button class="pill g" data-a="chat-back">← Friends</button><b>🐻 @' + escapeHtml(friend.username) + '</b><span class="chat-near">' + (near ? 'Nearby' : 'Out of range') + '</span></div>'
      + '<div class="chat-safety">Friends-only chat · Messages appear above nearby bears and fade after a few seconds.</div>'
      + '<div class="chat-history" id="chat-history">' + messages + '</div>'
      + '<b class="chat-quick-label">Quick chat</b><div class="chat-quick">' + QUICK_CHAT.map((phrase, i) => '<button type="button" class="pill g" data-a="chat-quick" data-i="' + i + '">' + escapeHtml(phrase) + '</button>').join('') + '</div>'
      + (muted ? '<div class="row">You have muted this player. Unmute to see their chat bubbles.</div>' : '')
      + '<div class="chat-compose"><input id="chat-input" type="text" maxlength="60" placeholder="Write a kind message…" autocomplete="off"' + (!near ? ' disabled' : '') + '><button class="pill" data-a="chat-send"' + (!near ? ' disabled' : '') + '>Send</button></div>'
      + '<div class="chat-actions"><button class="pill g" data-a="chat-mute">' + (muted ? 'Unmute' : 'Mute') + '</button><button class="pill g" data-a="chat-report"' + (!chat.messages.length ? ' disabled' : '') + '>Report</button><button class="pill g" data-a="chat-block">Block</button></div>'
      + '<small class="chat-safety">No links, email addresses or phone numbers. Keep messages under 60 characters. Please be respectful.</small>';
  }

  async _sendChat(text) {
    const input = this.body.querySelector('#chat-input');
    if (input) input.value = '';
    try {
      await this.game.chat.send(text);
    } catch (error) {
      this.game.online.message = error?.message || 'Message could not be sent.';
      this.render();
    }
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

  async _onClick(e) {
    const g = this.game, Q = g.save.data, b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a, n = b.dataset.n;
    if (a.startsWith('chat-')) {
      const chat = g.chat;
      const friend = chat.activeFriend;
      try {
        if (a === 'chat-open') {
          const target = this.online.friends.find((p) => p.id === b.dataset.id);
          if (!target) throw new Error('This player is no longer in your friends list.');
          await chat.open(target);
          this.current = 'chat';
          this.title.textContent = '💬 @' + target.username;
        } else if (a === 'chat-back') {
          chat.activeFriend = null;
          this.current = 'friends';
          this.title.textContent = TITLES.friends;
        } else if (a === 'chat-send') {
          await this._sendChat(this.body.querySelector('#chat-input')?.value || '');
          return;
        } else if (a === 'chat-quick') {
          const phrase = QUICK_CHAT[Number(b.dataset.i)];
          if (phrase) await chat.send(phrase);
        } else if (a === 'chat-mute') {
          chat.toggleMute(friend.id);
        } else if (a === 'chat-block') {
          if (!window.confirm('Block this player? They will no longer be able to chat with you.')) return;
          await chat.block(friend.id);
          this.current = 'friends';
          this.title.textContent = TITLES.friends;
        } else if (a === 'chat-report') {
          const last = [...chat.messages].reverse().find((m) => m.sender_id === friend.id);
          if (!last) throw new Error('There is no message to report yet.');
          await chat.report(friend.id, last.id);
          this.online.message = 'Report sent. Thank you for helping keep Bear-Friend safe.';
        }
      } catch (error) {
        this.online.message = error?.message || 'Chat action failed.';
      }
      this.render();
      return;
    }
    if (a.startsWith('auth-') || a.startsWith('friend-') || a.startsWith('world-')) {
      const online = this.online;
      const value = (id) => this.body.querySelector('#' + id)?.value || '';
      try {
        online.message = '';
        if (a === 'auth-signup') await online.signUp({ email: value('auth-email'), password: value('auth-password'), username: value('auth-username') });
        else if (a === 'auth-signin') await online.signIn({ email: value('auth-email'), password: value('auth-password') });
        else if (a === 'auth-signout') await online.signOut();
        else if (a === 'world-leave') { await online.leaveWorld(true); online.message = 'You left the shared world.'; }
        else if (a === 'world-host') await online.hostWorld();
        else if (a === 'world-join') await online.joinFriendWorld(b.dataset.id);
        else if (a === 'friend-add') await online.sendFriendRequest(b.dataset.id);
        else if (a === 'friend-accept') await online.respondFriendRequest(b.dataset.id, 'accepted');
        else if (a === 'friend-decline') await online.respondFriendRequest(b.dataset.id, 'declined');
        else if (a === 'world-invite') await online.inviteToWorld(b.dataset.id);
        else if (a === 'world-accept' || a === 'world-decline') {
          const invite = online.invites.find((item) => item.id === b.dataset.id);
          if (!invite) throw new Error('This invitation is no longer available.');
          await online.respondWorldInvite(invite, a === 'world-accept' ? 'accepted' : 'declined');
        }
      } catch (error) {
        online.message = error?.message || 'Something went wrong. Please try again.';
      }
      this.render();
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
    if (t.id === 'chat-input') {
      this.game.chat?.sendTyping();
    }
    else if (t.id === 'fs') {
      const results = requireElement('fres');
      if (t.value.trim().length < 2) { results.innerHTML = '<small>Enter at least 2 characters to search.</small>'; return; }
      results.innerHTML = '<small>Searching…</small>';
      this.online.search(t.value).then(() => {
        if (this.current === 'friends' && requireElement('fs')?.value === t.value) {
          requireElement('fres').innerHTML = this._onlineSearchResults();
        }
      }).catch((error) => { results.textContent = error.message || 'Search failed.'; });
    }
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
