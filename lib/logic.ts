// 純邏輯：不依賴 React 或 Supabase，方便測試。

export type Kind = 'exp' | 'inc' | 'xfer';
export type Source = 'manual' | 'carrier' | 'scan' | 'auto' | 'recurring';
export type Tx = {
  id: string; date: string; amount: number; name: string; items?: string | null; note?: string | null;
  category?: string | null; account_id?: string | null; to_account_id?: string | null;
  kind: Kind; source: Source; invoice_no?: string | null; excluded: boolean;
  recurring_id?: string | null; created_at?: string; project?: string | null;
};
export type Account = { id: string; name: string; type: 'bank' | 'card' | 'cash'; base: number; base_date: string; base_ts: string };
export type Rule = { id: string; keyword: string; action: 'exclude' | 'delete' };
export type Recurring = { id: string; name: string; amount: number; category: string; account_id: string | null; day_of_month: number; active: boolean };

export const CATS = ['餐飲', '超商', '日用品', '交通', '娛樂', '購物', '醫療', '居家', '其他'] as const;
export const CAT_COLOR: Record<string, string> = {
  餐飲: '#b8a48c', 超商: '#8a9bab', 日用品: '#a397ad', 交通: '#7f9e9f', 娛樂: '#d1b27e',
  購物: '#c4a29a', 醫療: '#8fa392', 居家: '#9c8f84', 其他: '#c3bbb1',
};
const EXTRA_COLORS = ['#b9a1c9', '#9fb8a0', '#d4a373', '#8fa8c4', '#c99ab0', '#a3b18a', '#c4b59a', '#94a7a8'];
/** 分類顏色：內建分類用固定色，自訂分類依名稱給一個柔和色 */
export const colorFor = (c?: string | null) => { const k = c || '其他'; if (CAT_COLOR[k]) return CAT_COLOR[k]; let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return EXTRA_COLORS[h % EXTRA_COLORS.length]; };
export const ACC_TYPE: Record<string, string> = { cash: '現金／電子支付', card: '信用卡', bank: '銀行帳戶（轉帳／金融卡）' };
const CATKW: [string, RegExp][] = [
  ['超商', /統一超商|7-?ELEVEN|7-?11|小七|全家|萊爾富|OK超商|來來超商/i],
  ['餐飲', /餐|食|麥當勞|肯德基|摩斯|咖啡|星巴克|路易莎|飲|茶|早餐|便當|麵|飯|鍋|壽司|漢堡|烘焙|麵包|Uber ?Eats|foodpanda/i],
  ['日用品', /全聯|家樂福|好市多|COSTCO|屈臣氏|康是美|寶雅|大潤發|美廉社/i],
  ['交通', /加油|中油|台塑石油|高鐵|台鐵|捷運|停車|計程車|Uber|悠遊卡|一卡通|iPASS/i],
  ['娛樂', /影城|威秀|KTV|遊戲|書店|誠品|Netflix|Spotify/i],
  ['購物', /momo|蝦皮|PChome|Shopee|UNIQLO|NET|ZARA|百貨/i],
  ['醫療', /藥局|診所|醫院|藥/],
];
export const guessCat = (s: string) => { for (const [c, r] of CATKW) if (r.test(s)) return c; return '其他'; };

