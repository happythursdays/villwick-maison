// ==========================================
// create-staff: a Super Admin adds a staff login
// ==========================================
// Runs on Supabase's servers. The secret key comes from Supabase itself and is
// never stored in the repository or sent to the browser.
// Returns a temporary password once; the new staff member must change it at
// first sign-in (see migration 0017).

import { createClient } from 'npm:@supabase/supabase-js@2';

// ==========================================
// 1. Settings
// ==========================================
const ROLES = ['admin', 'data_scientist'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// ==========================================
// 2. Helpers
// ==========================================
function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' }
  });
}

// New projects hand keys over as JSON lists; older ones use single values
function projectKey(listName: string, legacyName: string) {
  try {
    const list = JSON.parse(Deno.env.get(listName) || '{}');
    if (list.default) return list.default;
  } catch { /* fall back to the legacy key */ }
  return Deno.env.get(legacyName) || '';
}

// 16 characters with upper case, lower case, a number and a symbol; no look-alike letters
function temporaryPassword() {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%*?'];
  const all = sets.join('');
  const pick = (chars: string) => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length];
  const chars = sets.map(pick);
  while (chars.length < 16) chars.push(pick(all));
  // Shuffle so the required characters are not always first
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// ==========================================
// 3. Request
// ==========================================
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  const url = Deno.env.get('SUPABASE_URL') || '';
  const publicKey = projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const secretKey = projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !publicKey || !secretKey) return reply(500, { error: 'The function is missing its Supabase settings.' });

  // ==========================================
  // 4. Only an active Super Admin may continue
  // ==========================================
  const authHeader = req.headers.get('Authorization') || '';
  const caller = createClient(url, publicKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'app' }
  });

  const { data: userData, error: userError } = await caller.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
  if (userError || !userData?.user) return reply(401, { error: 'Sign in again, then try once more.' });

  const { data: callerRole, error: roleError } = await caller.rpc('my_staff_role');
  if (roleError || callerRole !== 'super_admin') {
    return reply(403, { error: 'Only a Super Admin can add staff.' });
  }

  // ==========================================
  // 5. Check the form
  // ==========================================
  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return reply(400, { error: 'The request was not readable.' }); }

  const email = String(body?.email || '').trim().toLowerCase();
  const displayName = String(body?.displayName || '').trim().replace(/\s+/g, ' ');
  const role = String(body?.role || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return reply(400, { error: 'Enter a valid email address.', field: 'email' });
  }
  if (displayName.length < 2 || displayName.length > 100) {
    return reply(400, { error: 'Enter a name between 2 and 100 characters.', field: 'displayName' });
  }
  if (!ROLES.includes(role)) {
    return reply(400, { error: 'Choose Admin or Data Scientist.', field: 'role' });
  }

  // ==========================================
  // 6. Create the login, then the staff record
  // ==========================================
  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'app' }
  });

  const password = temporaryPassword();
  // account_type staff keeps the storefront from creating a customer record
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { account_type: 'staff', display_name: displayName }
  });

  if (createError || !created?.user) {
    const taken = /already|registered|exists/i.test(createError?.message || '');
    return reply(taken ? 409 : 500, {
      error: taken
        ? 'That email already has an account. Staff need their own email, separate from any shopping account.'
        : 'The account could not be created. Try again in a moment.',
      field: taken ? 'email' : undefined
    });
  }

  const { error: staffError } = await admin.from('staff_profiles').insert({
    staff_id: created.user.id,
    display_name: displayName,
    role,
    role_level: 1,
    created_by: userData.user.id,
    must_change_password: true
  });

  if (staffError) {
    // Undo the half-made login so the email can be used again; it never held any data
    await admin.auth.admin.deleteUser(created.user.id);
    return reply(500, { error: 'The staff record could not be saved, so nothing was created. Try again.' });
  }

  return reply(200, { email, displayName, role, temporaryPassword: password });
});
