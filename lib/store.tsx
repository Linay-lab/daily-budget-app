'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { sb } from './supabase';
import { Account, CATS, Recurring, Rule, START_DATE, START_TS, Tx, accountLedger, balance, dueRecurring, fixedTotal, recurOff, cardBill, ymd } from './logic';

export type Profile = { id: string; monthly_budget: number; carrier_code: string | null; ingest_token: string };
type Data = {
  profile: Profile | null; accounts: Account[]; txs: Tx[]; rules: Rule[]; recurring: Recurring[];
  monthBudgets: Record<string, number>; overrides: Record<string, number>; catBudgets: Record<string, number>;
};
const empty: Data = { profile: null, accounts: [], txs: [], rules: [], recurring: [], monthBudgets: {}, overrides: {}, catBudgets: {} };

type Ctx = Data & {
  loading: boolean; error: string | null; today: string;
  reload: () => Promise<void>;
  monthBudget: (ym: string) => number;
  /** 某月各分類上限：有存比例的依當月生活費（月預算−固定支出）換算，否則用固定金額 */
  catLimits: (ym: string) => Record<string, number>;
  addTx: (t: Partial<Tx>) => Promise<Tx | null>;
  addTxs: (t: Partial<Tx>[]) => Promise<number>;
  updateTx: (id: string, p: Partial<Tx>) => Promise<void>;
  deleteTxs: (ids: string[]) => Promise<Tx[]>;
  restoreTxs: (t: Tx[]) => Promise<void>;
  saveProfile: (p: Partial<Profile>) => Promise<void>;
  setMonthBudget: (ym: string, v: number | null) => Promise<void>;
  setOverride: (date: string, v: number | null) => Promise<void>;
  clearOverrides: (ym: string) => Promise<void>;
  setCatBudget: (cat: string, v: number | null) => Promise<void>;
  addAccount: (a: Partial<Account>) => Promise<Account>;
  cats: string[];
  addCategory: (name: string) => Promise<void>;
  removeCategory: (name: string) => Promise<void>;
  updateAccount: (id: string, p: Partial<Account>) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
  moveAccount: (id: string, dir: -1 | 1) => Promise<void>;
  setAccountOrder: (ids: string[]) => Promise<void>;
  addRule: (r: Omit<Rule, 'id'>) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  addRecurring: (r: Omit<Recurring, 'id'>) => Promise<void>;
  updateRecurring: (id: string, p: Partial<Recurring>) => Promise<void>;
  deleteRecurring: (id: string) => Promise<void>;
};
const C = createContext<Ctx | null>(null);
export const useData = () => { const c = useContext(C); if (!c) throw new Error('no store'); return c; };

function fail(e: { message: string } | null) { if (e) throw new Error(e.message); }

// 資料庫還沒加「備註」欄位時，備註先暫存在品項欄，不會讓記帳失敗
const noNoteCol = (e: { message: string } | null) => !!e && /note/.test(e.message) && /column|schema cache/i.test(e.message);
const noteToItems = (t: any) => { if (!t || !('note' in t)) return t; const { note, ...rest } = t; return note ? { ...rest, items: [note, rest.items].filter(Boolean).join('｜') } : rest; };

// 帳戶排序：順序存在 month_budgets 的 cfg:ord:<帳戶 id>，沒設定的照建立時間排在後面
const ordKey = (id: string) => `cfg:ord:${id}`;
function sortAccounts(list: Account[], mb: Record<string, number>) {
  return list.map((a, i) => ({ a, o: mb[ordKey(a.id)] ?? 1000 + i })).sort((x, y) => x.o - y.o).map(x => x.a);
}

// 第一次登入的初始化：同一時間只跑一次，避免重複建立（之前的 duplicate key 錯誤）
let setupOnce: Promise<void> | null = null;
function firstSetup() {
  if (!setupOnce) setupOnce = (async () => {
    const s = sb(); const { data: u } = await s.auth.getUser(); if (!u?.user) return;
    const { data, error } = await s.from('profiles').upsert({ id: u.user.id }, { onConflict: 'id', ignoreDuplicates: true }).select();
    fail(error);
    if (data && data.length) {
      const { data: acc } = await s.from('accounts').select('id').limit(1);
      if (!acc?.length) fail((await s.from('accounts').insert([{ name: '現金', type: 'cash', base: 0 }, { name: '信用卡', type: 'card', base: 0 }, { name: '銀行帳戶', type: 'bank', base: 0 }].map(x => ({ ...x, base_date: '2000-01-01', base_ts: '2000-01-01T00:00:00Z' })))).error);
    }
  })().finally(() => { setupOnce = null; });
  return setupOnce;
}

