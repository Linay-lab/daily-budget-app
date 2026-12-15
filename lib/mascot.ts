// 首頁／開場圖案：預設小豬，或自己上傳的照片（例如家裡的寵物），只存在這台手機
export const K_MASCOT = 'budget-mascot';
export const getMascot = (): string | null => { try { return localStorage.getItem(K_MASCOT); } catch { return null; } };
export function setMascot(v: string | null) {
  try { if (v) localStorage.setItem(K_MASCOT, v); else localStorage.removeItem(K_MASCOT); } catch { throw new Error('手機空間不夠，請換一張小一點的照片'); }
  window.dispatchEvent(new Event('mascot-change'));
}

/** 開場畫面：至少顯示一下下，資料準備好就淡出 */
export function hideSplash() {
  const el = typeof document !== 'undefined' ? document.getElementById('splash') : null;
  if (!el || el.dataset.hiding) return;
  el.dataset.hiding = '1';
  const start = (window as any).__splashAt || 0;
  const wait = Math.max(0, 900 - (Date.now() - start));
  setTimeout(() => { el.classList.add('gone'); setTimeout(() => el.remove(), 450); }, wait);
}
