import assert from 'node:assert/strict';
import { ChatSystem, QUICK_CHAT } from '../../src/features/chat/ChatSystem.js';

class FakeElement {
  constructor() { this.children = []; this.style = {}; this.dataset = {}; this.className = ''; this.textContent = ''; }
  appendChild(child) { this.children.push(child); return child; }
  remove() { this.removed = true; }
}
globalThis.document = {
  body: new FakeElement(),
  createElement: () => new FakeElement(),
};
globalThis.innerWidth = 900;
globalThis.innerHeight = 600;

const remote = { root: { position: { x: 3, y: 0, z: 4 } } };
const calls = [];
const online = {
  user: { id: 'local-user' },
  worldChannel: { send: async (event) => { calls.push({ typing: event }); } },
  worldRoomId: 'room-123',
  remotePlayers: new Map([['friend-user', remote]]),
  client: { functions: { invoke: async (name, options) => {
    calls.push({ name, body: options.body });
    if (options.body.action === 'history') return { data: { messages: [] }, error: null };
    return { data: { message: { id: 'message-1', sender_id: 'local-user', recipient_id: 'friend-user', message: options.body.message, created_at: new Date().toISOString() } }, error: null };
  } } },
};
const game = {
  online,
  player: { ix: 0, iz: 0 },
  playerBear: { root: {} },
  camera: {},
  menus: { render() {} },
};
const chat = new ChatSystem(game);
assert.equal(QUICK_CHAT.length, 6);
assert.equal(chat.isNear('friend-user'), true);
assert.equal(chat.isNear('missing-user'), false);

await chat.open({ id: 'friend-user', username: 'Mochi' });
chat.sendTyping();
assert.equal(calls.at(-1).typing.event, 'typing');
chat.receiveTyping({ from: 'friend-user', to: 'local-user' });
assert.equal(chat.bubbles.get('friend-user').element.textContent, '🐾 typing…');
const sent = await chat.send('Hello, friend!');
assert.equal(sent.message, 'Hello, friend!');
assert.equal(calls.at(-1).name, 'bear-chat');
assert.equal(calls.at(-1).body.action, 'send');
assert.equal(chat.messages.length, 1);
assert.equal(chat.bubbles.has('local-user'), true);

chat.receive({ from: 'friend-user', to: 'local-user', id: 'incoming-1', message: 'Hi there!' });
assert.equal(chat.bubbles.has('friend-user'), true);
assert.equal(chat.messages.length, 2);
chat.toggleMute('friend-user');
chat.receive({ from: 'friend-user', to: 'local-user', id: 'incoming-2', message: 'Muted message' });
assert.equal(chat.messages.length, 2);

remote.root.position.x = 40;
assert.equal(chat.isNear('friend-user'), false);
chat.onWorldLeft();
assert.equal(chat.activeFriend, null);
assert.equal(chat.bubbles.size, 0);
chat.dispose();
console.log('Chat system tests passed.');
