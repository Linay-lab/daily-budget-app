import assert from 'node:assert/strict';
import { planMonth, balance, parseCarrierCsv, parseInvoiceQr, parseAmount, findMatch, dueRecurring, normDate } from '../lib/logic.ts';
const tx = (o: any) => ({ id: Math.random().toString(), kind: 'exp', source: 'manual', excluded: false, name: '', ...o });
// 每日預算
const p = planMonth('2026-11', 30000, [tx({ date: '2026-11-01', amount: 3000 })], {});
assert.equal(p[0].budget, 1000); assert.equal(p[1].budget, Math.round(27000 / 29));
const p2 = planMonth('2026-11', 30000, [], { '2026-11-30': 3000 });
assert.equal(p2[0].budget, 931); assert.equal(p2[29].budget, 3000); assert.equal(p2[29].auto, false);
// 排除不算預算
assert.equal(planMonth('2026-11', 30000, [tx({ date: '2026-11-01', amount: 3000, excluded: true })], {})[1].budget, Math.round(30000 / 29));
// 餘額
const acc = { id: 'b', name: 'b', type: 'bank', base: 10000, base_date: '2026-11-01', base_ts: '2026-11-01T10:00:00Z' } as any;
const txs = [tx({ date: '2026-11-01', amount: 500, account_id: 'b', created_at: '2026-11-01T09:00:00Z' }), tx({ date: '2026-11-01', amount: 200, account_id: 'b', created_at: '2026-11-01T11:00:00Z' }), tx({ date: '2026-11-02', amount: 2000, kind: 'xfer', account_id: 'b', to_account_id: 'c' }), tx({ date: '2026-11-03', amount: 30000, kind: 'inc', account_id: 'b' })];
assert.equal(balance(acc, txs), 10000 - 200 - 2000 + 30000);
// CSV
const rows = parseCarrierCsv('M|手機條碼|/ABC|20261201|123|統一超商|AB12345678|65|開立|\nD|AB12345678|65|鮮奶\nD|AB12345678|0|吸管\nM|手機條碼|/ABC|20261202|1|X|AB00000001|10|作廢|');
assert.equal(rows.length, 1); assert.equal(rows[0].items, '鮮奶、吸管'); assert.equal(rows[0].date, '2026-12-01');
const g = parseCarrierCsv('發票日期,商店名稱,發票號碼,總金額\n115/12/03,全家,CD11112222,"1,234"');
assert.equal(g[0].date, '2026-12-03'); assert.equal(g[0].amount, 1234);
assert.equal(normDate('1151203'), '2026-12-03');
// 配對
const m = findMatch({ date: '2026-12-02', store: 'x', invoice_no: 'A', amount: 65, items: '' }, [tx({ id: 'm1', date: '2026-12-01', amount: 65 })] as any, new Set());
assert.equal(m?.id, 'm1');
// QR：AB12345678 1151201 1234 銷售額 0000003C 總額 00000041 買方 00000000 賣方 12345678 + 24 加密
const qr = 'AB12345678' + '1151201' + '1234' + '0000003C' + '00000041' + '00000000' + '12345678' + 'X'.repeat(24) + ':**********:2:2:1:鮮奶:1:60:吸管:1:5';
const q = parseInvoiceQr(qr)!; assert.equal(q.amount, 65); assert.equal(q.date, '2026-12-01'); assert.equal(q.items, '鮮奶、吸管'); assert.equal(q.seller, '12345678');
// 金額
assert.equal(parseAmount('NT$1,250.00'), 1250); assert.equal(parseAmount('您以信用卡消費新台幣 380 元'), 380); assert.equal(parseAmount(99), 99);
// 固定支出
const d = dueRecurring([{ id: 'r', name: '房租', amount: 15000, category: '居家', account_id: null, day_of_month: 31, active: true }], [], '2026-11-30');
assert.equal(d[0].date, '2026-11-30');
assert.equal(dueRecurring([{ id: 'r', name: '房租', amount: 1, category: '居家', account_id: null, day_of_month: 5, active: true }], [tx({ recurring_id: 'r', date: '2026-11-05' })] as any, '2026-11-30').length, 0);
// 固定支出不算在單日、今天之後平均
const pf = planMonth('2026-11', 30000, [tx({ date: '2026-11-01', amount: 15000, source: 'recurring' })], {}, { today: '2026-11-10', fixed: 15000 });
assert.equal(pf[0].spent, 0); assert.equal(pf[0].budget, 500); assert.equal(pf[10].budget, 750); assert.equal(pf[25].budget, 750);
console.log('all logic tests passed');
