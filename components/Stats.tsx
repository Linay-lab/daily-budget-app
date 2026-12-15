'use client';
import { useMemo, useState } from 'react';
import { colorFor, categoryTotals, nt, num, planMonth, fixedTotal, shiftMonth } from '@/lib/logic';
import { useData } from '@/lib/store';
import { MonthNav, Seg } from './ui';
import { DayBudgetModal } from './Pickers';

export default function Stats() {
  const D = useData();
  const [ym, setYm] = useState(D.today.slice(0, 7)); const [editDay, setEditDay] = useState<string | null>(null);
  const hasProj = D.txs.some(t => t.project); const [withProj, setWithProj] = useState(true);
  const tv = useMemo(() => (withProj ? D.txs : D.txs.filter(t => !t.project)), [D.txs, withProj]);
  const plan = useMemo(() => planMonth(ym, D.monthBudget(ym), D.txs, D.overrides, { today: D.today, fixed: fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets) }), [ym, D]);
  const mb = D.monthBudget(ym);
  const prevYm = shiftMonth(ym, -1);
  const lim = D.catLimits(ym); const fixedCur = Object.fromEntries(Object.entries(categoryTotals(ym, tv)).map(([c, v]) => [c, v - (categoryTotals(ym, tv, true)[c] || 0)])); const cur = categoryTotals(ym, tv); const prev = categoryTotals(prevYm, tv);
  const prevSpent = Object.values(prev).reduce((a, b) => a + b, 0); const spent = Object.values(cur).reduce((a, b) => a + b, 0); const fx = fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets);
  const cats = [...new Set([...D.cats, ...Object.keys(cur), ...Object.keys(lim)])].filter(c => cur[c] || prev[c] || lim[c]).sort((a, b) => (cur[b] || 0) - (cur[a] || 0));
  const cmax = Math.max(1, ...cats.map(c => Math.max(cur[c] || 0, prev[c] || 0, lim[c] || 0)));
  const maxBud = Math.max(0, ...plan.map(p => p.budget));
  const dmax = Math.max(1, maxBud * 2.2, ...plan.map(p => maxBud ? Math.min(p.spent, maxBud * 3) : p.spent));
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(ym, i - 5)).map(m => ({ m, s: Object.values(categoryTotals(m, tv)).reduce((a, b) => a + b, 0), b: D.monthBudget(m) }));
  const mmax = Math.max(1, ...months.map(x => Math.max(x.s, x.b)));
  const income = D.txs.filter(t => t.kind === 'inc' && t.date.startsWith(ym) && !t.excluded).reduce((a, t) => a + Number(t.amount), 0);
  const net = income - spent; const rate = income ? Math.round((net / income) * 100) : null;
  const top = cats[0]; const diff = spent - prevSpent;
  const overDays = plan.filter(p => p.date <= D.today && p.spent > p.budget).length;

  return (
    <div className="stack-l">
      <MonthNav ym={ym} setYm={setYm} />
      {hasProj && <div className="row" style={{ justifyContent: 'center' }}><Seg value={withProj ? 'all' : 'daily'} onChange={v => setWithProj(v === 'all')} options={[['all', '含專案（旅遊等）'], ['daily', '只看日常']]} /></div>}
      <section className="card">
        <h2>本月收支</h2>
        <div className="kpi">
          <div><span>收入</span><b>{num(income)}</b></div>
          <div><span>支出（含固定）</span><b>{num(spent)}</b></div>
          <div><span>結餘</span><b className={net < 0 ? 'neg' : ''}>{num(net)}</b></div>
          <div><span>儲蓄率</span><b className={rate != null && rate < 0 ? 'neg' : ''}>{rate == null ? '—' : rate + '%'}</b></div>
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>收入＝這個月記到的收入；轉帳、不計入的不算。</p>
      </section>
      <section className="card">
        {mb === 0 && <p className="warnrow over" style={{ margin: '0 0 10px' }}>本月預算目前是 0，所以每一筆都算超支。請到「設定 → 依薪水自動分配」或「每月預算」設定金額。</p>}
        <h2 className="finding">{spent ? <>本月花了 {nt(spent)}，{spent <= mb ? `還在預算內，剩 ${nt(mb - spent)}` : `超出預算 ${nt(spent - mb)}`}</> : '這個月還沒有支出'}</h2>
        <div className="figs">
          <div><span>預算</span><b>{num(mb)}</b></div>
          <div><span>比上月</span><b className={!prevSpent ? '' : diff > 0 ? 'up' : 'down'}>{prevSpent ? (diff > 0 ? '+' : '') + num(diff) : '—'}</b></div>
          <div><span>最多花在</span><b>{top ? top : '—'}</b></div>
          <div><span>超支天數</span><b>{overDays}</b></div>
        </div>
      </section>

      <section className="card">
        <h2>每日花費與自動預算</h2><p className="muted small">點任一天可以修改那天的預算。</p>{fx > 0 && <p className="muted small">固定支出 {nt(fx)} 已先從月預算扣除，不算在某一天。</p>}
        <div className="cols" aria-label="每日花費長條圖">
          {plan.map(p => (
            <div key={p.date} role="button" tabIndex={0} onClick={() => setEditDay(p.date)} className={'col' + (p.date > D.today ? ' fut' : '') + (p.date === D.today ? ' now' : '')} title={`${p.day} 日：花 ${num(p.spent)}／預算 ${num(p.budget)}`}>
              <div className={'b' + (p.spent > p.budget ? ' over' : '')} style={{ height: Math.min(100, (p.spent / dmax) * 100) + '%' }} />
              <div className="bl" style={{ bottom: (p.budget / dmax) * 100 + '%' }} />
            </div>
          ))}
        </div>
        <div className="days">{plan.map(p => <span key={p.day}>{p.day % 5 === 0 || p.day === 1 ? p.day : ''}</span>)}</div>
        <div className="legend"><span><i />已花</span><span><i className="o" />超出當日預算</span><span><i className="l" />當日預算</span></div>
      </section>

      <section className="card">
        <h2>分類支出</h2>
        <p className="muted small">長條 = 本月，細線 = 上月，紅色刻度 = 分類預算</p>
        <ul className="catbars">
          {cats.map(c => {
            const v = cur[c] || 0, p = prev[c] || 0, b = lim[c] ? lim[c] + (fixedCur[c] || 0) : 0; // 上限＝分類預算＋該分類的固定支出
            return (
              <li key={c}>
                <span className="cn"><span className="dot" style={{ background: colorFor(c) }} />{c}</span>
                <span className="track">
                  <i className="bar" style={{ width: (v / cmax) * 100 + '%', background: colorFor(c) }} />
                  <i className="prev" style={{ width: (p / cmax) * 100 + '%' }} />
                  {b ? <i className="cap" style={{ left: (b / cmax) * 100 + '%' }} /> : null}
                </span>
                <span className="cv">{num(v)}{b ? <small className={v > b ? 'up' : ''}>/{num(b)}</small> : null}</span>
              </li>
            );
          })}
        </ul>
        {!cats.length && <p className="empty">沒有資料。</p>}
      </section>

      <section className="card">
        <h2>近 6 個月</h2>
        <div className="months">
          {months.map(x => (
            <div key={x.m} className="mcol">
              <span className="mv">{x.s ? num(x.s / 1000) + 'k' : ''}</span>
              <div className="mtrack"><div className={'b' + (x.s > x.b ? ' over' : '')} style={{ height: (x.s / mmax) * 100 + '%' }} /><div className="bl" style={{ bottom: (x.b / mmax) * 100 + '%' }} /></div>
              <span className="ml">{Number(x.m.slice(5))}月</span>
            </div>
          ))}
        </div>
      </section>
      <DayBudgetModal date={editDay} onClose={() => setEditDay(null)} />
    </div>
  );
}
