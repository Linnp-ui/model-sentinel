import { useEffect, useState } from 'react';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-#*';

const prefersReducedMotion = () => (
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

/**
 * React Bits DecryptedText primitive:
 * Resolves security verdicts or identifiers through a brief crisp glyph pass.
 */
export default function DecryptedText({
  text = '',
  triggerKey,
  duration = 240,
  className = '',
}) {
  const target = String(text || '');
  const [shown, setShown] = useState(target);

  useEffect(() => {
    if (!target || prefersReducedMotion()) {
      setShown(target);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      if (p >= 1) {
        setShown(target);
        return;
      }
      const locked = Math.floor(p * target.length);
      let out = '';
      for (let i = 0; i < target.length; i++) {
        const ch = target[i];
        if (i < locked || ch === ' ' || /[\u4e00-\u9fa5]/.test(ch)) {
          out += ch;
        } else {
          out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
      }
      setShown(out);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, triggerKey, duration]);

  return <span className={className}>{shown}</span>;
}