// 上次的資料存在手機裡，打開 App 先顯示，背景再同步最新資料（登出時清掉）
const cacheKey = (uid: string) => `budget-cache:${uid}`;
export const clearCache = () => { try { Object.keys(localStorage).filter(k => k.startsWith('budget-cache:')).forEach(k => localStorage.removeItem(k)); } catch { /* */ } };
function readCache(uid?: string): Data | null {
  if (!uid || typeof window === 'undefined') return null;
  try { const v = localStorage.getItem(cacheKey(uid)); return v ? JSON.parse(v) : null; } catch { return null; }
}

export function DataProvider({ children, uid }: { children: ReactNode; uid?: string }) {
  const [cached] = useState(() => readCache(uid));
  const [d, setD] = useState<Data>(cached || empty);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState(ymd(new Date()));
  const posting = useRef(false); const paying = useRef(false);
  const [fresh, setFresh] = useState(false); // 已從伺服器抓到最新資料（快取的舊資料不能拿來自動入帳，免得重複）

  const reload = useCallback(async () => {
    try {
      const s = sb();
      // 紀錄和設定同時抓，不要一個等一個
      const page = (from: number) => s.from('transactions').select('*').order('date').order('created_at').range(from, from + 999);
      let [t0, p, a, r, rc, mb, ov, cb] = await Promise.all([
        page(0), s.from('profiles').select('*').maybeSingle(), s.from('accounts').select('*').order('created_at'),
        s.from('rules').select('*'), s.from('recurring').select('*'), s.from('month_budgets').select('*'),
        s.from('day_overrides').select('*'), s.from('category_budgets').select('*'),
      ]);
      fail(t0.error);
      const txs: Tx[] = (t0.data as Tx[]).map(t => ({ ...t, amount: Number(t.amount) }));
      for (let from = 1000, last = t0.data?.length || 0; last === 1000; from += 1000) {
        const { data, error } = await page(from); fail(error);
        txs.push(...(data as Tx[]).map(t => ({ ...t, amount: Number(t.amount) }))); last = data?.length || 0;
      }
      for (const x of [p, a, r, rc, mb, ov, cb]) fail(x.error);
      // 第一次登入：建立設定與一個現金帳戶（不在 auth.users 加觸發器，避免影響同專案的其他 App）
      if (!p.data) {
        await firstSetup();
        p = await s.from('profiles').select('*').maybeSingle(); fail(p.error);
        a = await s.from('accounts').select('*').order('created_at'); fail(a.error);
      }
      // 舊名稱「錢包現金」改成「現金」
      const old = (a.data || []).filter((x: any) => x.name === '錢包現金' && x.type === 'cash');
      if (old.length) { await s.from('accounts').update({ name: '現金' }).in('id', old.map((x: any) => x.id)); a = await s.from('accounts').select('*').order('created_at'); fail(a.error); }
      // 舊的「對帳」模式帳戶：換算成等值的起點金額，讓所有紀錄都算進餘額（目前餘額不變，紀錄不動）
      const legacy = (a.data || []).map((x: any) => ({ ...x, base: Number(x.base) }) as Account).filter(x => x.base_date > START_DATE);
      if (legacy.length) {
        for (const x of legacy) {
          const start = balance(x, txs) - accountLedger(x, txs).reduce((sum, r) => sum + r.delta, 0);
          await s.from('accounts').update({ base: Math.round(start * 100) / 100, base_date: START_DATE, base_ts: START_TS }).eq('id', x.id);
        }
        a = await s.from('accounts').select('*').order('created_at'); fail(a.error);
      }
      const map = (rows: any[], k: string) => Object.fromEntries((rows || []).map(x => [x[k], Number(x.amount)]));
      const next: Data = {
        profile: p.data as Profile, accounts: sortAccounts((a.data as Account[]).map(x => ({ ...x, base: Number(x.base) })), map(mb.data!, 'month')), txs,
        rules: r.data as Rule[], recurring: (rc.data as Recurring[]).map(x => ({ ...x, amount: Number(x.amount) })),
        monthBudgets: map(mb.data!, 'month'), overrides: map(ov.data!, 'date'), catBudgets: map(cb.data!, 'category'),
      };
      setD(next); setFresh(true);
      setError(null);
    } catch (e: any) { setError(e.message || '讀取失敗'); }
    setLoading(false);
  }, [uid]);

  useEffect(() => { reload(); }, [reload]);
  // 資料有變就存一份到手機，下次打開馬上顯示
  useEffect(() => {
    if (!uid || !d.profile) return;
    const t = setTimeout(() => { try { localStorage.setItem(cacheKey(uid), JSON.stringify(d)); } catch { /* 空間不夠就不存 */ } }, 800);
    return () => clearTimeout(t);
  }, [d, uid]);
  // 回到 App 時重新整理（抓自動入帳的新紀錄、跨日）
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') { setToday(ymd(new Date())); reload(); } };
    document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on);
  }, [reload]);
  // 固定支出自動入帳
  useEffect(() => {
    if (!fresh || posting.current || !d.recurring.length) return;
    // 使用者刪掉的固定支出，當月不再自動補回
    const due = dueRecurring(d.recurring, d.txs, today).filter(x => d.monthBudgets[`cfg:skip:${x.r.id}:${x.date.slice(0, 7)}`] == null && !recurOff(d.monthBudgets, x.r.id, x.date.slice(0, 7))); if (!due.length) return;
    posting.current = true;
    (async () => {
      for (const { r, date } of due) {
        await sb().from('transactions').insert({ date, amount: d.monthBudgets[`cfg:ramt:${r.id}:${date.slice(0, 7)}`] ?? r.amount, name: r.name, category: r.category, account_id: r.account_id, kind: 'exp', source: 'recurring', recurring_id: r.id });
      }
      await reload(); posting.current = false;
    })();
  }, [fresh, d.recurring, d.txs, today, reload]);

  // 信用卡自動扣繳：設了扣款帳戶（cfg:cauto:<卡>:<帳戶>）的卡，到繳款截止日自動記一筆轉帳（加上回饋折抵）
  useEffect(() => {
    if (!fresh || paying.current) return;
    const jobs: { card: Account; bank: string; cb: NonNullable<ReturnType<typeof cardBill>> }[] = [];
    for (const card of d.accounts) {
      if (card.type !== 'card') continue;
      const k = Object.keys(d.monthBudgets).find(x => x.startsWith(`cfg:cauto:${card.id}:`)); if (!k) continue;
      const bank = k.split(':')[3]; if (!d.accounts.some(a => a.id === bank)) continue;
      const cb = cardBill(card, d.txs, d.monthBudgets, today);
      if (cb && cb.left > 0 && today >= cb.due) jobs.push({ card, bank, cb });
    }
    if (!jobs.length) return;
    paying.current = true;
    (async () => {
      for (const { card, bank, cb } of jobs) {
        if (cb.rebate > 0 && !cb.rebateDone) await sb().from('transactions').insert({ date: cb.due, amount: cb.rebate, name: `${card.name}回饋`, category: '收入', account_id: card.id, kind: 'inc', source: 'auto', excluded: true, note: '帳單回饋折抵，不算收入' });
        await sb().from('transactions').insert({ date: cb.due, amount: cb.left, name: `自動扣繳${card.name}`, category: null, account_id: bank, to_account_id: card.id, kind: 'xfer', source: 'auto', note: `${cb.cut.slice(5).replace('-', '/')} 結帳的帳單` });
      }
      await reload(); paying.current = false;
    })();
  }, [fresh, d.accounts, d.txs, d.monthBudgets, today, reload]);

  const api = useMemo<Ctx>(() => {
    const s = () => sb();
    const setTxs = (f: (t: Tx[]) => Tx[]) => setD(x => ({ ...x, txs: f(x.txs) }));
    const norm = (t: any): Tx => ({ ...t, amount: Number(t.amount) });
    return {
      ...d, loading, error, today, reload,
      monthBudget: ym => d.monthBudgets[ym] ?? d.profile?.monthly_budget ?? 20000,
      catLimits: ym => {
        const living = Math.max(0, (d.monthBudgets[ym] ?? d.profile?.monthly_budget ?? 20000) - fixedTotal(ym, d.txs, d.recurring, today, d.monthBudgets));
        const r: Record<string, number> = {};
        for (const [c, b] of Object.entries(d.catBudgets)) if (b > 0) { const p = d.monthBudgets[`cfg:cpct:${c}`]; r[c] = p != null ? Math.round((living * p) / 100000) * 10 : b; } // p = %×100
        return r;
      },
      async addTx(t) { let { data, error } = await s().from('transactions').insert(t).select().single(); if (noNoteCol(error)) ({ data, error } = await s().from('transactions').insert(noteToItems(t)).select().single()); fail(error); const n = norm(data); setTxs(x => [...x, n]); return n; },
      async addTxs(list) { if (!list.length) return 0; let { data, error } = await s().from('transactions').insert(list).select(); if (noNoteCol(error)) ({ data, error } = await s().from('transactions').insert(list.map(noteToItems)).select()); fail(error); setTxs(x => [...x, ...(data || []).map(norm)]); return data?.length || 0; },
      async updateTx(id, p) { let { error } = await s().from('transactions').update(p).eq('id', id); if (noNoteCol(error)) { const q = noteToItems(p); ({ error } = await s().from('transactions').update(q).eq('id', id)); p = q; } fail(error); setTxs(x => x.map(t => t.id === id ? { ...t, ...p } : t)); },
      async deleteTxs(ids) {
        const gone = d.txs.filter(t => ids.includes(t.id));
        // 先記下「這個月跳過這筆固定支出」，否則刪掉後會被自動補回來
        const skips = gone.filter(t => t.recurring_id).map(t => ({ month: `cfg:skip:${t.recurring_id}:${t.date.slice(0, 7)}`, amount: 1, user_id: d.profile!.id }));
        if (skips.length) { fail((await s().from('month_budgets').upsert(skips)).error); setD(x => ({ ...x, monthBudgets: { ...x.monthBudgets, ...Object.fromEntries(skips.map(k => [k.month, 1])) } })); }
        const { error } = await s().from('transactions').delete().in('id', ids); fail(error); setTxs(x => x.filter(t => !ids.includes(t.id))); return gone;
      },
      async restoreTxs(list) {
        const keys = list.filter(t => t.recurring_id).map(t => `cfg:skip:${t.recurring_id}:${t.date.slice(0, 7)}`);
        if (keys.length) { await s().from('month_budgets').delete().in('month', keys); setD(x => { const m = { ...x.monthBudgets }; keys.forEach(k => delete m[k]); return { ...x, monthBudgets: m }; }); } const { data, error } = await s().from('transactions').insert(list.map(({ ...t }) => t)).select(); fail(error); setTxs(x => [...x, ...(data || []).map(norm)]); },
      async saveProfile(p) { const { error } = await s().from('profiles').update(p).eq('id', d.profile!.id); fail(error); setD(x => ({ ...x, profile: { ...x.profile!, ...p } })); },
      async setMonthBudget(ym, v) {
        if (v == null) fail((await s().from('month_budgets').delete().eq('month', ym)).error);
        else fail((await s().from('month_budgets').upsert({ month: ym, amount: v, user_id: d.profile!.id })).error);
        setD(x => { const m = { ...x.monthBudgets }; if (v == null) delete m[ym]; else m[ym] = v; return { ...x, monthBudgets: m }; });
      },
      async setOverride(date, v) {
        if (v == null) fail((await s().from('day_overrides').delete().eq('date', date)).error);
        else fail((await s().from('day_overrides').upsert({ date, amount: v, user_id: d.profile!.id })).error);
        setD(x => { const m = { ...x.overrides }; if (v == null) delete m[date]; else m[date] = v; return { ...x, overrides: m }; });
      },
      async clearOverrides(ym) {
        fail((await s().from('day_overrides').delete().gte('date', ym + '-01').lte('date', ym + '-31')).error);
        setD(x => ({ ...x, overrides: Object.fromEntries(Object.entries(x.overrides).filter(([k]) => !k.startsWith(ym))) }));
      },
      async setCatBudget(cat, v) {
        if (v == null && !(CATS as readonly string[]).includes(cat)) v = 0;
        if (v == null) fail((await s().from('category_budgets').delete().eq('category', cat)).error);
        else fail((await s().from('category_budgets').upsert({ category: cat, amount: v, user_id: d.profile!.id })).error);
        setD(x => { const m = { ...x.catBudgets }; if (v == null) delete m[cat]; else m[cat] = v; return { ...x, catBudgets: m }; });
      },
      async addAccount(a) { const { data, error } = await s().from('accounts').insert(a).select().single(); fail(error); const n = { ...data, base: Number(data.base) } as Account; setD(x => ({ ...x, accounts: [...x.accounts, n] })); return n; },
      cats: [...CATS.filter(c => c !== '其他'), ...Object.keys(d.catBudgets).filter(c => !(CATS as readonly string[]).includes(c)), '其他'],
      async addCategory(name) { if ((CATS as readonly string[]).includes(name) || d.catBudgets[name] != null) return; fail((await s().from('category_budgets').upsert({ category: name, amount: 0, user_id: d.profile!.id })).error); setD(x => ({ ...x, catBudgets: { ...x.catBudgets, [name]: 0 } })); },
      async removeCategory(name) { fail((await s().from('category_budgets').delete().eq('category', name)).error); setD(x => { const m = { ...x.catBudgets }; delete m[name]; return { ...x, catBudgets: m }; }); },
      async updateAccount(id, p) { fail((await s().from('accounts').update(p).eq('id', id)).error); setD(x => ({ ...x, accounts: x.accounts.map(a => a.id === id ? { ...a, ...p } : a) })); },
      async setAccountOrder(ids) {
        const list = ids.map(id => d.accounts.find(a => a.id === id)!).filter(Boolean);
        const rows = list.map((a, k) => ({ month: ordKey(a.id), amount: k, user_id: d.profile!.id }));
        setD(x => ({ ...x, accounts: list, monthBudgets: { ...x.monthBudgets, ...Object.fromEntries(rows.map(r => [r.month, r.amount])) } }));
        fail((await s().from('month_budgets').upsert(rows)).error);
      },
      async moveAccount(id, dir) {
        const list = [...d.accounts]; const i = list.findIndex(a => a.id === id); const j = i + dir;
        if (i < 0 || j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        const rows = list.map((a, k) => ({ month: ordKey(a.id), amount: k, user_id: d.profile!.id }));
        setD(x => ({ ...x, accounts: list, monthBudgets: { ...x.monthBudgets, ...Object.fromEntries(rows.map(r => [r.month, r.amount])) } }));
        fail((await s().from('month_budgets').upsert(rows)).error);
      },
      async deleteAccount(id) { fail((await s().from('accounts').delete().eq('id', id)).error); await reload(); },
      async addRule(r) { const { data, error } = await s().from('rules').insert(r).select().single(); fail(error); setD(x => ({ ...x, rules: [...x.rules, data] })); },
      async deleteRule(id) { fail((await s().from('rules').delete().eq('id', id)).error); setD(x => ({ ...x, rules: x.rules.filter(r => r.id !== id) })); },
      async addRecurring(r) { const { data, error } = await s().from('recurring').insert(r).select().single(); fail(error); setD(x => ({ ...x, recurring: [...x.recurring, { ...data, amount: Number(data.amount) }] })); },
      async updateRecurring(id, p) { fail((await s().from('recurring').update(p).eq('id', id)).error); setD(x => ({ ...x, recurring: x.recurring.map(r => r.id === id ? { ...r, ...p } : r) })); },
      async deleteRecurring(id) { fail((await s().from('recurring').delete().eq('id', id)).error); setD(x => ({ ...x, recurring: x.recurring.filter(r => r.id !== id) })); },
    };
  }, [d, loading, error, today, reload]);

  return <C.Provider value={api}>{children}</C.Provider>;
}
