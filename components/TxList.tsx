'use client';
import { useState } from 'react';
import { Tx, colorFor, num } from '@/lib/logic';
import { AccountSelect } from './Pickers';
import { useData } from '@/lib/store';
import { Modal, useAsync, useToast } from './ui';

const SRC: Record<string, string> = { carrier: '載具', scan: '掃描', auto: '自動', recurring: '固定' };

export function TxRow({ t, onEdit }: { t: Tx; onEdit: (t: Tx) => void }) {
  const { accounts, updateTx, deleteTxs, restoreTxs } = useData();
  const run = useAsync(); const toast = useToast();
  const acc = (id?: string | null) => accounts.find(a => a.id === id)?.name || '未指定';
  const sub = t.kind === 'xfer' ? (t.category === '投資' || t.category === '外幣' ? `${t.account_id ? acc(t.account_id) : t.category === '外幣' ? '外幣帳戶' : '股票'} → ${t.to_account_id ? acc(t.to_account_id) : t.category === '外幣' ? '外幣帳戶' : '股票'}` : `${acc(t.account_id)} → ${acc(t.to_account_id)}`) : `${t.category || '其他'} · ${acc(t.account_id)}`;
  return (
    <li className={'tx' + (t.excluded ? ' x' : '')}>
      <span className="dot" style={{ background: t.kind === 'exp' ? colorFor(t.category) : t.kind === 'inc' ? '#8fa392' : '#8e8e93' }} />
      <button className="tx-main" onClick={() => onEdit(t)}>
        <span className="tx-name">{t.name || '(未命名)'}{SRC[t.source] && <em className="tag">{SRC[t.source]}</em>}{t.project && <em className="tag proj">{t.project}</em>}{t.excluded && <em className="tag warn">已排除</em>}</span>
        <span className="tx-sub">{sub}{t.items ? ' · ' + t.items.slice(0, 30) : ''}</span>{t.note && <span className="tx-note">備註：{t.note}</span>}
      </button>
      <span className={'amt' + (t.kind === 'inc' ? ' inc' : '')}>{t.kind === 'inc' ? '+' : t.kind === 'xfer' ? '⇄' : ''}{num(t.amount)}</span>
      <span className="tx-act">
        {t.kind === 'exp' && <button className="mini" onClick={() => run(() => updateTx(t.id, { excluded: !t.excluded }), t.excluded ? '已恢復計入預算' : '已排除，不算入預算')}>{t.excluded ? '恢復' : '排除'}</button>}
        <button className="mini warn" aria-label="刪除" onClick={() => run(async () => { const g = await deleteTxs([t.id]); toast(`已刪除「${t.name}」`, () => run(() => restoreTxs(g))); })}>刪</button>
      </span>
    </li>
  );
}

export function EditTx({ t, onClose }: { t: Tx | null; onClose: () => void }) {
  const { accounts, updateTx, cats } = useData(); const run = useAsync();
  const [f, setF] = useState<Tx | null>(t); const [amtTxt, setAmtTxt] = useState(t ? String(t.amount) : '');
  if (t && f?.id !== t.id) { setF(t); setAmtTxt(String(t.amount)); }
  if (!t || !f) return null;
  const set = (p: Partial<Tx>) => setF({ ...f, ...p });
  return (
    <Modal title="編輯紀錄" open onClose={onClose}>
      <form className="grid2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const amount = Number(amtTxt); if (!(amount > 0)) return; if (await run(() => updateTx(t.id, { amount, name: f.name, note: (f.note || '').trim() || null, date: f.date, category: f.category, account_id: f.account_id || null, to_account_id: f.to_account_id || null, ...(t.kind === 'exp' ? { project: (f.project || '').trim() || null } : {}) }), '已更新')) onClose(); }}>
        <label>金額<input type="number" inputMode="numeric" value={amtTxt} onChange={e => setAmtTxt(e.target.value)} /></label>
        <label>日期<input type="date" value={f.date} onChange={e => set({ date: e.target.value })} /></label>
        <label className="full">項目<input value={f.name} onChange={e => set({ name: e.target.value })} /></label>
        <label className="full">備註<input value={f.note || ''} maxLength={200} placeholder="可省略" onChange={e => set({ note: e.target.value })} /></label>
        {t.kind !== 'xfer' && <label>分類<select value={f.category || '其他'} onChange={e => set({ category: e.target.value })}>{[...new Set([...cats, f.category || '其他'])].map(c => <option key={c}>{c}</option>)}</select></label>}
        {t.kind === 'xfer'
          ? <AccountSelect value={f.account_id || ''} onChange={v => set({ account_id: v })} kind="any" label="錢從哪裡出去" />
          : <AccountSelect value={f.account_id || ''} onChange={v => set({ account_id: v })} kind={t.kind === 'inc' ? 'inc' : 'exp'} />}
        {t.kind === 'xfer' && <AccountSelect value={f.to_account_id || ''} onChange={v => set({ to_account_id: v })} kind="any" label="錢進到哪裡（領現金選「現金」）" />}
        {t.kind === 'exp' && <label className="full">專案（可省略，專案花費不扣每日預算）<input value={f.project || ''} placeholder="例如 日本旅遊" onChange={e => set({ project: e.target.value })} /></label>}
        {t.items && <p className="note full">品項：{t.items}</p>}
        <div className="full row end"><button type="button" onClick={onClose}>取消</button><button className="pri">儲存</button></div>
      </form>
    </Modal>
  );
}
