'use client';
import { useEffect, useState } from 'react';
import { Account, START_DATE, START_TS, accountLedger, balance, nt, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, Seg, useAsync } from './ui';

const TYPE: Record<string, string> = { bank: '銀行', card: '信用卡', cash: '現金／電子支付' };
const isStart = (a: Account) => a.base_date <= START_DATE;

export default function Accounts() {
  const D = useData(); const run = useAsync();
  // 金額預設用米字號隱藏，點眼睛才顯示（記住選擇）
  const [hide, setHide] = useState(true);
  useEffect(() => { try { setHide(localStorage.getItem('budget-hide-bal') !== '0'); } catch { /* */ } }, []);
  const toggleHide = () => { const h = !hide; setHide(h); try { localStorage.setItem('budget-hide-bal', h ? '1' : '0'); } catch { /* */ } };
  const M = (n: number, f: (n: number) => string = nt) => (hide ? '＊＊＊＊' : f(n));
  const [view, setView] = useState<Account | null>(null);
  const [edit, setEdit] = useState<Account | null>(null); const [eName, setEName] = useState(''); const [eVal, setEVal] = useState(''); const [eMode, setEMode] = useState<'start' | 'now'>('start');
  const [del, setDel] = useState<Account | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState(''); const [type, setType] = useState<'bank' | 'card' | 'cash'>('bank'); const [bal, setBal] = useState('');
  const bank = D.accounts.filter(a => a.type !== 'card').reduce((s, a) => s + balance(a, D.txs), 0);
  const owed = D.accounts.filter(a => a.type === 'card').reduce((s, a) => s - balance(a, D.txs), 0);
  const openEdit = (a: Account) => { setEdit(a); setEName(a.name); setEMode(isStart(a) ? 'start' : 'now'); const card = a.type === 'card'; const v = isStart(a) ? a.base : balance(a, D.txs); setEVal(String(Math.round(card ? -v : v))); };

  return (
    <div className="stack-l">
      <section className="card">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <h2 className="finding">手上可用 {M(bank)}{owed > 0 && <>，信用卡待繳 {M(owed)}</>}</h2>
          <button type="button" className="icon eye-btn" aria-label={hide ? '顯示金額' : '隱藏金額'} aria-pressed={!hide} onClick={toggleHide}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />{hide && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</svg>
          </button>
        </div>
        <div className="accs">
          {D.accounts.map(a => {
            const b = balance(a, D.txs); const card = a.type === 'card'; const v = card ? -b : b;
            return (
              <div key={a.id} className="acc">
                <div className="row between"><b>{a.name}</b><em className="tag">{TYPE[a.type]}</em></div>
                <span className="muted small">{card ? '目前應繳' : '目前餘額'}</span>
                <span className={'acc-v' + (!hide && ((card && v > 0) || (!card && b < 0)) ? ' neg' : '')}>{M(v)}</span>
                <div className="row"><button className="mini" onClick={() => setView(a)}>明細</button><button className="mini" onClick={() => openEdit(a)}>修改</button></div>
              </div>
            );
          })}
        </div>
        <p className="note">轉帳、領現金、繳卡費請到首頁「記一筆」選「轉帳」。</p>
      </section>

      {!adding ? <button className="big-btn" onClick={() => setAdding(true)}>＋ 新增帳戶</button> : (
        <section className="card">
          <h2>新增帳戶</h2>
          <form className="grid2" onSubmit={async e => {
            e.preventDefault(); e.stopPropagation(); if (!name.trim()) return; const v = Number(bal) || 0;
            if (await run(() => D.addAccount({ name: name.trim(), type, base: type === 'card' ? -v : v, base_date: START_DATE, base_ts: START_TS }), '已新增帳戶')) { setName(''); setBal(''); setAdding(false); }
          }}>
            <label className="full">名稱<input value={name} onChange={e => setName(e.target.value)} placeholder="例如 台灣銀行、國泰 CUBE 卡、LINE Pay" /></label>
            <label>類型<select value={type} onChange={e => setType(e.target.value as any)}><option value="bank">銀行帳戶</option><option value="card">信用卡</option><option value="cash">現金／電子支付</option></select></label>
            <label>{type === 'card' ? '開始記帳時的應繳' : '開始記帳那天一開始的錢'}<input type="number" inputMode="numeric" value={bal} placeholder="0" onChange={e => setBal(e.target.value)} /></label>
            <p className="note full" style={{ marginTop: 0 }}>之後記的每一筆（包括補記以前的帳）都會自動加減。</p>
            <div className="full row end"><button type="button" onClick={() => setAdding(false)}>取消</button><button className="pri">新增</button></div>
          </form>
        </section>
      )}

      <Modal title={'修改：' + (edit?.name || '')} open={!!edit} onClose={() => setEdit(null)}>
        {edit && <form className="stack" onSubmit={async e => {
          e.preventDefault(); e.stopPropagation(); const a = edit; const v = Number(eVal) || 0; const card = a.type === 'card';
          const p = eMode === 'start' ? { base: card ? -v : v, base_date: START_DATE, base_ts: START_TS } : { base: card ? -v : v, base_date: D.today, base_ts: new Date().toISOString() };
          if (await run(() => D.updateAccount(a.id, { name: eName.trim() || a.name, ...p }), '已更新')) setEdit(null);
        }}>
          <label>名稱<input value={eName} onChange={e => setEName(e.target.value)} /></label>
          <Seg value={eMode} onChange={setEMode} options={[['start', '開始記帳時的金額'], ['now', '網銀現在的金額']]} />
          <label>{eMode === 'start' ? (edit.type === 'card' ? '開始記帳時的應繳' : '開始記帳那天一開始的錢') : (edit.type === 'card' ? '網銀現在顯示的應繳' : '網銀現在顯示的餘額')}
            <input type="number" inputMode="numeric" value={eVal} onChange={e => setEVal(e.target.value)} /></label>
          <p className="note" style={{ marginTop: 0 }}>{eMode === 'start' ? '所有紀錄（包括補記以前的帳）都會從這個金額開始加減。' : '用來和網銀對齊：已經記的帳視為包含在這個金額裡，之後的新紀錄才會加減。'}</p>
          <div className="row between"><button type="button" className="mini warn" onClick={() => { setDel(edit); setEdit(null); }}>刪除帳戶</button><button className="pri">儲存</button></div>
        </form>}
      </Modal>

      <Modal title="刪除帳戶" open={!!del} onClose={() => setDel(null)}>
        <p>確定刪除「{del?.name}」？已記的紀錄都會保留，只是付款方式改為「未指定」。</p>
        <div className="row end"><button onClick={() => setDel(null)}>取消</button><button className="pri danger" onClick={async () => { if (await run(() => D.deleteAccount(del!.id), '已刪除帳戶')) setDel(null); }}>刪除</button></div>
      </Modal>

      <Modal title={(view?.name || '') + ' 的明細'} open={!!view} onClose={() => setView(null)} wide>
        {view && (() => {
          const rows = accountLedger(view, D.txs); const inc = rows.filter(r => r.counted && r.delta > 0).reduce((a, r) => a + r.delta, 0); const out = rows.filter(r => r.counted && r.delta < 0).reduce((a, r) => a - r.delta, 0);
          const card = view.type === 'card'; const b = balance(view, D.txs);
          return (<div className="stack">
            {hide && <button type="button" className="link" onClick={toggleHide}>顯示金額</button>}
            <div className="ledger-sum">
              <div><span>{isStart(view) ? '開始金額' : `${view.base_date} 對帳`}</span><b>{M(card ? -view.base : view.base, num)}</b></div>
              <div><span>{card ? '還款／退款' : '收入＋轉入'}</span><b className="inc">{hide ? '＊＊＊＊' : '+' + num(inc)}</b></div>
              <div><span>{card ? '刷卡' : '支出＋轉出'}</span><b>{hide ? '＊＊＊＊' : '−' + num(out)}</b></div>
              <div><span>{card ? '目前應繳' : '目前餘額'}</span><b>{M(card ? -b : b)}</b></div>
            </div>
            {rows.length ? <ul className="txs">{rows.map(r => (
              <li key={r.t.id} className={'tx' + (r.counted ? '' : ' x')}>
                <span className="tx-main" style={{ cursor: 'default' }}><span className="tx-name">{r.t.name || '(未命名)'}{!r.counted && <em className="tag warn">不計入</em>}</span><span className="tx-sub">{r.t.date} · {r.t.kind === 'inc' ? '收入' : r.t.kind === 'xfer' ? '轉帳' : '支出'}</span></span>
                <span className={'amt' + (r.delta > 0 ? ' inc' : '')}>{r.delta > 0 ? '+' : '−'}{num(Math.abs(r.delta))}</span>
              </li>))}</ul> : <p className="empty">這個帳戶還沒有任何紀錄。</p>}
            {rows.some(r => !r.counted) && <p className="note">有些紀錄沒算進餘額。要全部算進去，按「修改」→「開始記帳時的金額」，填開始記帳那天一開始的錢。</p>}
          </div>);
        })()}
      </Modal>
    </div>
  );
}
