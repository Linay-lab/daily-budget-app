'use client';
import { useEffect, useState } from 'react';
import { sb, isDemo } from '@/lib/supabase';
import { useAsync, useToast } from './ui';

const VAPID = 'BMSe8SxSNa-7OH99C6i-hh0Z0dbhOaw2O5-NJTO0lADfR7877RWCvFO40CWqFIMAR6Kzq5Q6BoYbffmIF62xzeI';
const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
const twNow = () => { const d = new Date(Date.now() + 8 * 3600e3); return { day: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16) }; };

/** 設定：每天固定時間推播提醒記帳（手機要先把 App 加到主畫面） */
export function RemindSetting() {
  const run = useAsync(); const toast = useToast();
  const [state, setState] = useState<'loading' | 'unsupported' | 'ios-browser' | 'denied' | 'off' | 'on'>('loading');
  const [sub, setSub] = useState<PushSubscription | null>(null);
  const [time, setTime] = useState('21:00'); const [onlyEmpty, setOnlyEmpty] = useState(true);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setState(ios && !standalone ? 'ios-browser' : 'unsupported'); return; }
      if (Notification.permission === 'denied') { setState('denied'); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const s = reg ? await reg.pushManager.getSubscription() : null;
      if (s && !isDemo()) {
        const { data } = await sb().from('push_subs').select('remind_at, only_if_empty').eq('endpoint', s.endpoint).maybeSingle();
        if (data) { setTime(data.remind_at); setOnlyEmpty(data.only_if_empty); setSub(s); setState('on'); return; }
      }
      setState('off');
    })().catch(() => setState('unsupported'));
  }, []);

  async function save(s: PushSubscription, t = time, oe = onlyEmpty) {
    const j = s.toJSON(); const now = twNow();
    const { error } = await sb().from('push_subs').upsert({ endpoint: s.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, remind_at: t, only_if_empty: oe, last_sent: t <= now.hm ? now.day : null }, { onConflict: 'endpoint' });
    if (error) throw error;
  }
  async function enable() {
    if (isDemo()) { toast('試玩模式不能開提醒'); return; }
    await run(async () => {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setState(perm === 'denied' ? 'denied' : 'off'); throw new Error('沒有允許通知'); }
      const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const s = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) }));
      await save(s); setSub(s); setState('on');
    }, '已開啟記帳提醒');
  }
  async function disable() {
    await run(async () => { if (sub) { await sb().from('push_subs').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); } setSub(null); setState('off'); }, '已關閉提醒');
  }
  const update = (t: string, oe: boolean) => { setTime(t); setOnlyEmpty(oe); if (sub) run(() => save(sub, t, oe), '已更新提醒'); };
  const test = async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg?.showNotification('記帳提醒測試 🐷', { body: '看到這則就代表通知正常！', icon: '/icons/icon-192.png', tag: 'budget-test' }); };

  if (state === 'loading') return <p className="muted small">檢查中…</p>;
  if (state === 'ios-browser') return <p className="note">iPhone 要先把 App 加到主畫面（Safari 分享 → 加入主畫面），再從主畫面打開，才能收到提醒。</p>;
  if (state === 'unsupported') return <p className="note">這個瀏覽器不支援通知。iPhone 請用 iOS 16.4 以上，並從主畫面打開 App。</p>;
  if (state === 'denied') return <p className="note">通知被關掉了。請到手機「設定 → 通知 → 每日預算」打開允許通知，再回來這裡。</p>;
  return (
    <div className="stack">
      {state === 'off'
        ? <><p className="note" style={{ marginTop: 0 }}>每天固定時間跳通知提醒你記帳。</p>
            <label>提醒時間<input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={onlyEmpty} onChange={e => setOnlyEmpty(e.target.checked)} />今天已經記過帳就不提醒</label>
            <button type="button" className="pri" onClick={enable}>開啟提醒</button></>
        : <><p className="note" style={{ marginTop: 0 }}>✓ 已開啟，每天 {time} 提醒{onlyEmpty ? '（當天記過帳就不吵你）' : ''}。</p>
            <label>提醒時間<input type="time" value={time} onChange={e => update(e.target.value || '21:00', onlyEmpty)} /></label>
            <label className="check"><input type="checkbox" checked={onlyEmpty} onChange={e => update(time, e.target.checked)} />今天已經記過帳就不提醒</label>
            <div className="row" style={{ gap: 8 }}><button type="button" onClick={test}>測試通知</button><button type="button" className="warn" onClick={disable}>關閉提醒</button></div>
            <p className="note">只對這支手機有效；換手機要再開一次。時間可能晚幾分鐘。</p></>}
    </div>
  );
}
