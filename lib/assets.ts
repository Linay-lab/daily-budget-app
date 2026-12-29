// 外幣帳戶、保險、貸款：資料存在 budget.assets（data 是 JSON）
import { shiftMonth } from './logic';

export type Asset = { id: string; kind: 'policy' | 'loan' | 'fx'; name: string; data: any; file_path: string | null; created_at?: string };
export const CUR: Record<string, string> = { TWD: '台幣', USD: '美元', JPY: '日圓', EUR: '歐元', AUD: '澳幣', CNY: '人民幣', GBP: '英鎊', HKD: '港幣', KRW: '韓元', SGD: '新幣', THB: '泰銖' };
export const FREQ: Record<number, string> = { 1: '月繳', 3: '季繳', 6: '半年繳', 12: '年繳' };

const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) - (Number(b.slice(8, 10)) < Number(a.slice(8, 10)) ? 1 : 0);

/** 保單：從生效日、繳別、繳費年期算出已繳幾期、還剩幾期、每月平均 */
export type PolicyData = { insurer?: string; currency: string; premium: number; freq: number; years: number; start: string; sum?: number; value?: number; recurring_id?: string; note?: string };
export function policyCalc(p: PolicyData, today: string) {
  const total = Math.max(1, Math.round((p.years * 12) / (p.freq || 12)));
  const started = p.start && p.start <= today;
  const paid = !started ? 0 : Math.min(total, Math.floor(monthsBetween(p.start, today) / (p.freq || 12)) + 1);
  const left = total - paid;
  const nextIdx = paid < total ? paid : -1; // 第幾期（0 起算）
  const nextDue = nextIdx >= 0 && p.start ? `${shiftMonth(p.start.slice(0, 7), nextIdx * (p.freq || 12))}-${p.start.slice(8, 10)}` : null;
  const endYm = p.start ? shiftMonth(p.start.slice(0, 7), (total - 1) * (p.freq || 12)) : null;
  return { total, paid, left, paidAmt: paid * p.premium, leftAmt: left * p.premium, monthly: p.premium / (p.freq || 12), nextDue, endYm };
}

/** 貸款：從某天的餘額開始，扣掉之後每期還款裡的本金（有填利率就扣利息） */
export type LoanData = { balance0: number; asOf: string; monthly: number; rate?: number; recurring_id?: string };
export function loanCalc(l: LoanData, payments: number[]) {
  const r = (l.rate || 0) / 100 / 12; let bal = l.balance0;
  for (const p of payments) bal = Math.max(0, bal - (p - bal * r));
  let n = 0, b = bal; if (l.monthly > 0) while (b > 0.5 && n < 600) { const prin = l.monthly - b * r; if (prin <= 0) { n = Infinity; break; } b -= prin; n++; }
  return { balance: Math.round(bal), monthsLeft: n, paidCount: payments.length };
}

