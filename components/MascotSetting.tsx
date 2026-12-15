'use client';
import { useEffect, useRef, useState } from 'react';
import { PigSvg } from './PigSvg';
import { getMascot, setMascot } from '@/lib/mascot';
import { Modal, useToast } from './ui';

/** 設定：首頁和開場的圖案，可換成自己寵物的照片（拖曳、縮放後裁成圓形） */
export function MascotSetting() {
  const toast = useToast();
  const [cur, setCur] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0, z: 1 });
  const [nat, setNat] = useState({ w: 1, h: 1 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setCur(getMascot()); }, []);
  const V = 240; // 預覽圓的大小
  const base = Math.max(V / nat.w, V / nat.h); // 填滿圓形的最小比例
  const sc = base * pos.z;
  const clamp = (x: number, y: number, z = pos.z) => {
    const w = nat.w * base * z, h = nat.h * base * z;
    return { x: Math.min(0, Math.max(V - w, x)), y: Math.min(0, Math.max(V - h, y)), z };
  };

  function pick(f?: File) {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const im = new Image();
      im.onload = () => { setNat({ w: im.naturalWidth, h: im.naturalHeight }); const b = Math.max(V / im.naturalWidth, V / im.naturalHeight); setPos({ x: (V - im.naturalWidth * b) / 2, y: (V - im.naturalHeight * b) / 2, z: 1 }); setSrc(String(r.result)); };
      im.src = String(r.result);
    };
    r.readAsDataURL(f);
  }
  function save() {
    if (!src) return;
    const im = new Image();
    im.onload = () => {
      const N = 360, k = N / V; const c = document.createElement('canvas'); c.width = N; c.height = N;
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
      g.drawImage(im, pos.x * k, pos.y * k, nat.w * sc * k, nat.h * sc * k);
      try { setMascot(c.toDataURL('image/jpeg', 0.85)); setCur(getMascot()); setSrc(null); toast('已換成你的照片'); } catch (e: any) { toast(e.message); }
    };
    im.src = src;
  }

  return (
    <div>
      <div className="row" style={{ gap: 14, alignItems: 'center' }}>
        <span className="mascot-prev">{cur ? <img src={cur} alt="目前的圖案" /> : <PigSvg size={64} />}</span>
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="pri" onClick={() => fileRef.current?.click()}>{cur ? '換一張照片' : '用自己的照片'}</button>
          {cur && <button type="button" onClick={() => { setMascot(null); setCur(null); toast('已換回小豬'); }}>換回小豬</button>}
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <p className="note">會出現在打開 App 的畫面和首頁預算卡片上。照片只存在這台手機，不會上傳。</p>

      <Modal title="調整照片" open={!!src} onClose={() => setSrc(null)}>
        <p className="muted small" style={{ marginTop: 0 }}>拖曳移動位置，下面的滑桿放大縮小。</p>
        <div className="crop" style={{ width: V, height: V }}
          onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={e => { const d = drag.current; if (!d) return; setPos(clamp(d.px + e.clientX - d.x, d.py + e.clientY - d.y)); }}
          onPointerUp={() => { drag.current = null; }}>
          {src && <img src={src} alt="" draggable={false} style={{ width: nat.w * sc, height: nat.h * sc, transform: `translate(${pos.x}px, ${pos.y}px)` }} />}
        </div>
        <input type="range" min="1" max="3" step="0.01" value={pos.z} aria-label="縮放" style={{ width: '100%', marginTop: 12 }}
          onChange={e => { const z = Number(e.target.value); const cx = V / 2, cy = V / 2; const r = z / pos.z; setPos(clamp(cx - (cx - pos.x) * r, cy - (cy - pos.y) * r, z)); }} />
        <div className="row end" style={{ marginTop: 12 }}><button type="button" onClick={() => setSrc(null)}>取消</button><button type="button" className="pri" onClick={save}>使用這張</button></div>
      </Modal>
    </div>
  );
}
