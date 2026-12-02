import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { mockClient } from './mock';

let client: SupabaseClient | null = null;
export const isDemo = () => process.env.NEXT_PUBLIC_DEMO === '1' || !process.env.NEXT_PUBLIC_SUPABASE_URL;
export function sb(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (process.env.NEXT_PUBLIC_DEMO === '1' || !url || !key) { client = mockClient(); return client!; }
    client = createClient(cleanUrl(url), key.trim(), { db: { schema: 'budget' }, auth: { persistSession: true, autoRefreshToken: true } }) as unknown as SupabaseClient;
  }
  return client;
}

/** 容錯：環境變數若誤貼成 https://xxx.supabase.co/rest/v1/ 也只取網域部分 */
export function cleanUrl(u: string) { try { return new URL(u.trim()).origin; } catch { return u.trim(); } }
