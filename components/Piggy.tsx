'use client';
import { useEffect, useState } from 'react';
import { PigSvg, Mood } from './PigSvg';
import { getMascot } from '@/lib/mascot';

/** 首頁的小豬撲滿（或自己的寵物照片）：依今天花費比例換表情和台詞 */
export function Piggy({ ratio, over }: { ratio: number; over: boolean }) {
  const mood: Mood = over ? 'sad' : ratio >= 0.8 ? 'worry' : ratio >= 0.4 ? 'ok' : 'happy';
  const [wig, setWig] = useState(0);
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => { const f = () => setImg(getMascot()); f(); window.addEventListener('mascot-change', f); return () => window.removeEventListener('mascot-change', f); }, []);
  const say = { happy: ratio === 0 ? '今天還沒花錢，好棒！' : '今天很省喔！', ok: '節奏剛剛好～', worry: '快用完了，省一點點', sad: '超支了…明天會變少喔' }[mood];
  return (
    <button type="button" className={'piggy ' + mood} key={wig} onClick={() => setWig(w => w + 1)} aria-label={say}>
      <span className="bubble">{say}</span>
      {img ? <span className="pet"><img src={img} alt="" /><i>{{ happy: '♥', ok: '♪', worry: '💧', sad: '💦' }[mood]}</i></span> : <PigSvg mood={mood} />}
    </button>
  );
}
