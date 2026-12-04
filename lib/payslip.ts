// 薪資單 PDF 解析：用文字的位置（x, y）把「項目名稱」和「金額」對起來。
// 適用表格型薪資單：上方一排欄位名稱、下方一排金額（例如：本薪、津貼…合計、勞保費…合計、實領金額）。

export type PdfItem = { str: string; x: number; y: number; w: number };
export type SlipLine = { label: string; amount: number };
export type Payslip = { month: string | null; earnings: SlipLine[]; deductions: SlipLine[]; gross: number | null; deductTotal: number | null; net: number | null; notes: string[] };

const isNum = (s: string) => /^-?[\d,]+(\.\d+)?$/.test(s.replace(/\s/g, '')) && /\d/.test(s);
const toNum = (s: string) => Number(s.replace(/[,\s]/g, ''));
const TITLE = /應\s*發\s*金\s*額|應\s*扣\s*金\s*額|所得稅\s*[．.、]\s*保費|其\s*他\s*扣\s*款|薪資月份|計薪期間/;
const SKIP_LABEL = /姓名|部門|日數|天數|員工|編號|工號/;

type Word = { str: string; x: number; y: number; w: number };

/** 把同一行、相鄰的字合併成詞（很多 PDF 每個字都是獨立一塊） */
/** 有些 PDF 把同一排好幾格的數字放在同一塊（例如「30 30100」），依字寬拆開並估計位置 */
function splitRuns(items: PdfItem[]): PdfItem[] {
  const digitW = (y: number) => {
    const same = items.filter(i => Math.abs(i.y - y) < 1.5 && /^[\d,.]+$/.test(i.str.trim()) && i.str.trim().length > 1);
    const all = same.length ? same : items.filter(i => /^[\d,.]+$/.test(i.str.trim()) && i.str.trim().length > 1);
    return all.length ? all.reduce((s, i) => s + i.w / i.str.trim().length, 0) / all.length : 0;
  };
  const out: PdfItem[] = [];
  for (const it of items) {
    const toks = it.str.trim().split(/\s+/);
    if (toks.length < 2 || !toks.every(t => isNum(t))) { out.push(it); continue; }
    const dw = digitW(it.y) || it.w / it.str.replace(/\s/g, '').length;
    const chars = toks.reduce((s, t) => s + t.length, 0);
    const gap = Math.max(0, (it.w - chars * dw) / (toks.length - 1));
    let x = it.x;
    for (const t of toks) { out.push({ str: t, x, y: it.y, w: t.length * dw }); x += t.length * dw + gap; }
  }
  return out;
}

function toWords(raw: PdfItem[]): Word[] {
  const items = splitRuns(raw.map(i => ({ ...i, str: i.str.normalize('NFKC') })).filter(i => i.str.trim()));
  const lines: Word[][] = [];
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const ln = lines.find(l => Math.abs(l[0].y - it.y) < 1.5); if (ln) ln.push({ ...it }); else lines.push([{ ...it }]);
  }
  const out: Word[] = [];
  for (const ln of lines) {
    ln.sort((a, b) => a.x - b.x);
    let cur: Word | null = null;
    for (const it of ln) {
      const t = it.str.trim(); if (!t) { if (cur) { out.push(cur); cur = null; } continue; }
      const charW = it.w / Math.max(1, t.length);
      if (cur && it.x - (cur.x + cur.w) < Math.max(0.8, charW * 0.25) && !isNum(cur.str) && !isNum(t)) { cur.w = it.x + it.w - cur.x; cur.str += t; }
      else { if (cur) out.push(cur); cur = { str: t, x: it.x, y: it.y, w: it.w }; }
    }
    if (cur) out.push(cur);
  }
  return out;
}

