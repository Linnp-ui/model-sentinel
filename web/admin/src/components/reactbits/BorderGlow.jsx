import { useRef } from 'react';

/**
 * React Bits BorderGlow primitive:
 * Directional pointer-aware hairline border highlight wrapping high-signal cards.
 */
export default function BorderGlow({ children, className = '', style }) {
  const ref = useRef(null);

  const onMouseMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--glow-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--glow-y', `${e.clientY - rect.top}px`);
    el.style.setProperty('--glow-opacity', '1');
  };

  const onMouseLeave = () => {
    const el = ref.current;
    if (el) el.style.setProperty('--glow-opacity', '0');
  };

  return (
    <div
      ref={ref}
      className={`rb-border-glow ${className}`.trim()}
      style={style}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
    >
      <div className="rb-border-glow-inner">
        {children}
      </div>
    </div>
  );
}
