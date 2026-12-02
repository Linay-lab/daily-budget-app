// 自動入帳：iPhone 捷徑（Apple Pay 交易）或 Android MacroDroid（通知）呼叫這個網址。
// POST JSON：{ token, amount?, text?, merchant?, card?, date? }
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { guessCat, parseAmount } from '@/lib/logic';
import { cleanUrl } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };

export async function OPTIONS() { return new NextResponse(null, { headers: cors }); }

export async function POST(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL; const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, error: '伺服器未設定 SUPABASE_SERVICE_ROLE_KEY' }, { status: 500, headers: cors });
  let body: any = {};
  try { body = await req.json(); } catch { try { body = Object.fromEntries(new URLSearchParams(await req.text())); } catch { /* empty */ } }
  const token = String(body.token || req.headers.get('x-token') || '');
  if (!/^[0-9a-f]{20,}$/.test(token)) return NextResponse.json({ ok: false, error: 'token 無效' }, { status: 401, headers: cors });

  const db = createClient(cleanUrl(url), key.trim(), { db: { schema: 'budget' }, auth: { persistSession: false } });
  const { data: prof } = await db.from('profiles').select('id').eq('ingest_token', token).maybeSingle();
  if (!prof) return NextResponse.json({ ok: false, error: 'token 無效' }, { status: 401, headers: cors });

  const amount = parseAmount(body.amount ?? body.text);
  if (!amount) return NextResponse.json({ ok: false, error: '找不到金額' }, { status: 400, headers: cors });
  const merchant = String(body.merchant || '').trim().slice(0, 80);
  const text = String(body.text || '');
  if (/退款|退貨|取消|refund/i.test(text)) return NextResponse.json({ ok: true, skipped: '退款通知不入帳' }, { headers: cors });

  // 依卡片名稱對應帳戶（帳戶名稱包含卡片名稱，或反之）
  let account_id: string | null = null;
  const card = String(body.card || '').trim();
  if (card) {
    const { data: accs } = await db.from('accounts').select('id,name').eq('user_id', prof.id);
    const hit = (accs || []).find(a => a.name.includes(card) || card.includes(a.name));
    account_id = hit?.id || null;
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : taipeiToday();
  const name = merchant || (text ? text.replace(/\s+/g, ' ').slice(0, 40) : '自動入帳');
  const { error } = await db.from('transactions').insert({
    user_id: prof.id, date, amount, name, category: guessCat(merchant + ' ' + text), account_id, kind: 'exp', source: 'auto',
  });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500, headers: cors });
  return NextResponse.json({ ok: true, amount, name, date }, { headers: cors });
}

function taipeiToday() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p; // YYYY-MM-DD
}
