'use client';
import { useEffect, useMemo, useState } from 'react';
import { colorFor, fixedTotal, num, planMonth, shiftMonth } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Seg, useAsync } from './ui';

// 設定值存在 month_budgets 的特殊鍵（不需要改資料庫結構）
export const K_SALARY = 'cfg:salary';                       // 最近一次的薪水（預設值）
const kSalaryOf = (ym: string) => `cfg:salary:${ym}`;       // 每個月各自的薪水
const K_SAVE_PCT = 'cfg:savepct';                           // 存錢比例 ×10（例：125 = 12.5%）
const K_SAVE_AMT = 'cfg:saveamt';                           // 自訂存錢金額（-1 = 用比例）
const kPct = (c: string) => `cfg:pct:${c}`;                 // 分類比例 ×10
const K_PAYLAST = 'cfg:paylast';                            // 1 = 用上個月入帳的薪水分配這個月
// 分類預算的建議比例（佔生活費）；固定支出類（例如貸款）預設 0
const TEMPLATE: Record<string, number> = { 餐飲: 35, 超商: 5, 日用品: 10, 交通: 10, 娛樂: 10, 購物: 10, 醫療: 5, 居家: 5, 其他: 10 };

/** 依薪水自動分配：薪水 − 存錢 ＝ 這個月的預算；扣掉固定支出後的生活費再依比例分給各分類 */
const srcYmOf = (ym: string, w: 'this' | 'last') => (w === 'last' ? shiftMonth(ym, -1) : ym);

