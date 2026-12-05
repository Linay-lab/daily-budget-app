'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import JsBarcode from 'jsbarcode';
import { useData } from '@/lib/store';
import { AccountSelect } from './Pickers';
import { useAsync } from './ui';

// 內建背景（不用圖片檔）
const PRESETS: { id: string; name: string; css: string }[] = [
  { id: 'milk', name: '奶茶', css: 'linear-gradient(160deg,#d8c7ad,#a99882)' },
  { id: 'mist', name: '霧藍', css: 'linear-gradient(160deg,#c3ccd6,#8a9bab)' },
  { id: 'sage', name: '鼠尾草', css: 'linear-gradient(160deg,#c9d3c4,#8fa392)' },
  { id: 'bean', name: '豆沙', css: 'linear-gradient(160deg,#e3cbc4,#c4a29a)' },
  { id: 'lilac', name: '灰紫', css: 'linear-gradient(160deg,#d6cfdd,#a397ad)' },
  { id: 'dots', name: '圓點', css: 'radial-gradient(circle at 12px 12px,rgba(255,255,255,.55) 3px,transparent 4px) 0 0/28px 28px,linear-gradient(160deg,#d8c7ad,#b8a48c)' },
  { id: 'grid', name: '格紋', css: 'linear-gradient(rgba(255,255,255,.35) 1px,transparent 1px) 0 0/22px 22px,linear-gradient(90deg,rgba(255,255,255,.35) 1px,transparent 1px) 0 0/22px 22px,linear-gradient(160deg,#c3ccd6,#8a9bab)' },
  { id: 'night', name: '夜空', css: 'radial-gradient(circle at 20% 30%,rgba(255,255,255,.8) 1px,transparent 2px) 0 0/60px 60px,radial-gradient(circle at 70% 70%,rgba(255,255,255,.6) 1px,transparent 2px) 0 0/90px 90px,linear-gradient(170deg,#2b3445,#4a4560)' },
];
const K_BG = 'budget-carrier-bg';      // 選了哪個背景
const K_IMG = 'budget-carrier-img';    // 自己匯入的圖片（只存在這台裝置）

