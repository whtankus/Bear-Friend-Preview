import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const signupAttempts = new Map<string, number[]>();
function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
const authEmail = (username: string) => username + '@accounts.bearfriend.invalid';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return respond(405, { error: 'Method not allowed.' });

  try {
    const body = await req.json();
    const action = String(body.action || 'signup');
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      return respond(400, { error: 'Username must be 3–20 characters using letters, numbers or underscores.' });
    }
    if (password.length < 8 || password.length > 72) {
      return respond(400, { error: 'Password must be between 8 and 72 characters.' });
    }

    const url = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || publishableKeys.default;
    if (!url || !serviceKey || !anonKey) throw new Error('Account service is not configured.');

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    if (action === 'signup') {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
      const now = Date.now();
      const recent = (signupAttempts.get(ip) || []).filter((time) => now - time < 15 * 60 * 1000);
      if (recent.length >= 8) return respond(429, { error: 'Too many account creation attempts. Please wait 15 minutes.' });
      recent.push(now);
      signupAttempts.set(ip, recent);

      const { data: existing, error: lookupError } = await admin
        .from('profiles').select('id').eq('username', username).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) return respond(409, { error: 'That username is already taken. Choose another one.' });

      const { error: createError } = await admin.auth.admin.createUser({
        email: authEmail(username),
        password,
        email_confirm: true,
        user_metadata: { username, display_name: username },
      });
      if (createError) {
        if (/already|registered|unique/i.test(createError.message)) {
          return respond(409, { error: 'That username is already taken. Choose another one.' });
        }
        throw createError;
      }
    } else if (action !== 'login') {
      return respond(400, { error: 'Unknown account action.' });
    }

    // Resolve username to Auth email server-side, preserving older email-based accounts.
    const { data: profile, error: profileError } = await admin
      .from('profiles').select('id').eq('username', username).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return respond(401, { error: 'Incorrect username or password.' });
    const { data: userResult, error: userError } = await admin.auth.admin.getUserById(profile.id);
    if (userError || !userResult?.user?.email) {
      return respond(401, { error: 'Incorrect username or password.' });
    }

    const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({
      email: userResult.user.email,
      password,
    });
    if (signInError || !signedIn.session) {
      return respond(401, { error: 'Incorrect username or password.' });
    }
    return respond(200, {
      ok: true,
      username,
      access_token: signedIn.session.access_token,
      refresh_token: signedIn.session.refresh_token,
    });
  } catch (error) {
    console.error('username-auth error', error);
    return respond(500, { error: 'Account service is temporarily unavailable. Please try again.' });
  }
});
