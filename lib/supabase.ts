import { createClient } from '@supabase/supabase-js';

const url = 'https://svaaoyyyvgowsrdrwows.supabase.co';
const key = 'sb_publishable_7MLROdIISN8LAYCC3AQSZQ_m2DA8nY8';

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});
