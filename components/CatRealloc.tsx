'use client';
import { useEffect, useMemo, useState } from 'react';
import { CATS, addDays, colorFor, counted, num, recurOff } from '@/lib/logic';
import { useData } from '@/lib/store';
import { MonthNav, useAsync, useToast } from './ui';

/** 預算分配表：本月預算 − 固定支出 − 各分類 ＝ 其他彈性花費，一張表看完、一起儲存 */
export function BudgetTable() {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const [ym, setYm] = useState(D.today.slice(0, 7)); const MB = D.monthBudgets;
  const month = D.monthBudget(ym);
  const fromSalary = MB[`cfg:salary:${ym}`] != null;

  // 固定支出：帶入該月金額（已入帳的用實際金額），都可以直接改
  const fixedRows = useMemo(() => D.recurring.filter(r => r.active || D.txs.some(t => t.recurring_id === r.id && t.date.startsWith(ym))).map(r => {
    const tx = D.txs.find(t => t.recurring_id === r.id && t.date.startsWith(ym));
    const off = recurOff(MB, r.id, ym) && !tx; const skipped = (MB[`cfg:skip:${r.id}:${ym}`] != null || off) && !tx;
    const amt = tx ? (counted(tx) ? Number(tx.amount) : 0) : skipped ? 0 : Number(MB[`cfg:ramt:${r.id}:${ym}`] ?? r.amount);
    return { r, tx, skipped, off, amt };
  }), [D.recurring, D.txs, MB, ym]);

  // 實際花費：從第一筆紀錄開始算（最多 90 天），不含固定支出、不計入的
  const { spent, days } = useMemo(() => {
    const daily = D.txs.filter(t => t.kind === 'exp' && counted(t) && t.source !== 'recurring' && !t.project && t.date <= D.today);
    const first = daily.reduce((m, t) => (t.date < m ? t.date : m), D.today);
    const from = first < addDays(D.today, -89) ? addDays(D.today, -89) : first;
    const r: Record<string, number> = {};
    for (const t of daily) if (t.date >= from) { const c = t.category || '其他'; r[c] = (r[c] || 0) + Number(t.amount); }
    const d = Math.round((new Date(D.today + 'T00:00').getTime() - new Date(from + 'T00:00').getTime()) / 864e5) + 1;
    return { spent: r, days: d };
  }, [D.txs, D.today]);
  const spentTotal = Object.values(spent).reduce((a, b) => a + b, 0);
  const cats = D.cats.filter(c => c !== '收入');

  const lim = D.catLimits(ym);
  const fixed0 = fixedRows.reduce((t, x) => t + x.amt, 0);
  const living0 = Math.max(0, month - fixed0);
  // 分類用「佔生活費的比例」記，金額 = 當月生活費 × 比例，所以每個月會跟著薪水和固定支出變
  const init = () => ({
    f: Object.fromEntries(fixedRows.map(x => [x.r.id, String(x.amt)])),
    p: Object.fromEntries(cats.map(c => [c, lim[c] ? (MB[`cfg:cpct:${c}`] != null ? MB[`cfg:cpct:${c}`] / 10 : (living0 ? (lim[c] / living0) * 1000 : 0)) : 0])) as Record<string, number>,
  });
  const [v, setV] = useState(init);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const [hist, setHist] = useState<typeof v[]>([]); // 復原用
  const snap = () => setHist(h => [...h.slice(-19), v]);
  const key = ym + fixedRows.map(x => x.r.id + x.amt).join('|') + cats.map(c => c + (lim[c] ?? '') + (MB[`cfg:cpct:${c}`] ?? '')).join('|') + month;
  useEffect(() => { setV(init()); setTyping({}); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setHist([]); }, [ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const fixedSum = fixedRows.reduce((t, x) => t + (x.skipped ? 0 : Math.max(0, Number(v.f[x.r.id]) || 0)), 0);
  const living = Math.max(0, month - fixedSum);
  const amtOf = (c: string) => (v.p[c] ? Math.round((living * v.p[c]) / 10000) * 10 : 0);
  const catSum = cats.reduce((t, c) => t + amtOf(c), 0);
  const other = living - catSum;
  const i0 = init();
  const dirty = JSON.stringify(v.f) !== JSON.stringify(i0.f) || cats.some(c => Math.round((v.p[c] || 0) * 10) !== Math.round((i0.p[c] || 0) * 10)) || cats.some(c => lim[c] && MB[`cfg:cpct:${c}`] == null);
  const setAmt = (c: string, s: string) => { setTyping(t => ({ ...t, [c]: s })); const n = Number(s); setV(p => ({ ...p, p: { ...p.p, [c]: n > 0 && living ? (n / living) * 1000 : 0 } })); };

  // 依實際花費比例分配生活費；留 1 成當其他彈性花費
  const suggest = () => {
    snap(); setTyping({});
    setV(p => ({ ...p, p: Object.fromEntries(cats.map(c => [c, spent[c] ? (900 * spent[c]) / spentTotal : 0])) }));
    toast('已依實際花費比例帶入，可再自己改');
  };

  async function save() {
    await run(async () => {
      for (const x of fixedRows) {
        if (x.skipped) continue;
        const n = Math.max(0, Math.round(Number(v.f[x.r.id]) || 0));
        if (n === x.amt) continue;
        if (x.tx) await D.updateTx(x.tx.id, { amount: n });
        else await D.setMonthBudget(`cfg:ramt:${x.r.id}:${ym}`, n === Number(x.r.amount) ? null : n);
      }
      for (const c of cats) {
        const p = v.p[c] > 0 ? Math.max(1, Math.round(v.p[c] * 10)) : null; // 存 %×100 的整數
        if (p !== (MB[`cfg:cpct:${c}`] ?? null)) await D.setMonthBudget(`cfg:cpct:${c}`, p);
        const n = p ? Math.max(1, Math.round((living * p) / 100000) * 10) : null;
        if ((n || null) !== (D.catBudgets[c] || null)) await D.setCatBudget(c, n);
      }
    }, '預算分配已儲存');
  }

  return (
    <div className="btable">
      <MonthNav ym={ym} setYm={setYm} />
      <div className="bt-top"><span>{Number(ym.slice(5))} 月預算</span><b>{num(month)}</b></div>
      <p className="note" style={{ marginTop: 0 }}>{fromSalary ? `來自 ${Number(ym.slice(5))} 月的薪水分配（薪水 − 存錢）。` : `${Number(ym.slice(5))} 月還沒輸入薪水，先用預設月預算；到「薪水分配」輸入當月薪水後會自動更新。`}扣掉當月固定支出後是生活費，各分類照比例分，金額每個月會跟著變。</p>

      <h4>固定支出 <small>這個月的金額，不一樣直接改</small></h4>
      <ul className="bt-list">
        {fixedRows.map(x => (
          <li key={x.r.id}>
            <span className="bt-name"><span className="dot" style={{ background: colorFor(x.r.category) }} />{x.r.name}<small>{x.tx ? `${Number(ym.slice(5))}/${Number(x.tx.date.slice(8))} 已入帳，可改金額` : x.off ? '雙月繳，這個月沒有' : x.skipped ? '這個月不扣' : `每月 ${x.r.day_of_month} 日`}</small></span>
            {x.skipped ? <b className="bt-fixed">{num(0)}</b>
              : <input type="number" inputMode="numeric" min="0" value={v.f[x.r.id] ?? ''} onChange={e => setV({ ...v, f: { ...v.f, [x.r.id]: e.target.value } })} aria-label={x.r.name + ' 本月金額'} />}
          </li>
        ))}
        {!fixedRows.length && <li className="empty">還沒有固定支出，可以在下方「固定支出」新增。</li>}
        <li className="bt-sum"><span>固定支出合計</span><b>{num(fixedSum)}</b></li>
        <li className="bt-sum"><span>＝ 生活費（可分給分類）</span><b>{num(living)}</b></li>
      </ul>

      <h4>分類預算 <small>佔生活費的比例，空白＝不限</small></h4>
      <div className="row wrap" style={{ gap: 8, marginBottom: 6 }}>
        <button type="button" className="mini" disabled={!spentTotal} onClick={suggest}>照實際花費比例帶入</button>
        <button type="button" className="mini" disabled={!hist.length} onClick={() => { setTyping({}); setV(hist[hist.length - 1]); setHist(h => h.slice(0, -1)); }}>↶ 復原</button>
        <button type="button" className="mini" onClick={() => { snap(); setTyping({}); setV(p => ({ ...p, p: Object.fromEntries(cats.map(c => [c, 0])) })); }}>全部清空</button>
      </div>
      <p className="note" style={{ marginTop: 0 }}>{spentTotal ? `灰字是記帳這 ${days} 天的實際花費（不含固定支出）。天數還少的話，先當參考就好。` : '還沒有日常花費紀錄，先自己填，或記幾天後再按「照實際花費比例帶入」。'}</p>
      <ul className="bt-list">
        {cats.map(c => {
          const custom = !(CATS as readonly string[]).includes(c);
          return (
            <li key={c}>
              <span className="bt-name"><span className="dot" style={{ background: colorFor(c) }} />{c}
                <small>{v.p[c] ? `${Math.round(v.p[c]) / 10}%` : ''}{spent[c] ? `　${days} 天花 ${num(spent[c])}` : ''}{custom && <button type="button" className="link warn-t" onClick={() => run(() => D.removeCategory(c), `已移除「${c}」`)}>移除</button>}</small></span>
              <input type="number" inputMode="numeric" min="0" placeholder="不限" value={typing[c] ?? (amtOf(c) ? String(amtOf(c)) : '')} onChange={e => setAmt(c, e.target.value)} onBlur={() => setTyping(t => { const n = { ...t }; delete n[c]; return n; })} aria-label={c + ' 每月上限'} />
            </li>
          );
        })}
        <li className={'bt-sum' + (other < 0 ? ' warn-t' : '')}><span>其他彈性花費（自動算）</span><b>{num(other)}</b></li>
      </ul>
      {other < 0 && <p className="note warn-t">各分類加起來已超過生活費 {num(-other)}，請調低一些。</p>}

      <div className="row" style={{ marginTop: 12, gap: 8 }}>
        {dirty && <button type="button" onClick={() => { snap(); setTyping({}); setV(init()); }}>放棄修改</button>}
        <button type="button" className="pri grow" disabled={!dirty} onClick={save}>{dirty ? '儲存' : '已儲存'}</button>
      </div>
    </div>
  );
}