export function SalaryPlan({ compact, onDone, initialSalary }: { compact?: boolean; onDone?: () => void; initialSalary?: number }) {
  const D = useData(); const run = useAsync();
  const ym = D.today.slice(0, 7); const MB = D.monthBudgets;
  const incOf = (m: string) => D.txs.filter(t => t.kind === 'inc' && t.date.startsWith(m)).reduce((s, t) => s + t.amount, 0);
  const [payLast, setPayLast] = useState<'this' | 'last'>(MB[K_PAYLAST] === 1 ? 'last' : 'this');
  const srcYm = payLast === 'last' ? shiftMonth(ym, -1) : ym;
  const srcInc = incOf(srcYm);
  const guess = MB[kSalaryOf(ym)] ?? (srcInc || MB[K_SALARY] || 0);
  const [salary, setSalary] = useState(initialSalary ? String(initialSalary) : guess ? String(guess) : '');
  useEffect(() => { if (!initialSalary && srcInc && MB[kSalaryOf(ym)] == null) setSalary(String(srcInc)); }, [payLast]); // eslint-disable-line react-hooks/exhaustive-deps
  const [useAmt, setUseAmt] = useState(MB[K_SAVE_AMT] != null && MB[K_SAVE_AMT] >= 0);
  const [pct, setPct] = useState(String(MB[K_SAVE_PCT] != null ? MB[K_SAVE_PCT] / 10 : 10));
  const [amt, setAmt] = useState(MB[K_SAVE_AMT] != null && MB[K_SAVE_AMT] >= 0 ? String(MB[K_SAVE_AMT]) : '');
  const initPcts = () => Object.fromEntries(D.cats.map(c => [c, String(MB[kPct(c)] != null ? MB[kPct(c)] / 10 : TEMPLATE[c] ?? 0)]));
  const [cp, setCp] = useState<Record<string, string>>(initPcts);
  useEffect(() => { setCp(p => { const n = { ...initPcts(), ...p }; return n; }); }, [D.cats.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const sal = Math.max(0, Number(salary) || 0);
  const pctN = Math.min(100, Math.max(0, Number(pct) || 0));
  const saving = useAmt ? Math.max(0, Number(amt) || 0) : Math.round((sal * pctN) / 100);
  const fixed = fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets);
  const monthBudget = Math.max(0, sal - saving);
  const living = Math.max(0, monthBudget - fixed);
  const daily = useMemo(() => planMonth(ym, monthBudget, D.txs, D.overrides, { today: D.today, fixed }).find(p => p.date === D.today)?.budget ?? 0, [ym, monthBudget, D.txs, D.overrides, D.today, fixed]);
  const over = sal > 0 && sal - saving - fixed < 0;
  const catPct = (c: string) => Math.max(0, Number(cp[c]) || 0);
  const totalPct = D.cats.reduce((s, c) => s + catPct(c), 0);
  const catAmt = (c: string) => Math.round((living * catPct(c)) / 100);

  async function apply() {
    if (!sal) return;
    const ok = await run(async () => {
      await D.setMonthBudget(kSalaryOf(ym), sal); await D.setMonthBudget(K_SALARY, sal); await D.setMonthBudget(K_PAYLAST, payLast === 'last' ? 1 : 0);
      await D.setMonthBudget(K_SAVE_PCT, Math.round(pctN * 10)); await D.setMonthBudget(K_SAVE_AMT, useAmt ? saving : -1);
      await D.setMonthBudget(ym, monthBudget);           // 這個月用這次的薪水
      await D.saveProfile({ monthly_budget: monthBudget }); // 之後的月份先沿用，換月時再依新薪水套用
      for (const c of D.cats) {
        const p = catPct(c); await D.setMonthBudget(kPct(c), Math.round(p * 10));
        await D.setCatBudget(c, p > 0 ? catAmt(c) : null);
      }
    }, `已分配：今天起每天約 ${num(daily)} 元`);
    if (ok) onDone?.();
  }

  return (
    <div className="salary">
      <div className="sal-save">
        <span className="muted small">用哪個月入帳的薪水來分配 {Number(ym.slice(5))} 月？</span>
        <Seg value={payLast} onChange={setPayLast} options={[['last', `上個月（${Number(srcYmOf(ym, 'last').slice(5))} 月）入帳`], ['this', `這個月（${Number(ym.slice(5))} 月）入帳`]]} />
      </div>
      <label>薪水金額（實拿）<input type="number" inputMode="numeric" min="0" placeholder="例如 36000" value={salary} onChange={e => setSalary(e.target.value)} /></label>
      {srcInc > 0 && Number(salary) !== srcInc && <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setSalary(String(srcInc))}>帶入 {Number(srcYm.slice(5))} 月已記的收入 {num(srcInc)}</button>}

      <div className="sal-save">
        <span className="muted small">每月先存起來</span>
        <div className="chips">
          {[0, 10, 20, 30].map(p => <button type="button" key={p} className="chip" aria-pressed={!useAmt && pctN === p} onClick={() => { setUseAmt(false); setPct(String(p)); }}>{p === 0 ? '不存' : p + '%'}</button>)}
        </div>
        <div className="grid2" style={{ marginTop: 0 }}>
          <label>自訂比例（%）<input type="number" inputMode="decimal" min="0" max="100" step="0.5" value={useAmt ? '' : pct} placeholder="例如 15" onChange={e => { setUseAmt(false); setPct(e.target.value); }} /></label>
          <label>或固定金額<input type="number" inputMode="numeric" min="0" value={useAmt ? amt : ''} placeholder="例如 5000" onChange={e => { setUseAmt(e.target.value !== ''); setAmt(e.target.value); }} /></label>
        </div>
      </div>

      {sal > 0 && (
        <div className="sal-flow">
          <div><span>薪水</span><b>{num(sal)}</b></div>
          <div><span>− 存錢{!useAmt && ` ${pctN}%`}</span><b>{num(saving)}</b></div>
          <div><span>− 固定支出</span><b>{num(fixed)}</b></div>
          <div className="res"><span>＝ 生活費</span><b>{num(living)}</b></div>
          <div className="res big"><span>今天起每天約</span><b>{num(daily)}</b></div>
        </div>
      )}
      {over && <p className="note warn-t">存錢加固定支出已經超過薪水，請調低存錢比例。</p>}

      <details open={!compact}>
        <summary>分類預算自動分配（比例可改）</summary>
        <p className="note" style={{ marginTop: 4 }}>依生活費的比例算出每個分類的上限，薪水變了金額會跟著變。房租、貸款這類已在固定支出的，比例填 0。</p>
        <ul className="pctset">
          {D.cats.map(c => (
            <li key={c}>
              <span className="cn"><span className="dot" style={{ background: colorFor(c) }} />{c}</span>
              <span className="pct-in"><input type="number" inputMode="decimal" min="0" max="100" step="1" value={cp[c] ?? ''} onChange={e => setCp({ ...cp, [c]: e.target.value })} aria-label={c + ' 比例'} /><em>%</em></span>
              <b className="pct-amt">{catPct(c) ? num(catAmt(c)) : '不限'}</b>
            </li>
          ))}
        </ul>
        <p className={'note' + (totalPct > 100 ? ' warn-t' : '')}>合計 {Math.round(totalPct * 10) / 10}%{totalPct < 100 ? `，還有 ${Math.round((100 - totalPct) * 10) / 10}% 沒分配（可當彈性零用）` : totalPct > 100 ? '，超過 100%，請調低一些' : ''}</p>
      </details>

      {!compact && <p className="note">套用後：這個月的預算＝薪水−存錢，分類預算依比例自動帶入。下個月薪水不同時，回來輸入新的薪水再套用一次即可。每天的額度和單日預算仍可手動修改。</p>}
      <button type="button" className="pri block" disabled={!sal || over || totalPct > 100} onClick={apply}>套用這個分配</button>
    </div>
  );
}
