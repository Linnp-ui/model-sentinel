import { lazy, Suspense, useEffect, useState, useCallback, useRef, Component } from 'react';
import { Layout, Tag, Tooltip, Typography, Spin, Button, Alert, Space } from 'antd';
import { ThemeToggle, useTheme } from './theme.jsx';
import { AnimatedContent, StaggeredMenu } from './components/reactbits/index.js';
import CommandPalette from './components/CommandPalette.jsx';
import {
  KeyOutlined, StopOutlined, ApiOutlined, LockOutlined, BarChartOutlined,
  FileSearchOutlined, CloudServerOutlined, SearchOutlined,
  AuditOutlined, DashboardOutlined, SafetyCertificateOutlined, ExperimentOutlined,
} from '@ant-design/icons';

// 页面级代码分割：每个页面独立 chunk，首屏只下 shell，打开哪个页才加载哪个页。
// 注意：import 参数必须是字面量（变量路径 Rollup 拆不出 chunk，页面代码会整个消失）。

const { Header, Content } = Layout;
const { Text } = Typography;

// 瞬时失败后自动清除「同步失败」红标的等待时间（ms）。
const SYNC_ERROR_AUTO_CLEAR_MS = 15000;

// ---------------- 全局状态条：外网 key / 内网 / L2 / 熔断 / 审计，SSE 推送 ----------------
function StatusBar() {
  const [st, setSt] = useState(null);
  const [syncErr, setSyncErr] = useState(null);
  const apply = useCallback((raw) => {
    const h = raw.health, c = raw.circuit, l2 = raw.l2 || {}, a = raw.audit;
    if (!h || !c) return;
    const provs = h.providers || {};
    // 外网 provider 全量 key 覆盖（缺的在 tooltip 列名字）
    const exts = Object.entries(provs).filter(([, p]) => !p.local);
    const extMissing = exts.filter(([, p]) => !p.configured).map(([n]) => n);
    const localMissing = Object.entries(provs).filter(([, p]) => p.local && !p.configured).map(([n]) => n);
    // 主动探测存活（provider_probe 后台每 30s 打 /models 的缓存）：
    // 「已配置但连不通」= 失联。首 30s 还没探到（lv[n] 不存在）不当失联，免得首屏误报。
    const lv = h.provider_liveness || {};
    const downOf = (list) => list.filter(([n, p]) => p.configured && lv[n] && lv[n].ok === false).map(([n]) => n);
    const downTip = (list) => list.map(([n]) => { const e = lv[n] || {}; return `${n}${e.error ? `（${e.error}）` : ''}`; });
    const localDown = downOf(Object.entries(provs).filter(([, p]) => p.local));
    const extDown = downOf(Object.entries(provs).filter(([, p]) => !p.local));
    const open = Object.entries(c.providers || {}).filter(([, p]) => p.state && p.state !== 'closed').map(([n]) => n);
    const my = (a && a.mysql) || {};
    const dropped = (my.dropped || {}).total || 0;
    const auditBad = a ? !!(a.redis && a.redis.connected === false)
      || (my.enabled && (my.last_error || (my.err_count || 0) > 0)) : false;
    const auditTip = a ? `审计 ${a.backend}｜mysql err=${my.err_count || 0}${my.last_error ? '：' + my.last_error : ''}｜丢行 ${dropped}` : '审计状态未知';
    setSt({ extTotal: exts.length, extMissing, extDown, extDownTip: downTip(extDown),
            localMissing, localDown, localDownTip: downTip(localDown),
            localName: h.default_local, l2On: !!l2.SMALL_MODEL_ENABLED,
            l2Backend: l2.AI_GATEWAY_L2_BACKEND || 'qwen', l2Shadow: !!l2.AI_GATEWAY_L2_SHADOW,
             open, auditBad, dropped, auditTip });
  }, []);
  // 服务端每 60s 推一拍；EventSource 断线浏览器自带重连（401 时永远拿不到数据 → 整条不渲染）
  // 刷新靠 SSE 自动推送，无手动刷新按钮
  useEffect(() => {
    let url = '/admin/api/status/stream';
    try {
      const tok = sessionStorage.getItem('gw_admin_token');
      if (tok) url += `?_t=${encodeURIComponent(tok)}`;
    } catch (e) { /* ignore */ }
    const es = new EventSource(url);
    es.onmessage = (e) => {
      const raw = JSON.parse(e.data);
      if (!raw.error) apply(raw);
    };
    return () => es.close();
  }, [apply]);
  useEffect(() => {
    let timer = null;
    const handler = (e) => {
      const d = e.detail || {};
      if (timer) { clearTimeout(timer); timer = null; }
      if (d.ok) setSyncErr(null);
      else {
        setSyncErr(d.text || `HTTP ${d.status || ''}`);
        timer = setTimeout(() => setSyncErr(null), SYNC_ERROR_AUTO_CLEAR_MS);
      }
    };
    window.addEventListener('gw:sync', handler);
    return () => { if (timer) clearTimeout(timer); window.removeEventListener('gw:sync', handler); };
  }, []);
  if (!st) return null;
  // 单行状态：L2 / 外网 / 内网 / 熔断 / 审计 并排，无流程图；节点色=状态，tooltip=详情
  const node = (tone, critical, tip, children) => {
    const colorMap = {
      ok: 'var(--gw-text-2)',
      info: 'var(--gw-primary)',
      warn: 'var(--gw-orange-text)',
      err: 'var(--gw-red-text)',
    };
    if (tone === 'warn' || tone === 'err') {
      return (
        <Tooltip title={tip}>
          <Tag
            color={tone === 'err' ? 'red' : 'orange'}
            className={critical ? 'status-critical' : undefined}
            style={{ marginInlineEnd: 0, borderRadius: 6, padding: '0 var(--gw-sp-8)', fontSize: 'var(--gw-fs-12)' }}
          >
            {children}
          </Tag>
        </Tooltip>
      );
    }
    return (
      <Tooltip title={tip}>
        <span
          className="gw-tabular"
          style={{
            color: colorMap[tone] || 'var(--gw-text-2)',
            fontSize: 'var(--gw-fs-12)',
            fontWeight: 500,
            cursor: 'help',
            whiteSpace: 'nowrap',
          }}
        >
          {children}
        </span>
      </Tooltip>
    );
  };
  return (
    <div className="app-statusbar" style={{ display: 'flex', alignItems: 'center', gap: 'var(--gw-sp-8)', padding: '5px var(--gw-sp-24)',
      borderBottom: '1px solid var(--gw-border)', flexWrap: 'wrap' }}>
      <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
      <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>网关运行状态</Text>
      <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)', opacity: 0.45 }} aria-hidden="true">·</Text>
      {node(st.l2On ? 'ok' : 'err', !st.l2On,
        `内容审查小模型（L2：判断内容是不是机密）｜当前用 ${st.l2Backend}｜影子 ${st.l2Backend === 'laya' ? '不适用（laya 即主判）' : (st.l2Shadow ? '开（并行打标，不改路由）' : '关')}｜审查小模型不可用时按配置放行或转内网`,
        `L2 审查 ${st.l2Backend}${st.l2On && st.l2Shadow && st.l2Backend !== 'laya' ? ' (影子开)' : ''}`)}
      <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)', opacity: 0.45 }} aria-hidden="true">·</Text>
      {node((st.extMissing.length || st.extDown.length) ? 'warn' : 'ok', false,
        [st.extDown.length
          ? `外网模型服务连不上（上游或网络问题，30s 探测一次）：${st.extDownTip.join('、')}`
          : '',
          st.extMissing.length
            ? `这几个外网服务还没配网关用的 key：${st.extMissing.join(', ')}（到「Provider 管理」页可一键配置）`
            : (!st.extDown.length ? '全部外网 provider 在线且 key 已配置' : ''),
        ].filter(Boolean).join('；'),
        `外网 key ${st.extTotal - st.extMissing.length}/${st.extTotal}${st.extDown.length ? ` 失联:${st.extDown.join(',')}` : ''}`)}
      <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)', opacity: 0.45 }} aria-hidden="true">·</Text>
      {node((st.localDown.length || st.localMissing.length) ? 'err' : 'info',
        st.localDown.length > 0 || st.localMissing.length > 0,
        st.localDown.length
          ? `内网模型服务连不上（模型没起来，30s 探测一次）：${st.localDownTip.join('、')}`
          : st.localMissing.length
            ? `这几个内网服务还没填地址（缺 base_url）：${st.localMissing.join(', ')}`
            : '内网 provider 均已配置且在线',
        `内网 ${st.localName}${st.localDown.length ? ` 失联:${st.localDown.join(',')}` : st.localMissing.length ? ` 缺${st.localMissing.join(',')}` : ''}`)}
      <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)', opacity: 0.45 }} aria-hidden="true">·</Text>
      {st.open.length
        ? node('err', true, `熔断中：${st.open.join(', ')}`, `熔断/恢复中 ${st.open.length}（${st.open.join(', ')}）`)
        : node('ok', false, '无熔断中', '熔断正常')}
      <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)', opacity: 0.45 }} aria-hidden="true">·</Text>
      {node(st.dropped > 0 ? 'warn' : st.auditBad ? 'err' : 'ok',
        st.dropped > 0 || st.auditBad, `审计日志（每次调用的记录）写入情况：${st.auditTip}`,
        st.dropped > 0 ? `审计丢行 ${st.dropped}` : st.auditBad ? '审计/DB 异常' : '审计/DB 正常')}
      {syncErr ? node('err', true, `控制台同步失败：${syncErr}`, '同步失败') : null}
      </span>
    </div>
  );
}

