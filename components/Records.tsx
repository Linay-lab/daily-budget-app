'use client';
import { useMemo, useState } from 'react';
import { InvoiceRow, Tx, counted, findMatch, guessCat, nt, num, parseCarrierCsv, ruleFor } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, MonthNav, useAsync } from './ui';
import { EditTx, TxRow } from './TxList';

const WD = '日一二三四五六';

export default function Records() {
  const D = useData();
  const [ym, setYm] = useState(D.today.slice(0, 7));
  const [q, setQ] = useState(''); const [showX, setShowX] = useState(true);
  const [edit, setEdit] = useState<Tx | null>(null); const [imp, setImp] = useState(false);
  const list = D.txs.filter(t => t.date.startsWith(ym) && (showX || !t.excluded) && (!q || (t.name + (t.items || '') + (t.category || '')).includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at || '').localeCompare(a.created_at || ''));
  const groups = useMemo(() => { const g: [string, Tx[]][] = []; for (const t of list) { const last = g[g.length - 1]; if (last && last[0] === t.date) last[1].push(t); else g.push([t.date, [t]]); } return g; }, [list]);
  const total = list.filter(counted).reduce((s, t) => s + t.amount, 0);

  return (
    <div className="stack-l">
      <div className="row between wrap"><MonthNav ym={ym} setYm={setYm} /><button className="pri" onClick={() => setImp(true)}>匯入載具發票</button></div>
      <div className="row wrap">
        <input className="grow" placeholder="搜尋店名、品項、分類" value={q} onChange={e => setQ(e.target.value)} />
        <label className="check"><input type="checkbox" checked={showX} onChange={e => setShowX(e.target.checked)} />顯示已排除</label>
      </div>
      <p className="muted">本月計入預算 <b className="ink">{nt(total)}</b> · {list.length} 筆</p>
      {groups.length ? groups.map(([d, ts]) => {
        const dt = new Date(d + 'T00:00'); const s = ts.filter(counted).reduce((a, t) => a + t.amount, 0);
        return (
          <section key={d} className="card tight">
            <div className="day-hd"><b>{Number(d.slice(5, 7))}/{Number(d.slice(8))}（{WD[dt.getDay()]}）</b><span>{num(s)}</span></div>
            <ul className="txs">{ts.map(t => <TxRow key={t.id} t={t} onEdit={setEdit} />)}</ul>
          </section>
        );
      }) : <p className="empty card">這個月沒有符合的紀錄。</p>}
      <p className="note">「排除」= 不是自己要用的（例如幫人代買），不算進預算，但仍從付款帳戶扣款；「刪」= 整筆移除。規則可在「設定」自動處理。</p>
      <EditTx t={edit} onClose={() => setEdit(null)} />
      <ImportCarrier open={imp} onClose={() => setImp(false)} />
    </div>
  );
}

type Prev = InvoiceRow & { on: boolean; dup: boolean; rule?: string; ruleAct?: 'exclude' | 'delete'; match?: Tx };