export function parsePayslip(raw: PdfItem[]): Payslip {
  const words = toWords(raw);
  const lineText = (y: number) => words.filter(w => Math.abs(w.y - y) < 1.5).sort((a, b) => a.x - b.x).map(w => w.str).join(' ');
  const allText = [...new Set(words.map(w => Math.round(w.y)))].sort((a, b) => b - a).map(y => lineText(y)).join('\n');
  let month: string | null = null;
  const m = allText.match(/薪資月份[:：]?\s*(\d{2,4})\s*年\s*(\d{1,2})\s*月/) || allText.match(/(\d{3,4})\s*年\s*(\d{1,2})\s*月/);
  if (m) { let y = Number(m[1]); if (y < 1911) y += 1911; month = `${y}-${String(m[2]).padStart(2, '0')}`; }

  // 金額那一排：數字最多的一行
  const nums = words.filter(w => isNum(w.str));
  let rowY = 0, best = 0;
  for (const n of nums) { const c = nums.filter(o => Math.abs(o.y - n.y) < 3).length; if (c > best) { best = c; rowY = n.y; } }
  const row = nums.filter(n => Math.abs(n.y - rowY) < 3).sort((a, b) => a.x - b.x);

  // 欄位名稱：金額上方的文字，去掉跨欄的大標題那一行
  const band = words.filter(w => w.y > rowY + 2 && w.y < rowY + 90);
  const titleYs = new Set(band.filter(w => TITLE.test(lineText(w.y).replace(/\s/g, ''))).map(w => Math.round(w.y)));
  const heads = band.filter(w => !titleYs.has(Math.round(w.y)) && !TITLE.test(w.str));
  // 多行的欄位名稱：不同行、x 範圍重疊的詞屬於同一欄
  const parent = heads.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < heads.length; i++) for (let j = i + 1; j < heads.length; j++) {
    const a = heads[i], b = heads[j]; if (Math.abs(a.y - b.y) < 1.5) continue;
    const ov = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    if (ov > Math.min(a.w, b.w) * 0.5 || Math.abs(a.x - b.x) < 2) parent[find(i)] = find(j);
  }
  const groups = new Map<number, Word[]>();
  heads.forEach((h, i) => { const k = find(i); groups.set(k, [...(groups.get(k) || []), h]); });
  const cols = [...groups.values()].map(g => ({ x0: Math.min(...g.map(w => w.x)), x1: Math.max(...g.map(w => w.x + w.w)), label: g.sort((a, b) => b.y - a.y || a.x - b.x).map(w => w.str).join('').replace(/\s+/g, '') })).sort((a, b) => a.x0 - b.x0);
  // 每一欄的範圍延伸到和左右欄的中點
  const bounds = cols.map((c, i) => ({ ...c, lo: i ? (cols[i - 1].x1 + c.x0) / 2 : -Infinity, hi: i < cols.length - 1 ? (c.x1 + cols[i + 1].x0) / 2 : Infinity }));
  const labelOf = (v: Word) => { const cx = v.x + v.w / 2; return bounds.find(b => cx >= b.lo && cx < b.hi)?.label || ''; };

  const cells = row.map(v => ({ label: labelOf(v), amount: toNum(v.str) }));
  const earnings: SlipLine[] = [], deductions: SlipLine[] = [];
  let gross: number | null = null, deductTotal: number | null = null, net: number | null = null; let section = 0;
  for (const c of cells) {
    if (!c.label || SKIP_LABEL.test(c.label)) continue;
    if (/實領|實發|應領淨額|實付/.test(c.label)) { net = c.amount; continue; }
    if (/應扣合計|扣款合計/.test(c.label)) { deductTotal = c.amount; section = 2; continue; }
    if (/應發合計|應發總額/.test(c.label)) { gross = c.amount; section = 1; continue; }
    if (/合計|小計|總計/.test(c.label)) { if (section === 0) { gross = c.amount; section = 1; } else { deductTotal = c.amount; section = 2; } continue; }
    (section === 0 ? earnings : deductions).push(c);
  }
  if (gross == null && earnings.length) gross = earnings.reduce((s, x) => s + x.amount, 0);
  if (deductTotal == null && deductions.length) deductTotal = deductions.reduce((s, x) => s + x.amount, 0);
  if (net == null && gross != null) net = gross - (deductTotal || 0);
  const notes = allText.split('\n').filter(l => /退休金|備註|說明/.test(l)).map(l => l.replace(/\s+/g, ''));
  return { month, earnings, deductions, gross, deductTotal, net, notes };
}

/** 給收入紀錄的品項說明 */
export const slipItemsText = (p: Payslip) =>
  [p.earnings.map(e => `${e.label} ${e.amount}`).join('、'), p.deductions.length ? '扣：' + p.deductions.map(e => `${e.label} ${e.amount}`).join('、') : ''].filter(Boolean).join('；');
