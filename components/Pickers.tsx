'use client';
import { useState } from 'react';
import { ACC_TYPE, START_DATE, START_TS, num, planMonth, fixedTotal } from '@/lib/logic';
import { useData } from '@/lib/store';
import { Modal, useAsync } from './ui';

const NEW = '__new__';
const GROUPS: ['cash' | 'card' | 'bank', string, string][] = [
  ['cash', '現金／電子支付', '拿到現金／電子支付'],
  ['card', '信用卡', '信用卡退款'],
  ['bank', '銀行帳戶（轉帳／金融卡）', '匯入銀行帳戶'],
];

/** 付款方式（支出）／收到的地方（收入）選單，最後一項可直接新增 */
export function AccountSelect({ value, onChange, kind = 'exp', label, extra }: { value: string; onChange: (v: string) => void; kind?: 'exp' | 'inc' | 'any'; label?: string; extra?: [string, string] }) {
  const D = useData(); const run = useAsync();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(''); const [pick, setPick] = useState(0);
  const OPTS = [['card', '信用卡'], ['bank', '銀行帳戶／轉帳'], ['cash', '電子支付（LINE Pay、街口…）'], ['cash', '現金']] as const;
  const type = OPTS[pick][0];
  const lab = label ?? (kind === 'inc' ? '收到在哪裡' : '付款方式');
  return (
    <>
      <label>{lab}
        <select value={value} onChange={e => { if (e.target.value === NEW) { setPick(kind === 'inc' ? 1 : 0); setName(''); setOpen(true); return; } onChange(e.target.value); }}>
          <option value="">未指定</option>
          {extra && <option value={extra[0]}>{extra[1]}</option>}
          {GROUPS.map(([t, g, gi]) => { const list = D.accounts.filter(a => a.type === t); return list.length ? <optgroup key={t} label={kind === 'inc' ? gi : g}>{list.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup> : null; })}
          <option value={NEW}>＋ 新增{kind === 'inc' ? '帳戶' : '付款方式'}…</option>
        </select>
      </label>
      <Modal title={kind === 'inc' ? '新增帳戶' : '新增付款方式'} open={open} onClose={() => setOpen(false)}>
        <form className="stack" onSubmit={async e => {
          e.preventDefault(); e.stopPropagation(); if (!name.trim()) return;
          let made: string | null = null;
          if (await run(async () => { const a = await D.addAccount({ name: name.trim(), type, base: 0, base_date: START_DATE, base_ts: START_TS }); made = a.id; }, '已新增')) {
            if (made) onChange(made); setName(''); setPick(0); setOpen(false);
          }
        }}>
          <div className="chips">
            {OPTS.map(([, l], i) => <button type="button" key={i} className="chip" aria-pressed={pick === i} onClick={() => { setPick(i); if (i === 3) setName('現金'); else if (name === '現金') setName(''); }}>{l}</button>)}
          </div>
          <label>名稱<input value={name} onChange={e => setName(e.target.value)} placeholder={type === 'card' ? '例如 國泰 CUBE 卡' : type === 'bank' ? '例如 中信 薪轉戶' : '例如 LINE Pay'} autoFocus /></label>
          <p className="note">類型：{ACC_TYPE[type]}。金額之後可以到「帳戶」頁按「修改」設定。</p>
          <button className="pri block">新增</button>
        </form>
      </Modal>
    </>
  );
}

/** 編輯某一天的預算：輸入金額＝手動指定，恢復自動＝依剩餘預算平均 */
export function DayBudgetModal({ date, onClose }: { date: string | null; onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const [v, setV] = useState('');
  const [cur, setCur] = useState<string | null>(null);
  if (date !== cur) { setCur(date); setV(date && D.overrides[date] != null ? String(D.overrides[date]) : ''); }
  if (!date) return null;
  const ym = date.slice(0, 7);
  const withoutOv = { ...D.overrides }; delete withoutOv[date];
  const auto = planMonth(ym, D.monthBudget(ym), D.txs, withoutOv, { today: D.today, fixed: fixedTotal(ym, D.txs, D.recurring, D.today, D.monthBudgets) }).find(p => p.date === date)?.budget ?? 0;
  const manual = D.overrides[date] != null;
  const [, m, d] = date.split('-');
  return (
    <Modal title={`${Number(m)} 月 ${Number(d)} 日的預算`} open onClose={onClose}>
      <form className="stack" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const n = Number(v); if (v === '' || !(n >= 0)) return; if (await run(() => D.setOverride(date, Math.round(n)), '已設定這天的預算')) onClose(); }}>
        <p className="note" style={{ marginTop: 0 }}>自動計算是 <b>{num(auto)}</b> 元{manual ? `，目前手動設為 ${num(D.overrides[date])} 元` : ''}。手動設定後，其他天會自動平均調整。</p>
        <label>這天的預算<input type="number" inputMode="numeric" min="0" value={v} placeholder={String(auto)} onChange={e => setV(e.target.value)} autoFocus /></label>
        <div className="row end">
          {manual && <button type="button" onClick={async () => { if (await run(() => D.setOverride(date, null), '已恢復自動計算')) onClose(); }}>恢復自動</button>}
          <button className="pri">儲存</button>
        </div>
      </form>
    </Modal>
  );
}
