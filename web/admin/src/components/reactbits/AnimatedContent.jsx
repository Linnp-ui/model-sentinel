import { useEffect, useState } from 'react';

const prefersReducedMotion = () => (
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

/**
 * React Bits AnimatedContent primitive:
 * Lightweight compositor-only entrance transition (transform + opacity).
 */
export default function AnimatedContent({
  children,
  delay = 0,
  distance = 8,
  duration = 220,
  className = '',
  style,
}) {
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (visible) return undefined;
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, [visible]);

  const animStyle = prefersReducedMotion()
    ? style
    : {
      opacity: visible ? 1 : 0,
      transform: visible ? 'translate3d(0, 0, 0)' : `translate3d(0, ${distance}px, 0)`,
      transition: `opacity ${duration}ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms, transform ${duration}ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}ms`,
      ...style,
    };

  return (
    <div className={className} style={animStyle}>
      {children}
    </div>
  );
}
