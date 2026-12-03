import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const blockedWords = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'motherfucker',
  'cunt', 'dickhead', 'slut', 'whore',
];
const hasProfanity = (text: string) => {
  const normalized = text.toLowerCase().normalize('NFKC');
  return blockedWords.some((word) => new RegExp('(^|[^a-z])' + word + '([^a-z]|$)', 'i').test(normalized));
};
const containsContactInfo = (text: string) =>
  /(?:https?:\/\/|www\.)/i.test(text)
  || /\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|gg|co|in|app|dev|edu|gov|me|xyz)(?:\/\S*)?\b/i.test(text)
  || /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(text)
  || /(?:^|\D)(?:\+?\d[\d\s().-]{7,}\d)(?:\D|$)/.test(text);

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return respond(405, { error: 'Method not allowed.' });

  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return respond(401, { error: 'Please sign in to use Bear-Friend chat.' });

    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || publishableKeys.default;
    if (!url || !serviceKey || !anonKey) throw new Error('Chat service is not configured.');

    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: 'Bearer ' + token } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return respond(401, { error: 'Your session has expired. Please sign in again.' });
    const userId = authData.user.id;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json();
    const action = String(body.action || 'send');
    const friendId = String(body.friend_id || '');
    const roomId = String(body.room_id || '');

    if (!/^[0-9a-f-]{36}$/i.test(friendId) || friendId === userId) {
      return respond(400, { error: 'Choose a valid friend.' });
    }

    const { data: friendship, error: friendshipError } = await admin.from('friend_requests')
      .select('id').eq('status', 'accepted')
      .or('and(sender_id.eq.' + userId + ',receiver_id.eq.' + friendId + '),and(sender_id.eq.' + friendId + ',receiver_id.eq.' + userId + ')')
      .maybeSingle();
    if (friendshipError) throw friendshipError;
    if (!friendship) return respond(403, { error: 'Chat unlocks when both players accept the friend request.' });

    if (action === 'block' || action === 'unblock') {
      if (action === 'block') {
        const { error } = await admin.from('bear_chat_blocks').upsert(
          { blocker_id: userId, blocked_id: friendId }, { onConflict: 'blocker_id,blocked_id' },
        );
        if (error) throw error;
      } else {
        const { error } = await admin.from('bear_chat_blocks').delete()
          .eq('blocker_id', userId).eq('blocked_id', friendId);
        if (error) throw error;
      }
      return respond(200, { ok: true });
    }

    const { data: block, error: blockError } = await admin.from('bear_chat_blocks')
      .select('blocker_id').or(
        'and(blocker_id.eq.' + userId + ',blocked_id.eq.' + friendId + '),and(blocker_id.eq.' + friendId + ',blocked_id.eq.' + userId + ')',
      ).limit(1).maybeSingle();
    if (blockError) throw blockError;
    if (block) return respond(403, { error: 'Chat is unavailable because one player has blocked the other.' });

    if (action === 'report') {
      const messageId = String(body.message_id || '');
      if (!/^[0-9a-f-]{36}$/i.test(messageId)) return respond(400, { error: 'Choose a chat message to report.' });
      const { data: reportedMessage, error: messageError } = await admin.from('bear_chat_messages')
        .select('id').eq('id', messageId)
        .or('and(sender_id.eq.' + userId + ',recipient_id.eq.' + friendId + '),and(sender_id.eq.' + friendId + ',recipient_id.eq.' + userId + ')')
        .maybeSingle();
      if (messageError) throw messageError;
      if (!reportedMessage) return respond(404, { error: 'That chat message could not be found.' });
      const { error } = await admin.from('bear_chat_reports').insert({
        reporter_id: userId,
        reported_id: friendId,
        message_id: messageId,
        reason: 'inappropriate chat',
      });
      if (error) throw error;
      return respond(200, { ok: true });
    }

    if (!/^[0-9a-f-]{36}$/i.test(roomId)) return respond(400, { error: 'Join your friend’s shared world before chatting.' });
    const { data: invite, error: inviteError } = await admin.from('world_invites')
      .select('id').eq('room_id', roomId).eq('status', 'accepted')
      .or('and(host_id.eq.' + userId + ',guest_id.eq.' + friendId + '),and(host_id.eq.' + friendId + ',guest_id.eq.' + userId + ')')
      .maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite) return respond(403, { error: 'Both bears must be in the same accepted shared world to chat.' });

    if (action === 'history') {
      const { data, error } = await admin.from('bear_chat_messages').select('id,sender_id,recipient_id,message,created_at')
        .eq('room_id', roomId)
        .or('and(sender_id.eq.' + userId + ',recipient_id.eq.' + friendId + '),and(sender_id.eq.' + friendId + ',recipient_id.eq.' + userId + ')')
        .order('created_at', { ascending: false }).limit(30);
      if (error) throw error;
      return respond(200, { ok: true, messages: (data || []).reverse() });
    }

    if (action !== 'send') return respond(400, { error: 'Unknown chat action.' });
    const message = String(body.message || '').normalize('NFKC').trim();
    if (!message || message.length > 60) return respond(400, { error: 'Messages must contain 1–60 characters.' });
    if (containsContactInfo(message)) return respond(400, { error: 'Links, email addresses and phone numbers are not allowed in chat.' });
    if (hasProfanity(message)) return respond(400, { error: 'Please keep Bear-Friend chat kind and friendly.' });

    const { data: allowed, error: rateError } = await userClient.rpc('consume_bear_chat_rate_limit');
    if (rateError) throw rateError;
    if (!allowed) return respond(429, { error: 'Please wait a moment before sending another message.' });

    const { data: profile } = await admin.from('profiles').select('username').eq('id', userId).maybeSingle();
    const { data: saved, error: saveError } = await admin.from('bear_chat_messages')
      .insert({ sender_id: userId, recipient_id: friendId, room_id: roomId, message })
      .select('id,sender_id,recipient_id,message,created_at').single();
    if (saveError) throw saveError;

    const topic = 'bear-friend-world:' + roomId;
    const channel = admin.channel(topic, { config: { private: true } });
    try {
      const result = await channel.httpSend('chat', {
        ...saved,
        from: userId,
        to: friendId,
        username: profile?.username || 'Bear',
      });
      if (!result.success) throw new Error(result.error || 'Could not deliver the chat message.');
    } finally {
      await admin.removeChannel(channel);
    }
    return respond(200, { ok: true, message: saved });
  } catch (error) {
    console.error('bear-chat error', error);
    return respond(500, { error: 'Chat is temporarily unavailable. Please try again.' });
  }
});
