'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { nt, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { sb } from '@/lib/supabase';
import { Holding, Quote, Trade, fee, holdings, tax } from '@/lib/stocks';
import { Modal, useAsync, useToast } from './ui';

type Side = 'buy' | 'sell' | 'div';
const SIDE: Record<Side, string> = { buy: '買進', sell: '賣出', div: '現金股利' };

/** 帳戶頁的「股票」：自己記買賣，股價自動抓證交所 */
export function Stocks({ hide, onValue }: { hide: boolean; onValue?: (v: number) => void }) {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const [trades, setTrades] = useState<Trade[] | null>(null);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [qErr, setQErr] = useState(false);
  const [form, setForm] = useState<{ side: Side; code?: string; edit?: Trade } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const M = (n: number) => (hide ? '＊＊＊＊' : nt(n));

  const load = useCallback(async () => {
    const { data, error } = await sb().from('stock_trades').select('*').order('date').order('created_at');
    setTrades(error ? [] : (data as Trade[]).map(t => ({ ...t, shares: Number(t.shares), amount: Number(t.amount) })));
  }, []);
  useEffect(() => { load(); }, [load]);

  const hs = useMemo(() => holdings(trades || []), [trades]);
  const live = hs.filter(h => h.shares > 0);
  const fetchQuotes = useCallback(async (codes: string[]) => {
    if (!codes.length) return {};
    try {
      const r = await fetch(`/api/quote?codes=${codes.join(',')}`); const j = await r.json();
      setQuotes(q => ({ ...q, ...j.quotes })); setQErr(!Object.keys(j.quotes || {}).length); return j.quotes as Record<string, Quote>;
    } catch { setQErr(true); return {}; }
  }, []);
  const codesKey = live.map(h => h.code).join(',');
  useEffect(() => { if (codesKey) fetchQuotes(codesKey.split(',')); }, [codesKey, fetchQuotes]);

  const value = live.reduce((s, h) => s + (quotes[h.code] ? quotes[h.code].price * h.shares : h.cost), 0);
  useEffect(() => { onValue?.(Math.round(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  if (trades === null) return null;
  const cost = live.reduce((s, h) => s + h.cost, 0);
  // 跟券商一樣：預估損益＝市值 − 賣出手續費 − 證交稅 − 成本
  const sellCost = (h: Holding, v: number) => fee(v, h.shares) + tax(h.code, v);
  const pl = live.reduce((s, h) => { const q = quotes[h.code]; if (!q) return s; const v = q.price * h.shares; return s + v - sellCost(h, v) - h.cost; }, 0); const day = live.reduce((s, h) => s + (quotes[h.code] && quotes[h.code].prev ? (quotes[h.code].price - quotes[h.code].prev) * h.shares : 0), 0);
  const sh = (n: number) => (n % 1000 === 0 && n >= 1000 ? `${n / 1000} 張` : `${num(n)} 股`);
  const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + (hide ? '＊＊' : num(Math.abs(Math.round(n))));

  return (
    <section className="card stocks">
      <div className="row between" style={{ alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>📈 股票</h2>
        <button type="button" className="mini pri" onClick={() => setForm({ side: 'buy' })}>＋ 記買進</button>
      </div>
      {!hs.length ? <p className="note">買了股票就記一筆：錢從銀行扣，不算花費。股價會自動抓證交所的行情，幫你算市值和賺賠。</p> : <>
        {live.length > 0 && <div className="kpi">
          <div><span>市值</span><b>{M(value)}</b></div>
          <div><span>預估損益</span><b className={pl < 0 ? 'neg' : 'pos'}>{sign(pl)}<small>{cost ? ` ${pl >= 0 ? '+' : ''}${((pl / cost) * 100).toFixed(2)}%` : ''}</small></b></div>
          <div><span>成本</span><b>{M(cost)}</b></div>
          <div><span>今天漲跌</span><b className={day < 0 ? 'neg' : day > 0 ? 'pos' : ''}>{sign(day)}</b></div>
        </div>}
        <ul className="plain hold">
          {live.map(h => { const q = quotes[h.code]; const v = q ? q.price * h.shares : 0; const p = q ? v - sellCost(h, v) - h.cost : 0; return (
            <li key={h.code}><button type="button" onClick={() => setDetail(h.code)}>
              <span><b>{h.name}</b> <small>{h.code}・{sh(h.shares)}・均價 {hide ? '＊' : (h.cost / h.shares).toFixed(2)}</small></span>
              <span className="r">{q ? <><b>{q.price}</b><small className={p < 0 ? 'neg' : 'pos'}>{sign(p)}（{p >= 0 ? '+' : ''}{((p / h.cost) * 100).toFixed(2)}%）</small></> : <small className="muted">抓不到股價</small>}</span>
            </button></li>); })}
          {hs.filter(h => h.shares <= 0).map(h => <li key={h.code}><button type="button" onClick={() => setDetail(h.code)}><span><b>{h.name}</b> <small>{h.code}・已賣完</small></span><span className="r"><small className={h.realized < 0 ? 'neg' : 'pos'}>已實現 {sign(h.realized)}</small></span></button></li>)}
        </ul>
        <div className="row between" style={{ marginTop: 6 }}>
          <small className="muted">{qErr ? '股價暫時抓不到，市值先用成本算' : <>預估損益已扣賣出手續費和證交稅{Object.values(quotes)[0]?.time ? `・股價 ${Object.values(quotes)[0].time.replace(/^(\d{4})(\d{2})(\d{2})\s*(\d{2}:\d{2}).*$/, '$2/$3 $4')}` : ''}</>}</small>
          {live.length > 0 && <button type="button" className="link" onClick={async () => { await fetchQuotes(live.map(h => h.code)); toast('股價已更新'); }}>更新股價</button>}
        </div>
      </>}

      <TradeForm open={form} quotes={quotes} fetchQuotes={fetchQuotes} hs={hs} onClose={() => setForm(null)} onSaved={load} />
      <Modal title={hs.find(h => h.code === detail)?.name || detail || ''} open={!!detail} onClose={() => setDetail(null)}>
        {detail && (() => { const h = hs.find(x => x.code === detail)!; const list = (trades || []).filter(t => t.code === detail).slice().reverse(); return <div className="stack">
          <p className="note" style={{ marginTop: 0 }}>持有 {sh(h.shares)}{h.shares > 0 ? `，平均成本 ${(h.cost / h.shares).toFixed(2)}` : ''}{h.realized ? `，已實現損益 ${sign(h.realized)}` : ''}{h.dividends ? `，累計股利 ${num(h.dividends)}` : ''}</p>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" onClick={() => { setDetail(null); setForm({ side: 'buy', code: detail }); }}>再買</button>
            {h.shares > 0 && <button type="button" onClick={() => { setDetail(null); setForm({ side: 'sell', code: detail }); }}>賣出</button>}
            <button type="button" onClick={() => { setDetail(null); setForm({ side: 'div', code: detail }); }}>記股利</button>
          </div>
          <ul className="plain">{list.map(t => <li key={t.id} className="row between">
            <span>{t.date.slice(5).replace('-', '/')} {SIDE[t.side]} <small className="muted">{t.side !== 'div' ? sh(t.shares) : ''}</small></span>
            <span className="row" style={{ gap: 8 }}><b>{num(t.amount)}</b>{!t.tx_id && t.side === 'buy' && <small className="muted">未扣帳戶</small>}<button type="button" className="link" onClick={() => { setDetail(null); setForm({ side: t.side, code: t.code, edit: t }); }}>修改</button><button type="button" className="link warn-t" onClick={() => run(async () => {
              if (t.tx_id) await D.deleteTxs([t.tx_id]);
              const { error } = await sb().from('stock_trades').delete().eq('id', t.id); if (error) throw error; await load();
            }, '已刪除，帳戶金額也一起還原')}>刪除</button></span>
          </li>)}</ul>
        </div>; })()}
      </Modal>
    </section>
  );
}

function TradeForm({ open, quotes, fetchQuotes, hs, onClose, onSaved }: { open: { side: Side; code?: string; edit?: Trade } | null; quotes: Record<string, Quote>; fetchQuotes: (c: string[]) => Promise<Record<string, Quote>>; hs: Holding[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const side = open?.side || 'buy';
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [shares, setShares] = useState(''); const [price, setPrice] = useState('');
  const [amt, setAmt] = useState(''); const [amtEdited, setAmtEdited] = useState(false); const [date, setDate] = useState(''); const [acct, setAcct] = useState(''); const [old, setOld] = useState(false);
  const edit = open?.edit;
  const banks = D.accounts.filter(a => a.type !== 'card');
  useEffect(() => {
    if (!open) return;
    const c = open.code || ''; setCode(c); setName(hs.find(h => h.code === c)?.name || quotes[c]?.name || ''); setPrice(quotes[c] ? String(quotes[c].price) : '');
    setShares(open.side === 'sell' ? String(hs.find(h => h.code === c)?.shares || '') : ''); setAmt(''); setAmtEdited(false); setDate(D.today);
    let a = ''; try { a = localStorage.getItem('budget-stock-acct') || ''; } catch { /* */ }
    setAcct(banks.some(x => x.id === a) ? a : banks.find(x => x.type === 'bank')?.id || banks[0]?.id || ''); setOld(false);
    const e = open.edit;
    if (e) {
      const tx = e.tx_id ? D.txs.find(t => t.id === e.tx_id) : undefined;
      setName(e.name || e.code); setShares(e.side === 'div' ? '' : String(e.shares)); setAmt(String(e.amount)); setAmtEdited(true); setDate(e.date);
      const m = tx?.note?.match(/@([\d.]+)/); setPrice(m ? m[1] : '');
      if (tx) setAcct((e.side === 'sell' ? tx.to_account_id : tx.account_id) || ''); else setOld(e.side === 'buy');
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const lookup = async (c: string) => {
    const k = c.trim().toUpperCase(); if (!/^[0-9A-Z]{4,6}$/.test(k)) return;
    const q = quotes[k] || (await fetchQuotes([k]))[k];
    if (q) { setName(q.name); if (!price) setPrice(String(q.price)); } else if (!name) toast('查不到這個代號的股價，名稱和價格可以自己填');
  };
  const gross = (Number(shares) || 0) * (Number(price) || 0);
  const est = side === 'buy' ? Math.round(gross) + fee(gross, Number(shares) || 0) : side === 'sell' ? Math.round(gross) - fee(gross, Number(shares) || 0) - tax(code, gross) : 0;
  const amount = amtEdited ? Number(amt) || 0 : est;

  async function save(e: React.FormEvent) {
    e.preventDefault(); e.stopPropagation();
    const k = code.trim().toUpperCase(); const n = Math.round(amount); const s = Math.round(Number(shares) || 0);
    if (!k) { toast('請填股票代號'); return; }
    if (side !== 'div' && s <= 0) { toast('請填股數'); return; }
    if (n <= 0) { toast('請填金額'); return; }
    if (!acct) { toast('請選銀行帳戶'); return; }
    const label = name.trim() || k;
    const ok = await run(async () => {
      const note = side === 'div' ? `${k} 現金股利` : `${k} ${s} 股${Number(price) ? ` @${price}` : ''}`;
      // 買進／賣出＝錢在銀行和股票之間搬（不算花費、不算收入）；股利＝真的收入；「之前就買的」不動帳戶
      const row = side === 'buy' ? { date, amount: n, name: `買進 ${label}`, category: '投資', account_id: acct, to_account_id: null, kind: 'xfer' as const, source: 'manual' as const, note }
        : side === 'sell' ? { date, amount: n, name: `賣出 ${label}`, category: '投資', account_id: null, to_account_id: acct, kind: 'xfer' as const, source: 'manual' as const, note }
        : { date, amount: n, name: `股利 ${label}`, category: '收入', account_id: acct, kind: 'inc' as const, source: 'manual' as const, note };
      const wantTx = !(side === 'buy' && old);
      let txId: string | null = edit?.tx_id || null;
      if (txId && !D.txs.some(t => t.id === txId)) txId = null;
      if (txId && !wantTx) { await D.deleteTxs([txId]); txId = null; }
      else if (txId && wantTx) await D.updateTx(txId, row);
      else if (!txId && wantTx) txId = (await D.addTx(row))?.id || null;
      const data = { date, code: k, name: label, side, shares: side === 'div' ? 0 : s, amount: n, tx_id: txId };
      const { error } = edit ? await sb().from('stock_trades').update(data).eq('id', edit.id) : await sb().from('stock_trades').insert(data);
      if (error) { if (!edit && txId) await D.deleteTxs([txId]); throw error; }
      try { localStorage.setItem('budget-stock-acct', acct); } catch { /* */ }
      await onSaved();
    }, edit ? '已修改' : `已記錄${SIDE[side]} ${label}`);
    if (ok) onClose();
  }

  return (
    <Modal title={(edit ? '修改' : '') + SIDE[side] + (name ? `：${name}` : '')} open={!!open} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="grid2">
          <label>股票代號<input value={code} inputMode="text" autoCapitalize="characters" placeholder="例如 0050" onChange={e => setCode(e.target.value.toUpperCase())} onBlur={e => lookup(e.target.value)} disabled={!!open?.code && !edit} /></label>
          <label>名稱<input value={name} placeholder="自動帶入" onChange={e => setName(e.target.value)} /></label>
          {side !== 'div' && <>
            <label>股數（1 張＝1000 股）<input type="number" inputMode="numeric" min="1" value={shares} onChange={e => setShares(e.target.value)} /></label>
            <label>成交價<input type="number" inputMode="decimal" step="0.01" min="0" value={price} onChange={e => setPrice(e.target.value)} /></label>
          </>}
          <label className="full">{side === 'buy' ? '總共付了多少（含手續費）' : side === 'sell' ? '實際拿回多少（扣手續費、證交稅）' : '股利入帳金額'}
            <input type="number" inputMode="numeric" min="1" value={amtEdited ? amt : est ? String(est) : ''} placeholder={side === 'div' ? '例如 1200' : '填股數和成交價會自動算'} onChange={e => { setAmt(e.target.value); setAmtEdited(true); }} />
          </label>
          {side !== 'div' && est > 0 && !amtEdited && <p className="note full" style={{ margin: 0 }}>估算：{num(Math.round(gross))} {side === 'buy' ? `＋ 手續費 ${fee(gross, Number(shares) || 0)}` : `− 手續費 ${fee(gross, Number(shares) || 0)} − 證交稅 ${tax(code, gross)}`}。券商有折扣的話，照交割單改成實際金額。</p>}
          {side === 'buy' && <label className="check full"><input type="checkbox" checked={old} onChange={e => setOld(e.target.checked)} />之前就買了（帳戶金額已經扣過，不要再扣）</label>}
          {!(side === 'buy' && old) && <label>{side === 'buy' ? '從哪個帳戶扣' : '錢進到哪個帳戶'}<select value={acct} onChange={e => setAcct(e.target.value)}>{banks.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
          <label>日期<input type="date" value={date} max={D.today} onChange={e => setDate(e.target.value)} /></label>
        </div>
        <p className="note" style={{ marginTop: 0 }}>{side === 'div' ? '股利會算進本月收入。' : side === 'buy' ? (old ? '只記持股和成本，不動任何帳戶的金額。' : '買股票只是錢換成股票，不算花費，不扣每日預算。') : '賣出的錢回到帳戶，不算收入；賺賠會記在股票的「已實現損益」。'}</p>
        <div className="row end"><button type="button" onClick={onClose}>取消</button><button className="pri">{edit ? '儲存修改' : `記錄${SIDE[side]}`}</button></div>
      </form>
    </Modal>
  );
}