/** 從保單 PDF 的文字猜：保險公司、幣別、保費、繳別、繳費年期、生效日、保額（猜不到的留空，讓使用者確認） */
export function parsePolicy(text: string): Partial<PolicyData> & { name?: string } {
  const t = text.normalize('NFKC').replace(/[ \t\u3000]+/g, ' ');
  const out: Partial<PolicyData> & { name?: string } = {};
  const num = (s: string) => Number(s.replace(/,/g, ''));
  const ins = t.match(/([\u4e00-\u9fa5A-Za-z]{2,10}(?:人壽|產物))(?:保險股份有限公司|保險公司)?/); if (ins) out.insurer = ins[1];
  const kind = t.match(/保險種類\s*([\u4e00-\u9fa5A-Za-z0-9]{2,30})/);
  const nm = kind ? null : t.match(/([\u4e00-\u9fa5A-Za-z0-9]{2,30}?(?:終身壽險|定期壽險|壽險|醫療保險|健康保險|儲蓄保險|年金保險|傷害保險|保險))(?![\u4e00-\u9fa5]*公司)/);
  if (kind) out.name = (out.insurer && !kind[1].startsWith(out.insurer) ? out.insurer : '') + kind[1].replace(/保險$/, '') + (/(保險|險)$/.test(kind[1]) ? '' : '保險');
  else if (nm) out.name = nm[1];
  // 保費：依可信度排順序找，金額前面可能有 NTD／USD／新臺幣／美元
  const C = '(NTD|TWD|NT\\$|新臺幣|新台幣|台幣|USD|US\\$|美元|美金|AUD|澳幣|JPY|日圓|CNY|人民幣)?\\s*';
  const pats = ['保險費合計', '應繳保險費', '應繳保費', '合計', '每期保險費', '每期保費', '首期保險費', '首期保費', '折扣後保費', '年繳保費', '月繳保費', '主約保費', '保險費'];
  let curTag = '';
  for (const k of pats) {
    const m = t.match(new RegExp(k + '[^\\d\\n]{0,10}?' + C + '([\\d,]+(?:\\.\\d+)?)'));
    if (m && num(m[2]) >= 100) { out.premium = num(m[2]); curTag = m[1] || ''; break; }
  }
  const curOf = (s: string) => /USD|US\$|美元|美金/i.test(s) ? 'USD' : /AUD|澳幣/i.test(s) ? 'AUD' : /JPY|日圓|日幣/i.test(s) ? 'JPY' : /CNY|人民幣|RMB/i.test(s) ? 'CNY' : /NTD|TWD|NT\$|臺幣|台幣/i.test(s) ? 'TWD' : '';
  out.currency = curOf(curTag) || (() => { // 沒寫在保費旁邊：看整頁哪個幣別出現最多
    const cnt = (re: RegExp) => (t.match(re) || []).length;
    const c = [['TWD', cnt(/NTD|新臺幣|新台幣/g)], ['USD', cnt(/USD|美元|美金/g)], ['AUD', cnt(/AUD|澳幣/g)], ['JPY', cnt(/JPY|日圓/g)]] as [string, number][];
    c.sort((a, b) => b[1] - a[1]); return c[0][1] > 0 ? c[0][0] : 'TWD';
  })();
  const fq = t.match(/半年繳|年繳|季繳|月繳/); if (fq) out.freq = { 年繳: 12, 半年繳: 6, 季繳: 3, 月繳: 1 }[fq[0]];
  const yr = t.match(/繳費(?:年期|期間|年限)[^\d]{0,8}(\d{1,2})\s*年/) || t.match(/(\d{1,2})\s*年(?:期|繳費)/); if (yr && Number(yr[1]) <= 40) out.years = Number(yr[1]);
  const ymd = (y: number, m: number, d: number) => { if (y < 1911) y += 1911; return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : undefined; };
  const dt = t.match(/(?:契約生效日|保單生效日|生效日期|生效日|契約始期|保險始期|投保始期)[^\d]{0,10}(?:民國)?\s*(\d{2,4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})/)
    || t.match(/(?:收費日期|繳費日期)[^\d]{0,6}(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (dt) out.start = ymd(Number(dt[1]), Number(dt[2]), Number(dt[3]));
  else { const c7 = t.match(/(?:開立日期|填發日期|要保日期)[^\d]{0,4}(\d{3})(\d{2})(\d{2})/); if (c7) out.start = ymd(Number(c7[1]), Number(c7[2]), Number(c7[3])); }
  const sm = t.match(/(?:保險金額|基本保額|主約保額|保額)[^\d]{0,10}?(?:NTD|USD|新臺幣|美元)?\s*([\d,]+(?:\.\d+)?)\s*(萬)?/); if (sm) out.sum = num(sm[1]) * (sm[2] ? 10000 : 1);
  return out;
}

/** 看保單內容判斷是哪一種保險，附一句白話說明（可能同時有主約和附約） */
const TYPES: [RegExp, string, string][] = [
  [/投資型|變額/, '投資型保單', '保費有一部分拿去投資，價值會漲跌。'],
  [/年金/, '年金險', '偏向存錢、退休後領年金。'],
  [/利率變動|利變|增額|還本|儲蓄/, '儲蓄型壽險', '繳完會累積保單價值，之後解約或領回可以拿回錢。'],
  [/定期壽險/, '定期壽險', '約定期間內身故才理賠，保費便宜、到期不退錢。'],
  [/終身壽險/, '終身壽險', '身故理賠給受益人，保障一輩子。'],
  [/實支實付|住院醫療|醫療(?:保險|險)|手術/, '醫療險', '住院、手術花的醫藥費可以申請理賠。'],
  [/癌症|防癌/, '癌症險', '確診癌症、癌症治療可以理賠。'],
  [/重大疾病|重大傷病|重疾/, '重大疾病險', '得到重大疾病一次給一筆錢。'],
  [/意外|傷害保險|傷害險|傷害醫療/, '意外險', '意外受傷、意外身故殘廢可以理賠。'],
  [/長期照顧|長照|失能(?:扶助|保險|險)/, '長照／失能險', '需要長期照顧或失能時按月給付。'],
];
export function policyTypes(text: string): { label: string; desc: string }[] {
  const t = text.normalize('NFKC'); const out: { label: string; desc: string }[] = [];
  for (const [re, label, desc] of TYPES) if (re.test(t) && !out.some(o => o.label === label)) out.push({ label, desc });
  if (out.some(o => o.label === '儲蓄型壽險')) return out.filter(o => o.label !== '終身壽險');
  return out;
}
