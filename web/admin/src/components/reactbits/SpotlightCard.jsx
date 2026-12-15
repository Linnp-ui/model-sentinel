import { useRef } from 'react';

/**
 * React Bits SpotlightCard primitive:
 * Tracks cursor coordinates via CSS variables (zero re-renders) to project
 * a subtle radial spotlight over the surface.
 */
export default function SpotlightCard({
  children,
  className = '',
  style,
  spotlightColor,
  as: Tag = 'div',
  ...rest
}) {
  const ref = useRef(null);

  const onMouseMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
    el.style.setProperty('--spot-opacity', '1');
    if (rest.onMouseMove) rest.onMouseMove(e);
  };

  const onMouseLeave = (e) => {
    const el = ref.current;
    if (el) el.style.setProperty('--spot-opacity', '0');
    if (rest.onMouseLeave) rest.onMouseLeave(e);
  };

  const mergedStyle = spotlightColor
    ? { '--gw-spot-color': spotlightColor, ...style }
    : style;

  return (
    <Tag
      ref={ref}
      className={`rb-spotlight-card ${className}`.trim()}
      style={mergedStyle}
      {...rest}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
    >
      {children}
    </Tag>
  );
}
