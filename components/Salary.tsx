'use client';
import { useEffect, useState } from 'react';
import { fixedTotal, num, planMonth, shiftMonth } from '@/lib/logic';
import { useData } from '@/lib/store';
import { useAsync } from './ui';

// 薪水與存錢設定存在 month_budgets 的特殊鍵，不需要改資料庫結構
export const K_SALARY = 'cfg:salary';
export const K_SAVING = 'cfg:saving';

/** 依薪水自動分配：薪水 − 存錢 ＝ 每月預算；固定支出先扣，剩下平均到每天 */
export function SalaryPlan({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const D = useData(); const run = useAsync();
  const ym = D.today.slice(0, 7);
  const lastInc = D.txs.filter(t => t.kind === 'inc' && t.date.startsWith(shiftMonth(ym, -1))).reduce((s, t) => s + t.amount, 0);
  const savedSalary = D.monthBudgets[K_SALARY]; const savedSaving = D.monthBudgets[K_SAVING];
  const [salary, setSalary] = useState(savedSalary ? String(savedSalary) : lastInc ? String(lastInc) : '');
  const [mode, setMode] = useState<'pct' | 'amt'>('pct');
  const [pct, setPct] = useState(savedSalary && savedSaving != null ? Math.round((savedSaving / savedSalary) * 100) : 20);
  const [amt, setAmt] = useState(savedSaving != null ? String(savedSaving) : '');
  useEffect(() => { if (savedSalary) setSalary(String(savedSalary)); }, [savedSalary]);

  const sal = Math.max(0, Number(salary) || 0);
  const saving = mode === 'pct' ? Math.round((sal * pct) / 100) : Math.max(0, Number(amt) || 0);
  const fixed = fixedTotal(ym, D.txs, D.recurring, D.today);
  const monthBudget = Math.max(0, sal - saving);
  const living = Math.max(0, monthBudget - fixed);
  // 依本月已經花的錢，算出從今天起每天能花多少（和首頁一致）
  const daily = planMonth(ym, monthBudget, D.txs, D.overrides, { today: D.today, fixed }).find(p => p.date === D.today)?.budget ?? 0;
  const over = sal > 0 && sal - saving - fixed < 0;

  async function apply() {
    if (!sal) return;
    const ok = await run(async () => {
      await D.setMonthBudget(K_SALARY, sal); await D.setMonthBudget(K_SAVING, saving);
      await D.saveProfile({ monthly_budget: monthBudget });
      if (D.monthBudgets[ym] != null) await D.setMonthBudget(ym, null);
    }, `已分配：每天約 ${num(daily)} 元`);
    if (ok) onDone?.();
  }

  return (
    <div className="salary">
      <label>每月薪水（實拿）<input type="number" inputMode="numeric" min="0" placeholder={lastInc ? String(lastInc) : '例如 38000'} value={salary} onChange={e => setSalary(e.target.value)} /></label>
      <div className="sal-save">
        <span className="muted small">每月先存起來</span>
        <div className="chips">
          {[0, 10, 20, 30].map(p => <button type="button" key={p} className="chip" aria-pressed={mode === 'pct' && pct === p} onClick={() => { setMode('pct'); setPct(p); }}>{p === 0 ? '不存' : p + '%'}</button>)}
          <button type="button" className="chip" aria-pressed={mode === 'amt'} onClick={() => { setMode('amt'); if (!amt) setAmt(String(saving)); }}>自訂金額</button>
        </div>
        {mode === 'amt' && <input type="number" inputMode="numeric" min="0" value={amt} placeholder="每月存多少" onChange={e => setAmt(e.target.value)} />}
      </div>
      {sal > 0 && (
        <div className="sal-flow">
          <div><span>薪水</span><b>{num(sal)}</b></div>
          <div><span>− 存錢</span><b>{num(saving)}</b></div>
          <div><span>− 固定支出</span><b>{num(fixed)}</b></div>
          <div className="res"><span>＝ 生活費</span><b>{num(living)}</b></div>
          <div className="res big"><span>今天起每天約</span><b>{num(daily)}</b></div>
        </div>
      )}
      {over && <p className="note warn-t">存錢加固定支出已經超過薪水，請調低存錢比例。</p>}
      {!compact && <p className="note">固定支出（房租、訂閱等）在下方「固定支出」設定，會自動扣掉；本月已經花的錢也會算進去。套用後每月預算＝薪水−存錢，每天的額度和單日預算仍然可以手動修改。</p>}
      <button type="button" className="pri block" disabled={!sal || over} onClick={apply}>套用這個分配</button>
    </div>
  );
}
