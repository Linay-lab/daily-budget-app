'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { START_DATE, START_TS, balance, addDays, shiftMonth, colorFor, Kind, Tx, categoryTotals, guessCat, nt, num, parseInvoiceQr, planMonth, fixedTotal, QrInvoice, cardBill } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, Seg, useAsync, useToast } from './ui';
import { EditTx, TxRow } from './TxList';
import { AccountSelect, DayBudgetModal } from './Pickers';
import { SalaryPlan } from './Salary';
import { PayslipButton } from './PayslipImport';
import { CarrierScreen } from './Carrier';
import { Piggy } from './Piggy';

export default function Home() {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const ym = D.today.slice(0, 7);
  const plan = useMemo(() => planMonth(ym, D.monthBudget(ym), D.txs, D.overrides, { today: D.today, fixed: fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets) }), [ym, D]);
  const td = plan.find(p => p.date === D.today)!;
  const left = td.budget - td.spent;
  const mSpent = plan.reduce((s, p) => s + p.spent, 0);
  const mb = D.monthBudget(ym); const fx = fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets);
  const cats = categoryTotals(ym, D.txs);
  const daily = categoryTotals(ym, D.txs, true);
  const limits = Object.entries(D.catLimits(ym)).filter(([, b]) => b > 0).map(([c, b]) => ({ c, b, s: daily[c] || 0 })).sort((a, b) => b.s / b.b - a.s / a.b);
  const projSpent = D.txs.filter(t => t.date.startsWith(ym) && t.kind === 'exp' && !t.excluded && t.project).reduce((a, t) => a + Number(t.amount), 0);

  const [kind, setKind] = useState<Kind>('exp');
  const [amt, setAmt] = useState(''); const [name, setName] = useState(''); const [cat, setCat] = useState('餐飲');
  const [acct, setAcct] = useState(''); const [date, setDate] = useState(D.today); const [moreDate, setMoreDate] = useState(false);
  const [toAcct, setToAcct] = useState(''); const [note, setNote] = useState(''); const [who, setWho] = useState(''); const [xCount, setXCount] = useState(false);
  const [proj, setProjS] = useState(''); useEffect(() => { try { setProjS(localStorage.getItem('budget-project') || ''); } catch { /* */ } }, []);
  const setProj = (v: string) => { setProjS(v); try { if (v.trim()) localStorage.setItem('budget-project', v.trim()); else localStorage.removeItem('budget-project'); } catch { /* */ } };
  const projects = [...new Set(D.txs.map(t => t.project).filter(Boolean) as string[])];
  const [incAsk, setIncAsk] = useState<{ amount: number; name: string; ym: string } | null>(null);
  const OTHER = '__other__'; const toOther = kind === 'xfer' && toAcct === OTHER;
  const [recId, setRecId] = useState(''); const [recYm, setRecYm] = useState(ym);
  const accOf = (t: string) => D.accounts.find(a => a.type === t)?.id || '';
  const lastKey = (k: Kind, side = '') => `budget-last-${k}${side}`;
  const remembered = (k: Kind, side = '') => { try { const v = localStorage.getItem(lastKey(k, side)); return v && D.accounts.some(a => a.id === v) ? v : ''; } catch { return ''; } };
  const pickDefaults = (k: Kind) => {
    if (k === 'xfer') { setAcct(remembered(k) || accOf('bank')); setToAcct(remembered(k, 'to') || accOf('cash')); }
    else setAcct(remembered(k) || (k === 'inc' ? accOf('bank') : accOf('cash')) || D.accounts[0]?.id || '');
  };
  const [showBar, setShowBar] = useState(false); const [scan, setScan] = useState(false);
  const [edit, setEdit] = useState<Tx | null>(null); const [editDay, setEditDay] = useState<string | null>(null);
  const amtRef = useRef<HTMLInputElement>(null);
  const isNew = !Object.keys(D.monthBudgets).length && D.profile?.monthly_budget === 20000;
  const [setupDone, setSetupDone] = useState(false);
  useEffect(() => { if (!acct && D.accounts.length) pickDefaults(kind); }, [D.accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setDate(D.today); }, [D.today]);

  const todays = D.txs.filter(t => t.date === D.today).slice().reverse();
  const pct = td.budget ? Math.min(100, (td.spent / td.budget) * 100) : td.spent ? 100 : 0;

  async function add(e: React.FormEvent) {
    e.preventDefault(); const a = Number(amt); if (!(a > 0)) { amtRef.current?.focus(); return; }
    let row: Partial<Tx>;
    if (toOther) {
      // 轉給別人：錢離開自己的帳戶，記成支出；還錢、代付這類可選「不算花費」
      if (!acct) { toast('請選從哪個帳戶轉出'); return; }
      row = { date, amount: a, name: who.trim() ? `轉給${who.trim()}` : '轉給別人', category: xCount ? cat : '其他', account_id: acct, kind: 'exp', source: 'manual', excluded: !xCount, ...(note.trim() ? { note: note.trim() } : {}) };
    } else if (kind === 'xfer') {
      if (!acct || !toAcct || acct === toAcct) { toast('請選擇兩個不同的帳戶'); return; }
      const ta = D.accounts.find(x => x.id === toAcct), fa = D.accounts.find(x => x.id === acct);
      const nm = ta?.type === 'card' ? '繳信用卡費' : ta?.type === 'cash' && fa?.type === 'bank' ? '領現金' : '轉帳';
      row = { date, amount: a, name: name.trim() || nm, kind: 'xfer', source: 'manual', account_id: acct, to_account_id: toAcct };
    if (note.trim()) row.note = note.trim();
    } else row = { date, amount: a, name: name.trim() || (kind === 'inc' ? '收入' : cat), category: kind === 'inc' ? '收入' : cat, account_id: acct || null, kind, source: 'manual', ...(note.trim() ? { note: note.trim() } : {}), ...(kind === 'exp' && proj.trim() ? { project: proj.trim() } : {}) };
    const rec = kind === 'exp' && recId ? D.recurring.find(r => r.id === recId) : undefined;
    if (rec) { row.recurring_id = rec.id; row.source = 'recurring'; if (recYm !== date.slice(0, 7)) row.note = [row.note, `${Number(recYm.slice(5))} 月的${rec.name}（提早繳）`].filter(Boolean).join('；'); }
    const ok = await run(async () => { if (rec && recYm !== date.slice(0, 7)) await D.setMonthBudget(`cfg:skip:${rec.id}:${recYm}`, 1); await D.addTx(row); }, toOther ? `已記錄${row.name}${xCount ? '' : '（不算花費）'}` : kind === 'xfer' ? `已記錄${row.name}` : kind === 'inc' ? (acct ? '已記收入' : '已記收入（沒選帳戶，不會加到任何帳戶）') : `已記 ${num(a)}`);
    if (ok) {
      try { if (acct) localStorage.setItem(lastKey(kind), acct); if (kind === 'xfer' && toAcct) localStorage.setItem(lastKey(kind, 'to'), toAcct); } catch { /* */ }
      setAmt(''); setName(''); setNote(''); setRecId(''); setDate(D.today); setMoreDate(false); setWho('');
      if (kind === 'inc' && !/回饋|退款|退費/.test(row.name || '')) setIncAsk({ amount: a, name: row.name || '收入', ym: (row.date || D.today).slice(0, 7) });
    }
  }

  return (
    <div className="stack-l">
      <section className={'hero' + (left < 0 ? ' over' : '')}>
        <Piggy ratio={td.budget ? td.spent / td.budget : td.spent ? 2 : 0} over={left < 0} />
        <div className="hero-k">{left >= 0 ? '今天還可以花' : '今天已超支'}</div>
        <div className="hero-v">{nt(left)}</div>
        <div className="meter"><i style={{ width: pct + '%' }} /></div>
        <div className="hero-trio">
          <button type="button" className="hero-edit" onClick={() => setEditDay(D.today)}>今日預算 ✎<b>{num(td.budget)}</b></button><span>今日已花<b>{num(td.spent)}</b></span>
          <span>本月剩<b>{num(mb - fx - mSpent)}</b></span><span>剩餘天數<b>{plan.length - td.day + 1} 天</b></span>
        </div>
      </section>

      {isNew && !setupDone && (
        <section className="card setup">
          <h2>依薪水幫你分配每日預算</h2>
          <p className="note" style={{ marginTop: 0 }}>目前用預設的 {num(mb)} 元計算。輸入每月薪水、選要存多少，App 會扣掉存錢和固定支出，算出每天能花多少。</p>
          <SalaryPlan compact onDone={() => setSetupDone(true)} />
          <button type="button" className="link" onClick={() => setSetupDone(true)}>先不用</button>
        </section>
      )}

      {!isNew && !setupDone && D.monthBudgets['cfg:salary'] != null && D.monthBudgets[`cfg:salary:${ym}`] == null && (
        <section className="card setup">
          <h2>{Number(ym.slice(5))} 月的預算還沒分配</h2>
          <p className="note" style={{ marginTop: 0 }}>新的月份到了，確認用來分配這個月的薪水（上個月或這個月入帳的），每日和分類預算會依你設定的比例重新分配。</p>
          <SalaryPlan compact onDone={() => setSetupDone(true)} />
          <button type="button" className="link" onClick={() => setSetupDone(true)}>先沿用上個月</button>
        </section>
      )}

      {(() => {
        const pend = D.txs.filter(t => t.recurring_id && t.date.startsWith(ym) && D.monthBudgets[`cfg:rvar:${t.recurring_id}`] && D.monthBudgets[`cfg:rok:${t.id}`] == null);
        return pend.length > 0 && (
          <section className="card setup">
            <h2>確認這個月的固定支出金額</h2>
            <p className="note" style={{ marginTop: 0 }}>這些每月金額不固定，先用平常的金額記了，請改成實際金額。</p>
            <ul className="plain">{pend.map(t => <PendRow key={t.id} t={t} />)}</ul>
          </section>
        );
      })()}

      {mb === 0 && <button type="button" className="warnrow over" style={{ border: 0, textAlign: 'left' }} onClick={() => { location.hash = 'settings'; }}>本月預算目前是 0，所以今天的額度也是 0。點這裡去設定。</button>}

      {D.accounts.map(a => ({ a, cb: cardBill(a, D.txs, D.monthBudgets, D.today) })).filter(x => x.cb && x.cb.left > 0 && x.cb.dueIn <= 5).map(({ a, cb }) => (
        <a key={a.id} href="#accounts" className="card due-tip">{(() => { const k = Object.keys(D.monthBudgets).find(x => x.startsWith(`cfg:cauto:${a.id}:`)); const bk = k && D.accounts.find(x => x.id === k.split(':')[3]); const day = `${Number(cb!.due.slice(5, 7))}/${Number(cb!.due.slice(8))}`;
          return bk ? <>💳 {a.name} {day} 會從{bk.name}自動扣 <b>{nt(cb!.left)}</b><span className="muted">記得留錢 ›</span></>
            : <>💳 {a.name} 要繳 <b>{nt(cb!.left)}</b>・{cb!.dueIn < 0 ? `已過期 ${-cb!.dueIn} 天` : cb!.dueIn === 0 ? '今天截止' : `${day} 截止（剩 ${cb!.dueIn} 天）`}<span className="muted">去繳 ›</span></>; })()}</a>
      ))}
      {limits.length > 0 && (
        <details className="card fold catprog">
          <summary><span>分類預算</span><small>{limits.filter(x => x.s >= x.b).length ? `${limits.filter(x => x.s >= x.b).length} 類已超支` : limits.filter(x => x.s >= x.b * 0.8).length ? `${limits.filter(x => x.s >= x.b * 0.8).length} 類快用完` : '都還在範圍內'}</small></summary>
          <ul className="plain">{limits.map(x => { const r = x.s / x.b; return (
            <li key={x.c} className={'cp ' + (r >= 1 ? 'red' : r >= 0.8 ? 'yel' : 'grn')}>
              <span className="cp-n"><span className="dot" style={{ background: colorFor(x.c) }} />{x.c}</span>
              <span className="cp-t"><i style={{ width: Math.min(100, r * 100) + '%' }} /></span>
              <span className="cp-v">{num(x.s)}<small>/{num(x.b)}</small></span>
            </li>); })}</ul>
          <p className="note">綠色＝未到 80%，黃色＝80–99%，紅色＝超過。只算日常花費，不含固定支出和專案。</p>
        </details>
      )}
      {projSpent > 0 && <p className="muted small" style={{ margin: '-4px 4px 0' }}>本月專案花費 {nt(projSpent)}（不扣每日預算）</p>}


      <div className="row two">
        <button className="big-btn" onClick={() => setShowBar(true)}><span className="ic">▥</span>出示載具條碼</button>
        <button className="big-btn" onClick={() => setScan(true)}><span className="ic">⌗</span>掃紙本發票</button>
      </div>

      <form className="card" onSubmit={add}>
        <div className="row between"><h2>記一筆</h2><Seg value={kind} onChange={k => { setKind(k); setRecId(''); pickDefaults(k); }} options={[['exp', '支出'], ['inc', '收入'], ['xfer', '轉帳']]} /></div>
        <div className="amt-in"><span>$</span><input ref={amtRef} type="number" inputMode="numeric" min="1" placeholder="0" value={amt} onChange={e => setAmt(e.target.value)} aria-label="金額" /></div>
        {kind === 'exp' && <div className="chips">{D.cats.map(c => <button type="button" key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}><span className="dot" style={{ background: colorFor(c) }} />{c}</button>)}</div>}
        {kind === 'exp' && D.recurring.some(r => r.active) && (
          <div className="rec-pick">
            <label>是固定支出嗎？（提早繳也可以在這裡記）
              <select value={recId} onChange={e => {
                const id = e.target.value; setRecId(id); const r = D.recurring.find(x => x.id === id); if (!r) return;
                const paid = D.txs.some(t => t.recurring_id === r.id && t.date.startsWith(ym)) || D.monthBudgets[`cfg:skip:${r.id}:${ym}`] != null;
                const target = paid ? shiftMonth(ym, 1) : ym; setRecYm(target);
                setAmt(String(D.monthBudgets[`cfg:ramt:${r.id}:${target}`] ?? r.amount)); setName(r.name); setCat(r.category); if (r.account_id) setAcct(r.account_id);
              }}>
                <option value="">不是</option>
                {D.recurring.filter(r => r.active).map(r => <option key={r.id} value={r.id}>{r.name}（每月 {r.day_of_month} 日）</option>)}
              </select>
            </label>
            {recId && <div className="row wrap"><span className="muted small">這筆是繳</span>
              {[ym, shiftMonth(ym, 1)].map(m => <button type="button" key={m} className="chip" aria-pressed={recYm === m} onClick={() => { setRecYm(m); const r = D.recurring.find(x => x.id === recId); if (r) setAmt(String(D.monthBudgets[`cfg:ramt:${r.id}:${m}`] ?? r.amount)); }}>{Number(m.slice(5))} 月的</button>)}
              <span className="muted small">，那個月就不會再自動記。</span></div>}
          </div>
        )}
        {kind === 'xfer' && <div className="chips">
          <button type="button" className="chip" onClick={async () => { let c = accOf('cash'); if (!c) await run(async () => { c = (await D.addAccount({ name: '現金', type: 'cash', base: 0, base_date: START_DATE, base_ts: START_TS })).id; }); setAcct(accOf('bank')); setToAcct(c); }}>領現金（銀行 → 現金）</button>
          <button type="button" className="chip" onClick={() => { setAcct(accOf('bank')); setToAcct(accOf('card')); }}>繳卡費（銀行 → 信用卡）</button>
        </div>}
        <div className="grid2">
          {kind === 'xfer' ? <>
            <AccountSelect value={acct} onChange={setAcct} kind="any" label="從" />
            <AccountSelect value={toAcct} onChange={setToAcct} kind="any" label="到" extra={[OTHER, '別人的帳戶（轉給別人）']} />
            {toOther && <>
              <label className="full">轉給誰（可省略）<input value={who} placeholder="例如 媽媽、房東、小美" onChange={e => setWho(e.target.value)} /></label>
              <div className="full">
                <span className="muted small">要算進花費嗎？</span>
                <div className="chips">
                  <button type="button" className="chip" aria-pressed={!xCount} onClick={() => setXCount(false)}>不算（還錢、代付、借人）</button>
                  <button type="button" className="chip" aria-pressed={xCount} onClick={() => setXCount(true)}>算花費（給家用、房租、送禮）</button>
                </div>
                {xCount && <select value={cat} onChange={e => setCat(e.target.value)} aria-label="分類" style={{ marginTop: 6 }}>{D.cats.map(c => <option key={c}>{c}</option>)}</select>}
              </div>
            </>}
          </> : <>
            <label>項目（可省略）<input value={name} placeholder={kind === 'inc' ? '薪水' : '午餐'} onChange={e => setName(e.target.value)} onBlur={() => { if (kind === 'exp' && !recId && name.length > 1) { const g = guessCat(name); if (g !== '其他') setCat(g); } }} /></label>
            <AccountSelect value={acct} onChange={setAcct} kind={kind === 'inc' ? 'inc' : 'exp'} />
          </>}
        </div>
        {kind === 'exp' && <label style={{ marginTop: 10 }}>專案（可省略，例如 日本旅遊）
          <span className="row" style={{ gap: 6 }}><input className="grow" list="projlist" value={proj} placeholder="平常不用填" onChange={e => setProj(e.target.value)} />{proj && <button type="button" className="mini" onClick={() => setProj('')}>結束</button>}</span>
          <datalist id="projlist">{projects.map(p => <option key={p} value={p} />)}</datalist>
          {proj && <small className="muted">之後每筆都會自動標「{proj}」，不扣每日預算；回來後按「結束」。</small>}
        </label>}
        <label style={{ marginTop: 10 }}>備註（可省略）<input value={note} maxLength={200} placeholder={kind === 'xfer' ? '例如 還朋友錢' : '例如 和同事聚餐、幫媽媽買'} onChange={e => setNote(e.target.value)} /></label>
        <div className="date-chips">
          {[0, 1, 2].map(n => { const d = addDays(D.today, -n); return <button type="button" key={n} className="chip" aria-pressed={date === d && !moreDate} onClick={() => { setDate(d); setMoreDate(false); }}>{['今天', '昨天', '前天'][n]}</button>; })}
          {moreDate || ![0, 1, 2].some(n => addDays(D.today, -n) === date) ? <input type="date" value={date} max={D.today} onChange={e => setDate(e.target.value)} aria-label="日期" /> : <button type="button" className="chip" onClick={() => setMoreDate(true)}>其他日期</button>}
        </div>
        <button className="pri block">{kind === 'xfer' ? '記錄轉帳' : '加入'}</button>
        {kind === 'inc' && <div className="row" style={{ marginTop: 8 }}><PayslipButton /></div>}
        {kind === 'xfer' && <p className="note">{toOther ? (xCount ? '會從帳戶扣錢，也算進今天的花費。' : '會從帳戶扣錢，但不算花費、不扣每日預算（會顯示在明細的「不計入」）。') : '自己的帳戶之間轉來轉去，不算花費，不會扣每日預算。轉給別人請在「到」選「別人的帳戶」。'}</p>}
      </form>

      <section className="card">
        <h2>今天的紀錄</h2>
        {todays.length ? <ul className="txs">{todays.map(t => <TxRow key={t.id} t={t} onEdit={setEdit} />)}</ul> : <p className="empty">今天還沒有紀錄。</p>}
      </section>

      <CarrierScreen open={showBar} onClose={() => setShowBar(false)} />
      <ScanModal open={scan} onClose={() => setScan(false)} acct={acct} />
      <EditTx t={edit} onClose={() => setEdit(null)} />
      <DayBudgetModal date={editDay} onClose={() => setEditDay(null)} />
      <IncomeAsk ask={incAsk} onClose={() => setIncAsk(null)} />
    </div>
  );
}

