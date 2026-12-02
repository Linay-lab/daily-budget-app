'use client';
import { useEffect, useState } from 'react';
import { sb, cleanUrl, isDemo } from '@/lib/supabase';

type Provider = 'google' | 'apple' | 'azure' | 'facebook';
// 信件範本含 {{ .Token }} 時（需自訂 SMTP）才開啟驗證碼輸入
const OTP = process.env.NEXT_PUBLIC_EMAIL_OTP === '1';

/* ---------- 共用登入邏輯：Google、免密碼連結、密碼 ---------- */
function useAuth() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [mode, setMode] = useState<'link' | 'pw'>('pw'); const [pwMode, setPwMode] = useState<'in' | 'up'>('in');
  const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false); const [code, setCode] = useState(''); const [show, setShow] = useState(false);
  const back = () => location.origin + '/';
  // 只顯示 Supabase 已經啟用的第三方登入；在 Supabase 開啟後按鈕就會自動出現
  const [providers, setProviders] = useState<Provider[]>([]);
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL; const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (isDemo() || !url || !key) return;
    fetch(cleanUrl(url) + '/auth/v1/settings', { headers: { apikey: key.trim() } }).then(r => r.json()).then(j => {
      const ex = j?.external || {}; setProviders((['google', 'apple', 'azure', 'facebook'] as Provider[]).filter(p => ex[p]));
    }).catch(() => {});
  }, []);
  const social = async (provider: Provider) => {
    setMsg(''); const { error } = await sb().auth.signInWithOAuth({ provider, options: { redirectTo: back(), scopes: provider === 'azure' ? 'email' : undefined } });
    if (error) setMsg(error.message);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(''); setOk(false);
    const s = sb();
    if (mode === 'link') {
      const { error } = await s.auth.signInWithOtp({ email, options: { emailRedirectTo: back() } });
      if (error) setMsg(/rate|seconds|limit/i.test(error.message) ? '寄信次數暫時達到上限（每小時只能寄幾封）。請稍後再試，或改用密碼登入。' : error.message);
      else { setOk(true); setSent(true); setMsg(OTP ? `已寄到 ${email}，請輸入信中的 6 位數驗證碼，或直接點信中連結。` : `登入連結已寄到 ${email}，點連結就會在瀏覽器登入。iPhone 主畫面的 App 請登入後到「設定」設一組密碼，再用密碼登入。`); }
    } else {
      const r = pwMode === 'in' ? await s.auth.signInWithPassword({ email, password: pw }) : await s.auth.signUp({ email, password: pw, options: { emailRedirectTo: back() } });
      if (r.error) setMsg(
        r.error.message === 'Invalid login credentials' ? 'Email 或密碼錯誤。如果這個帳號之前是用信件連結登入、或在旅購註冊的，可能還沒設過這組密碼，請按下方「忘記密碼」重設。'
        : /not confirmed/i.test(r.error.message) ? '這個 Email 還沒完成確認，請到信箱點確認連結（找不到可按「還沒有帳號？註冊」重寄）。'
        : /rate|limit/i.test(r.error.message) ? '嘗試太頻繁了，請稍後再試。' : r.error.message);
      else if (pwMode === 'up' && r.data.user && (r.data.user.identities?.length ?? 1) === 0) setMsg('這個 Email 已經註冊過了，請直接登入，或改用「免密碼登入」。');
      else if (pwMode === 'up' && !r.data.session) { setOk(true); setPwMode('in'); setMsg('已寄出確認信。點信中的連結完成確認後，回到這裡用剛才的密碼登入。'); }
    }
    setBusy(false);
  };
  const verify = async () => {
    if (!/^\d{6}$/.test(code.trim())) { setMsg('請輸入 6 位數驗證碼'); return; }
    setBusy(true); const { error } = await sb().auth.verifyOtp({ email, token: code.trim(), type: 'email' });
    if (error) { setOk(false); setMsg(/expired|invalid/i.test(error.message) ? '驗證碼錯誤或已過期，請重新寄送。' : error.message); }
    setBusy(false);
  };
  const reset = async () => {
    if (!email) { setMsg('請先輸入 Email'); return; }
    const { error } = await sb().auth.resetPasswordForEmail(email, { redirectTo: back() });
    setMsg(error ? (/rate|limit/i.test(error.message) ? '寄信次數暫時達到上限（每小時只能寄幾封），請一小時後再試。' : error.message) : '已寄出重設密碼信，點信中連結後到「設定 → 登入密碼」設定新密碼。');
  };
  return { email, setEmail, pw, setPw, mode, setMode, pwMode, setPwMode, msg, ok, busy, providers, social, submit, reset, sent, setSent, code, setCode, verify, show, setShow };
}

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
);

const PNAME: Record<Provider, string> = { google: 'Google', apple: 'Apple', azure: 'Microsoft（Outlook / Hotmail）', facebook: 'Facebook' };
function PIcon({ p }: { p: Provider }) {
  if (p === 'google') return <GoogleIcon />;
  if (p === 'apple') return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.7-4.1zM13.9 4.9c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z" /></svg>;
  if (p === 'azure') return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F25022" d="M2 2h9.5v9.5H2z" /><path fill="#7FBA00" d="M12.5 2H22v9.5h-9.5z" /><path fill="#00A4EF" d="M2 12.5h9.5V22H2z" /><path fill="#FFB900" d="M12.5 12.5H22V22h-9.5z" /></svg>;
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" /></svg>;
}