/** 把圖片縮小成手機螢幕大小的 JPEG，存在瀏覽器裡 */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const s = Math.min(1, 1080 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

/** 全螢幕載具畫面：蓋住整個 App，不會露出預算金額 */
export function CarrierScreen({ open, onClose }: { open: boolean; onClose: () => void }) {
  const D = useData(); const run = useAsync();
  const svg = useRef<SVGSVGElement>(null);
  const [code, setCode] = useState(D.profile?.carrier_code || '');
  const valid = /^\/[0-9A-Z.+\-]{7}$/.test(code);
  const saved = !!D.profile?.carrier_code && /^\/[0-9A-Z.+\-]{7}$/.test(D.profile.carrier_code);
  const [bg, setBg] = useState('milk'); const [img, setImg] = useState<string | null>(null);
  const [picker, setPicker] = useState(false); const [quick, setQuick] = useState(false);
  const [qAmt, setQAmt] = useState(''); const [qCat, setQCat] = useState('超商'); const [qAcct, setQAcct] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    try { setBg(localStorage.getItem(K_BG) || 'milk'); setImg(localStorage.getItem(K_IMG)); const v = localStorage.getItem('budget-last-exp'); setQAcct(v && D.accounts.some(a => a.id === v) ? v : D.accounts.find(a => a.type === 'cash')?.id || ''); } catch { /* */ }
    setQuick(false); setPicker(false); setQAmt('');
    document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open && saved && svg.current) JsBarcode(svg.current, D.profile!.carrier_code!, { format: 'CODE39', width: 2.4, height: 100, displayValue: true, fontSize: 20, margin: 14, background: '#ffffff', lineColor: '#000000' });
  }, [open, saved, D.profile?.carrier_code, quick, picker]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || typeof document === 'undefined') return null;
  const pick = (id: string) => { setBg(id); try { localStorage.setItem(K_BG, id); } catch { /* */ } };
  const background = bg === 'custom' && img ? `center/cover no-repeat url(${img})` : (PRESETS.find(p => p.id === bg) || PRESETS[0]).css;

  return createPortal(
    <div className="carrier" style={{ background }} role="dialog" aria-modal="true" aria-label="手機條碼載具">
      <div className="carrier-top">
        <button type="button" className="c-btn" onClick={onClose} aria-label="關閉">✕</button>
        {saved && <button type="button" className="c-btn" onClick={() => setPicker(!picker)}>換背景</button>}
      </div>

      {!saved ? (
        <form className="carrier-card" onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (valid) run(() => D.saveProfile({ carrier_code: code }), '已儲存手機條碼'); }}>
          <h2>設定手機條碼</h2>
          <label>你的手機條碼（/ 開頭共 8 碼）<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="/ABC+123" autoCapitalize="characters" /></label>
          {code && !valid && <p className="note warn-t">格式應為 / 加 7 個英數字或 + - . 符號</p>}
          <button className="pri block" disabled={!valid}>儲存並顯示</button>
        </form>
      ) : (
        <div className="carrier-mid">
          <div className="carrier-code"><svg ref={svg} /></div>
          <p className="carrier-hint">請店員掃描（亮度可以調高一點）</p>
        </div>
      )}

      {saved && picker && (
        <div className="carrier-sheet">
          <div className="bg-grid">
            {PRESETS.map(p => <button type="button" key={p.id} className="bg-sw" aria-pressed={bg === p.id} style={{ background: p.css }} onClick={() => pick(p.id)}><span>{p.name}</span></button>)}
            {img && <button type="button" className="bg-sw" aria-pressed={bg === 'custom'} style={{ background: `center/cover url(${img})` }} onClick={() => pick('custom')}><span>我的圖片</span></button>}
          </div>
          <label className="file-btn">{img ? '換一張自己的圖片' : '匯入自己的圖片'}<input type="file" accept="image/*" onChange={async e => {
            const f = e.target.files?.[0]; if (!f) return; setErr('');
            try { const d = await shrink(f); localStorage.setItem(K_IMG, d); setImg(d); pick('custom'); } catch { setErr('圖片太大或無法讀取，請換一張試試。'); }
          }} /></label>
          {img && <button type="button" className="link" onClick={() => { try { localStorage.removeItem(K_IMG); } catch { /* */ } setImg(null); if (bg === 'custom') pick('milk'); }}>移除我的圖片</button>}
          {err && <p className="note warn-t">{err}</p>}
          <p className="note">自己的圖片只存在這台手機，不會上傳。</p>
          <button type="button" className="pri block" onClick={() => setPicker(false)}>完成</button>
        </div>
      )}

      {saved && !picker && (quick ? (
        <form className="carrier-sheet" onSubmit={async e => {
          e.preventDefault(); e.stopPropagation(); const a = Number(qAmt); if (!(a > 0)) return;
          const ok = await run(() => D.addTx({ date: D.today, amount: a, name: '載具消費', category: qCat, account_id: qAcct || null, kind: 'exp', source: 'manual' }), `已記 ${a} 元，匯入載具時會自動補上店名`);
          if (ok) { try { if (qAcct) localStorage.setItem('budget-last-exp', qAcct); } catch { /* */ } onClose(); }
        }}>
          <div className="amt-in"><span>$</span><input type="number" inputMode="numeric" min="1" placeholder="結帳金額" value={qAmt} onChange={e => setQAmt(e.target.value)} aria-label="結帳金額" autoFocus /></div>
          <div className="chips">{D.cats.map(c => <button type="button" key={c} className="chip" aria-pressed={qCat === c} onClick={() => setQCat(c)}>{c}</button>)}</div>
          <AccountSelect value={qAcct} onChange={setQAcct} />
          <div className="row"><button type="button" onClick={() => setQuick(false)}>取消</button><button className="pri grow" disabled={!(Number(qAmt) > 0)}>記一筆</button></div>
        </form>
      ) : (
        <div className="carrier-bottom"><button type="button" className="c-btn wide" onClick={() => setQuick(true)}>結帳完了，記一筆</button></div>
      ))}
    </div>,
    document.body,
  );
}
