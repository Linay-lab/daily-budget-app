'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import jsQR from 'jsqr';
import { START_DATE, START_TS, addDays, colorFor, Kind, Tx, categoryTotals, guessCat, nt, num, parseInvoiceQr, planMonth, fixedTotal, QrInvoice } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, Seg, useAsync, useToast } from './ui';
import { EditTx, TxRow } from './TxList';
import { AccountSelect, DayBudgetModal } from './Pickers';
import { SalaryPlan } from './Salary';
import { PayslipButton } from './PayslipImport';

export default function Home() {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const ym = D.today.slice(0, 7);
  const plan = useMemo(() => planMonth(ym, D.monthBudget(ym), D.txs, D.overrides, { today: D.today, fixed: fixedTotal(ym, D.txs, D.recurring, D.today) }), [ym, D]);
  const td = plan.find(p => p.date === D.today)!;
  const left = td.budget - td.spent;
  const mSpent = plan.reduce((s, p) => s + p.spent, 0);
  const mb = D.monthBudget(ym); const fx = fixedTotal(ym, D.txs, D.recurring, D.today);
  const cats = categoryTotals(ym, D.txs);
  const warns = Object.entries(D.catBudgets).map(([c, b]) => ({ c, b, s: cats[c] || 0 })).filter(x => x.b > 0 && x.s / x.b >= 0.8).sort((a, b) => b.s / b.b - a.s / a.b);

  const [kind, setKind] = useState<Kind>('exp');
  const [amt, setAmt] = useState(''); const [name, setName] = useState(''); const [cat, setCat] = useState('餐飲');
  const [acct, setAcct] = useState(''); const [date, setDate] = useState(D.today); const [moreDate, setMoreDate] = useState(false);
  const [toAcct, setToAcct] = useState('');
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
    if (kind === 'xfer') {
      if (!acct || !toAcct || acct === toAcct) { toast('請選擇兩個不同的帳戶'); return; }
      const ta = D.accounts.find(x => x.id === toAcct), fa = D.accounts.find(x => x.id === acct);
      const nm = ta?.type === 'card' ? '繳信用卡費' : ta?.type === 'cash' && fa?.type === 'bank' ? '領現金' : '轉帳';
      row = { date, amount: a, name: name.trim() || nm, kind: 'xfer', source: 'manual', account_id: acct, to_account_id: toAcct };
    } else row = { date, amount: a, name: name.trim() || (kind === 'inc' ? '收入' : cat), category: kind === 'inc' ? '收入' : cat, account_id: acct || null, kind, source: 'manual' };
    const ok = await run(() => D.addTx(row), kind === 'xfer' ? `已記錄${row.name}` : kind === 'inc' ? (acct ? '已記收入' : '已記收入（沒選帳戶，不會加到任何帳戶）') : `已記 ${num(a)}`);
    if (ok) {
      try { if (acct) localStorage.setItem(lastKey(kind), acct); if (kind === 'xfer' && toAcct) localStorage.setItem(lastKey(kind, 'to'), toAcct); } catch { /* */ }
      setAmt(''); setName(''); setDate(D.today); setMoreDate(false);
    }
  }

  return (
    <div className="stack-l">
      <section className={'hero' + (left < 0 ? ' over' : '')}>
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

      {mb === 0 && <button type="button" className="warnrow over" style={{ border: 0, textAlign: 'left' }} onClick={() => { location.hash = 'settings'; }}>本月預算目前是 0，所以今天的額度也是 0。點這裡去設定。</button>}

      {warns.length > 0 && <div className="warns">{warns.map(w => <div key={w.c} className={'warnrow' + (w.s > w.b ? ' over' : '')}><span className="dot" style={{ background: colorFor(w.c) }} />{w.c}已用 {Math.round(w.s / w.b * 100)}%<span className="muted">{num(w.s)} / {num(w.b)}</span></div>)}</div>}

      <div className="row two">
        <button className="big-btn" onClick={() => setShowBar(true)}><span className="ic">▥</span>出示載具條碼</button>
        <button className="big-btn" onClick={() => setScan(true)}><span className="ic">⌗</span>掃紙本發票</button>
      </div>

      <form className="card" onSubmit={add}>
        <div className="row between"><h2>記一筆</h2><Seg value={kind} onChange={k => { setKind(k); pickDefaults(k); }} options={[['exp', '支出'], ['inc', '收入'], ['xfer', '轉帳']]} /></div>
        <div className="amt-in"><span>$</span><input ref={amtRef} type="number" inputMode="numeric" min="1" placeholder="0" value={amt} onChange={e => setAmt(e.target.value)} aria-label="金額" /></div>
        {kind === 'exp' && <div className="chips">{D.cats.map(c => <button type="button" key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(c)}><span className="dot" style={{ background: colorFor(c) }} />{c}</button>)}</div>}
        {kind === 'xfer' && <div className="chips">
          <button type="button" className="chip" onClick={async () => { let c = accOf('cash'); if (!c) await run(async () => { c = (await D.addAccount({ name: '現金', type: 'cash', base: 0, base_date: START_DATE, base_ts: START_TS })).id; }); setAcct(accOf('bank')); setToAcct(c); }}>領現金（銀行 → 現金）</button>
          <button type="button" className="chip" onClick={() => { setAcct(accOf('bank')); setToAcct(accOf('card')); }}>繳卡費（銀行 → 信用卡）</button>
        </div>}
        <div className="grid2">
          {kind === 'xfer' ? <>
            <AccountSelect value={acct} onChange={setAcct} kind="any" label="從" />
            <AccountSelect value={toAcct} onChange={setToAcct} kind="any" label="到" />
          </> : <>
            <label>項目（可省略）<input value={name} placeholder={kind === 'inc' ? '薪水' : '午餐'} onChange={e => { setName(e.target.value); if (kind === 'exp' && e.target.value.length > 1) { const g = guessCat(e.target.value); if (g !== '其他') setCat(g); } }} /></label>
            <AccountSelect value={acct} onChange={setAcct} kind={kind === 'inc' ? 'inc' : 'exp'} />
          </>}
        </div>
        <div className="date-chips">
          {[0, 1, 2].map(n => { const d = addDays(D.today, -n); return <button type="button" key={n} className="chip" aria-pressed={date === d && !moreDate} onClick={() => { setDate(d); setMoreDate(false); }}>{['今天', '昨天', '前天'][n]}</button>; })}
          {moreDate || ![0, 1, 2].some(n => addDays(D.today, -n) === date) ? <input type="date" value={date} max={D.today} onChange={e => setDate(e.target.value)} aria-label="日期" /> : <button type="button" className="chip" onClick={() => setMoreDate(true)}>其他日期</button>}
        </div>
        <button className="pri block">{kind === 'xfer' ? '記錄轉帳' : '加入'}</button>
        {kind === 'inc' && <div className="row" style={{ marginTop: 8 }}><PayslipButton /></div>}
        {kind === 'xfer' && <p className="note">轉帳只是錢換地方放，不算花費，不會扣每日預算。</p>}
      </form>

      <section className="card">
        <h2>今天的紀錄</h2>
        {todays.length ? <ul className="txs">{todays.map(t => <TxRow key={t.id} t={t} onEdit={setEdit} />)}</ul> : <p className="empty">今天還沒有紀錄。</p>}
      </section>

      <BarcodeModal open={showBar} onClose={() => setShowBar(false)} />
      <ScanModal open={scan} onClose={() => setScan(false)} acct={acct} />
      <EditTx t={edit} onClose={() => setEdit(null)} />
      <DayBudgetModal date={editDay} onClose={() => setEditDay(null)} />
    </div>
  );
}

function BarcodeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const svg = useRef<SVGSVGElement>(null);
  const [code, setCode] = useState(D.profile?.carrier_code || '');
  const [qAmt, setQAmt] = useState(''); const [qCat, setQCat] = useState('超商');
  const [qAcct, setQAcct] = useState(() => { try { const v = localStorage.getItem('budget-last-exp'); if (v && D.accounts.some(a => a.id === v)) return v; } catch { /* */ } return D.accounts.find(a => a.type === 'cash')?.id || ''; });
  const valid = /^\/[0-9A-Z.+\-]{7}$/.test(code);
  useEffect(() => {
    if (open && valid && svg.current) JsBarcode(svg.current, code, { format: 'CODE39', width: 2.2, height: 90, displayValue: true, fontSize: 18, margin: 12, background: '#ffffff', lineColor: '#000000' });
  }, [open, code, valid]);
  return (
    <Modal title="手機條碼載具" open={open} onClose={onClose}>
      {D.profile?.carrier_code && valid ? (
        <>
          <div className="barcode"><svg ref={svg} /></div>
          <form className="quick" onSubmit={async e => {
            e.preventDefault(); e.stopPropagation(); const a = Number(qAmt); if (!(a > 0)) return;
            const ok = await run(() => D.addTx({ date: D.today, amount: a, name: '載具消費', category: qCat, account_id: qAcct || null, kind: 'exp', source: 'manual' }), `已記 ${a} 元，匯入載具時會自動補上店名`);
            if (ok) { try { if (qAcct) localStorage.setItem('budget-last-exp', qAcct); } catch { /* */ } setQAmt(''); onClose(); }
          }}>
            <p className="note" style={{ marginTop: 0 }}>店員掃完後，輸入結帳金額就記好了。店名和品項會在匯入載具發票時自動補上，不會重複。</p>
            <div className="amt-in"><span>$</span><input type="number" inputMode="numeric" min="1" placeholder="結帳金額" value={qAmt} onChange={e => setQAmt(e.target.value)} aria-label="結帳金額" /></div>
            <div className="chips">{D.cats.map(c => <button type="button" key={c} className="chip" aria-pressed={qCat === c} onClick={() => setQCat(c)}>{c}</button>)}</div>
            <AccountSelect value={qAcct} onChange={setQAcct} />
            <button className="pri block" disabled={!(Number(qAmt) > 0)}>記一筆</button>
          </form>
        </>
      ) : (
        <form onSubmit={e => { e.preventDefault(); if (valid) run(() => D.saveProfile({ carrier_code: code }), '已儲存手機條碼'); }}>
          <label>你的手機條碼（/ 開頭共 8 碼）<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="/ABC+123" autoCapitalize="characters" /></label>
          {code && !valid && <p className="note warn-t">格式應為 / 加 7 個英數字或 + - . 符號</p>}
          <button className="pri block" disabled={!valid}>儲存並顯示</button>
        </form>
      )}
    </Modal>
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