function AuthForm({ a }: { a: ReturnType<typeof useAuth> }) {
  return (
    <form className="auth" onSubmit={a.submit}>
      {a.providers.map(p => <button key={p} type="button" className="g-btn" onClick={() => a.social(p)}><PIcon p={p} />使用 {PNAME[p]} 登入</button>)}
      {a.providers.length > 0 && <div className="or"><span>或用任何 Email（Gmail、Yahoo、Outlook 都可以）</span></div>}
      <label>Email<input type="email" autoComplete="email" required value={a.email} onChange={e => a.setEmail(e.target.value)} placeholder="Gmail、Yahoo、Outlook 等任何信箱" /></label>
      {a.mode === 'pw' && <label>密碼<span className="pw-wrap"><input type={a.show ? 'text' : 'password'} minLength={6} required autoComplete={a.pwMode === 'in' ? 'current-password' : 'new-password'} value={a.pw} onChange={e => a.setPw(e.target.value)} />
        <button type="button" className="eye" aria-label={a.show ? '隱藏密碼' : '顯示密碼'} aria-pressed={a.show} onClick={() => a.setShow(!a.show)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />{!a.show && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</svg>
        </button></span></label>}
      <button className={a.mode === 'link' && a.sent ? 'block' : 'pri block'} disabled={a.busy}>{a.busy ? '處理中…' : a.mode === 'link' ? (a.sent ? '重新寄送' : OTP ? '寄送驗證碼' : '寄送登入連結') : a.pwMode === 'in' ? '登入' : '建立帳號'}</button>
      {a.msg && <p className={'auth-msg' + (a.ok ? ' ok' : '')}>{a.msg}</p>}
      {OTP && a.mode === 'link' && a.sent && (
        <div className="otp">
          <label>驗證碼<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6 位數字" value={a.code} onChange={e => a.setCode(e.target.value.replace(/\D/g, ''))} /></label>
          <button type="button" className="pri" disabled={a.busy} onClick={a.verify}>驗證並登入</button>
        </div>
      )}
      <div className="auth-links">
        {a.mode === 'link'
          ? <button type="button" className="link" onClick={() => a.setMode('pw')}>改用密碼登入／註冊</button>
          : <>
              <button type="button" className="link" onClick={() => a.setMode('link')}>改用信件連結登入</button>
              <button type="button" className="link" onClick={() => a.setPwMode(a.pwMode === 'in' ? 'up' : 'in')}>{a.pwMode === 'in' ? '還沒有帳號？註冊' : '已有帳號？登入'}</button>
              {a.pwMode === 'in' && <button type="button" className="link" onClick={a.reset}>忘記密碼</button>}
            </>}
      </div>
      <p className="note center">第一次使用請按「還沒有帳號？註冊」，到信箱點確認連結後，回到這裡用密碼登入即可。</p>
    </form>
  );
}

const FEATURES: [string, string, string][] = [
  ['M12 3v18M5 8h14M7 14h10', '每日預算自動分配', '多花少花，之後每天自動調整'],
  ['M4 5h16v14H4zM8 9v6M11 9v6M14 9v6M17 9v6', '載具與發票入帳', '匯入載具、掃紙本發票，不怕漏記'],
  ['M13 3L5 14h6l-1 7 8-11h-6z', '付款後自動記帳', 'Apple Pay、銀行通知一刷就記'],
  ['M4 18V9M10 18V5M16 18v-7M22 18H2', '分類預算與統計', '花在哪裡、比上月多少，一目了然'],
];
const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/* ---------- 登入頁：插畫海報（手機上下、電腦左右分欄） ---------- */
function JarArt() {
  const coins = [[150, 210], [190, 200], [230, 212], [170, 178], [212, 172], [192, 150]];
  return (
    <svg className="jar" viewBox="0 0 380 300" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <ellipse cx="190" cy="268" rx="130" ry="14" fill="#000" opacity=".08" />
      <path d="M110 110h160v20c18 10 26 30 26 56v52c0 20-14 30-34 30H118c-20 0-34-10-34-30v-52c0-26 8-46 26-56z" fill="#fffdfa" opacity=".9" />
      <rect x="104" y="92" width="172" height="26" rx="10" fill="#8b7760" />
      {coins.map(([x, y], i) => <g key={i}><ellipse cx={x} cy={y + 4} rx="22" ry="8" fill="#a99882" /><ellipse cx={x} cy={y} rx="22" ry="8" fill="#d8c7ad" /></g>)}
      <rect x="262" y="132" width="92" height="112" rx="14" fill="#fffdfa" stroke="#e6e0d6" /><rect x="262" y="132" width="92" height="28" rx="14" fill="#8a9bab" /><rect x="262" y="146" width="92" height="14" fill="#8a9bab" />
      {[0, 1, 2, 3].map(r => [0, 1, 2].map(c => <rect key={r + '-' + c} x={273 + c * 25} y={170 + r * 17} width="18" height="10" rx="3" fill={r === 1 && c === 1 ? '#c2847a' : '#e6e0d6'} />))}
      <g transform="translate(182 30)"><circle r="26" fill="#d8c7ad" /><circle r="19" fill="none" stroke="#a99882" strokeWidth="3" /><text y="8" textAnchor="middle" fontSize="22" fontWeight="800" fill="#8b7760">$</text></g>
      <path d="M182 60v26" stroke="#8b7760" strokeWidth="3" strokeDasharray="4 5" />
    </svg>
  );
}
export function LoginV2() {
  const a = useAuth();
  return (
    <main className="lg lg2">
      <section className="lg2-art">
        <div className="lg-brand light"><span className="lg-logo">$</span>每日預算</div>
        <div className="lg2-head"><div><h1>花得安心，<br />存得有感。</h1><p>設定月預算，每天自動算出今天還能花多少。</p></div><JarArt /></div>
        <ul className="feat2">{FEATURES.map(([d, t]) => <li key={t}><Ico d={d} />{t}</li>)}</ul>
      </section>
      <section className="lg2-form"><h2>登入或註冊</h2><AuthForm a={a} /></section>
    </main>
  );
}
