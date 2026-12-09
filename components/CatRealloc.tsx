'use client';
import { useMemo, useState } from 'react';
import { addDays, colorFor, counted, fixedTotal, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, Seg, useAsync } from './ui';

/** 重新配置分類預算：參考最近實際花費（不含固定支出），把生活費分給各分類 */
export function CatRealloc() {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="big-btn" style={{ marginTop: 10, width: '100%' }} onClick={() => setOpen(true)}>重新配置分類預算</button>
    {open && <Realloc onClose={() => setOpen(false)} />}
  </>;
}

function Realloc({ onClose }: { onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const ym = D.today.slice(0, 7);
  const [range, setRange] = useState<'30' | '90'>('30');
  const living = Math.max(0, D.monthBudget(ym) - fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets));
  // 最近實際花費：只算計入預算、而且不是固定支出的紀錄
  const spent = useMemo(() => {
    const from = addDays(D.today, -Number(range) + 1); const r: Record<string, number> = {};
    for (const t of D.txs) if (t.date >= from && t.date <= D.today && counted(t) && t.source !== 'recurring') { const c = t.category || '其他'; r[c] = (r[c] || 0) + t.amount; }
    return r;
  }, [D.txs, D.today, range]);
  const total = Object.values(spent).reduce((a, b) => a + b, 0);
  const cats = [...new Set([...D.cats, ...Object.keys(spent)])].filter(c => c !== '收入');
  const suggest = () => Object.fromEntries(cats.map(c => [c, total ? String(Math.round((living * (spent[c] || 0)) / total)) : String(D.catBudgets[c] || '')]));
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(cats.map(c => [c, D.catBudgets[c] ? String(D.catBudgets[c]) : ''])));
  const sum = cats.reduce((a, c) => a + (Number(vals[c]) || 0), 0);
  const left = living - sum;

  return (
    <Modal title="重新配置分類預算" open onClose={onClose} wide>
      <div className="stack">
        <p className="note" style={{ marginTop: 0 }}>這個月可分配的生活費是 <b>{num(living)}</b>（月預算扣掉固定支出）。右邊是最近實際花了多少，可以參考後填每個分類的上限；空白＝不限制。</p>
        <div className="row wrap between">
          <Seg value={range} onChange={setRange} options={[['30', '近 30 天'], ['90', '近 90 天']]} />
          <div className="row"><button type="button" className="mini" disabled={!total} onClick={() => setVals(suggest())}>照實際花費比例分配</button><button type="button" className="mini" onClick={() => setVals(Object.fromEntries(cats.map(c => [c, ''])))}>全部清空</button></div>
        </div>
        <ul className="realloc">
          <li className="hd"><span>分類</span><span>近 {range} 天花費</span><span>每月上限</span></li>
          {cats.map(c => (
            <li key={c}>
              <span className="cn"><span className="dot" style={{ background: colorFor(c) }} />{c}</span>
              <span className="muted">{spent[c] ? num(spent[c]) : '—'}{total && spent[c] ? <small> {Math.round((spent[c] / total) * 100)}%</small> : null}</span>
              <input type="number" inputMode="numeric" min="0" placeholder="不限" value={vals[c] ?? ''} onChange={e => setVals({ ...vals, [c]: e.target.value })} aria-label={c + ' 每月上限'} />
            </li>
          ))}
        </ul>
        <p className={'note' + (left < 0 ? ' warn-t' : '')} style={{ marginTop: 0 }}>已分配 {num(sum)}／{num(living)}　{left >= 0 ? `還剩 ${num(left)} 沒分配（可當彈性零用）` : `超過 ${num(-left)}，請調低一些`}</p>
        <p className="note" style={{ marginTop: 0 }}>固定支出（保險、學貸等）已經先從月預算扣掉，不需要在這裡再分配。</p>
        <div className="row end"><button type="button" onClick={onClose}>取消</button><button type="button" className="pri" onClick={async () => {
          if (await run(async () => { for (const c of cats) { const v = Number(vals[c]); const cur = D.catBudgets[c] || null; const next = v > 0 ? Math.round(v) : null; if (next !== cur) await D.setCatBudget(c, next); } }, '分類預算已更新')) onClose();
        }}>套用</button></div>
      </div>
    </Modal>
  );
}
