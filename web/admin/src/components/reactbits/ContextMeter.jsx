import { useId, useState, useRef } from 'react';
import './ContextMeter.css';

const palette = ['#688dff', '#3ec8ab', '#ffb254', '#c68fff', '#f87171', '#34d399', '#a78bfa', '#fbbf24'];
const amount = (n) => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);
const fmt = (n) => n.toLocaleString('en-US');

export default function ContextMeter({
  items = [],
  limit,
  title = 'Context window',
  defaultOpen = false,
  onOpenChange,
  onSelect,
  segments = 48,
  showRemaining = true,
  width = 320,
  radius = 22,
  surfaceColor = 'var(--gw-surface, #fff)',
  color = 'var(--gw-text, #18181b)',
  className = '',
  style,
  valueLabel = 'tokens',
  formatValue = fmt,
  compactLabel,
  testid,
  'data-testid': dataTestId,
} = {}) {
  const [open, setOpen] = useState(defaultOpen);
  const [hover, setHover] = useState(-1);
  const [focused, setFocused] = useState(-1);
  const [pinned, setPinned] = useState(-1);
  const button = useRef(null);
  const id = useId();
  const data = items.map((item, i) => ({
    ...item,
    tokens: amount(item.tokens),
    color: item.color ?? palette[i % palette.length],
  }));
  const total = data.reduce((s, d) => s + d.tokens, 0);
  const max = Math.max(1, amount(limit ?? total));
  let acc = 0;
  const ends = data.map((item) => { acc += item.tokens; return acc / max; });
  const current = hover >= 0 ? hover : focused >= 0 ? focused : pinned;
  const chosen = data[current];
  const percentage = (value) => {
    const pct = Math.round((value / max) * 100);
    return pct > 999 ? '999%+' : `${pct}%`;
  };
  const over = total > max;
  const pctText = percentage(chosen?.tokens ?? total);
  const reset = () => { setHover(-1); setFocused(-1); setPinned(-1); if (pinned !== -1) onSelect?.(null); };
  const toggle = () => { if (open) reset(); setOpen(!open); onOpenChange?.(!open); };
  const headline = chosen?.label ?? title;
  const caption = chosen ? `${formatValue(chosen.tokens)} ${valueLabel}` : `${formatValue(total)} / ${formatValue(max)} ${valueLabel}`;
  const dialSize = open ? 68 : 32;

  return (
    <div
      className={`context-meter ${className}`}
      data-testid={dataTestId || testid}
      style={{ width, '--cm-ink': color, '--cm-bg': surfaceColor, '--cm-radius': `${radius}px`, ...style }}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.preventDefault(); toggle(); button.current?.focus({ preventScroll: true }); } }}
    >
      <div className="context-meter__panel" style={{ width: open ? '100%' : 168, transition: 'width 260ms cubic-bezier(0.16,1,0.3,1)' }}>
        <button
          ref={button}
          type="button"
          className="context-meter__toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={toggle}
          aria-label={`${title}, ${formatValue(total)} of ${formatValue(max)} ${valueLabel} used${over ? ', over limit' : ''}`}
        >
          <span className="context-meter__dial" style={{ width: dialSize, height: dialSize }} aria-hidden="true">
            <svg viewBox="0 0 80 80" width="100%" height="100%">
              {Array.from({ length: Math.max(16, Math.min(96, amount(segments))) }, (_, i) => {
                const count = Math.max(16, Math.min(96, amount(segments)));
                const owner = ends.findIndex((end) => end > (i + 0.5) / count);
                const segment = data[owner];
                const lit = chosen && owner === current;
                return (
                  <g key={i} transform={`rotate(${(360 * i) / count} 40 40)`}>
                    <line
                      x1="40" y1="3" x2="40" y2={lit ? 15 : open ? 12 : 14}
                      stroke={segment?.color ?? 'var(--cm-empty)'}
                      strokeWidth={Math.min(5, 138 / count)}
                      strokeLinecap="round"
                      style={{ opacity: chosen && !lit ? 0.24 : 1, transition: 'opacity 180ms ease, y2 180ms ease' }}
                    />
                  </g>
                );
              })}
            </svg>
            <span className="context-meter__percent" style={{ opacity: open ? 1 : 0, transform: open ? 'scale(1)' : 'scale(0.6)', color: over && !chosen ? 'var(--cm-alert)' : undefined }}>
              {pctText}
            </span>
          </span>
          <span className="context-meter__reading">
            <span className="context-meter__detail" style={{ opacity: open ? 1 : 0 }}>
              <span className="context-meter__name">{headline}</span>
              <span className="context-meter__sub">{caption}</span>
            </span>
            <span className="context-meter__name context-meter__compact" style={{ opacity: open ? 0 : 1, color: over ? 'var(--cm-alert)' : undefined }}>
              {compactLabel ?? `${percentage(total)} used`}
            </span>
          </span>
          <span className="context-meter__chevron" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </button>
        <div className="context-meter__clip" aria-hidden={!open} id={id} style={{ gridTemplateRows: open ? '1fr' : '0fr', opacity: open ? 1 : 0 }} inert={!open ? '' : undefined}>
          <div className="context-meter__body">
            <div className="context-meter__list" onPointerLeave={() => setHover(-1)}>
              {data.map((item, i) => (
                <button
                  key={i}
                  type="button"
                  className="context-meter__row"
                  data-active={current === i ? '' : undefined}
                  aria-pressed={pinned === i}
                  onPointerMove={(e) => { if (e.pointerType === 'mouse') setHover(i); }}
                  onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setFocused(i); }}
                  onBlur={() => setFocused(-1)}
                  onClick={() => { const next = pinned === i ? -1 : i; setPinned(next); onSelect?.(items[next] ?? null); }}
                >
                  <span className="context-meter__swatch" style={{ background: item.color }} />
                  <span className="context-meter__item">{item.label}</span>
                  <span className="context-meter__bar">
                    <span className="context-meter__fill" style={{ width: open ? `${Math.min(100, (item.tokens / max) * 100)}%` : '0%', opacity: chosen && current !== i ? 0.45 : 1, background: item.color }} />
                  </span>
                  <span className="context-meter__count">{formatValue(item.tokens)}</span>
                </button>
              ))}
              {(!data.length || showRemaining || over) && (
                <div className="context-meter__remaining" onPointerEnter={() => setHover(-1)} style={{ color: over ? 'var(--cm-alert)' : undefined }}>
                  <span>{over ? 'Over limit' : 'Available'}</span>
                  <span>{formatValue(Math.abs(max - total))} {valueLabel}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
