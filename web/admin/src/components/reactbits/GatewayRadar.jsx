import './GatewayRadar.css';

export default function GatewayRadar({ title = '网关运行中', tone = 'ok', paused = false }) {
  const cls = ['gw-radar', tone === 'warn' ? 'is-warn' : tone === 'err' ? 'is-err' : '', paused ? 'is-off' : '']
    .filter(Boolean).join(' ');
  return (
    <span className={cls} title={title} aria-label={title} role="img">
      <span />
    </span>
  );
}