function ScanModal({ open, onClose, acct }: { open: boolean; onClose: () => void; acct: string }) {
  const D = useData(); const run = useAsync();
  const [inv, setInv] = useState<QrInvoice | null>(null); const [msg, setMsg] = useState('');
  const [name, setName] = useState(''); const [cat, setCat] = useState('其他');
  useEffect(() => { if (!open) { setInv(null); setMsg(''); } }, [open]);
  async function onFile(f?: File) {
    if (!f) return; setMsg('辨識中…');
    const img = await createImageBitmap(f);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, c.width, c.height);
    // 發票有左右兩個 QR，分別掃左半和右半
    const tryArea = (x: number, w: number) => { const d = ctx.getImageData(x, 0, w, c.height); return jsQR(d.data, w, c.height)?.data; };
    const found = [tryArea(0, c.width), tryArea(0, Math.round(c.width / 2)), tryArea(Math.round(c.width / 2), c.width - Math.round(c.width / 2))].filter(Boolean) as string[];
    const left = found.map(parseInvoiceQr).find(Boolean) || null;
    if (!left) { setMsg('找不到電子發票 QR Code。請把左邊的 QR Code 拍清楚、放大一點再試。'); return; }
    if (D.txs.some(t => t.invoice_no === left.invoice_no)) { setMsg(`發票 ${left.invoice_no} 已經記過了。`); return; }
    setInv(left); setName(left.items.split('、')[0] || '發票消費'); setCat(guessCat(left.items)); setMsg('');
  }
  return (
    <Modal title="掃紙本發票" open={open} onClose={onClose}>
      {!inv ? (
        <>
          <label className="file-btn">拍照或選擇發票照片<input type="file" accept="image/*" capture="environment" onChange={e => onFile(e.target.files?.[0])} /></label>
          <p className="note">支援電子發票證明聯（有兩個 QR Code 的那種），會讀出日期、金額、發票號碼和品項。</p>
          {msg && <p className="note warn-t">{msg}</p>}
        </>
      ) : (
        <form className="grid2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (await run(() => D.addTx({ date: inv.date, amount: inv.amount, name, items: inv.items || null, category: cat, account_id: acct || null, kind: 'exp', source: 'scan', invoice_no: inv.invoice_no }), '已從發票入帳')) onClose(); }}>
          <div className="full scan-res"><b>{nt(inv.amount)}</b><span>{inv.date} · {inv.invoice_no}</span></div>
          <label className="full">項目<input value={name} onChange={e => setName(e.target.value)} /></label>
          <label>分類<select value={cat} onChange={e => setCat(e.target.value)}>{D.cats.map(c => <option key={c}>{c}</option>)}</select></label>
          {inv.items && <p className="note full">品項：{inv.items}</p>}
          <div className="full row end"><button type="button" onClick={() => setInv(null)}>重掃</button><button className="pri">入帳</button></div>
        </form>
      )}
    </Modal>
  );
}

