'use client';
// 讀保單：PDF 有文字就直接取；照片或掃描 PDF 用 OCR（tesseract，繁中＋英數，在手機上跑，檔案不會傳出去）
import { readPdf } from '@/components/PayslipImport';

async function ocr(images: (HTMLCanvasElement | File)[], onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(['chi_tra', 'eng'], 1, { logger: m => { if (m.status === 'recognizing text' && onProgress) onProgress(m.progress); } });
  let text = '';
  for (const img of images) { const r = await worker.recognize(img as any); text += '\n' + r.data.text; }
  await worker.terminate();
  // OCR 會在中文字之間插空白，拿掉
  return text.replace(/(?<=[\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])/g, '');
}

async function pdfPages(file: File, password: string, max = 3): Promise<HTMLCanvasElement[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), password: password || undefined, cMapUrl: '/cmaps/', cMapPacked: true }).promise;
  const out: HTMLCanvasElement[] = [];
  for (let p = 1; p <= Math.min(max, doc.numPages); p++) {
    const page = await doc.getPage(p); const vp = page.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise; out.push(c);
  }
  await doc.destroy();
  return out;
}

/** 回傳保單的文字；PDF 有密碼會丟 PasswordException */
export async function readPolicyText(file: File, password = '', onProgress?: (p: number) => void): Promise<string> {
  const isPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
  if (isPdf) {
    const items = await readPdf(file, password);
    const text = items.sort((x, y) => y.y - x.y || x.x - y.x).map(i => i.str).join(' ');
    if (text.replace(/\s/g, '').length >= 40) return text;
    return ocr(await pdfPages(file, password), onProgress); // 掃描的 PDF
  }
  return ocr([file], onProgress);
}