const PAGES = {
  overview: lazy(() => import('./OverviewPage.jsx')),
  keys: lazy(() => import('./components/KeysPage.jsx')),
  keyrules: lazy(() => import('./components/KeyRulesPage.jsx')),
  modelpolicy: lazy(() => import('./components/ModelPolicyPage.jsx')),
  provider: lazy(() => import('./components/ProviderPage.jsx')),
  rules: lazy(() => import('./components/RulesPage.jsx')),
  review: lazy(() => import('./components/ReviewPage.jsx')),
  stats: lazy(() => import('./StatsPage.jsx')),
  l2: lazy(() => import('./components/L2Page.jsx')),
  audit: lazy(() => import('./components/AuditPage.jsx')),
  password: lazy(() => import('./components/PasswordPage.jsx')),
};

const PAGE_TITLES = {
  overview: '总览',
  keys: 'API KEY 管理',
  keyrules: 'KEY 黑白名单',
  modelpolicy: '模型配置',
  provider: 'Provider 管理',
  rules: '规则管理',
  review: '规则测试与检查',
  stats: '统计可视化',
  l2: 'L2 影子',
  audit: '审计日志',
  password: '管理员密码',
};

// ---------------- 懒加载失败兜底：防「偶发空白页」 ----------------
// 新构建会删掉旧 chunk 文件，而长开标签页（bfcache 回退/未刷新）里跑的还是旧 bundle
// ⇒ 切页时动态 import 指向已删哈希文件，浏览器只给 "Failed to fetch dynamically imported
// module"。Suspense 不接异常：没有 boundary 时 React 会把整棵树卸载 = 白屏。
// 识别出 chunk 加载失败就自动刷新一次（30s 内只刷一次，防真缺文件时死循环），
// 刷不动则给可点刷新的提示，页面其余部分照常渲染。
const CHUNK_RELOAD_KEY = 'gw-chunk-reload-at';
const isChunkLoadError = (err) => /dynamically imported module|Importing a module script failed|Failed to fetch/i
  .test(String((err && err.message) || err || ''));

class PageBoundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) {
    if (!isChunkLoadError(err)) return;
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
    if (Date.now() - last > 30000) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
      window.location.reload();
    }
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ padding: 'var(--gw-sp-24)' }}>
        <Alert showIcon type="warning"
          message="页面加载失败：网关刚更新过，这个标签页还挂着旧版本"
          description="刷新即恢复（旧标签页里的代码指向了已被新构建删除的资源文件）。"
          action={<Space><Button size="small" type="primary"
            onClick={() => window.location.reload()}>刷新</Button></Space>} />
      </div>
    );
  }
}

// 侧边栏菜单项（单一真源）；PAGE_ICONS 从它派生 页→图标，供标题栏标题左侧显示当前页图标
const MENU_ITEMS = [
  { key: 'overview', icon: <DashboardOutlined />, label: '总览' },
  { type: 'group', label: '接入', children: [
    { key: 'keys', icon: <KeyOutlined />, label: 'API KEY 管理' },
  ]},
  { type: 'group', label: '安全策略', children: [
    { key: 'rules', icon: <AuditOutlined />, label: '规则管理' },
    { key: 'review', icon: <ExperimentOutlined />, label: '规则测试与检查' },
    { key: 'keyrules', icon: <StopOutlined />, label: 'KEY 黑白名单' },
  ]},
  { type: 'group', label: '路由与模型', children: [
    { key: 'modelpolicy', icon: <ApiOutlined />, label: '模型配置' },
    { key: 'provider', icon: <CloudServerOutlined />, label: 'Provider 管理' },
  ]},
  { type: 'group', label: '观测', children: [
    { key: 'stats', icon: <BarChartOutlined />, label: '统计可视化' },
    { key: 'l2', icon: <SafetyCertificateOutlined />, label: 'L2 影子' },
    // 请求明细页签已移除，审计日志为单一入口；老 #/logs 链接由 readPage 落到本页
    { key: 'audit', icon: <FileSearchOutlined />, label: '审计日志' },
  ]},
  { type: 'group', label: '系统', children: [
    { key: 'password', icon: <LockOutlined />, label: '管理员密码' },
  ]},
];
const PAGE_ICONS = Object.fromEntries(
  MENU_ITEMS.flatMap((it) => it.children ?? [it]).map((it) => [it.key, it.icon]),
);

