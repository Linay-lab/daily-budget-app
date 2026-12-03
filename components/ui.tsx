'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { shiftMonth } from '@/lib/logic';

export function Modal({ title, open, onClose, children, wide }: { title: string; open: boolean; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open || typeof document === 'undefined') return null;
  // 用 portal 掛到 body，避免對話框裡的表單變成巢狀表單
  return createPortal(
    <div className="modal" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-hd"><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="關閉">✕</button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

type Toast = { msg: string; undo?: () => void };
const TC = createContext<(msg: string, undo?: () => void) => void>(() => {});
export const useToast = () => useContext(TC);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = useCallback((msg: string, undo?: () => void) => {
    setT({ msg, undo }); clearTimeout(timer.current); timer.current = setTimeout(() => setT(null), Math.min(12000, 4000 + msg.length * 80));
  }, []);
  return (
    <TC.Provider value={show}>
      {children}
      {t && <div className="toast" role="status"><span>{t.msg}</span>{t.undo && <button onClick={() => { t.undo!(); setT(null); }}>復原</button>}</div>}
    </TC.Provider>
  );
}

export function MonthNav({ ym, setYm }: { ym: string; setYm: (v: string) => void }) {
  const [y, m] = ym.split('-');
  return (
    <div className="mnav">
      <button className="icon" onClick={() => setYm(shiftMonth(ym, -1))} aria-label="上個月">‹</button>
      <b>{y} 年 {Number(m)} 月</b>
      <button className="icon" onClick={() => setYm(shiftMonth(ym, 1))} aria-label="下個月">›</button>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export function useAsync() {
  const toast = useToast();
  return useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast(ok); return true; } catch (e: any) { toast('失敗：' + (e?.message || e)); return false; }
  }, [toast]);
}
