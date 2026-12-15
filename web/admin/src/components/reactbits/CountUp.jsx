import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () => (
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

/**
 * React Bits CountUp primitive:
 * Smoothly interpolates numeric KPI values with tabular numerals.
 */
export default function CountUp({
  to,
  decimals = 0,
  duration = 420,
  prefix = '',
  suffix = '',
  separator = ',',
  className = '',
}) {
  const num = Number(to);
  const valid = Number.isFinite(num);
  const [display, setDisplay] = useState(() => (valid ? num : 0));
  const prevRef = useRef(valid ? num : 0);

  useEffect(() => {
    if (!valid) return undefined;
    const startVal = prevRef.current;
    const endVal = num;
    prevRef.current = endVal;

    if (prefersReducedMotion() || Math.abs(endVal - startVal) < 1e-9) {
      setDisplay(endVal);
      return undefined;
    }

    let raf = 0;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = startVal + (endVal - startVal) * eased;
      setDisplay(cur);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(endVal);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [num, valid, duration]);

  if (!valid) return <span className={className}>-</span>;

  const fixed = display.toFixed(decimals);
  let formatted = fixed;
  if (separator) {
    const [intPart, decPart] = fixed.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
    formatted = decPart !== undefined ? `${grouped}.${decPart}` : grouped;
  }

  return (
    <span className={`gw-tabular ${className}`.trim()}>
      {prefix}{formatted}{suffix}
    </span>
  );
}