const readPage = () => {
  // hash 可带页内 query（如 #/audit?q=..），取 ? 前的段做页面路由
  let h = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  // 老 #/logs 链接落到审计页；明细页签已移除，不再进明细视图
  if (h === 'logs') h = 'audit';
  return h in PAGES ? h : 'overview';
};

export default function App() {
  const [page, setPage] = useState(readPage);
  const { mode, isDark, setMode } = useTheme();
  const [cmdOpen, setCmdOpen] = useState(false);
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has('_handoff')) {
        u.searchParams.delete('_handoff');
        const clean = u.pathname + (u.searchParams.toString() ? `?${u.searchParams.toString()}` : '') + u.hash;
        window.history.replaceState(null, '', clean);
      }
    } catch (e) { /* ignore */ }
    const onHash = () => setPage(readPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // 路由切换后 content 懒加载/布局异步渲染，浏览器默认不滚动到顶部，导致定位错位：
  // 切页统一回顶，避免停留在上一页滚动高度
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [page]);
  const nav = (key) => { window.location.hash = `/${key}`; };
  const menuItems = MENU_ITEMS.flatMap((g) => (g.children ? g.children : [g])).map((it) => ({
    key: it.key,
    label: it.label,
    ariaLabel: `前往${it.label}`,
    onClick: () => nav(it.key),
  }));
  const toggleTheme = () => {
    setMode(mode === 'dark' ? 'light' : 'dark');
  };
  const Page = PAGES[page];
  // 顶栏真 fixed（sticky 每帧重算会抖，见侧边栏同因）：高度实测，内容区 paddingTop 让位，换行增高自动跟
  const topRef = useRef(null);
  const [topH, setTopH] = useState(0);
  useEffect(() => {
    if (!topRef.current) return undefined;
    const measure = () => {
      const h = topRef.current ? topRef.current.offsetHeight : 0;
      setTopH(h);
      // 表头 sticky 吸附位（theme.css .ant-table-sticky-holder）
      document.documentElement.style.setProperty('--app-topbar-h', `${h}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(topRef.current);
    return () => ro.disconnect();
  }, []);
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <StaggeredMenu
        position="left"
        isFixed
        items={menuItems}
        activeKey={page}
        displaySocials={false}
        displayItemNumbering
        menuButtonColor="var(--gw-text)"
        openMenuButtonColor="var(--gw-text)"
        colors={isDark ? ['#0f172a', '#1e3a8a'] : ['#dbeafe', '#2563eb']}
        accentColor="var(--gw-primary)"
      />
      <Layout style={{ paddingTop: topH }}>
        {/* 顶部常驻块：标题在上、状态条在下。真 fixed（sticky 滚动抖），高度实测后内容区让位。 */}
        <div className="app-topbar" ref={topRef} style={{ left: 0 }}>
        <Header className="app-header" style={{ background: 'var(--gw-surface)', borderBottom: '1px solid var(--gw-border)',
          fontSize: 'var(--gw-fs-18)', height: 48, lineHeight: '48px', display: 'flex', alignItems: 'center', padding: '0px var(--gw-sp-24) 0px 132px' }}>
          {/* 当前页图标（派生自侧边栏菜单）在标题左侧 */}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--gw-sp-8)' }}>
            {PAGE_ICONS[page]}{PAGE_TITLES[page]}
          </span>
          {/* 各页工具栏插槽（StatsPage 用 Portal 把控件挂到标题右边，随页卸载自动清空） */}
          <div id="page-toolbar-slot" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', marginRight: 10 }} />
          <button
            type="button"
            className="gw-cmd-trigger"
            aria-label="打开快速跳转与策略干跑面板"
            onClick={() => setCmdOpen(true)}
            style={{ marginRight: 6 }}
          >
            <SearchOutlined />
            <span>快速跳转</span>
            <span className="gw-cmd-kbd">⌘K</span>
          </button>
          {/* 主题切换（浅色 / 深色） */}
          <ThemeToggle />
        </Header>
        <StatusBar />
        </div>
        <Content style={{ padding: 'var(--gw-sp-8) 0', minWidth: 1200 }}>
          <Suspense fallback={<div style={{ padding: 64, textAlign: 'center' }}><Spin /></div>}>
            <PageBoundary key={page}>
              {/* 页面切换入场过渡（ReactBits，prefers-reduced-motion 自动降级） */}
              <AnimatedContent key={page} distance={10} duration={200}><Page /></AnimatedContent>
            </PageBoundary>
          </Suspense>
        </Content>
      </Layout>
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onNavigate={nav}
        onToggleTheme={toggleTheme}
      />
    </Layout>
  );
}
