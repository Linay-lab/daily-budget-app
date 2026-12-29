'use client';
import { useEffect, useRef, useState } from 'react';
import { Account, START_DATE, START_TS, accountLedger, balance, cardBill, nt, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Stocks } from './Stocks';
import { Assets } from './Assets';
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
  const [sorting, setSorting] = useState(false);
  const [fix, setFix] = useState<Account | null>(null); const [fixVal, setFixVal] = useState(''); const [fixMode, setFixMode] = useState<'spent' | 'adjust'>('spent');
  const [adding, setAdding] = useState(false); const [stockValue, setStockValue] = useState(0);
  const [eStmt, setEStmt] = useState(''); const [eDue, setEDue] = useState(''); const [eReb, setEReb] = useState(''); const [eAuto, setEAuto] = useState(''); const [payReb, setPayReb] = useState('');
  const [pay, setPay] = useState<Account | null>(null); const [payFrom, setPayFrom] = useState(''); const [payAmt, setPayAmt] = useState(''); const [payDate, setPayDate] = useState('');
  const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  const openPay = (a: Account, amt: number) => { setPay(a); setPayAmt(amt > 0 ? String(amt) : ''); const cb0 = cardBill(a, D.txs, D.monthBudgets, D.today); setPayReb(cb0 && cb0.rebate && !cb0.rebateDone && cb0.left > 0 ? String(cb0.rebate) : ''); setPayDate(D.today); let f = ''; try { f = localStorage.getItem('budget-cardpay-from') || ''; } catch { /* */ } setPayFrom(D.accounts.some(x => x.id === f) ? f : D.accounts.find(x => x.type === 'bank')?.id || ''); };
  const [name, setName] = useState(''); const [type, setType] = useState<'bank' | 'card' | 'cash'>('bank'); const [bal, setBal] = useState('');
  const bank = D.accounts.filter(a => a.type !== 'card').reduce((s, a) => s + balance(a, D.txs), 0);
  const owed = D.accounts.filter(a => a.type === 'card').reduce((s, a) => s - balance(a, D.txs), 0);
  const openEdit = (a: Account) => {
    setEdit(a); setEName(a.name); setEMode('start'); setEStmt(String(D.monthBudgets[`cfg:cstmt:${a.id}`] || '')); setEDue(String(D.monthBudgets[`cfg:cdue:${a.id}`] || '')); setEAuto(Object.keys(D.monthBudgets).find(k => k.startsWith(`cfg:cauto:${a.id}:`))?.split(':')[3] || ''); setEReb(D.monthBudgets[`cfg:creb:${a.id}`] ? String(D.monthBudgets[`cfg:creb:${a.id}`] / 100) : ''); const card = a.type === 'card';
    // 舊的「對帳」模式帳戶：換算成等值的起點金額，儲存後目前餘額不變
    const start = isStart(a) ? a.base : balance(a, D.txs) - accountLedger(a, D.txs).reduce((s, r) => s + r.delta, 0);
    setEVal(String(Math.round(card ? -start : start)));
  };

  return (
    <div className="stack-l">
      <section className="card">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <h2 className="finding">手上可用 {M(bank)}{owed > 0 && <>，信用卡待繳 {M(owed)}</>}</h2>
          <button type="button" className="icon eye-btn" aria-label={hide ? '顯示金額' : '隱藏金額'} aria-pressed={!hide} onClick={toggleHide}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />{hide && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</svg>
          </button>
        </div>
        {sorting ? <SortList /> : <div className="accs">
          {D.accounts.map((a, i) => {
            const b = balance(a, D.txs); const card = a.type === 'card'; const v = card ? -b : b;
            return (
              <div key={a.id} className="acc">
                <div className="row between"><b>{a.name}</b><em className="tag">{TYPE[a.type]}</em></div>
                <span className="muted small">{card ? '目前應繳' : '目前餘額'}</span>
                <span className={'acc-v' + (!hide && ((card && v > 0) || (!card && b < 0)) ? ' neg' : '')}>{M(v)}</span>
                {card && (() => { const cb = cardBill(a, D.txs, D.monthBudgets, D.today); if (!cb) return <span className="muted small">到「修改」設定結帳日、繳款日</span>;
                  return <span className={'bill small' + (cb.left > 0 && cb.dueIn <= 3 ? ' urgent' : '')}>{cb.left > 0
                    ? <>本期 {M(cb.left)}{cb.rebate > 0 && !cb.rebateDone ? `（已扣回饋 ${cb.rebate}）` : ''}・{(() => { const k = Object.keys(D.monthBudgets).find(x => x.startsWith(`cfg:cauto:${a.id}:`)); const bk = k && D.accounts.find(x => x.id === k.split(':')[3]); return bk ? `${md(cb.due)} 從${bk.name}自動扣` : null; })() ?? <>{cb.dueIn < 0 ? `已過期 ${-cb.dueIn} 天` : cb.dueIn === 0 ? '今天截止' : `${md(cb.due)} 前繳（剩 ${cb.dueIn} 天）`}</>}</>
                    : <>本期已繳清 ✓・下次結帳 {md(cb.nextCut)}</>}</span>; })()}
                {sorting
                  ? <div className="row"><button className="mini" aria-label="往前" disabled={i === 0} onClick={() => run(() => D.moveAccount(a.id, -1))}>↑ 往前</button><button className="mini" aria-label="往後" disabled={i === D.accounts.length - 1} onClick={() => run(() => D.moveAccount(a.id, 1))}>↓ 往後</button></div>
                  : <div className="row"><button className="mini" onClick={() => setView(a)}>明細</button><button className="mini" onClick={() => { setFix(a); setFixVal(''); setFixMode(a.type === 'cash' ? 'spent' : 'adjust'); }}>校正餘額</button><button className="mini" onClick={() => openEdit(a)}>修改</button>{a.type === 'card' && <button className="mini pri" onClick={() => openPay(a, cardBill(a, D.txs, D.monthBudgets, D.today)?.left ?? Math.max(0, Math.round(-balance(a, D.txs))))}>繳卡費</button>}</div>}
              </div>
            );
          })}
        </div>}
        <div className="row between wrap" style={{ marginTop: 10 }}>
          <p className="note" style={{ margin: 0 }}>{sorting ? '按住右邊的 ≡ 上下拖曳調整順序，記帳選單也會照這個順序。' : '轉帳、領現金、繳卡費請到首頁「記一筆」選「轉帳」。'}</p>
          {D.accounts.length > 1 && <button type="button" className={sorting ? 'mini pri' : 'mini'} onClick={() => setSorting(!sorting)}>{sorting ? '完成排序' : '排序'}</button>}
        </div>
      </section>

      <Stocks hide={hide} onValue={setStockValue} />

      <Assets hide={hide} stockValue={stockValue} />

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

      <Modal title={'繳卡費：' + (pay?.name || '')} open={!!pay} onClose={() => setPay(null)}>
        {pay && <form className="stack" onSubmit={async e => {
          e.preventDefault(); e.stopPropagation(); const n = Math.round(Number(payAmt) || 0); const rb = Math.round(Number(payReb) || 0);
          if (!payFrom || n <= 0) return;
          if (await run(async () => {
            // 回饋折抵：只讓信用卡應繳變少，標成「不計入」，不算收入（錢沒有真的增加）；實繳金額記成轉帳
            if (rb > 0) await D.addTx({ date: payDate || D.today, amount: rb, name: `${pay.name}回饋`, category: '收入', account_id: pay.id, kind: 'inc', source: 'manual', excluded: true, note: '帳單回饋折抵，不算收入' });
            await D.addTx({ date: payDate || D.today, amount: n, name: `繳${pay.name}`, category: null, account_id: payFrom, to_account_id: pay.id, kind: 'xfer', source: 'manual' });
          }, rb > 0 ? `已記錄繳卡費 ${n}＋回饋折抵 ${rb}` : '已記錄繳卡費')) {
            try { localStorage.setItem('budget-cardpay-from', payFrom); } catch { /* */ } setPay(null);
          }
        }}>
          {(() => { const cb = cardBill(pay, D.txs, D.monthBudgets, D.today); return cb ? <p className="note" style={{ marginTop: 0 }}>本期帳單 {nt(cb.bill)}（{md(cb.cut)} 結帳）{cb.rebate > 0 && !cb.rebateDone ? `，回饋折抵 ${nt(cb.rebate)}` : ''}{cb.paid > 0 ? `，已繳 ${nt(cb.paid)}` : ''}，還要繳 <b>{nt(cb.left)}</b>，{md(cb.due)} 截止。</p> : <p className="note" style={{ marginTop: 0 }}>目前應繳 {nt(Math.max(0, -balance(pay, D.txs)))}。</p>; })()}
          <label>從哪個帳戶付<select value={payFrom} onChange={e => setPayFrom(e.target.value)}>{D.accounts.filter(a => a.type !== 'card').map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <div className="grid2">
            <label>金額<input type="number" inputMode="numeric" min="1" value={payAmt} onChange={e => setPayAmt(e.target.value)} /></label>
            {(D.monthBudgets[`cfg:creb:${pay.id}`] || payReb) ? <label className="full">回饋折抵（帳單上的金額，可改）<input type="number" inputMode="numeric" min="0" value={payReb} onChange={e => setPayReb(e.target.value)} /></label> : null}
            <label>日期<input type="date" value={payDate} max={D.today} onChange={e => setPayDate(e.target.value)} /></label>
          </div>
          <p className="note" style={{ marginTop: 0 }}>繳卡費只是錢從銀行搬到信用卡，不算花費（花費在刷卡時就記過了）。</p>
          <div className="row end"><button type="button" onClick={() => setPay(null)}>取消</button><button className="pri">記錄繳費</button></div>
        </form>}
      </Modal>

      <Modal title={'修改：' + (edit?.name || '')} open={!!edit} onClose={() => setEdit(null)}>
        {edit && <form className="stack" onSubmit={async e => {
          e.preventDefault(); e.stopPropagation(); const a = edit; const v = Number(eVal) || 0; const card = a.type === 'card';
          const p = eMode === 'start' ? { base: card ? -v : v, base_date: START_DATE, base_ts: START_TS } : { base: card ? -v : v, base_date: D.today, base_ts: new Date().toISOString() };
          if (await run(async () => {
            await D.updateAccount(a.id, { name: eName.trim() || a.name, ...p });
            if (card) {
              for (const [k, val] of [[`cfg:cstmt:${a.id}`, eStmt], [`cfg:cdue:${a.id}`, eDue]] as const) {
                const n = Math.min(31, Math.max(0, Math.round(Number(val) || 0))) || null;
                if (n !== (D.monthBudgets[k] || null)) await D.setMonthBudget(k, n);
              }
              const rk = `cfg:creb:${a.id}`; const rn = Math.round(Math.min(20, Math.max(0, Number(eReb) || 0)) * 100) || null;
              if (rn !== (D.monthBudgets[rk] || null)) await D.setMonthBudget(rk, rn);
              const oldK = Object.keys(D.monthBudgets).find(k => k.startsWith(`cfg:cauto:${a.id}:`));
              const newK = eAuto ? `cfg:cauto:${a.id}:${eAuto}` : null;
              if (oldK !== (newK || undefined)) { if (oldK) await D.setMonthBudget(oldK, null); if (newK) await D.setMonthBudget(newK, 1); }
            }
          }, '已更新')) setEdit(null);
        }}>
          <label>名稱<input value={eName} onChange={e => setEName(e.target.value)} /></label>
          {edit.type === 'card' && <div className="grid2">
            <label>每月結帳日<input type="number" inputMode="numeric" min="1" max="31" placeholder="例如 5" value={eStmt} onChange={e => setEStmt(e.target.value)} /></label>
            <label>繳款截止日<input type="number" inputMode="numeric" min="1" max="31" placeholder="例如 20" value={eDue} onChange={e => setEDue(e.target.value)} /></label>
            <label className="full">自動扣繳帳戶（繳款日自動從這個帳戶扣）<select value={eAuto} onChange={e => setEAuto(e.target.value)}><option value="">不自動扣繳，自己按「繳卡費」</option>{D.accounts.filter(x => x.type !== 'card').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="full">現金回饋 %（直接折抵帳單，沒有就空白）<input type="number" inputMode="decimal" step="0.1" min="0" placeholder="例如 0.5" value={eReb} onChange={e => setEReb(e.target.value)} /></label>
            <p className="note full" style={{ margin: 0 }}>帳單上寫的日期。設好後會顯示本期要繳多少、哪天截止，快到期時首頁會提醒。</p>
          </div>}
          <label>{edit.type === 'card' ? '開始記帳時的應繳' : '開始記帳那天一開始的錢'}
            <input type="number" inputMode="numeric" value={eVal} onChange={e => setEVal(e.target.value)} /></label>
          <p className="note" style={{ marginTop: 0 }}>這是「起點」，所有紀錄都從這裡開始加減。<b>現在手上的錢對不上時，請用「校正餘額」</b>，不要改這裡。</p>
          <div className="row between"><button type="button" className="mini warn" onClick={() => { setDel(edit); setEdit(null); }}>刪除帳戶</button><button className="pri">儲存</button></div>
        </form>}
      </Modal>

      <Modal title={'校正：' + (fix?.name || '')} open={!!fix} onClose={() => setFix(null)}>
        {fix && (() => {
          const card = fix.type === 'card'; const cur = balance(fix, D.txs); const shown = card ? -cur : cur;
          const actual = fixVal === '' ? null : Number(fixVal); const diff = actual == null ? 0 : (card ? -actual : actual) - cur;
          return (
            <form className="stack" onSubmit={async e => {
              e.preventDefault(); e.stopPropagation(); if (actual == null || !diff) { setFix(null); return; }
              const out = diff < 0; const amt = Math.abs(diff);
              const row = out
                ? { date: D.today, amount: amt, kind: 'exp' as const, source: 'manual' as const, account_id: fix.id, name: fixMode === 'spent' ? '沒記到的花費' : '餘額校正', category: '其他', excluded: fixMode !== 'spent' }
                : { date: D.today, amount: amt, kind: 'inc' as const, source: 'manual' as const, account_id: fix.id, name: '餘額校正', category: '收入' };
              if (await run(() => D.addTx(row), `已校正，${fix.name}現在是 ${nt(actual)}`)) setFix(null);
            }}>
              <p className="note" style={{ marginTop: 0 }}>App 算出來是 <b>{nt(shown)}</b>。輸入{card ? '實際應繳' : '你現在實際有的錢'}，App 會自動補一筆差額，不會改動以前的紀錄。</p>
              <label>{card ? '實際應繳' : '實際金額'}<input type="number" inputMode="numeric" value={fixVal} placeholder={String(Math.round(shown))} onChange={e => setFixVal(e.target.value)} autoFocus /></label>
              {actual != null && diff !== 0 && (
                <>
                  <p className="note" style={{ margin: 0 }}>{diff < 0 ? `少了 ${num(-diff)} 元` : `多了 ${num(diff)} 元`}，會記一筆「{diff < 0 ? (fixMode === 'spent' ? '沒記到的花費' : '餘額校正') : '餘額校正'}」。</p>
                  {diff < 0 && <Seg value={fixMode} onChange={setFixMode} options={[['spent', '是忘了記的花費（算進預算）'], ['adjust', '只調整金額（不算預算）']]} />}
                </>
              )}
              {actual != null && diff === 0 && <p className="note" style={{ margin: 0 }}>金額一樣，不用校正。</p>}
              <button className="pri block">{actual != null && diff !== 0 ? '校正' : '關閉'}</button>
            </form>
          );
        })()}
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

/** 拖曳排序：按住 ≡ 上下拖，放開就儲存 */
function SortList() {
  const D = useData(); const run = useAsync();
  const [ids, setIds] = useState(D.accounts.map(a => a.id));
  const [dragId, setDragId] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLLIElement | null>>({});
  useEffect(() => { if (!dragId) setIds(D.accounts.map(a => a.id)); }, [D.accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  const onMove = (y: number) => {
    if (!dragId) return;
    const others = ids.filter(id => id !== dragId);
    let idx = others.length;
    for (let k = 0; k < others.length; k++) { const r = refs.current[others[k]]?.getBoundingClientRect(); if (r && y < r.top + r.height / 2) { idx = k; break; } }
    const next = [...others.slice(0, idx), dragId, ...others.slice(idx)];
    if (next.join() !== ids.join()) setIds(next);
  };
  const end = () => { if (!dragId) return; setDragId(null); if (ids.join() !== D.accounts.map(a => a.id).join()) run(() => D.setAccountOrder(ids), '已更新順序'); };
  const TYPE: Record<string, string> = { bank: '銀行', card: '信用卡', cash: '現金／電子支付' };
  return (
    <ul className="sort-list">
      {ids.map(id => { const a = D.accounts.find(x => x.id === id); if (!a) return null; return (
        <li key={id} ref={el => { refs.current[id] = el; }} className={dragId === id ? 'dragging' : ''}>
          <span className="grow"><b>{a.name}</b> <em className="tag">{TYPE[a.type]}</em></span>
          <span className="handle" aria-label={'拖曳 ' + a.name} role="button" tabIndex={0}
            onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDragId(id); }}
            onPointerMove={e => onMove(e.clientY)} onPointerUp={end} onPointerCancel={end}
            onKeyDown={e => { const i = ids.indexOf(id); const j = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1; if (j < 0 || j >= ids.length) return; e.preventDefault(); const n = [...ids]; [n[i], n[j]] = [n[j], n[i]]; setIds(n); run(() => D.setAccountOrder(n)); }}>≡</span>
        </li>
      ); })}
    </ul>
  );
}
