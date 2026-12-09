'use client';
import { useEffect, useMemo, useState } from 'react';
import { CATS, addDays, colorFor, counted, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { useAsync, useToast } from './ui';

/** 預算分配表：本月預算 − 固定支出 − 各分類 ＝ 其他彈性花費，一張表看完、一起儲存 */
export function BudgetTable() {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const ym = D.today.slice(0, 7); const MB = D.monthBudgets;
  const month = D.monthBudget(ym);

  // 固定支出：本月已入帳的用實際金額（不能改），還沒入帳的帶入本月金額（可改，只影響本月）
  const fixedRows = useMemo(() => D.recurring.filter(r => r.active).map(r => {
    const tx = D.txs.find(t => t.recurring_id === r.id && t.date.startsWith(ym));
    const skipped = MB[`cfg:skip:${r.id}:${ym}`] != null && !tx;
    const amt = tx ? (counted(tx) ? Number(tx.amount) : 0) : Number(MB[`cfg:ramt:${r.id}:${ym}`] ?? r.amount);
    return { r, posted: !!tx, skipped, amt };
  }), [D.recurring, D.txs, MB, ym]);

  // 實際花費：從第一筆紀錄開始算（最多 90 天），不含固定支出、不計入的
  const { spent, days } = useMemo(() => {
    const daily = D.txs.filter(t => t.kind === 'exp' && counted(t) && t.source !== 'recurring' && t.date <= D.today);
    const first = daily.reduce((m, t) => (t.date < m ? t.date : m), D.today);
    const from = first < addDays(D.today, -89) ? addDays(D.today, -89) : first;
    const r: Record<string, number> = {};
    for (const t of daily) if (t.date >= from) { const c = t.category || '其他'; r[c] = (r[c] || 0) + Number(t.amount); }
    const d = Math.round((new Date(D.today + 'T00:00').getTime() - new Date(from + 'T00:00').getTime()) / 864e5) + 1;
    return { spent: r, days: d };
  }, [D.txs, D.today]);
  const spentTotal = Object.values(spent).reduce((a, b) => a + b, 0);
  const cats = D.cats.filter(c => c !== '收入');

  const init = () => ({
    f: Object.fromEntries(fixedRows.map(x => [x.r.id, String(x.amt)])),
    c: Object.fromEntries(cats.map(c => [c, D.catBudgets[c] ? String(D.catBudgets[c]) : ''])),
  });
  const [v, setV] = useState(init);
  const key = fixedRows.map(x => x.r.id + x.amt).join('|') + cats.map(c => c + (D.catBudgets[c] ?? '')).join('|');
  useEffect(() => { setV(init()); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const fixedSum = fixedRows.reduce((s, x) => s + (x.posted || x.skipped ? x.amt : Number(v.f[x.r.id]) || 0), 0);
  const living = Math.max(0, month - fixedSum);
  const catSum = cats.reduce((s, c) => s + (Number(v.c[c]) || 0), 0);
  const other = month - fixedSum - catSum;
  const dirty = JSON.stringify(v) !== JSON.stringify(init());

  // 依實際花費比例分配生活費；最後留 1 成當其他彈性花費
  const suggest = () => {
    const pool = Math.round(living * 0.9);
    setV(p => ({ ...p, c: Object.fromEntries(cats.map(c => [c, spent[c] ? String(Math.round((pool * spent[c]) / spentTotal / 100) * 100) : ''])) }));
    toast('已依實際花費比例帶入，可再自己改');
  };

  async function save() {
    await run(async () => {
      for (const x of fixedRows) {
        if (x.posted || x.skipped) continue;
        const n = Math.max(0, Math.round(Number(v.f[x.r.id]) || 0));
        if (n !== x.amt) await D.setMonthBudget(`cfg:ramt:${x.r.id}:${ym}`, n === Number(x.r.amount) ? null : n);
      }
      for (const c of cats) {
        const n = Number(v.c[c]) > 0 ? Math.round(Number(v.c[c])) : null;
        if (n !== (D.catBudgets[c] || null)) await D.setCatBudget(c, n);
      }
    }, '預算分配已儲存');
  }

  return (
    <div className="btable">
      <div className="bt-top"><span>{Number(ym.slice(5))} 月預算</span><b>{num(month)}</b></div>
      <p className="note" style={{ marginTop: 0 }}>月預算來自「薪水分配」（薪水 − 存錢）。下面先扣固定支出，再分給各分類，剩下的就是其他彈性花費。</p>

      <h4>固定支出 <small>本月金額，可直接改</small></h4>
      <ul className="bt-list">
        {fixedRows.map(x => (
          <li key={x.r.id}>
            <span className="bt-name"><span className="dot" style={{ background: colorFor(x.r.category) }} />{x.r.name}<small>{x.posted ? '本月已入帳' : x.skipped ? '本月不扣' : `每月 ${x.r.day_of_month} 日`}</small></span>
            {x.posted || x.skipped ? <b className="bt-fixed">{num(x.amt)}</b>
              : <input type="number" inputMode="numeric" min="0" value={v.f[x.r.id] ?? ''} onChange={e => setV({ ...v, f: { ...v.f, [x.r.id]: e.target.value } })} aria-label={x.r.name + ' 本月金額'} />}
          </li>
        ))}
        {!fixedRows.length && <li className="empty">還沒有固定支出，可以在下方「固定支出」新增。</li>}
        <li className="bt-sum"><span>固定支出合計</span><b>{num(fixedSum)}</b></li>
        <li className="bt-sum"><span>＝ 生活費（可分給分類）</span><b>{num(living)}</b></li>
      </ul>

      <h4>分類預算 <small>每月上限，空白＝不限</small></h4>
      <div className="row wrap" style={{ gap: 8, marginBottom: 6 }}>
        <button type="button" className="mini" disabled={!spentTotal} onClick={suggest}>照實際花費比例帶入</button>
        <button type="button" className="mini" onClick={() => setV(p => ({ ...p, c: Object.fromEntries(cats.map(c => [c, ''])) }))}>全部清空</button>
      </div>
      <p className="note" style={{ marginTop: 0 }}>{spentTotal ? `灰字是記帳這 ${days} 天的實際花費（不含固定支出）。天數還少的話，先當參考就好。` : '還沒有日常花費紀錄，先自己填，或記幾天後再按「照實際花費比例帶入」。'}</p>
      <ul className="bt-list">
        {cats.map(c => {
          const custom = !(CATS as readonly string[]).includes(c);
          return (
            <li key={c}>
              <span className="bt-name"><span className="dot" style={{ background: colorFor(c) }} />{c}
                <small>{spent[c] ? `${days} 天花 ${num(spent[c])}` : ''}{custom && <button type="button" className="link warn-t" onClick={() => run(() => D.removeCategory(c), `已移除「${c}」`)}>移除</button>}</small></span>
              <input type="number" inputMode="numeric" min="0" placeholder="不限" value={v.c[c] ?? ''} onChange={e => setV({ ...v, c: { ...v.c, [c]: e.target.value } })} aria-label={c + ' 每月上限'} />
            </li>
          );
        })}
        <li className={'bt-sum' + (other < 0 ? ' warn-t' : '')}><span>其他彈性花費（自動算）</span><b>{num(other)}</b></li>
      </ul>
      {other < 0 && <p className="note warn-t">固定支出加分類已超過月預算 {num(-other)}，請調低一些。</p>}

      <button type="button" className="pri block" style={{ marginTop: 12 }} disabled={!dirty} onClick={save}>{dirty ? '儲存' : '已儲存'}</button>
    </div>
  );
}
