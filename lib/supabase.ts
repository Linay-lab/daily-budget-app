import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { mockClient } from './mock';

let client: SupabaseClient | null = null;
export const isDemo = () => process.env.NEXT_PUBLIC_DEMO === '1' || !process.env.NEXT_PUBLIC_SUPABASE_URL;
export function sb(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (process.env.NEXT_PUBLIC_DEMO === '1' || !url || !key) { client = mockClient(); return client!; }
    client = createClient(url, key, { db: { schema: 'budget' }, auth: { persistSession: true, autoRefreshToken: true } }) as unknown as SupabaseClient;
  }
  return client;
}
