'use client';
import { useEffect, useMemo, useState } from 'react';
import { CATS, Recurring, colorFor, num, planMonth, fixedTotal, recurOff, shiftMonth, ymNum } from '@/lib/logic';
import { AccountSelect, DayBudgetModal } from './Pickers';
import { SalaryPlan } from './Salary';
import { PayslipButton } from './PayslipImport';
import { BudgetTable } from './CatRealloc';
import { MascotSetting } from './MascotSetting';
import { Help } from './Help';
import { RemindSetting } from './RemindSetting';
import { Modal } from './ui';
import { useData, clearCache } from '@/lib/store';
import { sb } from '@/lib/supabase';
import { MonthNav, useAsync, useToast } from './ui';

const WD = '日一二三四五六';

export default function Settings({ email }: { email: string }) {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const [ym, setYm] = useState(D.today.slice(0, 7));
  const [def, setDef] = useState(String(D.profile?.monthly_budget ?? 20000));
  const [mon, setMon] = useState('');
  useEffect(() => { setDef(String(D.profile?.monthly_budget ?? 20000)); }, [D.profile?.monthly_budget]);
  useEffect(() => { setMon(D.monthBudgets[ym] != null ? String(D.monthBudgets[ym]) : ''); }, [ym, D.monthBudgets]);
  const plan = useMemo(() => planMonth(ym, D.monthBudget(ym), D.txs, D.overrides, { today: D.today, fixed: fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets) }), [ym, D]);

  const [rk, setRk] = useState(''); const [ra, setRa] = useState<'exclude' | 'delete'>('exclude');
  const [fn, setFn] = useState(''); const [fa, setFa] = useState(''); const [fd, setFd] = useState('5'); const [fc, setFc] = useState('居家'); const [facc, setFacc] = useState('');
  const [code, setCode] = useState(D.profile?.carrier_code || '');
  const [npw, setNpw] = useState('');
  const [newCat, setNewCat] = useState(''); const [editDay, setEditDay] = useState<string | null>(null); const [editRec, setEditRec] = useState<Recurring | null>(null); const [raMonth, setRaMonth] = useState(D.today.slice(0, 7)); const [raAmt, setRaAmt] = useState('');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const endpoint = origin + '/api/ingest';
  const token = D.profile?.ingest_token || '';
  const copy = (s: string) => navigator.clipboard?.writeText(s).then(() => toast('已複製'), () => toast('請手動複製'));

  return (
    <div className="stack-l">
      <details className="card fold">
        <summary><span>❓ 使用說明</span><small>常見問題，可以搜尋</small></summary>
        <Help />
      </details>

      <details className="card fold">
        <summary><span>薪水分配</span><small>薪水 − 存錢 ＝ 每月預算</small></summary>
        <PayslipButton className="big-btn" />
        <SalaryPlan />
      </details>

      <details className="card fold">
        <summary><span>固定支出</span><small>房租、貸款、訂閱每月自動記</small></summary>
        <p className="note">房租、訂閱、保險等，每月到了那天會自動入帳。</p>
        <ul className="plain">
          {D.recurring.map(r => (
            <li key={r.id} className="row between">
              <span><b>{r.name}</b>{D.monthBudgets[`cfg:rvar:${r.id}`] ? <em className="tag">金額不固定</em> : null} <span className="muted">{D.monthBudgets[`cfg:rint:${r.id}`] != null ? `每 2 個月（月均 ${num(Math.round(r.amount / 2))}）` : '每月'} {r.day_of_month} 日 · {r.category} · {D.accounts.find(a => a.id === r.account_id)?.name || '未指定付款'}</span></span>
              <span className="row"><b>{num(r.amount)}</b>
                <button className="mini" onClick={() => setEditRec({ ...r })}>編輯</button>
                <button className="mini" onClick={() => run(() => D.updateRecurring(r.id, { active: !r.active }))}>{r.active ? '暫停' : '啟用'}</button>
                <button className="mini warn" onClick={() => run(() => D.deleteRecurring(r.id), '已移除')}>移除</button></span>
            </li>
          ))}
          {!D.recurring.length && <li className="empty">還沒有固定支出。</li>}
        </ul>
        <form className="grid2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const a = Number(fa); if (!fn.trim() || !(a > 0)) return; if (await run(() => D.addRecurring({ name: fn.trim(), amount: a, day_of_month: Math.min(31, Math.max(1, Number(fd) || 1)), category: fc, account_id: facc || null, active: true }), '已新增固定支出')) { setFn(''); setFa(''); } }}>
          <label>名稱<input value={fn} onChange={e => setFn(e.target.value)} placeholder="房租" /></label>
          <label>金額<input type="number" inputMode="numeric" value={fa} onChange={e => setFa(e.target.value)} /></label>
          <label>每月幾號<input type="number" min="1" max="31" value={fd} onChange={e => setFd(e.target.value)} /></label>
          <label>分類<select value={fc} onChange={e => setFc(e.target.value)}>{D.cats.map(c => <option key={c}>{c}</option>)}</select></label>
          <div className="full"><AccountSelect value={facc} onChange={setFacc} /></div>
          <button className="pri full">新增固定支出</button>
        </form>
      </details>

      <details className="card fold">
        <summary><span>預算分配</span><small>固定支出、各分類，剩下自動算</small></summary>
        <BudgetTable />
        <form className="row" style={{ marginTop: 10 }} onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const n = newCat.trim(); if (!n) return; if (D.cats.includes(n)) { toast('已經有這個分類了'); return; } if (await run(() => D.addCategory(n), `已新增分類「${n}」`)) setNewCat(''); }}>
          <input className="grow" value={newCat} maxLength={10} onChange={e => setNewCat(e.target.value)} placeholder="新增分類，例如 寵物、孝親、學習" /><button>新增</button>
        </form>
      </details>

      <details className="card fold">
        <summary><span>每日預算明細</span><small>直接改月預算，或指定某一天的額度</small></summary>
        <div className="grid2">
          <label>沒設薪水時的每月預算<input type="number" inputMode="numeric" value={def} onChange={e => setDef(e.target.value)} onBlur={() => { const v = Math.max(0, Number(def) || 0); if (v !== D.profile?.monthly_budget) run(() => D.saveProfile({ monthly_budget: v }), '已更新預設預算'); }} /></label>
          <label>{Number(ym.slice(5))} 月預算（空白＝用預設）<input type="number" inputMode="numeric" value={mon} onChange={e => setMon(e.target.value)} onBlur={() => { const v = mon === '' ? null : Math.max(0, Number(mon)); if (v !== (D.monthBudgets[ym] ?? null)) run(() => D.setMonthBudget(ym, v), '已更新本月預算'); }} /></label>
        </div>
        <p className="note">平常用「薪水分配」就會自動算好，不用動這裡。只有想直接指定月預算、或某天要多留額度（例如聚餐）時才用。<br />每日預算自動生成：（本月預算 − 之前已花 − 手動指定日）÷ 剩下的天數。今天多花，之後每天自動少一點。</p>
        <details>
          <summary>每日預算明細（點金額就能修改那一天）</summary>
          <p className="note">右邊金額是「那一天的預算」，等於首頁的「今日預算」。首頁大字「今天還可以花」＝今日預算 − 今天已花。每天的預算都是當天早上重新算的，所以前幾天的金額會和今天不一樣。</p>
          <div className="row between" style={{ marginTop: 10 }}><MonthNav ym={ym} setYm={setYm} /><button className="mini warn" onClick={() => run(() => D.clearOverrides(ym), '本月已全部恢復自動')}>全部恢復自動</button></div>
          <ul className="days-list">
            {plan.map(p => (
              <li key={p.date} className={p.date === D.today ? 'now' : ''}>
                <span>{p.day} 日（{WD[new Date(p.date + 'T00:00').getDay()]}）{p.date === D.today && <em className="tag">今天</em>}</span>
                <span className="muted small">{p.date <= D.today ? `花 ${num(p.spent)}${p.date === D.today ? `・剩 ${num(p.budget - p.spent)}` : ''}` : p.auto ? '自動' : '手動'}</span>
                <button type="button" className="mini day-btn" onClick={() => setEditDay(p.date)}>{num(p.budget)} ✎</button>
              </li>
            ))}
          </ul>
        </details>
      </details>

      <details className="card fold">
        <summary><span>自動排除規則</span><small>代買、報帳的店自動處理</small></summary>
        <p className="note">店名或品項含關鍵字就自動處理，例如幫家人代買、公司報帳的店。</p>
        <ul className="plain">
          {D.rules.map(r => <li key={r.id} className="row between"><span><b>{r.keyword}</b> <span className="muted">{r.action === 'delete' ? '自動刪除（不匯入）' : '排除預算（保留紀錄）'}</span></span><button className="mini warn" onClick={() => run(() => D.deleteRule(r.id))}>移除</button></li>)}
          {!D.rules.length && <li className="empty">還沒有規則。</li>}
        </ul>
        <form className="grid2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!rk.trim()) return; if (await run(() => D.addRule({ keyword: rk.trim(), action: ra }), '已新增規則')) setRk(''); }}>
          <label>關鍵字<input value={rk} onChange={e => setRk(e.target.value)} placeholder="好市多" /></label>
          <label>動作<select value={ra} onChange={e => setRa(e.target.value as any)}><option value="exclude">排除預算</option><option value="delete">自動刪除</option></select></label>
          <button className="full">新增規則</button>
        </form>
        <button className="link" onClick={() => run(async () => {
          let ex = 0; const del: string[] = [];
          for (const t of D.txs) { if (t.kind !== 'exp') continue; const r = D.rules.find(r => (t.name + ' ' + (t.items || '')).includes(r.keyword)); if (!r) continue; if (r.action === 'delete' && t.source === 'carrier') del.push(t.id); else if (!t.excluded) { await D.updateTx(t.id, { excluded: true }); ex++; } }
          if (del.length) await D.deleteTxs(del); toast(`排除 ${ex} 筆、刪除 ${del.length} 筆`);
        })}>套用規則到現有紀錄</button>
      </details>

      <details className="card fold">
        <summary><span>付款後自動記帳</span><small>Apple Pay／銀行通知</small></summary>
        <p className="note">讓手機在付款後自動把金額送進來，不用自己輸入。這組金鑰等於你的帳本鑰匙，不要給別人。</p>
        <div className="kv"><span>網址</span><code>{endpoint}</code><button className="mini" onClick={() => copy(endpoint)}>複製</button></div>
        <div className="kv"><span>金鑰</span><code>{token}</code><button className="mini" onClick={() => copy(token)}>複製</button></div>
        <button className="link" onClick={() => { const a = new Uint8Array(18); crypto.getRandomValues(a); run(() => D.saveProfile({ ingest_token: [...a].map(b => b.toString(16).padStart(2, '0')).join('') }), '已更換金鑰，記得更新捷徑設定'); }}>更換金鑰</button>
        <details>
          <summary>iPhone：Apple Pay 付款後自動記帳</summary>
          <ol className="steps">
            <li>打開「捷徑」→「自動化」→ 新增 →「交易」。選你在 Apple Pay 用的卡片，觸發時機選「當我點一下」，設定為「立即執行」。</li>
            <li>新增動作「取得 URL 內容」：網址貼上上方網址，方法選 POST，要求本文選 JSON。</li>
            <li>加入欄位：<code>token</code> = 上方金鑰；<code>amount</code> = 捷徑輸入的「金額」；<code>merchant</code> = 「商家」；<code>card</code> = 「卡片」或「名稱」。</li>
            <li>完成。之後每次 Apple Pay 付款，金額和商家會自動進到帳本，分類依店名自動判斷。</li>
          </ol>
        </details>
        <details>
          <summary>Android：讀取銀行／支付通知自動記帳</summary>
          <ol className="steps">
            <li>安裝 MacroDroid（免費）。新增巨集，觸發器選「通知 → 收到通知」，選你的銀行或支付 App，內容包含「消費」或「元」。</li>
            <li>動作選「HTTP 請求」：方法 POST、網址貼上上方網址、內容類型 application/json。</li>
            <li>本文填：<code>{'{"token":"你的金鑰","text":"[notification]","merchant":"[app_name]"}'}</code>（[notification] 從 MacroDroid 的變數選單插入通知內容）。</li>
            <li>帳本會從通知文字自動找出金額。同一筆之後匯入載具時會自動配對，不會重複。</li>
          </ol>
        </details>
      </details>

      <details className="card fold">
        <summary><span>手機條碼載具</span></summary>
        <form className="row" onSubmit={e => { e.preventDefault(); if (/^\/[0-9A-Z.+\-]{7}$/.test(code)) run(() => D.saveProfile({ carrier_code: code }), '已儲存'); else toast('格式應為 / 加 7 碼'); }}>
          <input className="grow" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="/ABC+123" /><button>儲存</button>
        </form>
      </details>

      <details className="card fold">
        <summary><span>記帳提醒</span><small>每天固定時間跳通知</small></summary>
        <RemindSetting />
      </details>

      <details className="card fold">
        <summary><span>首頁圖案</span><small>小豬，或換成你家寵物</small></summary>
        <MascotSetting />
      </details>

      <details className="card fold">
        <summary><span>帳號與密碼</span></summary>
        <p className="note">設一組密碼，之後在主畫面 App 用「改用密碼登入」就能直接進來，不用每次收信。</p>
        <form className="row" style={{ marginTop: 10 }} onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (npw.length < 6) { toast('密碼至少 6 個字'); return; } if (await run(async () => { const { error } = await sb().auth.updateUser({ password: npw }); if (error) throw error; }, '密碼已設定')) setNpw(''); }}>
          <input className="grow" type="password" autoComplete="new-password" minLength={6} placeholder="至少 6 個字" value={npw} onChange={e => setNpw(e.target.value)} /><button className="pri">儲存</button>
        </form>
        <div className="row between"><span className="muted">{email}</span><button onClick={() => { clearCache(); sb().auth.signOut(); }}>登出</button></div>
      </details>

      <DayBudgetModal date={editDay} onClose={() => setEditDay(null)} />
      <Modal title="編輯固定支出" open={!!editRec} onClose={() => setEditRec(null)}>
        {editRec && <form className="grid2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const r = editRec; if (!r.name.trim() || !(Number(r.amount) > 0)) return; if (await run(() => D.updateRecurring(r.id, { name: r.name.trim(), amount: Number(r.amount), day_of_month: Math.min(31, Math.max(1, Number(r.day_of_month) || 1)), category: r.category, account_id: r.account_id || null }), '已更新固定支出')) setEditRec(null); }}>
          <label>名稱<input value={editRec.name} onChange={e => setEditRec({ ...editRec, name: e.target.value })} /></label>
          <label>金額<input type="number" inputMode="numeric" value={(editRec as any).amount} onChange={e => setEditRec({ ...editRec, amount: e.target.value as any })} /></label>
          <label>每月幾號<input type="number" min="1" max="31" value={(editRec as any).day_of_month} onChange={e => setEditRec({ ...editRec, day_of_month: e.target.value as any })} /></label>
          <label>分類<select value={editRec.category} onChange={e => setEditRec({ ...editRec, category: e.target.value })}>{[...new Set([...D.cats, editRec.category])].map(c => <option key={c}>{c}</option>)}</select></label>
          <div className="full"><AccountSelect value={editRec.account_id || ''} onChange={v => setEditRec({ ...editRec, account_id: v })} /></div>
          <label className="check full"><input type="checkbox" checked={!!D.monthBudgets[`cfg:rvar:${editRec.id}`]} onChange={e => run(() => D.setMonthBudget(`cfg:rvar:${editRec.id}`, e.target.checked ? 1 : null), e.target.checked ? '入帳後會在首頁提醒你確認金額' : '已改回固定金額')} />金額每月不固定（入帳後在首頁提醒我確認）</label>
          {(() => { const k = `cfg:rint:${editRec.id}`; const on = D.monthBudgets[k] != null; const ym = D.today.slice(0, 7); const thisOn = on && !recurOff(D.monthBudgets, editRec.id, ym);
            return <div className="full">
              <label className="check"><input type="checkbox" checked={on} onChange={e => run(() => D.setMonthBudget(k, e.target.checked ? ymNum(ym) : null), e.target.checked ? '改成每 2 個月一次' : '改回每個月')} />每 2 個月繳一次（例如水費、電費）</label>
              {on && <div className="chips" style={{ marginTop: 6 }}>
                <button type="button" className="chip" aria-pressed={thisOn} onClick={() => run(() => D.setMonthBudget(k, ymNum(ym)), `${Number(ym.slice(5))} 月要繳`)}>{Number(ym.slice(5))} 月要繳</button>
                <button type="button" className="chip" aria-pressed={!thisOn} onClick={() => run(() => D.setMonthBudget(k, ymNum(shiftMonth(ym, 1))), `${Number(shiftMonth(ym, 1).slice(5))} 月才繳`)}>{Number(shiftMonth(ym, 1).slice(5))} 月才繳</button>
                <span className="muted small">月平均約 {num(Math.round(Number(editRec.amount) / 2))}</span>
              </div>}
            </div>; })()}
          <div className="full month-amt">
            <span className="muted small">只改某個月的金額（例如 12 月保險不一樣）</span>
            <div className="row">
              <input type="month" value={raMonth} onChange={e => setRaMonth(e.target.value)} aria-label="月份" />
              <input type="number" inputMode="numeric" placeholder="金額" value={raAmt} onChange={e => setRaAmt(e.target.value)} aria-label="這個月的金額" />
              <button type="button" onClick={() => run(async () => {
                const v = Number(raAmt); if (!raMonth || !(v > 0)) throw new Error('請填月份和金額');
                await D.setMonthBudget(`cfg:ramt:${editRec.id}:${raMonth}`, Math.round(v));
                const posted = D.txs.find(t => t.recurring_id === editRec.id && t.date.startsWith(raMonth));
                if (posted) await D.updateTx(posted.id, { amount: Math.round(v) });
                setRaAmt('');
              }, `${Number(raMonth.slice(5))} 月改為 ${raAmt} 元`)}>設定</button>
            </div>
            {Object.entries(D.monthBudgets).filter(([k]) => k.startsWith(`cfg:ramt:${editRec.id}:`)).map(([k, v]) => { const m = k.split(':').pop()!; return (
              <div key={k} className="row between small"><span>{m.replace('-', ' 年 ')} 月：{v.toLocaleString()} 元</span><button type="button" className="mini warn" onClick={() => run(() => D.setMonthBudget(k, null), '已移除')}>移除</button></div>
            ); })}
          </div>
          <p className="note full">上方金額是「平常每月」的金額，從下一次入帳開始生效；已經入帳的紀錄可到「消費明細」修改。</p>
          <button className="pri full">儲存</button>
        </form>}
      </Modal>
    </div>
  );
}
