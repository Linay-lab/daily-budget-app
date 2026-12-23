import { NextResponse } from 'next/server';

// 台股報價：先問證交所即時行情（上市 tse、上櫃 otc 都問），抓不到再用證交所／櫃買中心的每日收盤資料
export const revalidate = 0;
type Q = { name: string; price: number; prev: number; time: string };
const num = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };
const UA = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };

async function mis(codes: string[]): Promise<Record<string, Q>> {
  const ex = codes.flatMap(c => [`tse_${c}.tw`, `otc_${c}.tw`]).join('|');
  const r = await fetch(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(ex)}&json=1&delay=0&_=${Date.now()}`, { headers: UA, cache: 'no-store', signal: AbortSignal.timeout(6000) });
  const j = await r.json(); const out: Record<string, Q> = {};
  for (const s of j.msgArray || []) {
    const bid = num(String(s.b || '').split('_')[0]), ask = num(String(s.a || '').split('_')[0]);
    const price = num(s.z) || (bid && ask ? (bid + ask) / 2 : bid || ask) || num(s.y);
    if (price) out[s.c] = { name: s.n, price, prev: num(s.y), time: `${s.d || ''} ${s.t || ''}`.trim() };
  }
  return out;
}
async function daily(codes: string[]): Promise<Record<string, Q>> {
  const out: Record<string, Q> = {};
  try {
    const r = await fetch('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL', { headers: UA, next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000) });
    for (const s of await r.json()) if (codes.includes(s.Code) && num(s.ClosingPrice)) out[s.Code] = { name: s.Name, price: num(s.ClosingPrice), prev: num(s.ClosingPrice) - (parseFloat(s.Change) || 0), time: '收盤' };
  } catch { /* */ }
  const miss = codes.filter(c => !out[c]);
  if (miss.length) try {
    const r = await fetch('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes', { headers: UA, next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000) });
    for (const s of await r.json()) if (miss.includes(s.SecuritiesCompanyCode) && num(s.Close)) out[s.SecuritiesCompanyCode] = { name: s.CompanyName, price: num(s.Close), prev: num(s.Close) - (parseFloat(s.Change) || 0), time: '收盤' };
  } catch { /* */ }
  return out;
}

export async function GET(req: Request) {
  const codes = [...new Set((new URL(req.url).searchParams.get('codes') || '').split(',').map(s => s.trim().toUpperCase()).filter(c => /^[0-9A-Z]{4,6}$/.test(c)))].slice(0, 40);
  if (!codes.length) return NextResponse.json({ quotes: {} });
  let quotes: Record<string, Q> = {};
  try { quotes = await mis(codes); } catch { /* 即時行情失敗就用收盤 */ }
  const miss = codes.filter(c => !quotes[c]);
  if (miss.length) quotes = { ...quotes, ...(await daily(miss)) };
  return NextResponse.json({ quotes }, { headers: { 'Cache-Control': 'no-store' } });
}