function PendRow({ t }: { t: Tx }) {
  const D = useData(); const run = useAsync();
  const [v, setV] = useState(String(t.amount));
  return (
    <li className="row between wrap">
      <span><b>{t.name}</b> <span className="muted small">{t.date.slice(5).replace('-', '/')}</span></span>
      <span className="row"><input type="number" inputMode="numeric" value={v} onChange={e => setV(e.target.value)} style={{ width: '7.5em', minHeight: 38 }} aria-label={t.name + ' 實際金額'} />
        <button className="mini pri" onClick={() => run(async () => { const n = Number(v); if (!(n > 0)) throw new Error('請輸入金額'); if (n !== t.amount) await D.updateTx(t.id, { amount: n }); await D.setMonthBudget(`cfg:rok:${t.id}`, 1); }, '已確認')}>確認</button></span>
    </li>
  );
}


/** 記了一筆收入後問：這筆錢要怎麼用？存起來／加進這個月預算／當作薪水重新分配 */
function IncomeAsk({ ask, onClose }: { ask: { amount: number; name: string; ym: string } | null; onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const [mode, setMode] = useState<'pick' | 'add' | 'salary'>('pick'); const [part, setPart] = useState('');
  useEffect(() => { setMode('pick'); setPart(ask ? String(ask.amount) : ''); }, [ask]);
  if (!ask) return null;
  const m = Number(ask.ym.slice(5)); const mb = D.monthBudget(ask.ym);
  return (
    <Modal title={`收到 ${nt(ask.amount)}，要怎麼用？`} open onClose={onClose}>
      {mode === 'pick' && <div className="stack inc-ask">
        <Advice amount={ask.amount} ym={ask.ym} onDone={onClose} />
        <p className="muted small" style={{ margin: '4px 2px 0' }}>或自己決定：</p>
        <button type="button" onClick={onClose}><b>🐷 存起來就好</b><small>錢會留在帳戶裡，每日預算不變。獎金、紅包想存下來選這個。</small></button>
        <button type="button" onClick={() => setMode('add')}><b>💰 加進 {m} 月的預算</b><small>全部或一部分拿來花，每日預算會跟著變多。</small></button>
        <button type="button" onClick={() => setMode('salary')}><b>📋 這是薪水，重新分配</b><small>照薪水分配（存錢 % → 月預算）重新算。</small></button>
      </div>}
      {mode === 'add' && <form className="stack" onSubmit={async e => {
        e.preventDefault(); e.stopPropagation(); const n = Math.round(Number(part) || 0); if (n <= 0) return;
        if (await run(() => D.setMonthBudget(ask.ym, mb + n), `${m} 月預算加了 ${num(n)}`)) onClose();
      }}>
        <label>要加多少到 {m} 月預算<input type="number" inputMode="numeric" min="1" max={ask.amount} value={part} onChange={e => setPart(e.target.value)} /></label>
        <div className="chips">{[1, 0.5, 0.3].map(r => <button type="button" key={r} className="chip" aria-pressed={Number(part) === Math.round(ask.amount * r)} onClick={() => setPart(String(Math.round(ask.amount * r)))}>{r === 1 ? '全部' : `${r * 100}%`}</button>)}</div>
        <p className="note" style={{ marginTop: 0 }}>{m} 月預算：{num(mb)} → <b>{num(mb + (Math.round(Number(part)) || 0))}</b>。剩下的 {num(Math.max(0, ask.amount - (Math.round(Number(part)) || 0)))} 留在帳戶當存款。</p>
        <div className="row end"><button type="button" onClick={() => setMode('pick')}>上一步</button><button className="pri">加進預算</button></div>
      </form>}
      {mode === 'salary' && <SalaryPlan initialSalary={ask.amount} onDone={onClose} />}
    </Modal>
  );
}

/** 這筆錢的建議用法：先顧帳單 → 留一點犒賞自己 → 補緊急預備金（6 個月月預算）→ 剩下長期存 */
function Advice({ amount, ym, onDone }: { amount: number; ym: string; onDone: () => void }) {
  const D = useData(); const run = useAsync();
  const [funPct, setFunPct] = useState(10);
  const mb = D.monthBudget(ym); const m = Number(ym.slice(5));
  const r10 = (n: number) => Math.max(0, Math.round(n / 10) * 10);
  // 手邊的錢：銀行＋現金，扣掉信用卡還沒繳的
  const cash = D.accounts.filter(a => a.type !== 'card').reduce((t, a) => t + balance(a, D.txs), 0);
  const owe = D.accounts.filter(a => a.type === 'card').reduce((t, a) => t + Math.max(0, -balance(a, D.txs)), 0);
  const liquid = cash - owe; const target = mb * 6; const months = mb ? liquid / mb : 0;
  let left = amount;
  const fun = Math.min(left, r10((amount * funPct) / 100)); left -= fun;
  const fund = Math.min(left, r10(Math.max(0, target - (liquid - amount)))); left -= fund;
  const rows = [
    fun > 0 && { k: '🎁 犒賞自己', v: fun, d: `加進 ${m} 月預算，這個月每天可以多花一點。` },
    fund > 0 && { k: '🛟 緊急預備金', v: fund, d: `建議手邊留 6 個月的生活費（約 ${num(target)}）。扣掉卡費後你現在大約有 ${num(Math.max(0, liquid))}，夠用 ${Math.max(0, months).toFixed(1)} 個月。留在銀行就好。` },
    left > 0 && { k: '🌱 長期存起來', v: left, d: fund > 0 ? '預備金補滿後剩下的，可以存到另一個帳戶，或之後規劃定存、儲蓄。' : '預備金已經夠了，這些可以存到另一個帳戶，或規劃定存、儲蓄等長期目標。' },
  ].filter(Boolean) as { k: string; v: number; d: string }[];
  return (
    <div className="advice">
      <b>💡 建議這樣分</b>
      <div>
        <span className="chips" style={{ marginTop: 6 }}>{[0, 10, 20].map(p => <button type="button" key={p} className="chip" aria-pressed={funPct === p} onClick={() => setFunPct(p)}>{p ? `犒賞 ${p}%` : '不犒賞'}</button>)}</span>
      </div>
      <ul className="plain">{rows.map(r => <li key={r.k}><span><b>{r.k}</b><small>{r.d}</small></span><b>{num(r.v)}</b></li>)}</ul>
      {owe > 0 && <p className="note" style={{ margin: '4px 0 0' }}>信用卡還有 {num(owe)} 沒繳，已經先幫你扣掉了。</p>}
      <button type="button" className="pri block" style={{ marginTop: 8 }} onClick={async () => { if (fun > 0 ? await run(() => D.setMonthBudget(ym, mb + fun), `${m} 月預算加了 ${num(fun)}，其餘留在帳戶`) : true) onDone(); }}>照這樣做{fun > 0 ? `（預算 +${num(fun)}）` : ''}</button>
      <p className="muted small" style={{ margin: '6px 2px 0' }}>這是一般的理財原則，不是專業建議，照你的狀況調整就好。</p>
    </div>
  );
}
