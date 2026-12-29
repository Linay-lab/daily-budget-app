'use client';
import { useState } from 'react';
import { Payslip, PdfItem, parsePayslip, slipItemsText } from '@/lib/payslip';
import { num, nt } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, Seg, useAsync } from './ui';
import { AccountSelect } from './Pickers';
import { SalaryPlan } from './Salary';

/** 在瀏覽器裡解開（含密碼的）PDF 並取出文字位置；檔案與密碼都不會上傳或儲存 */
export async function readPdf(file: File, password: string): Promise<PdfItem[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: password || undefined, cMapUrl: '/cmaps/', cMapPacked: true }).promise;
  const out: PdfItem[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    for (const it of tc.items as any[]) if (it.str) out.push({ str: it.str, x: it.transform[4], y: it.transform[5] - (p - 1) * 2000, w: it.width });
  }
  await doc.destroy();
  return out;
}

export function PayslipButton({ className = 'link' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className={className} onClick={() => setOpen(true)}>匯入薪資單 PDF</button>{open && <PayslipModal onClose={() => setOpen(false)} />}</>;
}

type Row = { label: string; amount: string };

function PayslipModal({ onClose }: { onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const [file, setFile] = useState<File | null>(null); const [pw, setPw] = useState(''); const [show, setShow] = useState(false);
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [slip, setSlip] = useState<Payslip | null>(null);
  const [month, setMonth] = useState(''); const [earn, setEarn] = useState<Row[]>([]); const [ded, setDed] = useState<Row[]>([]); const [net, setNet] = useState('');
  const [date, setDate] = useState(D.today); const [acct, setAcct] = useState(D.accounts.find(a => a.type === 'bank')?.id || '');
  const [mode, setMode] = useState<'one' | 'split'>('one');
  const [planFor, setPlanFor] = useState<number | null>(null);

  async function read() {
    if (!file) { setMsg('請先選擇 PDF 檔'); return; }
    setBusy(true); setMsg('');
    try {
      const items = await readPdf(file, pw);
      const r = parsePayslip(items);
      if (!r.earnings.length && r.net == null) { setMsg('讀不到薪資表格的內容。這份 PDF 可能是掃描圖片，或格式不同，請把截圖傳給開發者調整。'); setBusy(false); return; }
      setSlip(r); setMonth(r.month || D.today.slice(0, 7));
      setEarn(r.earnings.map(e => ({ label: e.label, amount: String(e.amount) }))); setDed(r.deductions.map(e => ({ label: e.label, amount: String(e.amount) })));
      setNet(r.net != null ? String(r.net) : '');
    } catch (e: any) {
      setMsg(e?.name === 'PasswordException' ? (pw ? '密碼不正確，請再試一次。' : '這份 PDF 有密碼，請輸入密碼。') : '無法開啟這份 PDF：' + (e?.message || e));
    }
    setBusy(false);
  }
  const sum = (rs: Row[]) => rs.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const gross = sum(earn), dTotal = sum(ded), netN = Number(net) || gross - dTotal;
  const mLabel = `${Number(month.slice(5))} 月`;

  async function save() {
    const items = slipItemsText({ month, earnings: earn.filter(r => r.label && Number(r.amount)).map(r => ({ label: r.label, amount: Number(r.amount) })), deductions: ded.filter(r => r.label && Number(r.amount)).map(r => ({ label: r.label, amount: Number(r.amount) })), gross, deductTotal: dTotal, net: netN, notes: [] });
    const base = { date, account_id: acct || null, source: 'manual' as const, excluded: false };
    const ok = await run(async () => {
      if (mode === 'one') await D.addTx({ ...base, kind: 'inc', amount: netN, name: `${mLabel}薪資（實領）`, category: '收入', items, invoice_no: `SLIP-${month}` });
      else {
        const rows = earn.filter(r => Number(r.amount) > 0).map((r, i) => ({ ...base, kind: 'inc' as const, amount: Number(r.amount), name: `${mLabel}${r.label}`, category: '收入', invoice_no: `SLIP-${month}-${i}` }));
        if (dTotal > 0) rows.push({ ...base, kind: 'exp' as any, amount: dTotal, name: `${mLabel}薪資扣款（勞健保等）`, category: '其他', invoice_no: `SLIP-${month}-d`, excluded: true } as any);
        await D.addTxs(rows);
      }
    }, `已匯入 ${mLabel}薪資 ${nt(netN)}`);
    if (ok) setPlanFor(netN);
  }

  if (planFor != null) return (
    <Modal title="用這份薪水分配預算？" open onClose={onClose}>
      <SalaryPlan compact initialSalary={planFor} onDone={onClose} />
      <button type="button" className="link" onClick={onClose}>先不用</button>
    </Modal>
  );

  return (
    <Modal title="匯入薪資單 PDF" open onClose={onClose} wide>
      {!slip ? (
        <form className="stack" onSubmit={e => { e.preventDefault(); e.stopPropagation(); read(); }}>
          <label className="file-btn">{file ? file.name : '選擇薪資單 PDF'}<input type="file" accept="application/pdf,.pdf" onChange={e => { setFile(e.target.files?.[0] || null); setMsg(''); }} /></label>
          <label>PDF 密碼（沒有就留空）<span className="pw-wrap"><input type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} autoComplete="off" />
            <button type="button" className="eye" aria-label={show ? '隱藏密碼' : '顯示密碼'} onClick={() => setShow(!show)}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />{!show && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</svg></button></span></label>
          {msg && <p className="note warn-t">{msg}</p>}
          <button className="pri block" disabled={busy}>{busy ? '讀取中…' : '讀取薪資單'}</button>
          <p className="note">檔案只在你的手機裡打開，不會上傳；密碼只用這一次，不會儲存。</p>
        </form>
      ) : (
        <div className="stack">
          <div className="grid2" style={{ marginTop: 0 }}>
            <label>薪資月份<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label>
            <label>入帳日期<input type="date" value={date} max={D.today} onChange={e => setDate(e.target.value)} /></label>
          </div>
          <h3 className="slip-h">應發（{num(gross)}）</h3>
          <ul className="slip">{earn.map((r, i) => <li key={i}><input value={r.label} onChange={e => setEarn(earn.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} /><input type="number" inputMode="numeric" value={r.amount} onChange={e => setEarn(earn.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} /><button type="button" className="mini warn" aria-label="移除" onClick={() => setEarn(earn.filter((_, j) => j !== i))}>✕</button></li>)}</ul>
          <button type="button" className="link" onClick={() => setEarn([...earn, { label: '', amount: '' }])}>＋ 加一項</button>
          <h3 className="slip-h">應扣（{num(dTotal)}）</h3>
          <ul className="slip">{ded.map((r, i) => <li key={i}><input value={r.label} onChange={e => setDed(ded.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} /><input type="number" inputMode="numeric" value={r.amount} onChange={e => setDed(ded.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} /><button type="button" className="mini warn" aria-label="移除" onClick={() => setDed(ded.filter((_, j) => j !== i))}>✕</button></li>)}</ul>
          <button type="button" className="link" onClick={() => setDed([...ded, { label: '', amount: '' }])}>＋ 加一項</button>
          <label>實領金額<input type="number" inputMode="numeric" value={net} onChange={e => setNet(e.target.value)} /></label>
          {Number(net) && Number(net) !== gross - dTotal ? <p className="note warn-t">應發 − 應扣 ＝ {num(gross - dTotal)}，和實領 {num(Number(net))} 不一樣，請確認數字。</p> : null}
          {slip.notes.length > 0 && <p className="note">附註：{slip.notes.join('；')}</p>}
          <AccountSelect value={acct} onChange={setAcct} kind="inc" label="存入哪個帳戶" />
          <Seg value={mode} onChange={setMode} options={[['one', '記成一筆（實領）'], ['split', '各項分開記']]} />
          <p className="note" style={{ marginTop: 0 }}>{mode === 'one' ? '記一筆收入，明細寫在品項裡。' : '每個應發項目各記一筆收入，扣款記一筆「已排除」的支出，帳戶淨增加＝實領，方便看各項獎金。'}</p>
          <div className="row end"><button type="button" onClick={() => setSlip(null)}>重新選檔</button><button type="button" className="pri" onClick={save} disabled={!netN}>匯入</button></div>
        </div>
      )}
    </Modal>
  );
}
