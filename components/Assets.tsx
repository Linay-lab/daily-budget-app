'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { balance, nt, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { sb, isDemo } from '@/lib/supabase';
import { Asset, CUR, FREQ, LoanData, PolicyData, loanCalc, parsePolicy, policyCalc } from '@/lib/assets';
import { readPdf } from './PayslipImport';
import { Modal, useAsync, useToast } from './ui';

const ym2 = (ym?: string | null) => (ym ? `${ym.slice(0, 4)}/${Number(ym.slice(5, 7))}` : '—');
const md = (d?: string | null) => (d ? `${d.slice(0, 4)}/${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : '—');

/** 帳戶頁：外幣帳戶、保險、貸款，和最上面的淨資產 */
export function Assets({ hide, stockValue }: { hide: boolean; stockValue: number }) {
  const D = useData(); const run = useAsync();
  const [list, setList] = useState<Asset[] | null>(null);
  const [rates, setRates] = useState<Record<string, number>>({}); const [rateSrc, setRateSrc] = useState('');
  const [edit, setEdit] = useState<{ kind: Asset['kind']; a?: Asset } | null>(null);
  const [fxAct, setFxAct] = useState<{ a: Asset; dir: 'in' | 'out' } | null>(null);
  const M = (n: number) => (hide ? '＊＊＊＊' : nt(n));

  const load = useCallback(async () => {
    const { data, error } = await sb().from('assets').select('*').order('created_at');
    setList(error ? [] : (data as Asset[]));
  }, []);
  useEffect(() => { load(); fetch('/api/fx').then(r => r.json()).then(j => { setRates(j.rates || {}); setRateSrc(j.src || ''); }).catch(() => { /* */ }); }, [load]);

  const rate = (c: string, a?: Asset) => (c === 'TWD' ? 1 : rates[c] || Number(a?.data?.rate) || 0);
  const fx = (list || []).filter(a => a.kind === 'fx'), pol = (list || []).filter(a => a.kind === 'policy'), loans = (list || []).filter(a => a.kind === 'loan');
  const loanState = (a: Asset) => { const l = a.data as LoanData; const pays = l.recurring_id ? D.txs.filter(t => t.recurring_id === l.recurring_id && t.date > l.asOf).sort((x, y) => x.date.localeCompare(y.date)).map(t => Number(t.amount)) : []; return loanCalc(l, pays); };

  const cash = D.accounts.filter(a => a.type !== 'card').reduce((s, a) => s + balance(a, D.txs), 0);
  const owed = D.accounts.filter(a => a.type === 'card').reduce((s, a) => s + Math.max(0, -balance(a, D.txs)), 0);
  const fxTwd = fx.reduce((s, a) => s + Number(a.data.amount || 0) * rate(a.data.currency, a), 0);
  const polVal = pol.reduce((s, a) => s + Number(a.data.value || 0) * rate(a.data.currency, a), 0);
  const loanBal = loans.reduce((s, a) => s + loanState(a).balance, 0);
  const net = cash + stockValue + fxTwd + polVal - owed - loanBal;
  const monthlyIns = pol.reduce((s, a) => { const c = policyCalc(a.data, D.today); return s + (c.left > 0 ? c.monthly * rate(a.data.currency, a) : 0); }, 0);

  if (list === null) return null;
  return (
    <>
      <section className="card">
        <h2 style={{ margin: 0 }}>💎 淨資產 {M(net)}</h2>
        <ul className="plain networth">
          <li><span>銀行＋現金</span><b>{M(cash)}</b></li>
          {stockValue > 0 && <li><span>股票市值</span><b>{M(stockValue)}</b></li>}
          {fxTwd > 0 && <li><span>外幣（換算台幣）</span><b>{M(fxTwd)}</b></li>}
          {polVal > 0 && <li><span>保單價值</span><b>{M(polVal)}</b></li>}
          {owed > 0 && <li className="minus"><span>信用卡待繳</span><b>−{M(owed)}</b></li>}
          {loanBal > 0 && <li className="minus"><span>貸款還沒還</span><b>−{M(loanBal)}</b></li>}
        </ul>
      </section>

      <section className="card">
        <div className="row between" style={{ alignItems: 'center' }}><h2 style={{ margin: 0 }}>💱 外幣帳戶</h2><button type="button" className="mini" onClick={() => setEdit({ kind: 'fx' })}>＋ 新增</button></div>
        {!fx.length ? <p className="note">美元、日圓等外幣存款放這裡。換匯時記一筆，台幣帳戶會扣錢，外幣餘額會增加，自動用台銀匯率換算台幣。</p> :
          <ul className="plain asset-list">{fx.map(a => { const r = rate(a.data.currency, a); const twd = Number(a.data.amount || 0) * r; const gain = a.data.cost ? twd - a.data.cost : 0; return (
            <li key={a.id}>
              <div className="row between"><b>{a.name}</b><b>{hide ? '＊＊' : `${num(Number(a.data.amount || 0))} ${CUR[a.data.currency] || a.data.currency}`}</b></div>
              <div className="row between"><small className="muted">{r ? `匯率 ${r}・約 ${M(twd)}` : '抓不到匯率，到修改填匯率'}</small>{a.data.cost > 0 && r > 0 && <small className={gain >= 0 ? 'pos-g' : 'neg'}>匯差 {gain >= 0 ? '+' : '−'}{hide ? '＊' : num(Math.abs(Math.round(gain)))}</small>}</div>
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <button type="button" className="mini pri" onClick={() => setFxAct({ a, dir: 'in' })}>台幣換{CUR[a.data.currency] || '外幣'}</button>
                <button type="button" className="mini" onClick={() => setFxAct({ a, dir: 'out' })}>換回台幣</button>
                <button type="button" className="mini" onClick={() => setEdit({ kind: 'fx', a })}>修改</button>
              </div>
            </li>); })}</ul>}
        {fx.length > 0 && rateSrc && <small className="muted">匯率：{rateSrc}</small>}
      </section>

      <section className="card">
        <div className="row between" style={{ alignItems: 'center' }}><h2 style={{ margin: 0 }}>🛡️ 保險</h2><button type="button" className="mini" onClick={() => setEdit({ kind: 'policy' })}>＋ 新增保單</button></div>
        {!pol.length ? <p className="note">上傳保單 PDF，會自動讀出保費、繳別、繳費年期和生效日，算出每個月要繳多少、還剩幾期。</p> : <>
          <p className="muted small" style={{ margin: '4px 0 0' }}>保費平均每月約 {M(monthlyIns)}</p>
          <ul className="plain asset-list">{pol.map(a => { const p = a.data as PolicyData; const c = policyCalc(p, D.today); const r = rate(p.currency, a); const cur = p.currency === 'TWD' ? '' : ` ${CUR[p.currency] || p.currency}`; return (
            <li key={a.id}>
              <div className="row between"><b>{a.name}</b><small className="muted">{p.insurer || ''}</small></div>
              <div className="pol-grid">
                <span>每期<b>{num(p.premium)}{cur}</b><small>{FREQ[p.freq] || ''}{p.currency !== 'TWD' && r ? `（約 ${num(Math.round(p.premium * r))} 元）` : ''}</small></span>
                <span>每月約<b>{num(Math.round(c.monthly * (r || 1)))}</b><small>台幣</small></span>
                <span>已繳<b>{c.paid}/{c.total} 期</b><small>{num(Math.round(c.paidAmt))}{cur}</small></span>
                <span>還剩<b>{c.left} 期</b><small>{num(Math.round(c.leftAmt))}{cur}</small></span>
              </div>
              <div className="bar"><i style={{ width: `${(c.paid / c.total) * 100}%` }} /></div>
              <small className="muted">{c.left > 0 ? `下次 ${md(c.nextDue)}・繳到 ${ym2(c.endYm)}` : '已經繳完了 🎉'}{p.value ? `・保單價值 ${hide ? '＊' : num(p.value)}${cur}` : ''}</small>
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                {a.file_path && <button type="button" className="mini" onClick={() => run(async () => { const { data, error } = await sb().storage.from('budget-files').createSignedUrl(a.file_path!, 600); if (error) throw error; window.open(data.signedUrl, '_blank'); })}>看保單</button>}
                <button type="button" className="mini" onClick={() => setEdit({ kind: 'policy', a })}>修改</button>
              </div>
            </li>); })}</ul></>}
      </section>

      <section className="card">
        <div className="row between" style={{ alignItems: 'center' }}><h2 style={{ margin: 0 }}>🏦 貸款</h2><button type="button" className="mini" onClick={() => setEdit({ kind: 'loan' })}>＋ 新增</button></div>
        {!loans.length ? <p className="note">學貸、車貸都可以放：填現在還剩多少、每月還多少，連結固定支出後，每扣一期就自動減少。</p> :
          <ul className="plain asset-list">{loans.map(a => { const l = a.data as LoanData; const s = loanState(a); const end = Number.isFinite(s.monthsLeft) ? (() => { const d = new Date(D.today + 'T00:00'); d.setMonth(d.getMonth() + s.monthsLeft); return `${d.getFullYear()}/${d.getMonth() + 1}`; })() : null; const rec = D.recurring.find(r => r.id === l.recurring_id); return (
            <li key={a.id}>
              <div className="row between"><b>{a.name}</b><b>還剩 {M(s.balance)}</b></div>
              <div className="bar"><i style={{ width: `${l.balance0 ? Math.min(100, (1 - s.balance / Math.max(l.balance0, 1)) * 100) : 0}%` }} /></div>
              <small className="muted">每月 {hide ? '＊' : num(l.monthly)}{l.rate ? `・年利率 ${l.rate}%` : ''}・{s.balance <= 0 ? '已還完 🎉' : end ? `還要約 ${s.monthsLeft} 期，大概 ${end} 還完` : '每月還款不夠付利息'}{rec ? `・連結「${rec.name}」` : '・沒連結固定支出，要自己更新'}</small>
              <div className="row" style={{ gap: 6, marginTop: 6 }}><button type="button" className="mini" onClick={() => setEdit({ kind: 'loan', a })}>修改</button></div>
            </li>); })}</ul>}
      </section>

      {edit && <AssetForm kind={edit.kind} a={edit.a} rates={rates} onClose={() => setEdit(null)} onSaved={load} />}
      {fxAct && <FxExchange a={fxAct.a} dir={fxAct.dir} rate={rate(fxAct.a.data.currency, fxAct.a)} onClose={() => setFxAct(null)} onSaved={load} />}
    </>
  );
}

function AssetForm({ kind, a, rates, onClose, onSaved }: { kind: Asset['kind']; a?: Asset; rates: Record<string, number>; onClose: () => void; onSaved: () => Promise<void> }) {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const d = a?.data || {};
  const [name, setName] = useState(a?.name || '');
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, String(v ?? '')])));
  const set = (k: string, v: string) => setF(p => ({ ...p, [k]: v }));
  const [file, setFile] = useState<File | null>(null); const [pw, setPw] = useState(''); const [msg, setMsg] = useState('');
  const recs = D.recurring.filter(r => r.active);
  useEffect(() => {
    if (a) return;
    if (kind === 'policy') setF({ currency: 'TWD', freq: '12', years: '', premium: '', start: '' });
    if (kind === 'fx') setF({ currency: 'USD', amount: '', cost: '' });
    if (kind === 'loan') { const r = recs.find(x => /貸/.test(x.name)); setName(r?.name || ''); setF({ balance0: '', asOf: D.today, monthly: r ? String(r.amount) : '', rate: '', recurring_id: r?.id || '' }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function readFile(fl: File, password = '') {
    setFile(fl); setMsg('');
    if (!/pdf$/i.test(fl.type) && !/\.pdf$/i.test(fl.name)) { setMsg('圖片會存起來方便之後看，但沒辦法自動讀字，資料請自己填。'); return; }
    try {
      const items = await readPdf(fl, password);
      const text = items.sort((x, y) => y.y - x.y || x.x - y.x).map(i => i.str).join(' ');
      const p = parsePolicy(text);
      if (p.name && !name) setName(p.name);
      setF(o => ({ ...o, ...Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== 'name' && v != null && v !== '').map(([k, v]) => [k, String(v)])) }));
      const got = ['premium', 'freq', 'years', 'start'].filter(k => (p as any)[k]).length;
      setMsg(text.trim().length < 20 ? '這份 PDF 是掃描圖片，讀不到文字，資料請自己填。' : got ? `已讀出 ${got} 項資料，請核對一下，不對的直接改。` : '讀不太出來，資料請自己填。');
    } catch (e: any) { setMsg(e?.name === 'PasswordException' ? (password ? '密碼不正確' : '這份 PDF 有密碼，請在下面輸入') : '打不開這份 PDF'); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); e.stopPropagation();
    if (!name.trim()) { toast('請填名稱'); return; }
    const n = (k: string) => Number(f[k]) || 0;
    let data: any;
    if (kind === 'policy') {
      if (!n('premium') || !n('years') || !f.start) { toast('請填每期保費、繳費年期和生效日'); return; }
      data = { insurer: f.insurer || '', currency: f.currency || 'TWD', premium: n('premium'), freq: n('freq') || 12, years: n('years'), start: f.start, sum: n('sum') || undefined, value: n('value') || undefined, rate: n('rate') || undefined, recurring_id: f.recurring_id || undefined };
    } else if (kind === 'loan') {
      if (!n('balance0') || !n('monthly')) { toast('請填剩多少和每月還多少'); return; }
      data = { balance0: n('balance0'), asOf: f.asOf || D.today, monthly: n('monthly'), rate: n('rate') || undefined, recurring_id: f.recurring_id || undefined };
    } else data = { ...d, currency: f.currency || 'USD', amount: n('amount'), cost: n('cost') || undefined, rate: n('rate') || undefined };
    const ok = await run(async () => {
      let file_path = a?.file_path || null;
      if (file && !isDemo()) {
        const { data: u } = await sb().auth.getUser(); const ext = (file.name.split('.').pop() || 'pdf').toLowerCase();
        const path = `${u.user!.id}/policies/${crypto.randomUUID()}.${ext}`;
        const { error } = await sb().storage.from('budget-files').upload(path, file, { contentType: file.type || undefined });
        if (error) throw error;
        if (file_path) await sb().storage.from('budget-files').remove([file_path]);
        file_path = path;
      }
      const row = { kind, name: name.trim(), data, file_path };
      const { error } = a ? await sb().from('assets').update(row).eq('id', a.id) : await sb().from('assets').insert(row);
      if (error) throw error; await onSaved();
    }, a ? '已修改' : '已新增');
    if (ok) onClose();
  }
  async function del() {
    if (!a || !confirm(`確定刪除「${a.name}」？`)) return;
    const ok = await run(async () => { if (a.file_path) await sb().storage.from('budget-files').remove([a.file_path]); const { error } = await sb().from('assets').delete().eq('id', a.id); if (error) throw error; await onSaved(); }, '已刪除');
    if (ok) onClose();
  }

  const title = { policy: '保單', loan: '貸款', fx: '外幣帳戶' }[kind];
  const curSel = <label>幣別<select value={f.currency || 'TWD'} onChange={e => set('currency', e.target.value)}>{Object.entries(CUR).filter(([k]) => kind === 'policy' || k !== 'TWD').map(([k, v]) => <option key={k} value={k}>{v}（{k}）</option>)}</select></label>;
  const recSel = <label className="full">連結固定支出（每次扣款{kind === 'loan' ? '自動減少餘額' : '對得起來'}）<select value={f.recurring_id || ''} onChange={e => set('recurring_id', e.target.value)}><option value="">不連結</option>{recs.map(r => <option key={r.id} value={r.id}>{r.name}（每月 {num(r.amount)}）</option>)}</select></label>;
  return (
    <Modal title={(a ? '修改' : '新增') + title} open onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {kind === 'policy' && <div className="upload">
          <label className="mini pri file-btn">{file || a?.file_path ? '換一份保單檔案' : '上傳保單（PDF 或照片）'}<input type="file" accept="application/pdf,image/*" hidden onChange={e => { const fl = e.target.files?.[0]; if (fl) readFile(fl); e.target.value = ''; }} /></label>
          {file && <small className="muted">{file.name}</small>}
          {msg && <p className="note" style={{ margin: '6px 0 0' }}>{msg}</p>}
          {/密碼/.test(msg) && file && <div className="row" style={{ gap: 6, marginTop: 6 }}><input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="PDF 密碼（不會存起來）" /><button type="button" className="mini" onClick={() => readFile(file, pw)}>開啟</button></div>}
        </div>}
        <div className="grid2">
          <label className="full">名稱<input value={name} onChange={e => setName(e.target.value)} placeholder={kind === 'policy' ? '例如 美元利變壽險' : kind === 'loan' ? '例如 學貸' : '例如 台銀美元帳戶'} /></label>
          {kind === 'policy' && <>
            <label>保險公司<input value={f.insurer || ''} onChange={e => set('insurer', e.target.value)} /></label>
            {curSel}
            <label>每期保費<input type="number" inputMode="decimal" step="0.01" value={f.premium || ''} onChange={e => set('premium', e.target.value)} /></label>
            <label>繳別<select value={f.freq || '12'} onChange={e => set('freq', e.target.value)}>{Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>繳費年期（年）<input type="number" inputMode="numeric" value={f.years || ''} onChange={e => set('years', e.target.value)} placeholder="例如 6" /></label>
            <label>生效日<input type="date" value={f.start || ''} onChange={e => set('start', e.target.value)} /></label>
            <label>保額（可省略）<input type="number" inputMode="numeric" value={f.sum || ''} onChange={e => set('sum', e.target.value)} /></label>
            <label>保單價值／解約金（可省略）<input type="number" inputMode="numeric" value={f.value || ''} onChange={e => set('value', e.target.value)} /></label>
            {f.currency && f.currency !== 'TWD' && !rates[f.currency] && <label>匯率（抓不到時用）<input type="number" step="0.001" value={f.rate || ''} onChange={e => set('rate', e.target.value)} /></label>}
            {recSel}
            <p className="note full" style={{ margin: 0 }}>保單價值填了會算進淨資產（儲蓄險、利變壽險才有，可以看保單週年報告）。</p>
          </>}
          {kind === 'loan' && <>
            <label>現在還剩多少<input type="number" inputMode="numeric" value={f.balance0 || ''} onChange={e => set('balance0', e.target.value)} /></label>
            <label>這是哪天的金額<input type="date" value={f.asOf || ''} max={D.today} onChange={e => set('asOf', e.target.value)} /></label>
            <label>每月還多少<input type="number" inputMode="numeric" value={f.monthly || ''} onChange={e => set('monthly', e.target.value)} /></label>
            <label>年利率 %（可省略）<input type="number" inputMode="decimal" step="0.001" value={f.rate || ''} onChange={e => set('rate', e.target.value)} placeholder="例如 1.775" /></label>
            {recSel}
            <p className="note full" style={{ margin: 0 }}>餘額看銀行 App 或繳款單。連結固定支出後，那天以後每扣一期就自動減少（有填利率會扣掉利息部分）。</p>
          </>}
          {kind === 'fx' && <>
            {curSel}
            <label>目前餘額（外幣）<input type="number" inputMode="decimal" step="0.01" value={f.amount || ''} onChange={e => set('amount', e.target.value)} /></label>
            <label className="full">當初大概花了多少台幣換的（可省略，用來算匯差）<input type="number" inputMode="numeric" value={f.cost || ''} onChange={e => set('cost', e.target.value)} /></label>
          </>}
        </div>
        <div className="row between">
          {a ? <button type="button" className="warn" onClick={del}>刪除</button> : <span />}
          <span className="row" style={{ gap: 8 }}><button type="button" onClick={onClose}>取消</button><button className="pri">儲存</button></span>
        </div>
      </form>
    </Modal>
  );
}

/** 換匯：台幣帳戶 ⇄ 外幣帳戶。台幣那邊記一筆轉帳（不算花費），外幣餘額和成本跟著變 */
function FxExchange({ a, dir, rate, onClose, onSaved }: { a: Asset; dir: 'in' | 'out'; rate: number; onClose: () => void; onSaved: () => Promise<void> }) {
  const D = useData(); const run = useAsync(); const toast = useToast();
  const banks = D.accounts.filter(x => x.type !== 'card');
  const [acct, setAcct] = useState(banks.find(x => x.type === 'bank')?.id || banks[0]?.id || '');
  const [fxAmt, setFxAmt] = useState(''); const [twd, setTwd] = useState(''); const [date, setDate] = useState(D.today);
  const cur = CUR[a.data.currency] || a.data.currency;
  const auto = useMemo(() => (Number(fxAmt) && rate ? Math.round(Number(fxAmt) * rate) : 0), [fxAmt, rate]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); e.stopPropagation();
    const x = Number(fxAmt) || 0, t = Math.round(Number(twd) || auto);
    if (x <= 0 || t <= 0 || !acct) { toast('請填外幣金額和台幣金額'); return; }
    const have = Number(a.data.amount || 0);
    if (dir === 'out' && x > have + 0.001) { toast(`外幣只剩 ${num(have)}`); return; }
    const ok = await run(async () => {
      const tx = dir === 'in'
        ? await D.addTx({ date, amount: t, name: `換${cur}`, category: '外幣', account_id: acct, to_account_id: null, kind: 'xfer', source: 'manual', note: `${num(x)} ${a.data.currency}（${a.name}）` })
        : await D.addTx({ date, amount: t, name: `${cur}換回台幣`, category: '外幣', account_id: null, to_account_id: acct, kind: 'xfer', source: 'manual', note: `${num(x)} ${a.data.currency}（${a.name}）` });
      const cost = Number(a.data.cost || 0);
      const data = dir === 'in' ? { ...a.data, amount: have + x, cost: cost + t } : { ...a.data, amount: have - x, cost: have ? cost * ((have - x) / have) : 0 };
      data.log = [...(a.data.log || []), { date, dir, fx: x, twd: t, tx_id: tx?.id || null }].slice(-100);
      const { error } = await sb().from('assets').update({ data }).eq('id', a.id); if (error) throw error; await onSaved();
    }, dir === 'in' ? `已換 ${num(x)} ${cur}` : `已換回 ${num(t)} 元`);
    if (ok) onClose();
  }
  return (
    <Modal title={dir === 'in' ? `台幣換${cur}` : `${cur}換回台幣`} open onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="grid2">
          <label>{cur}金額<input type="number" inputMode="decimal" step="0.01" value={fxAmt} onChange={e => setFxAmt(e.target.value)} /></label>
          <label>台幣金額<input type="number" inputMode="numeric" value={twd} placeholder={auto ? `約 ${auto}` : ''} onChange={e => setTwd(e.target.value)} /></label>
          <label>{dir === 'in' ? '從哪個台幣帳戶扣' : '台幣進到哪個帳戶'}<select value={acct} onChange={e => setAcct(e.target.value)}>{banks.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label>日期<input type="date" value={date} max={D.today} onChange={e => setDate(e.target.value)} /></label>
        </div>
        <p className="note" style={{ marginTop: 0 }}>台幣金額照銀行實際扣（入）的填；沒填就用目前匯率 {rate || '—'} 估算。換匯只是錢換地方放，不算花費也不算收入。</p>
        <div className="row end"><button type="button" onClick={onClose}>取消</button><button className="pri">記錄</button></div>
      </form>
    </Modal>
  );
}
