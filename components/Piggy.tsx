'use client';
import { useState } from 'react';

/** 首頁的小豬撲滿：依今天花費比例換表情 */
export function Piggy({ ratio, over }: { ratio: number; over: boolean }) {
  const mood = over ? 'sad' : ratio >= 0.8 ? 'worry' : ratio >= 0.4 ? 'ok' : 'happy';
  const [wig, setWig] = useState(0);
  const say = { happy: ratio === 0 ? '今天還沒花錢，好棒！' : '今天很省喔！', ok: '節奏剛剛好～', worry: '快用完了，省一點點', sad: '超支了…明天會變少喔' }[mood];
  const ink = '#7a5d55';
  return (
    <button type="button" className={'piggy ' + mood} key={wig} onClick={() => setWig(w => w + 1)} aria-label={say}>
      <span className="bubble">{say}</span>
      <svg viewBox="0 0 120 100" width="92" height="77" aria-hidden="true">
        {mood === 'happy' && <g className="coin"><circle cx="62" cy="8" r="7" fill="#f3d48b" stroke="#c9a24f" strokeWidth="1.6" /><path d="M62 4.5v7" stroke="#c9a24f" strokeWidth="1.6" strokeLinecap="round" /></g>}
        {/* 尾巴 */}
        <path d="M16 56c-8-2-9-10-3-11 5-1 4 7-1 6" fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round" />
        {/* 腳 */}
        <rect x="32" y="76" width="11" height="14" rx="5" fill="#eab8ad" stroke={ink} strokeWidth="2" />
        <rect x="74" y="76" width="11" height="14" rx="5" fill="#eab8ad" stroke={ink} strokeWidth="2" />
        {/* 耳朵 */}
        <path d="M40 30 L36 12 L54 24Z" fill="#eab8ad" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        <path d="M76 24 L92 13 L88 31Z" fill="#eab8ad" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
        {/* 身體 */}
        <ellipse cx="60" cy="56" rx="44" ry="32" fill="#f6d9d2" stroke={ink} strokeWidth="2.2" />
        <rect x="52" y="25.5" width="18" height="4" rx="2" fill={ink} opacity=".75" />
        {/* 臉頰 */}
        <ellipse cx="40" cy="64" rx="6" ry="3.6" fill="#ef9f95" opacity=".55" />
        <ellipse cx="94" cy="64" rx="6" ry="3.6" fill="#ef9f95" opacity=".55" />
        {/* 鼻子 */}
        <ellipse cx="96" cy="54" rx="11" ry="9" fill="#eab8ad" stroke={ink} strokeWidth="2" />
        <ellipse cx="92.5" cy="54" rx="2" ry="3" fill={ink} /><ellipse cx="99.5" cy="54" rx="2" ry="3" fill={ink} />
        {/* 眼睛 */}
        {mood === 'happy' && <><path d="M54 50q5-6 10 0" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" /><path d="M74 50q5-6 10 0" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" /></>}
        {mood === 'ok' && <><circle cx="59" cy="49" r="3.4" fill={ink} /><circle cx="79" cy="49" r="3.4" fill={ink} /><circle cx="60.2" cy="47.8" r="1.1" fill="#fff" /><circle cx="80.2" cy="47.8" r="1.1" fill="#fff" /></>}
        {mood === 'worry' && <><circle cx="59" cy="50" r="3.2" fill={ink} /><circle cx="79" cy="50" r="3.2" fill={ink} /><path d="M53 42l9 3M85 42l-9 3" stroke={ink} strokeWidth="2" strokeLinecap="round" /><path d="M104 36q3 5 0 8q-3-3 0-8z" fill="#a9cde0" /></>}
        {mood === 'sad' && <><path d="M54 47l9 5M54 52l9-5" stroke={ink} strokeWidth="2.4" strokeLinecap="round" /><path d="M75 47l9 5M75 52l9-5" stroke={ink} strokeWidth="2.4" strokeLinecap="round" /><path d="M58 58q3 6 0 9q-3-3 0-9z" fill="#a9cde0" className="tear" /></>}
        {/* 嘴巴 */}
        {mood === 'happy' && <path d="M65 60q4 5 8 0" fill="#e58c84" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
        {mood === 'ok' && <path d="M66 60q3 3 6 0" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
        {mood === 'worry' && <path d="M65 62q4-2 8 0" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
        {mood === 'sad' && <path d="M65 63q4-5 8 0" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
      </svg>
    </button>
  );
}