export const pad = (n: number | string) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const daysIn = (ym: string) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const shiftMonth = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
export const addDays = (date: string, n: number) => { const d = new Date(date + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
export const counted = (t: Tx) => t.kind === 'exp' && !t.excluded;
export const num = (n: number) => Math.round(n).toLocaleString('zh-TW');
export const nt = (n: number) => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('zh-TW');

export type DayPlan = { date: string; day: number; budget: number; spent: number; auto: boolean };

/** 每日預算自動生成：（本月預算 − 固定支出 − 之前已花 − 手動指定日的預算）÷ 剩下未指定的天數
 *  固定支出（房租、訂閱）先從月預算扣掉，不算在某一天；今天之後的日子假設照預算花，所以未來每天的額度一致。 */
export function planMonth(ym: string, monthBudget: number, txs: Tx[], overrides: Record<string, number>, opts: { today?: string; fixed?: number } = {}): DayPlan[] {
  const n = daysIn(ym); const spent = Array(n + 1).fill(0);
  for (const t of txs) if (t.date.startsWith(ym) && counted(t) && t.source !== 'recurring' && !t.project) spent[Number(t.date.slice(8, 10))] += Number(t.amount);
  const pool = monthBudget - (opts.fixed || 0);
  const out: DayPlan[] = []; let before = 0;
  for (let i = 1; i <= n; i++) {
    const date = `${ym}-${pad(i)}`;
    let budget: number; let auto = false;
    if (overrides[date] != null) budget = overrides[date];
    else {
      let fixed = 0, free = 0;
      for (let j = i; j <= n; j++) { const dj = `${ym}-${pad(j)}`; if (overrides[dj] != null) fixed += overrides[dj]; else free++; }
      budget = Math.max(0, Math.round((pool - before - fixed) / free)); auto = true;
    }
    out.push({ date, day: i, budget, spent: spent[i], auto });
    before += opts.today && date > opts.today ? budget : spent[i];
  }
  return out;
}

/** 某月的固定支出總額：已入帳的 + 本月還沒入帳但啟用中的 */
export function fixedTotal(ym: string, txs: Tx[], recurring: Recurring[], today: string, mb: Record<string, number> = {}): number {
  let sum = 0;
  for (const t of txs) if (t.date.startsWith(ym) && t.source === 'recurring' && counted(t)) sum += Number(t.amount);
  if (ym >= today.slice(0, 7)) for (const r of recurring) if (r.active && mb[`cfg:skip:${r.id}:${ym}`] == null && !recurOff(mb, r.id, ym) && !txs.some(t => t.recurring_id === r.id && t.date.startsWith(ym))) sum += Number(mb[`cfg:ramt:${r.id}:${ym}`] ?? r.amount);
  return sum;
}

/** 帳戶餘額：對帳金額 ± 對帳之後的收入、支出、轉帳（排除預算的支出仍會扣款） */
/** 帳戶「開始金額」模式：起算日設成很早，所有紀錄都會算進餘額 */
export const START_DATE = '2000-01-01';
export const START_TS = '2000-01-01T00:00:00Z';

export type LedgerRow = { t: Tx; delta: number; counted: boolean; reason?: string };
/** 一個帳戶的所有相關紀錄：每筆對餘額的加減，以及沒算進去的原因 */
export function accountLedger(a: Account, txs: Tx[]): LedgerRow[] {
  const bt = new Date(a.base_ts).getTime(); const out: LedgerRow[] = [];
  for (const t of txs) {
    let delta = 0;
    if (t.account_id === a.id) delta += t.kind === 'inc' ? Number(t.amount) : -Number(t.amount);
    if (t.kind === 'xfer' && t.to_account_id === a.id) delta += Number(t.amount);
    if (!delta && t.account_id !== a.id && t.to_account_id !== a.id) continue;
    let counted = true, reason: string | undefined;
    if (t.date < a.base_date) { counted = false; reason = '早於起算日'; }
    else if (t.date === a.base_date && t.created_at && new Date(t.created_at).getTime() <= bt) { counted = false; reason = '對帳金額已包含'; }
    out.push({ t, delta, counted, reason });
  }
  return out.sort((x, y) => y.t.date.localeCompare(x.t.date) || (y.t.created_at || '').localeCompare(x.t.created_at || ''));
}
export function balance(a: Account, txs: Tx[]): number {
  return accountLedger(a, txs).reduce((b, r) => b + (r.counted ? r.delta : 0), Number(a.base));
}

/** noFixed = 只算日常花費：不算固定支出（已先從月預算扣掉）、也不算專案（例如旅遊） */
export function categoryTotals(ym: string, txs: Tx[], noFixed = false): Record<string, number> {
  const r: Record<string, number> = {};
  for (const t of txs) if (t.date.startsWith(ym) && counted(t) && !(noFixed && (t.source === 'recurring' || t.project))) { const c = t.category || '其他'; r[c] = (r[c] || 0) + Number(t.amount); }
  return r;
}

export const ruleFor = (rules: Rule[], text: string) => rules.find(r => r.keyword && text.includes(r.keyword));

// ---------- 載具 CSV ----------
export type InvoiceRow = { date: string; store: string; invoice_no: string; amount: number; items: string };

export function normDate(s: string): string | null {
  s = String(s ?? '').trim().replace(/["\s]/g, '');
  let m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{3})(\d{2})(\d{2})$/); if (m) return `${Number(m[1]) + 1911}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{2,4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (m) { let y = Number(m[1]); if (y < 1911) y += 1911; return `${y}-${pad(m[2])}-${pad(m[3])}`; }
  return null;
}
function csvSplit(line: string): string[] {
  const out: string[] = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out.map(s => s.trim());
}
/** 支援財政部平台的 M|D 格式，以及含「日期、金額、店名」欄位的一般 CSV */
export function parseCarrierCsv(text: string): InvoiceRow[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  const rows: InvoiceRow[] = [];
  if (lines.some(l => /^M\|/.test(l))) {
    const by: Record<string, InvoiceRow> = {};
    for (const l of lines) {
      const f = l.split('|');
      if (f[0] === 'M') {
        if (/作廢/.test(f[8] || '')) continue;
        const date = normDate(f[3]); const amount = Math.round(Number(f[7]) || 0);
        if (date && amount > 0) { const r = { date, store: f[5] || '未知商店', invoice_no: f[6] || '', amount, items: '' }; rows.push(r); by[r.invoice_no] = r; }
      } else if (f[0] === 'D' && by[f[1]]) { const r = by[f[1]]; r.items += (r.items ? '、' : '') + (f[3] || ''); }
    }
    return rows;
  }
  if (!lines.length) return rows;
  const hd = csvSplit(lines[0]); const fi = (re: RegExp) => hd.findIndex(h => re.test(h));
  const iD = fi(/日期|date/i), iA = fi(/總金額|金額|amount|總計/i), iS = fi(/店名|商店|賣方|名稱|摘要|說明|store/i), iI = fi(/發票號碼|invoice/i), iP = fi(/品項|品名|明細/);
  if (iD < 0 || iA < 0) throw new Error('找不到「日期」與「金額」欄位');
  for (const l of lines.slice(1)) {
    const f = csvSplit(l);
    const r = { date: normDate(f[iD]) || '', amount: Math.round(Number(String(f[iA]).replace(/[,$元NT]/g, '')) || 0), store: iS >= 0 ? f[iS] : '載具消費', invoice_no: iI >= 0 ? f[iI] : '', items: iP >= 0 ? f[iP] : '' };
    if (r.date && r.amount > 0) rows.push(r);
  }
  return rows;
}

/** 匯入時找出已手動 / 自動記過的同一筆（同金額、日期相差 1 天內、還沒有發票號碼） */
export function findMatch(row: InvoiceRow, txs: Tx[], used: Set<string>): Tx | undefined {
  return txs.find(t => !used.has(t.id) && t.kind === 'exp' && !t.invoice_no && t.source !== 'carrier'
    && Number(t.amount) === row.amount && Math.abs(new Date(t.date).getTime() - new Date(row.date).getTime()) <= 86400000);
}

// ---------- 電子發票證明聯左側 QR Code ----------
// 前 77 碼：發票號碼(10) 民國日期(7) 隨機碼(4) 銷售額hex(8) 總額hex(8) 買方統編(8) 賣方統編(8) 加密(24)
export type QrInvoice = { invoice_no: string; date: string; amount: number; seller: string; items: string };
export function parseInvoiceQr(s: string): QrInvoice | null {
  if (!s || s.length < 53 || !/^[A-Z]{2}\d{8}\d{7}/.test(s)) return null;
  const invoice_no = s.slice(0, 10);
  const d = s.slice(10, 17); const date = `${Number(d.slice(0, 3)) + 1911}-${d.slice(3, 5)}-${d.slice(5, 7)}`;
  const amount = parseInt(s.slice(29, 37), 16);
  const seller = s.slice(45, 53);
  let items = '';
  const rest = s.slice(77).split(':');
  // rest: ['', 營業人自行使用區, 品目筆數, 總品目筆數, 編碼, 品名, 數量, 單價, 品名, ...]
  if (rest.length > 5) { const names: string[] = []; for (let i = 5; i < rest.length; i += 3) if (rest[i]) names.push(rest[i]); items = names.join('、'); }
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return { invoice_no, date, amount, seller, items };
}

// ---------- 自動入帳（捷徑 / 推播）的金額解析 ----------
export function parseAmount(input: unknown): number | null {
  if (typeof input === 'number') return input > 0 ? Math.round(input) : null;
  const s = String(input ?? '');
  const m = s.match(/(?:NT\$|NTD|TWD|新台幣|台幣|\$)\s*([\d,]+(?:\.\d+)?)/i) || s.match(/([\d,]+(?:\.\d+)?)\s*元/) || s.match(/([\d,]+(?:\.\d+)?)/);
  if (!m) return null; const n = Math.round(Number(m[1].replace(/,/g, '')));
  return n > 0 ? n : null;
}

/** 本月應該自動入帳、但還沒入帳的固定支出 */
export function dueRecurring(list: Recurring[], txs: Tx[], today: string): { r: Recurring; date: string }[] {
  const ym = today.slice(0, 7); const last = daysIn(ym); const out: { r: Recurring; date: string }[] = [];
  for (const r of list) {
    if (!r.active) continue;
    const date = `${ym}-${pad(Math.min(r.day_of_month, last))}`;
    if (date > today) continue;
    if (txs.some(t => t.recurring_id === r.id && t.date.startsWith(ym))) continue;
    out.push({ r, date });
  }
  return out;
}

/** 雙月繳的固定支出：cfg:rint:<id> 存起算月份（YYYYMM），和它差奇數個月的月份不扣 */
export function recurOff(mb: Record<string, number>, id: string, ym: string): boolean {
  const a = mb[`cfg:rint:${id}`]; if (a == null) return false;
  const m = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)), am = Math.floor(a / 100) * 12 + (a % 100);
  return Math.abs(m - am) % 2 === 1;
}
export const ymNum = (ym: string) => Number(ym.slice(0, 4)) * 100 + Number(ym.slice(5, 7));

/** 快速記帳：「午餐 150」「捷運 30.5」「+薪水 30000」→ 項目、金額、是否收入 */
export function parseQuick(text: string): { name: string; amount: number; inc: boolean } | null {
  let t = text.trim().replace(/[，,]/g, ''); if (!t) return null;
  const inc = /^[+＋]/.test(t); if (inc) t = t.slice(1).trim();
  const m = t.match(/^(.*?)(\d+(?:\.\d+)?)(\D*)$/); // 取最後一個數字當金額（「7-11 50」→ 7-11、50）
  if (!m) return null;
  const amount = Math.round(Number(m[2])); if (!(amount > 0)) return null;
  const name = [m[1].replace(/[$＄]\s*$/, ''), m[3].replace(/^\s*(元|塊)/, '')].map(x => x.trim()).filter(Boolean).join(' ');
  return { name, amount, inc };
}

/** 匯出 CSV（加 BOM，Excel 開中文不會亂碼） */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map(r => r.map(esc).join(',')).join('\r\n');
}

/** 信用卡帳單：cfg:cstmt:<id> 結帳日、cfg:cdue:<id> 繳款截止日（每月幾號） */
export type CardBill = { cut: string; due: string; bill: number; paid: number; left: number; nextCut: string; dueIn: number; rebate: number; rebateDone: boolean };
const dayIn = (ym: string, d: number) => { const [y, m] = ym.split('-').map(Number); const last = new Date(y, m, 0).getDate(); return `${ym}-${String(Math.min(d, last)).padStart(2, '0')}`; };
export function cardBill(a: Account, txs: Tx[], mb: Record<string, number>, today: string): CardBill | null {
  const s = mb[`cfg:cstmt:${a.id}`], d = mb[`cfg:cdue:${a.id}`];
  if (a.type !== 'card' || !s || !d) return null;
  const ym = today.slice(0, 7);
  const cut = dayIn(ym, s) <= today ? dayIn(ym, s) : dayIn(shiftMonth(ym, -1), s);
  const due = dayIn(d > s ? cut.slice(0, 7) : shiftMonth(cut.slice(0, 7), 1), d);
  // 現金回饋（cfg:creb:<id> = 回饋% ×100）：這期每筆消費各自 ×回饋率、去掉小數後加總，從帳單直接折抵
  const rate = (mb[`cfg:creb:${a.id}`] || 0) / 10000;
  const prevCut = dayIn(shiftMonth(cut.slice(0, 7), -1), s);
  let owedAtCut = -Number(a.base), paid = 0, rebate = 0, rebateDone = false;
  for (const r of accountLedger(a, txs)) {
    if (!r.counted) continue;
    if (r.t.date <= cut) {
      owedAtCut -= r.delta;
      if (rate && r.t.kind === 'exp' && r.t.account_id === a.id && r.t.date > prevCut) rebate += Math.floor(Number(r.t.amount) * rate + 1e-9);
    } else if (r.delta > 0) { paid += r.delta; if (r.t.kind === 'inc' && /回饋/.test(r.t.name)) rebateDone = true; }
  }
  const bill = Math.max(0, Math.round(owedAtCut));
  const left = Math.max(0, Math.round(bill - paid - (rebateDone ? 0 : rebate)));
  const dueIn = Math.round((new Date(due + 'T00:00').getTime() - new Date(today + 'T00:00').getTime()) / 864e5);
  return { cut, due, bill, paid: Math.round(paid), left, nextCut: dayIn(shiftMonth(cut.slice(0, 7), 1), s), dueIn, rebate, rebateDone };
}
