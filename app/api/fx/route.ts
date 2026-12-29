import { NextResponse } from 'next/server';

// 匯率（1 外幣 = 多少台幣）：台灣銀行牌告的即期買入價，抓不到再用公開匯率 API
export const revalidate = 0;
const UA = { 'User-Agent': 'Mozilla/5.0' };

export async function GET() {
  const rates: Record<string, number> = {}; let src = '';
  try {
    const r = await fetch('https://rate.bot.com.tw/xrt/flcsv/0/day', { headers: UA, next: { revalidate: 1800 }, signal: AbortSignal.timeout(7000) });
    const text = await r.text();
    for (const line of text.split(/\r?\n/).slice(1)) {
      const c = line.split(','); const code = (c[0] || '').trim();
      const v = parseFloat(c[3]) || parseFloat(c[2]); // 即期買入，沒有就用現金買入
      if (/^[A-Z]{3}$/.test(code) && v > 0) rates[code] = v;
    }
    if (Object.keys(rates).length) src = '台灣銀行即期買入';
  } catch { /* */ }
  if (!Object.keys(rates).length) try {
    const r = await fetch('https://open.er-api.com/v6/latest/TWD', { next: { revalidate: 3600 }, signal: AbortSignal.timeout(7000) });
    const j = await r.json();
    for (const [k, v] of Object.entries(j.rates || {})) if (Number(v) > 0) rates[k] = Math.round((1 / Number(v)) * 10000) / 10000;
    src = '國際參考匯率';
  } catch { /* */ }
  return NextResponse.json({ rates, src }, { headers: { 'Cache-Control': 'no-store' } });
}
