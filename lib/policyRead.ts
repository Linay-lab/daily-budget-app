'use client';
// 讀保單：PDF 有文字就直接取；照片或掃描 PDF 用 OCR（tesseract，繁中＋英數，在手機上跑，檔案不會傳出去）
// 保單 PDF 常常一百多頁（條款、銷售文件），只挑「保費、生效日、要保人」最多的那幾頁來看，才不會被條款裡的字誤導

const KEY = /保險費|保費|生效|繳別|繳費|年期|保額|要保人|被保險人|被保人|送金單|保險單號|契約/g;
const score = (t: string) => (t.match(KEY) || []).length;

async function ocr(images: (HTMLCanvasElement | Blob)[], onProgress?: (p: number) => void): Promise<string[]> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['chi_tra', 'eng'], 1, { logger: m => { if (m.status === 'recognizing text' && onProgress) onProgress(m.progress); } });
  const out: string[] = [];
  for (const img of images) { const r = await worker.recognize(img as any); out.push(r.data.text.replace(/(?<=[\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])/g, '')); }
  await worker.terminate();
  return out;
}

async function openPdf(data: ArrayBuffer, password: string) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  return pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), password: password || undefined, cMapUrl: '/cmaps/', cMapPacked: true }).promise;
}

/** 回傳保單裡最重要那幾頁的文字；PDF 有密碼會丟 PasswordException */
export async function readPolicyText(file: { name: string; type: string; data: ArrayBuffer }, password = '', onProgress?: (p: number, msg?: string) => void): Promise<string> {
  const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
  if (!isPdf) return (await ocr([new Blob([file.data], { type: file.type })], p => onProgress?.(p)))[0];
  const doc = await openPdf(file.data, password);
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const items = (tc.items as any[]).filter(i => i.str).map(i => ({ s: i.str as string, x: i.transform[4], y: i.transform[5] }));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    pages.push(items.map(i => i.s).join(' '));
    if (p % 10 === 0) onProgress?.(p / doc.numPages, `讀取第 ${p}/${doc.numPages} 頁`);
  }
  const textChars = pages.join('').replace(/\s/g, '').length;
  if (textChars >= 40 * Math.min(doc.numPages, 3)) {
    // 取分數最高的 2 頁（通常是保單首頁／送金單）
    const ranked = pages.map((t, i) => ({ t, i, s: score(t) })).sort((a, b) => b.s - a.s);
    const best = ranked.slice(0, 2).filter((r, k) => k === 0 || r.s >= ranked[0].s * 0.6).sort((a, b) => a.i - b.i);
    await doc.destroy();
    return best.map(b => b.t).join('\n');
  }
  // 掃描的 PDF：前 3 頁轉圖片再辨識，取分數最高的
  const canvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= Math.min(3, doc.numPages); p++) {
    const page = await doc.getPage(p); const vp = page.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise; canvases.push(c);
  }
  await doc.destroy();
  const texts = await ocr(canvases, p => onProgress?.(p, `辨識文字中 ${Math.round(p * 100)}%`));
  const r = texts.sort((a, b) => score(b) - score(a)); return r.filter((x, k) => k === 0 || score(x) >= score(r[0]) * 0.6).slice(0, 2).join('\n');
}
