// 管理台共享工具：fetch 样板 / 错误文案 / 复制兜底 / 面板时间窗 / 静默轮询
// 注意：管理台走 HTTP（局域网 IP）= 非安全上下文，无 navigator.clipboard，复制必须带 execCommand 兜底。
import { useEffect, useRef } from 'react';

let _antdApp = { message: null, modal: null };

export function registerAntdApp(apis) {
  if (apis) _antdApp = apis;
}

const callMsg = (method, ...args) => _antdApp.message?.[method]?.(...args);

export const message = {
  success: (...args) => callMsg('success', ...args),
  error: (...args) => callMsg('error', ...args),
  warning: (...args) => callMsg('warning', ...args),
  info: (...args) => callMsg('info', ...args),
  loading: (...args) => callMsg('loading', ...args),
  open: (...args) => callMsg('open', ...args),
  destroy: (...args) => callMsg('destroy', ...args),
};

const callModal = (method, ...args) => _antdApp.modal?.[method]?.(...args);

export const modal = {
  confirm: (...args) => callModal('confirm', ...args),
  info: (...args) => callModal('info', ...args),
  success: (...args) => callModal('success', ...args),
  error: (...args) => callModal('error', ...args),
  warning: (...args) => callModal('warning', ...args),
};

// 30s 静默轮询（刷新按钮的统一替代，口径同总览页 30s 轮询）：fn 经 ref 恒取最新闭包；
// 调用方传 silent load（不点 loading），轮询不闪 Spin。
export function usePoll(fn, ms = 30000) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    // 后台标签页跳过（与总览/指标页自带轮询的 document.hidden 口径一致）：
    // 切回前台第一个 tick 即补新数据，不产生后台空转请求
    const t = setInterval(() => { if (!document.hidden) ref.current(); }, ms);
    return () => clearInterval(t);
  }, [ms]);
}

export const fetchJson = async (path, opts = {}) => {
  // 浏览器 fetch 发 string body 默认 Content-Type: text/plain，FastAPI 遇到非 JSON
  // content-type 不解析 body → 422 model_attributes_type（管理台所有写操作全灭）。
  // 这里统一补 JSON 头（调用方显式传了则不动；无 FormData 调用，无 multipart 冲突）。
  const headers = { ...(opts.headers || {}) };
  if (opts.body !== undefined
      && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
    headers['Content-Type'] = 'application/json';
  }
  try {
    const tok = sessionStorage.getItem('gw_admin_token');
    if (tok && !headers['X-Admin-Session'] && !headers['Authorization']) {
      headers['X-Admin-Session'] = tok;
    }
  } catch (e) { /* ignore */ }
  const r = await fetch(path, { credentials: 'same-origin', ...opts, headers });
  if (r.status === 401 || r.status === 302) {
    try { sessionStorage.removeItem('gw_admin_token'); } catch (e) { /* ignore */ }
    window.location.href = '/admin/login?next=/admin/app';
    throw new Error('未登录');
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const d = body?.detail;
    const detail = typeof d === 'string' ? d
      : Array.isArray(d)
        ? d.map((x) => `${(x.loc || []).slice(1).join('.') || '请求'}: ${x.msg || JSON.stringify(x)}`).join('；')
        : (d && typeof d === 'object' ? JSON.stringify(d) : '');
    const text = detail || (r.status >= 500 ? `服务端异常（HTTP ${r.status}），请稍后重试` : `请求失败（HTTP ${r.status}）`);
    try { window.dispatchEvent(new CustomEvent('gw:sync', { detail: { ok: false, status: r.status, text } })); } catch (e) { /* ignore */ }
    throw new Error(text);
  }
  try { window.dispatchEvent(new CustomEvent('gw:sync', { detail: { ok: true } })); } catch (e) { /* ignore */ }
  return body;
};

export const api = (path, opts) => fetchJson(`/admin/api${path}`, opts);

export const errText = (e) => (Array.isArray(e) ? e.map(x => `${(x.loc || []).join('.')}: ${x.msg}`).join('; ') : String(e.message || e));

export const copyText = async (t, okMsg = '已复制', failMsg = '复制失败') => {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(t);
    } else {
      const ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (!ok) throw new Error('copy failed');
    }
    message.success(okMsg);
  } catch {
    message.error(failMsg);
  }
};

// since = 审计页时间窗参数（后端支持 Nh/Nd）：总览跳审计时带同一时间窗
export const RANGES = [
  { hours: 24, label: '最近 24 小时', since: '24h' },
  { hours: 168, label: '最近 7 天', since: '7d' },
  { hours: 720, label: '最近 30 天', since: '30d' },
];
