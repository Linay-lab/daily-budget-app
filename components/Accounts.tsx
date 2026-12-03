'use client';
import { useState } from 'react';
import { Account, accountLedger, balance, nt, num } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, useAsync } from './ui';

const TYPE: Record<string, string> = { bank: '銀行', card: '信用卡', cash: '現金／電子支付' };

export default function Accounts() {
  const D = useData(); const run = useAsync();
  const [rec, setRec] = useState<Account | null>(null); const [recV, setRecV] = useState(''); const [recD, setRecD] = useState(D.today);
  const [del, setDel] = useState<Account | null>(null); const [view, setView] = useState<Account | null>(null);
  const [name, setName] = useState(''); const [type, setType] = useState<'bank' | 'card' | 'cash'>('bank'); const [bal, setBal] = useState('0'); const [bd, setBd] = useState(D.today);
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [amt, setAmt] = useState(''); const [xd, setXd] = useState(D.today);
  const pick = (t: string) => D.accounts.find(a => a.type === t)?.id || '';
  const bank = D.accounts.filter(a => a.type !== 'card').reduce((s, a) => s + balance(a, D.txs), 0);
  const owed = D.accounts.filter(a => a.type === 'card').reduce((s, a) => s - balance(a, D.txs), 0);

  return (
    <div className="stack-l">
      <section className="card">
        <h2 className="finding">手上可用 {nt(bank)}{owed > 0 && <>，信用卡待繳 {nt(owed)}</>}</h2>
        <div className="accs">
          {D.accounts.map(a => {
            const b = balance(a, D.txs); const card = a.type === 'card'; const v = card ? -b : b;
            return (
              <div key={a.id} className="acc">
                <div className="row between"><b>{a.name}</b><em className="tag">{TYPE[a.type]}</em></div>
                <span className="muted small">{card ? '目前應繳' : '目前餘額'}</span>
                <span className={'acc-v' + ((card && v > 0) || (!card && b < 0) ? ' neg' : '')}>{nt(v)}</span>
                <span className="muted small">從 {a.base_date} 開始計算</span>
                <div className="row"><button className="mini" onClick={() => setView(a)}>明細</button><button className="mini" onClick={() => { setRec(a); setRecV(String(Math.round(v))); setRecD(D.today); }}>對帳</button><button className="mini warn" onClick={() => setDel(a)}>刪除</button></div>
              </div>
            );
          })}
        </div>
        <p className="note">餘額 = 起算金額 ＋ 收入 − 支出 ± 轉帳。按「明細」可以看每一筆怎麼算；和網銀對不上時按「對帳」輸入網銀顯示的金額。</p>
      </section>

      <section className="card">
        <h2>新增帳戶</h2>
        <p className="note" style={{ marginTop: 0 }}>把你的銀行帳戶、信用卡、悠遊卡／電子支付都加進來。記帳時選「付款方式」，各帳戶的餘額就會自動扣。</p>
        <form className="grid2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const v = Number(bal) || 0; if (!name.trim()) return; if (await run(() => D.addAccount({ name: name.trim(), type, base: type === 'card' ? -v : v, base_date: bd, base_ts: bd === D.today ? new Date().toISOString() : bd + 'T00:00:00+08:00' }), '已新增帳戶')) { setName(''); setBal('0'); } }}>
          <label className="full">名稱<input value={name} onChange={e => setName(e.target.value)} placeholder="國泰世華 薪轉戶" /></label>
          <label>類型<select value={type} onChange={e => setType(e.target.value as any)}><option value="bank">銀行帳戶</option><option value="card">信用卡</option><option value="cash">現金／電子支付</option></select></label>
          <label>{type === 'card' ? '應繳金額' : '餘額'}<input type="number" value={bal} onChange={e => setBal(e.target.value)} /></label>
          <label className="full">這是哪一天的金額<input type="date" value={bd} max={D.today} onChange={e => setBd(e.target.value)} /></label>
          <p className="note full" style={{ marginTop: 0 }}>今天的金額就維持今天。想補記前幾天的帳，就選最早那天、填那天一開始的金額。</p>
          <button className="pri full">新增</button>
        </form>
      </section>

      <section className="card">
        <h2>錢在帳戶之間移動</h2>
        <p className="note" style={{ marginTop: 0 }}>從銀行領現金、繳信用卡費、帳戶互轉時記在這裡。這不是花費，<b>不會算進每日預算</b>，只會更新兩邊的餘額。</p>
        {D.accounts.length < 2 ? <p className="empty">先在上面新增第二個帳戶（例如銀行或信用卡），才能記錄帳戶之間的移動。</p> : <>
        <div className="row" style={{ marginTop: 10 }}><button className="mini" type="button" onClick={() => { setFrom(pick('bank')); setTo(pick('cash')); }}>ATM 領錢</button><button className="mini" type="button" onClick={() => { setFrom(pick('bank')); setTo(pick('card')); }}>繳信用卡費</button></div>
        <form className="grid2" onSubmit={async e => {
          e.preventDefault(); const a = Number(amt); if (!(a > 0) || !from || !to || from === to) return;
          const ta = D.accounts.find(x => x.id === to), fa = D.accounts.find(x => x.id === from);
          const nm = ta?.type === 'card' ? '繳信用卡費' : ta?.type === 'cash' && fa?.type === 'bank' ? 'ATM 提款' : '轉帳';
          const early = [fa, ta].filter(x => x && xd < x.base_date).map(x => x!.name);
          if (await run(() => D.addTx({ date: xd, amount: a, name: nm, kind: 'xfer', source: 'manual', account_id: from, to_account_id: to }), early.length ? `已記錄，但「${early.join('、')}」是從較晚的日期開始計算，這筆不會改變它的餘額。請按該帳戶的「對帳」把開始日期改早。` : '已記錄' + nm)) setAmt('');
        }}>
          <label>錢從哪裡出去<select value={from} onChange={e => { setFrom(e.target.value); if (e.target.value === to) setTo(''); }}><option value="">選擇帳戶</option>{D.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label>錢進到哪裡<select value={to} onChange={e => setTo(e.target.value)}><option value="">選擇帳戶</option>{D.accounts.filter(a => a.id !== from).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label>金額<input type="number" inputMode="numeric" value={amt} onChange={e => setAmt(e.target.value)} /></label>
          <label>日期<input type="date" value={xd} onChange={e => setXd(e.target.value)} /></label>
          <button className="pri full">記錄</button>
        </form></>}
      </section>

      <Modal title={'對帳：' + (rec?.name || '')} open={!!rec} onClose={() => setRec(null)}>
        <form className="grid2" onSubmit={async e => {
          e.preventDefault(); const v = Number(recV); const a = rec!;
          if (await run(() => D.updateAccount(a.id, { base: a.type === 'card' ? -v : v, base_date: recD, base_ts: recD === D.today ? new Date().toISOString() : recD + 'T00:00:00+08:00' }), '已更新餘額')) setRec(null);
        }}>
          <label>{rec?.type === 'card' ? '應繳金額' : '餘額'}<input type="number" value={recV} onChange={e => setRecV(e.target.value)} /></label>
          <label>從哪一天開始算<input type="date" value={recD} max={D.today} onChange={e => setRecD(e.target.value)} /></label>
          <p className="note full">選今天：填網銀現在顯示的金額。要補記前幾天的帳：選最早那天，填<b>那天一開始</b>的餘額，之後每筆紀錄都會自動加減。</p>
          <button className="pri full">儲存</button>
        </form>
      </Modal>
      <Modal title="刪除帳戶" open={!!del} onClose={() => setDel(null)}>
        <p>確定刪除「{del?.name}」？相關紀錄會保留，但付款方式改為「未指定」。</p>
        <div className="row end"><button onClick={() => setDel(null)}>取消</button><button className="pri danger" onClick={async () => { if (await run(() => D.deleteAccount(del!.id), '已刪除帳戶')) setDel(null); }}>刪除</button></div>
      </Modal>
      <Modal title={(view?.name || '') + ' 的明細'} open={!!view} onClose={() => setView(null)} wide>
        {view && (() => {
          const rows = accountLedger(view, D.txs); const inc = rows.filter(r => r.counted && r.delta > 0).reduce((a, r) => a + r.delta, 0); const out = rows.filter(r => r.counted && r.delta < 0).reduce((a, r) => a - r.delta, 0);
          const card = view.type === 'card'; const b = balance(view, D.txs);
          return (<div className="stack">
            <div className="ledger-sum">
              <div><span>{view.base_date} 起算</span><b>{num(card ? -view.base : view.base)}</b></div>
              <div><span>{card ? '還款／退款' : '收入＋轉入'}</span><b className="inc">+{num(inc)}</b></div>
              <div><span>{card ? '刷卡' : '支出＋轉出'}</span><b>−{num(out)}</b></div>
              <div><span>{card ? '目前應繳' : '目前餘額'}</span><b>{nt(card ? -b : b)}</b></div>
            </div>
            {rows.length ? <ul className="txs">{rows.map(r => (
              <li key={r.t.id} className={'tx' + (r.counted ? '' : ' x')}>
                <span className="tx-main" style={{ cursor: 'default' }}><span className="tx-name">{r.t.name || '(未命名)'}{!r.counted && <em className="tag warn">不計入：{r.reason}</em>}</span><span className="tx-sub">{r.t.date} · {r.t.kind === 'inc' ? '收入' : r.t.kind === 'xfer' ? '轉帳' : '支出'}</span></span>
                <span className={'amt' + (r.delta > 0 ? ' inc' : '')}>{r.delta > 0 ? '+' : '−'}{num(Math.abs(r.delta))}</span>
              </li>))}</ul> : <p className="empty">這個帳戶還沒有任何紀錄。記帳時在「付款方式／收到在哪裡」選它，就會出現在這裡。</p>}
            {rows.some(r => !r.counted) && <p className="note">「早於起算日」的紀錄沒有算進餘額。要算進去，按「對帳」把開始日期改到更早，並填那天一開始的金額。</p>}
          </div>);
        })()}
      </Modal>
    </div>
  );
}
