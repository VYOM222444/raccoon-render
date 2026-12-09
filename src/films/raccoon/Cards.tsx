// The "What would you do?" ending: three answer cards and a "Comment" card that pop in on their words (our own
// design: brand orange, rounded, heavy white type with a dark outline like the captions). They sit between 20% and
// 60% of the height, clear of the captions at 70.6%.
import React from 'react';

export interface CardTimes { q: number; a: number; b: number; c: number; comment: number }

const pop = (t: number, at: number) => {
  // a 0.25 s pop with a small overshoot (scale 0 -> 1.08 -> 1)
  const k = Math.max(0, Math.min(1, (t - at) / 0.25));
  if (k <= 0) return 0;
  const s = 1 - Math.pow(1 - k, 3);
  return s + 0.08 * Math.sin(Math.PI * k);
};

const Card: React.FC<{ letter: string; text: string; color: string; top: number; scale: number }> = ({ letter, text, color, top, scale }) =>
  scale <= 0 ? null : (
    <div style={{ position: 'absolute', left: 90, right: 90, top, height: 150, transform: `scale(${scale})`, transformOrigin: 'center', display: 'flex', alignItems: 'center', background: '#fff8ee', border: '9px solid #17121a', borderRadius: 40, boxShadow: '0 12px 0 rgba(23,18,26,0.55)' }}>
      <div style={{ width: 112, height: 112, marginLeft: 18, borderRadius: 56, background: color, border: '7px solid #17121a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Fredoka', fontWeight: 700, fontSize: 80, color: '#fff', WebkitTextStroke: '5px #17121a', paintOrder: 'stroke fill' }}>{letter}</div>
      <div style={{ marginLeft: 28, fontFamily: 'Fredoka', fontWeight: 700, fontSize: 64, lineHeight: 1.0, color: '#17121a' }}>{text}</div>
    </div>
  );

export function cards(T: CardTimes) {
  return (t: number) => {
    if (t < T.q) return null;
    const q = pop(t, T.q);
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        {q > 0 ? (
          <div style={{ position: 'absolute', left: 0, right: 0, top: 320, textAlign: 'center', whiteSpace: 'nowrap', transform: `scale(${q})`, fontFamily: 'Fredoka', fontWeight: 700, fontSize: 86, color: '#FF9500', WebkitTextStroke: '14px #17121a', paintOrder: 'stroke fill', textShadow: '0 8px 0 rgba(23,18,26,0.6)' }}>
            WHAT WOULD YOU DO?
          </div>
        ) : null}
        <Card letter="A" text="Pick her up" color="#FF9500" top={480} scale={pop(t, T.a)} />
        <Card letter="B" text="Keep driving" color="#1fb5a8" top={660} scale={pop(t, T.b)} />
        <Card letter="C" text={"Pretend you don't know her"} color="#ff4f8a" top={840} scale={pop(t, T.c)} />
        {pop(t, T.comment) > 0 ? (
          <div style={{ position: 'absolute', left: 0, right: 0, top: 1030, textAlign: 'center', transform: `scale(${pop(t, T.comment)})`, fontFamily: 'Fredoka', fontWeight: 700, fontSize: 76, color: '#fff', WebkitTextStroke: '11px #17121a', paintOrder: 'stroke fill' }}>
            Comment A, B or C ↓
          </div>
        ) : null}
      </div>
    );
  };
}
