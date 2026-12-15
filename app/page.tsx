'use client';
import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb, isDemo } from '@/lib/supabase';
import { DataProvider, useData } from '@/lib/store';
import { ToastProvider } from '@/components/ui';
import Home from '@/components/Home';
import Records from '@/components/Records';
import Stats from '@/components/Stats';
import Accounts from '@/components/Accounts';
import Settings from '@/components/Settings';
import { LoginV2 as Login } from '@/components/Login';
import { hideSplash } from '@/lib/mascot';

const TABS = [['home', '今天', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'], ['records', '消費明細', 'M4 6h16M4 12h16M4 18h10'], ['stats', '統計', 'M5 20V10M12 20V4M19 20v-7'], ['accounts', '帳戶', 'M3 7h18v12H3zM3 11h18M7 15h3'], ['settings', '設定', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 12h2M18 12h2M12 4v2M12 18v2']] as const;
type Tab = typeof TABS[number][0];

export default function Page() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [cfgErr, setCfgErr] = useState('');
  useEffect(() => {
    let s;
    try { s = sb(); } catch (e: any) { setCfgErr(e.message); setSession(null); return; }
    s.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = s.auth.onAuthStateChange((_e, ss) => setSession(ss));
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (cfgErr || session === null) hideSplash(); }, [cfgErr, session]);
  if (cfgErr) return <main className="center-page"><div className="card"><h1>尚未設定</h1><p>{cfgErr}</p><p className="note">請依 README 設定 Supabase 環境變數。</p></div></main>;
  if (session === undefined) return <main className="center-page"><p className="muted">載入中…</p></main>;
  if (!session) return <Login />;
  return <ToastProvider><DataProvider key={session.user.id} uid={session.user.id}><Shell email={session.user.email || ''} /></DataProvider></ToastProvider>;
}

function todayTitle() { const d = new Date(); return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${'日一二三四五六'[d.getDay()]}）`; }

function Shell({ email }: { email: string }) {
  const D = useData();
  useEffect(() => { if (!D.loading) hideSplash(); }, [D.loading]);
  const [tab, setTab] = useState<Tab>('home');
  useEffect(() => {
    const h = location.hash.slice(1) as Tab; if (TABS.some(t => t[0] === h)) setTab(h);
    const on = () => { const x = location.hash.slice(1) as Tab; if (TABS.some(t => t[0] === x)) setTab(x); };
    window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (t: Tab) => { setTab(t); history.replaceState(null, '', '#' + t); window.scrollTo(0, 0); };
  return (
    <div className="app">
      <header className="top"><h1>{tab === 'home' ? todayTitle() : TABS.find(t => t[0] === tab)![1]}{isDemo() && <em className="tag">試玩模式</em>}</h1><span className="muted small">{D.error ? '⚠ ' + D.error : D.loading ? '同步中…' : ''}</span></header>
      <main className="main">
        {D.loading ? <p className="muted">載入中…</p> : !D.profile ? <div className="card"><p>找不到你的設定資料，請確認 Supabase 已執行 schema.sql。</p><button onClick={() => D.reload()}>重新整理</button></div> : (
          <>
            {tab === 'home' && <Home />}
            {tab === 'records' && <Records />}
            {tab === 'stats' && <Stats />}
            {tab === 'accounts' && <Accounts />}
            {tab === 'settings' && <Settings email={email} />}
          </>
        )}
      </main>
      <nav className="tabbar" aria-label="主選單">
        {TABS.map(([k, l, d]) => (
          <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>{l}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
