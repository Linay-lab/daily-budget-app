// 試玩模式：沒有設定 Supabase 時，用瀏覽器 localStorage 模擬資料庫，方便先看介面。
/* eslint-disable @typescript-eslint/no-explicit-any */
const KEY = 'budget-demo-db';
const uid = () => (crypto as any).randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36);
const USER = { id: 'demo-user', email: 'demo@example.com' };

function seed() {
  const now = new Date(); const pad = (n: number) => String(n).padStart(2, '0');
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`; const d = now.getDate();
  const cash = uid(), card = uid(), bank = uid();
  const prevDay = new Date(now.getFullYear(), now.getMonth(), 0); const base = `${prevDay.getFullYear()}-${pad(prevDay.getMonth() + 1)}-${pad(prevDay.getDate())}`;
  const items: [string, string, number][] = [['統一超商', '超商', 65], ['午餐便當', '餐飲', 110], ['路易莎咖啡', '餐飲', 75], ['全聯福利中心', '日用品', 386], ['中油加油', '交通', 900], ['晚餐麵店', '餐飲', 150], ['屈臣氏', '日用品', 259], ['威秀影城', '娛樂', 330]];
  const tx: any[] = [];
  for (let i = 1; i <= d; i++) for (let k = 0; k < (i === d ? 2 : 3); k++) {
    const it = items[(i * 3 + k) % items.length];
    tx.push({ id: uid(), user_id: USER.id, date: `${ym}-${pad(i)}`, amount: it[2], name: it[0], category: it[1], account_id: k % 2 ? card : cash, kind: 'exp', source: k === 0 ? 'carrier' : k === 1 ? 'auto' : 'manual', excluded: false, invoice_no: k === 0 ? `AB${pad(i)}${pad(k)}1234` : null, created_at: new Date(`${ym}-${pad(i)}T12:00:00`).toISOString() });
  }
  tx.push({ id: uid(), user_id: USER.id, date: `${ym}-01`, amount: 15000, name: '房租', category: '居家', account_id: bank, kind: 'exp', source: 'recurring', excluded: false, created_at: new Date(`${ym}-01T08:00:00`).toISOString() });
  tx.push({ id: uid(), user_id: USER.id, date: `${ym}-02`, amount: 240, name: '幫同事代買飲料', category: '餐飲', account_id: cash, kind: 'exp', source: 'manual', excluded: true, created_at: new Date().toISOString() });
  tx.push({ id: uid(), user_id: USER.id, date: `${ym}-01`, amount: 3000, name: 'ATM 提款', kind: 'xfer', source: 'manual', account_id: bank, to_account_id: cash, excluded: false, created_at: new Date().toISOString() });
  return {
    profiles: [{ id: USER.id, monthly_budget: 40000, carrier_code: '/ABC+123', ingest_token: 'demo0000000000000000000000000000' }],
    accounts: [{ id: bank, user_id: USER.id, name: '範例銀行 薪轉戶', type: 'bank', base: 52000, base_date: base, base_ts: base + 'T23:59:59Z' }, { id: card, user_id: USER.id, name: '範例信用卡', type: 'card', base: 0, base_date: base, base_ts: base + 'T23:59:59Z' }, { id: cash, user_id: USER.id, name: '錢包現金', type: 'cash', base: 800, base_date: base, base_ts: base + 'T23:59:59Z' }],
    transactions: tx, rules: [{ id: uid(), user_id: USER.id, keyword: '代買', action: 'exclude' }],
    recurring: [{ id: uid(), user_id: USER.id, name: '房租', amount: 15000, category: '居家', account_id: bank, day_of_month: 1, active: false }],
    month_budgets: [], day_overrides: [], category_budgets: [{ user_id: USER.id, category: '餐飲', amount: 6000 }, { user_id: USER.id, category: '交通', amount: 4000 }],
  } as Record<string, any[]>;
}
function load(): Record<string, any[]> { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch { /* */ } const d = seed(); save(d); return d; }
function save(d: Record<string, any[]>) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* */ } }
const PK: Record<string, string[]> = { month_budgets: ['month'], day_overrides: ['date'], category_budgets: ['category'] };

class Q {
  filters: ((r: any) => boolean)[] = []; op = 'select'; payload: any = null; maybe = false; ret = false; ord: [string, boolean][] = []; rng: [number, number] | null = null;
  constructor(public t: string) {}
  select() { this.ret = true; return this; }
  insert(p: any) { this.op = 'insert'; this.payload = p; return this; }
  update(p: any) { this.op = 'update'; this.payload = p; return this; }
  upsert(p: any) { this.op = 'upsert'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k: string, v: any) { this.filters.push(r => r[k] === v); return this; }
  in(k: string, v: any[]) { this.filters.push(r => v.includes(r[k])); return this; }
  gte(k: string, v: any) { this.filters.push(r => r[k] >= v); return this; }
  lte(k: string, v: any) { this.filters.push(r => r[k] <= v); return this; }
  order(k: string) { this.ord.push([k, true]); return this; }
  range(a: number, b: number) { this.rng = [a, b]; return this; }
  maybeSingle() { this.maybe = true; return this; }
  single() { this.maybe = true; return this; }
  then(res: (v: any) => void, rej?: (e: any) => void) { try { res(this.run()); } catch (e) { rej?.(e); } }
  run() {
    const db = load(); const rows = db[this.t] ||= []; const match = (r: any) => this.filters.every(f => f(r));
    let out: any[] = [];
    if (this.op === 'select') { out = rows.filter(match); for (const [k] of this.ord.slice().reverse()) out.sort((a, b) => String(a[k] ?? '').localeCompare(String(b[k] ?? ''))); if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1); }
    else if (this.op === 'insert') { const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p: any) => ({ id: uid(), user_id: USER.id, excluded: false, created_at: new Date().toISOString(), base_ts: new Date().toISOString(), base_date: new Date().toISOString().slice(0, 10), ...p })); rows.push(...list); out = list; }
    else if (this.op === 'update') { for (const r of rows) if (match(r)) { Object.assign(r, this.payload); out.push(r); } }
    else if (this.op === 'upsert') { const keys = PK[this.t] || ['id']; for (const q of (Array.isArray(this.payload) ? this.payload : [this.payload])) { const p = { user_id: USER.id, ...q }; const i = rows.findIndex(r => keys.every(k => r[k] === p[k])); if (i >= 0) rows[i] = { ...rows[i], ...p }; else rows.push(p); out.push(p); } }
    else if (this.op === 'delete') { db[this.t] = rows.filter(r => !match(r)); }
    if (this.op !== 'select') save(db);
    const data = this.maybe ? out[0] ?? null : out;
    return { data: JSON.parse(JSON.stringify(data)), error: null };
  }
}

export function mockClient(): any {
  const session = { user: USER };
  return {
    from: (t: string) => new Q(t),
    auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: USER } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ data: { session }, error: null }),
      signInWithOtp: async () => ({ data: {}, error: null }),
      signInWithOAuth: async () => ({ data: {}, error: null }),
      signUp: async () => ({ data: { session }, error: null }),
      resetPasswordForEmail: async () => ({ error: null }),
      signOut: async () => { try { localStorage.removeItem(KEY); } catch { /* */ } location.reload(); return { error: null }; },
    },
  };
}
