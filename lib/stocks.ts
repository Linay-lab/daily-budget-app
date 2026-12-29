// 台股：交易紀錄 → 持股、平均成本、損益
export type Trade = { id: string; date: string; code: string; name: string | null; side: 'buy' | 'sell' | 'div'; shares: number; amount: number; tx_id: string | null; created_at?: string };
export type Holding = { code: string; name: string; shares: number; cost: number; realized: number; dividends: number };
export type Quote = { name: string; price: number; prev: number; time: string };

/** 平均成本法：買進加股數和成本；賣出依平均成本扣掉成本，差額算已實現損益 */
export function holdings(trades: Trade[]): Holding[] {
  const m = new Map<string, Holding>();
  for (const t of [...trades].sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || ''))) {
    const h = m.get(t.code) || { code: t.code, name: t.name || t.code, shares: 0, cost: 0, realized: 0, dividends: 0 };
    if (t.name) h.name = t.name;
    if (t.side === 'buy') { h.shares += Number(t.shares); h.cost += Number(t.amount); }
    else if (t.side === 'sell') {
      const sh = Math.min(h.shares, Number(t.shares)); const c = h.shares ? (h.cost * sh) / h.shares : 0;
      h.shares -= sh; h.cost -= c; h.realized += Number(t.amount) - c;
    } else h.dividends += Number(t.amount);
    m.set(t.code, h);
  }
  return [...m.values()].sort((a, b) => b.cost - a.cost);
}

/** 手續費 0.1425%（整股最低 20 元、零股最低 1 元，各券商不同可自己改）；賣出另有證交稅：ETF（00 開頭）0.1%，股票 0.3% */
export const fee = (v: number, shares = 1000) => (v > 0 ? Math.max(shares % 1000 === 0 ? 20 : 1, Math.floor(v * 0.001425)) : 0);
export const tax = (code: string, v: number) => Math.floor(v * (code.startsWith('00') ? 0.001 : 0.003));