function ImportCarrier({ open, onClose }: { open: boolean; onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const [text, setText] = useState(''); const [msg, setMsg] = useState(''); const [acct, setAcct] = useState('');
  const [prev, setPrev] = useState<Prev[]>([]);
  const lastCarrier = D.txs.filter(t => t.invoice_no).map(t => t.date).sort().pop();

  async function onFile(f?: File) {
    if (!f) return; const buf = await f.arrayBuffer();
    let t = new TextDecoder('utf-8').decode(buf);
    if (t.includes('�')) { try { t = new TextDecoder('big5').decode(buf); } catch { /* keep utf-8 */ } }
    setText(t); parse(t);
  }
  function parse(src = text) {
    let rows: InvoiceRow[];
    try { rows = parseCarrierCsv(src); } catch (e: any) { setMsg(e.message); return; }
    if (!rows.length) { setMsg('沒有讀到發票，請確認內容格式。'); return; }
    const inv = new Set(D.txs.map(t => t.invoice_no).filter(Boolean)); const used = new Set<string>();
    setPrev(rows.map(r => {
      const dup = !!r.invoice_no && inv.has(r.invoice_no);
      const rule = ruleFor(D.rules, r.store + ' ' + r.items);
      const match = dup ? undefined : findMatch(r, D.txs, used); if (match) used.add(match.id);
      return { ...r, dup, rule: rule?.keyword, ruleAct: rule?.action, match, on: !dup && rule?.action !== 'delete' };
    }));
    setMsg(`讀到 ${rows.length} 張發票`);
  }
  async function doImport() {
    const sel = prev.filter(r => r.on); if (!sel.length) return;
    const fresh = sel.filter(r => !r.match);
    const ok = await run(async () => {
      for (const r of sel.filter(r => r.match)) {
        const m = r.match!;
        await D.updateTx(m.id, { invoice_no: r.invoice_no || null, items: r.items || null, name: m.source === 'auto' || !m.name || m.name === m.category ? r.store : m.name, excluded: m.excluded || r.ruleAct === 'exclude' });
      }
      await D.addTxs(fresh.map(r => ({ date: r.date, amount: r.amount, name: r.store, items: r.items.slice(0, 300) || null, category: guessCat(r.store + r.items), account_id: acct || null, kind: 'exp' as const, source: 'carrier' as const, invoice_no: r.invoice_no || null, excluded: r.ruleAct === 'exclude' })));
    }, `新增 ${fresh.length} 筆、配對 ${sel.length - fresh.length} 筆已記過的`);
    if (ok) { setPrev([]); setText(''); onClose(); }
  }
  const sel = prev.filter(r => r.on);
  return (
    <Modal title="匯入載具發票" open={open} onClose={onClose} wide>
      {!prev.length ? (
        <div className="stack">
          <ol className="steps">
            <li>到 <a href="https://www.einvoice.nat.gov.tw/" target="_blank" rel="noreferrer">財政部電子發票整合服務平台</a> 用手機條碼登入</li>
            <li>查詢載具的消費發票，下載 CSV{lastCarrier && <>（上次匯入到 <b>{lastCarrier}</b>，從這天之後下載即可）</>}</li>
            <li>回來選擇檔案，或把內容貼在下面</li>
          </ol>
          <label className="file-btn">選擇 CSV 檔案<input type="file" accept=".csv,.txt,text/csv" onChange={e => onFile(e.target.files?.[0])} /></label>
          <textarea value={text} onChange={e => setText(e.target.value)} placeholder="或貼上 CSV 內容，例如：M|手機條碼|/ABC1234|20261201|12345678|統一超商|AB12345678|65|開立|" />
          <label>新發票的付款方式<select value={acct} onChange={e => setAcct(e.target.value)}><option value="">未指定</option>{D.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <div className="row"><button className="pri" onClick={() => parse()}>讀取發票</button><span className="muted">{msg}</span></div>
          <p className="note">已手動記過、或由 Apple Pay／推播自動記過的同一筆（同金額、日期差 1 天內）會自動配對，補上店名與品項，不會重複計算。</p>
        </div>
      ) : (
        <div className="stack">
          <div className="row between wrap"><span className="muted">勾選 {sel.length} 筆，共 {nt(sel.reduce((s, r) => s + r.amount, 0))}</span><div className="row"><button onClick={() => setPrev([])}>返回</button><button className="pri" onClick={doImport}>匯入勾選的發票</button></div></div>
          <ul className="prev">
            {prev.map((r, i) => (
              <li key={i} className={r.on ? '' : 'x'}>
                <input type="checkbox" checked={r.on} aria-label="匯入" onChange={e => setPrev(p => p.map((x, j) => j === i ? { ...x, on: e.target.checked } : x))} />
                <span className="grow"><b>{r.store}</b><small>{r.date.slice(5)} · {r.items.slice(0, 36)}</small>
                  <span className="tags">{r.dup && <em className="tag">已匯入過</em>}{r.match && <em className="tag ok">配對：{r.match.name}</em>}{r.rule && <em className="tag warn">{r.ruleAct === 'delete' ? '規則刪除' : '規則排除'}：{r.rule}</em>}</span></span>
                <span className="amt">{num(r.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
