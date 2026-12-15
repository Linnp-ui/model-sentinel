import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Row, Col, Card, Typography, Alert, Space, Button, Select, Table, Tag, Tooltip, Spin } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import { errText, fetchJson as get, RANGES } from './api.js';
import { bj, avg, TABLE_X } from './utils.js';
import { ACTION_INFO, RuleZh } from './ruleNames.jsx';
import { Tip } from './terms.jsx';
import UPlotChart, { msAxis, qpsAxis } from './UPlotChart.jsx';
import { dailyPointsFromChart } from './components/DailyHeatmap.jsx';
import { ProviderHealthCard } from './components/ProviderPage.jsx';
import { SuggestionCard } from './components/KeyRulesPage.jsx';
import { SpotlightCard, CountUp, AnimatedContent, ActivityRibbon } from './components/reactbits/index.js';

// ---------------- 降级事件流：流式降级 / 本地路由 / L2 不可用（数据源 audit_logs） ----------------
// Tag 用 antd 预设色名（浅底深字，AA 达标）；计数文字用语义色变量（深浅各自达标）——
// 原先直接用裸 hex（#faad14 等），浅底上只有 1.9:1，且 Tag 是实底白字 2.4:1。
const EV_META = [
  ['degrade', '流式降级', 'red', 'var(--gw-red-text)', 'degrade'],
  ['route_local', '本地路由', 'orange', 'var(--gw-orange-text)', 'route_local'],
  ['l2_unavailable', 'L2 不可用', 'gold', 'var(--gw-orange-text)', 'l2_unavailable'],
];

// 概览只留最近 5 条：明细在审计页看（点上方「本地路由率」卡片跳过去）
const EV_RECENT_MAX = 5;

function EventStreamCard({ events, go }) {
  // 三计数（金丝雀：今天外发链路/安全降级正不正常）+ 最近几条事件。
  // 时间线散点已删：~5 条/天频率下近乎恒空，信息量≈0，表格已能看时间分布（2026-10-12 拍板）
  // 明细表只列最近 5 条：概览页是"看一眼"的地方，逐条排查走审计页（2026-10-21 拍板）
  const s = events.summary || {};
  const recent = (events.recent || []).slice(0, EV_RECENT_MAX);
  // 跳转入口放卡片 extra（同「Provider 管理 →」link 按钮），目标与「本地路由率」卡一致：
  // 降级三类事件落库 action 基本都是 route_local
  const nav = () => { window.location.hash = go; };
  const cols = [
    /* 列宽用 % 自适应（灌数轮次表口径）；时间为纯文本，窄列溢出需 ellipsis 裁切 */
    { title: '时间', dataIndex: 'ts', width: '16%', ellipsis: true, render: (v) => bj(v),
      align: 'center', className: 'cell-center' },
    /* 与审计页同款「规则」列：Tag 底色按 action、文字是规则名；
       降级来源/模型（原「明细」列内容）收进 title，不再单占一列 */
    { title: '规则', width: '22%', align: 'center', ellipsis: true, className: 'cell-center',
      render: (_, r) => {
        const [name, color] = ACTION_INFO[r.action] || [r.action || '—', undefined];
        const extra = [r.downgraded_from ? `降级来源：${r.downgraded_from}` : '',
          r.provider ? (r.model ? `${r.provider}:${r.model}` : r.provider) : ''].filter(Boolean).join('｜');
        return (
          <Tag color={color}
            title={`动作：${name}｜规则：${r.rule || '—'}${extra ? '｜' + extra : ''}`}
            style={{ marginInlineEnd: 0 }}>
            {r.rule ? <RuleZh name={r.rule} /> : name}
          </Tag>
        );
      } },
    { title: '用户query', dataIndex: 'text_preview', width: '62%', ellipsis: true,
      align: 'center', className: 'cell-center' },
  ];
  return (
    <Card
      title={<>降级事件流<Tip text="降级 = 请求没有按原样出去，而是换了条路：转内网回答、或由本地兜底。这里的三条就是常见的三种降级原因。" /></>}
      extra={
        <Space>
          <Space size="middle">
            {EV_META.map(([id, label, , textColor, term]) => {
              const cnt = s[id] ?? 0;
              return (
                <span key={id} className="gw-tabular">
                  <Typography.Text style={{ color: cnt > 0 ? textColor : 'var(--gw-text)', fontWeight: 600 }}>
                    {cnt}
                  </Typography.Text>
                  <Typography.Text type="secondary"> {label}</Typography.Text>
                  <Tip term={term} />
                </span>
              );
            })}
          </Space>
          {/* 跳转入口与「Provider 健康检查」卡的「Provider 管理 →」同款：link 按钮放 extra */}
          <Tooltip title="跳审计页：降级事件明细（本地路由 / 流式降级 / L2 不可用，同一时间窗）">
            <Button type="link" size="small" style={{ padding: 0 }} onClick={nav}>审计明细</Button>
          </Tooltip>
        </Space>
      }>
      {/* 只列最近 5 条（EV_RECENT_MAX），不需要嵌套滚动容器 */}
      {recent.length === 0 ? (
        <div className="gw-calm-banner" data-tone="ok">
          <CheckCircleOutlined className="gw-calm-banner-icon" />
          <div>
            <div className="gw-calm-banner-title">本时间窗无三类降级事件</div>
            <div className="gw-calm-banner-desc">流式降级 / 本地路由 / L2 不可用均为 0；5xx、熔断另见统计页与 Provider 页</div>
          </div>
        </div>
      ) : (
        <>
          <Table rowKey={(r) => `${r.ts}-${r.rule}`} size="small" tableLayout="fixed" columns={cols} dataSource={recent}
            scroll={{ x: TABLE_X }}
            pagination={false} />
          <Typography.Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>
            本时间窗内最近 {recent.length} 条（最多 {EV_RECENT_MAX} 条）；逐条明细点右上「审计明细」进审计页
          </Typography.Text>
        </>
      )}
    </Card>
  );
}

const { Text: T } = Typography;

// ---------------- 总览（默认落地页）：一个页面看到尽量多信息 ----------------
// KPI 5 卡 + QPS/延迟分位两大图 + 降级事件流 + 建议/Provider 健康全在页上；
// 与统计页 MetricsSection 的重复是有意保留（落地页密度优先，详情点「详情 →」跳统计页）
// KEY 规则 → 策略调节建议（SuggestionCard 同卡）；熔断/外网key 由全局 StatusBar 灯覆盖，不重复做卡

// KPI tile：固定 96px 等高，带 React Bits Spotlight 光束追踪与 CountUp 动画数字
function Kpi({ testid, title, numValue, decimals = 0, prefix = '', numSuffix = '', valueText, suffix, color, go, hint, spotlightColor }) {
  const nav = () => { window.location.hash = go; };
  const hasNum = numValue !== null && numValue !== undefined && Number.isFinite(Number(numValue));
  const card = (
    <SpotlightCard spotlightColor={spotlightColor} style={{ borderRadius: 10 }}>
      <Card data-testid={testid} hoverable={!!go}
        role={go ? 'link' : undefined} tabIndex={go ? 0 : undefined}
        aria-label={go ? `${title}，跳详情` : undefined}
        onClick={go ? nav : undefined}
        onKeyDown={go ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav(); } } : undefined}
        style={{ cursor: go ? 'pointer' : 'default', background: 'transparent' }}
        styles={{ body: { height: 96, padding: 'var(--gw-sp-12) var(--gw-sp-16)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' } }}>
        <T type="secondary" style={{ fontSize: 'var(--gw-fs-13)', fontWeight: 500, height: 20, display: 'flex', alignItems: 'center' }}>{title}</T>
        <div className="gw-tabular" style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--gw-sp-6)' }}>
          <T strong className="gw-kpi-value" style={{ color }}>
            {hasNum ? <CountUp to={Number(numValue)} decimals={decimals} prefix={prefix} suffix={numSuffix} /> : (valueText ?? '-')}
          </T>
          {suffix && <T type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>{suffix}</T>}
        </div>
      </Card>
    </SpotlightCard>
  );
  // 可跳的卡：hover 明示跳转（光标+阴影只是暗示，Tooltip 说清点哪去哪）；每卡口径不同，文案按卡给
  return go ? <Tooltip title={hint}>{card}</Tooltip> : card;
}

function ChartPanel({ title, go, children, fill }) {
  return (
    <Card title={title}
      style={fill ? { height: '100%', display: 'flex', flexDirection: 'column' } : { height: '100%' }}
      // fill：卡片体变成纵向 flex，内容（热力图）才能拉满卡高
      styles={fill ? { body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } } : undefined}
      extra={go ? (
      <Button type="link" size="small" style={{ padding: 0 }} onClick={() => { window.location.hash = go; }}>详情</Button>) : null}>
      {children}
    </Card>
  );
}

export default function OverviewPage() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  // 初次使用指引：落地页顶部引导。X = 本次会话收起；「不再提醒」= 记 localStorage 永久不再出现
  const [guideHidden, setGuideHidden] = useState(() => localStorage.getItem('gw-firstguide-dismissed') === '1');
  const [guideSessionHidden, setGuideSessionHidden] = useState(false);
  const dismissGuide = () => { localStorage.setItem('gw-firstguide-dismissed', '1'); setGuideHidden(true); };
  // 跨度管拦截率/本地路由率/Token（stats/overview 口径）+ 两大折线图（stats/chart 按窗口重分桶）；
  // QPS/错误率 KPI 是实时信号（环近 10 tick），不随跨度变
  const _oh = Number(new URLSearchParams(window.location.hash.split('?')[1] || '').get('hours'));
  let _ols = 24;
  try { _ols = Number(localStorage.getItem('gw_hours')) || 24; } catch { /* ignore */ }
  const [hours, setHours] = useState(RANGES.some((r) => r.hours === _ols) ? _ols : (RANGES.some((r) => r.hours === _oh) ? _oh : 24));
  // 切窗反馈：只有手动切窗显加载动画，30s 轮询刷新不闪 Spin
  const [loading, setLoading] = useState(false);
  const hoursRef = useRef(hours);
  hoursRef.current = hours;
  const seqRef = useRef(0);

  const load = useCallback(async (h = hours) => {
    // 只有最新一次 load 有权摘遮罩：在飞的旧窗请求（30s 轮询）后落地时
    // 不能把刚切窗接上的遮罩立刻拆掉
    const seq = ++seqRef.current;
    try {
      const [ts, ov, ch, ev, bill] = await Promise.all([
        get('/admin/metrics/timeseries?recent=20'),
        get(`/admin/api/stats/overview?hours=${h}`),
        get(`/admin/api/stats/chart?hours=${h}`),
        get(`/admin/api/events?hours=${h}`).catch(() => null),
        get(`/admin/api/stats/billing?hours=${h}`).catch(() => null),
      ]);
      // 切窗后旧窗请求才落地 → 丢弃，防止旧窗数据覆盖新窗（30s 轮询与切窗竞态）
      if (h !== hoursRef.current) return;
      const w = ts.ticks || [];
      const last = w.slice(-10);
      const qpsNow = avg(last.map((t) => t.qps_total));
      const errNow = avg(last.map((t) => (t.err_5xx_rate || 0) + (t.err_429_rate || 0)));
      setD({
        chart: ch,
        qps: qpsNow,
        err: errNow,
        blocked: ov.blocked || 0,
        routeLocal: ov.local_routed || 0,
        total: ov.total || 0,
        tokens: ov.tokens_total || 0,
        cost: bill?.total_cost ?? 0,
        events: ev,
      });
      setErr('');
    } catch (e) { if (h === hoursRef.current) setErr(errText(e)); }
    // 摘遮罩双守卫：seq 防同窗双击刷新互拆；hoursRef 防切窗后、新 load 启动前
    // 旧窗请求先落地把刚接上的遮罩拆掉
    finally { if (seq === seqRef.current && h === hoursRef.current) setLoading(false); }
  }, [hours]);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  // hooks 必须在早退 return 之前（eslint react-hooks/rules-of-hooks）
  const ch = d?.chart || { ts: [], qps: [], qps_max: [], counts: [], p50: [], p95: [], p99: [], lat_min: [] };
  // useMemo：数据不变不重算（30s 轮询/切窗点击渲染都会重跑本组件）；
  // ≤24h 不渲染热力图，跳过计算
  const dailyCounts = useMemo(() => (hours > 24 ? dailyPointsFromChart(ch) : null), [ch, hours]);

  if (!d && !err) return <Card loading />;

  const pts = (arr, zero) => (ch.ts || []).map((t, i) => ({
    t, v: !arr || arr[i] == null ? null : (arr[i] ?? (zero ? 0 : null)) }));
  // 两大图数据源自 stats/chart（request_log 按窗口分桶，与统计页延迟分位同源同口径）；
  // 峰值保持：QPS 峰值=桶内 10s 子槽最大速率，延迟 Min=桶内极值，毛刺不被桶均值吃掉
  const nArr = (ch.counts || []).map((v) => v || 0);
  const winCalls = nArr.reduce((a, b) => a + b, 0);
  const nzBuckets = nArr.filter((v) => v > 0).length;
  // QPS：窗口 0 调用 → 显式空态（平 0 线会读成"正常运行"）；>24h 窗稀疏流量 → 日粒度热力
  const qpsEmpty = winCalls === 0 ? `近 ${hours} 小时 0 次调用（外发链路空闲，不是"正常运行"）` : null;
  const qpsSeries = ch.ts?.length
    ? [{ name: 'QPS', color: '#1677ff', points: pts(ch.qps, true) },
       { name: 'QPS 峰值', color: '#722ed1', points: pts(ch.qps_max, true) }] : [];
  // 网关延迟分位 P50/P95/P99 改散点：生产是低流量，桶内样本 1~36，
  // 小样本桶的分位数≈单请求值，连线是误导；点大小 ∝ 桶内样本数 n
  const hasLat = (ch.p50 || []).some((v) => v != null);
  const latEmpty = !hasLat ? '窗口内无延迟样本（无经网关的请求）' : null;
  const latSeries = ch.ts?.length ? [
    { name: 'P50', color: '#52c41a', dots: true, n: nArr, points: pts(ch.p50, false) },
    { name: 'P95', color: '#fa8c16', dots: true, n: nArr, points: pts(ch.p95, false) },
    { name: 'P99', color: '#ff4d4f', dots: true, n: nArr, points: pts(ch.p99, false) },
  ] : [];
  const errColor = d && d.err != null
    ? (d.err >= 0.05 ? '#cf1322' : d.err > 0 ? '#d46b08' : '#389e0d') : undefined;
  // 跳审计页带上与总览一致的时间窗（同一 RANGES 表 → since 参数），否则明细口径与卡片数字对不上
  const range = RANGES.find((r) => r.hours === hours);
  const since = range ? range.since : '';
  const rangeLabel = range ? range.label : `最近 ${hours} 小时`;

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      {err && <Alert type="error" showIcon message={`总览刷新失败：${err}（显示上次数据）`} />}
      {!guideHidden && !guideSessionHidden && (
        <Alert type="info" showIcon message="初次使用指引"
          action={<Button size="small" type="link" style={{ padding: 0 }} onClick={dismissGuide}>不再提醒</Button>}
          description={
            <ul style={{ margin: 'var(--gw-sp-4) 0 0', paddingLeft: 'var(--gw-sp-16)', lineHeight: 1.8 }}>
              <li>先在「API KEY 管理」登记客户端 KEY —— 未登记的 key 调 /v1/* 直接 401</li>
              <li>快速验证：「规则测试与检查」页干跑（文本 / 文件都支持，不落审计），或 README 的三行 curl</li>
              <li>改规则 / 路由后先到「规则测试与检查」页干跑验证（生产同款决策链，不产生真实流量）</li>
              <li>有不懂的地方？鼠标悬停带 <span style={{ color: 'var(--gw-faint)' }}>ⓘ</span> 的指标/标题/列头看白话解释（各页面都有：L1/L2、provider、熔断、影子…）</li>
            </ul>
          }
          onClose={() => setGuideSessionHidden(true)} />
      )}
      {/* 时间窗：Portal 进标题右侧（#page-toolbar-slot），标题栏本就常驻；切页卸载自动清空 */}
      {typeof document !== 'undefined' && document.getElementById('page-toolbar-slot')
        ? createPortal((
          <Select size="small" value={hours} onChange={(v) => { setLoading(true); setHours(v); try { localStorage.setItem('gw_hours', String(v)); } catch { /* ignore */ } }} style={{ width: 130 }}
            options={RANGES.map((r) => ({ value: r.hours, label: r.label }))} />
        ), document.getElementById('page-toolbar-slot'))
        : null}
      {/* 切窗期间旧窗数据仍在（不清空），Spin 遮罩给出"在换"的反馈；
          KPI/图表/事件流三块各自是外层 Space 的 item（vertical middle=16px 块间 gap） */}
      <Spin spinning={loading}>
      <Row gutter={[16, 16]}>
        <Col flex={1} style={{ minWidth: 0 }}>
          <AnimatedContent delay={0}>
            <Kpi testid="ov-qps" title={<>QPS（近 10 tick）<Tip term="qps" /></>}
              numValue={d && d.qps != null ? d.qps : null} decimals={1} suffix="req/s"
              go={`/stats?hours=${hours}`} hint={`跳统计页：${hours <= 24 ? 'QPS 趋势' : 'RPD 每日请求数'} / 分位延迟 / 运行指标`} />
          </AnimatedContent>
        </Col>
        <Col flex={1} style={{ minWidth: 0 }}>
          <AnimatedContent delay={40}>
            <Kpi testid="ov-err" title={<>错误率 5xx+429（近10tick）<Tip text="5xx = 网关或上游自己出错；429 = 请求太密集被限流。取最近 10 个采样点（约 100 秒）的平均值。" /></>}
              numValue={d && d.err != null ? d.err * 100 : null} decimals={1} numSuffix="%"
              color={errColor} go={`/stats?focus=err&hours=${hours}`}
              spotlightColor={d && d.err > 0 ? 'rgba(220, 38, 38, 0.09)' : undefined}
              hint="跳统计页：错误率趋势（5xx+429 近 10 tick 口径）" />
          </AnimatedContent>
        </Col>
        <Col flex={1} style={{ minWidth: 0 }}>
          <AnimatedContent delay={80}>
            <Kpi testid="ov-block" title={<>拦截率<Tip term="block" /></>}
              numValue={d && d.total > 0 ? (100 * d.blocked) / d.total : null} decimals={1} numSuffix="%"
              color="var(--gw-red-text)"
              spotlightColor="rgba(220, 38, 38, 0.08)"
              go={`/audit?action=block&since=${since}`} hint={`跳审计页：拦截明细（动作=block，${rangeLabel}）`} />
          </AnimatedContent>
        </Col>
        <Col flex={1} style={{ minWidth: 0 }}>
          <AnimatedContent delay={120}>
            <Kpi testid="ov-route" title={<>本地路由率<Tip term="route_local" /></>}
              numValue={d ? (d.total > 0 ? (100 * d.routeLocal) / d.total : 0) : null} decimals={1} numSuffix="%"
              color={d && d.routeLocal > 0 ? 'var(--gw-orange-text)' : undefined}
              spotlightColor={d && d.routeLocal > 0 ? 'rgba(217, 119, 6, 0.09)' : undefined}
              go={`/audit?action=route_local&since=${since}`} hint={`跳审计页：本地路由明细（机密内容降级，不出境，${rangeLabel}）`} />
          </AnimatedContent>
        </Col>
        <Col flex={1} style={{ minWidth: 0 }}>
          <AnimatedContent delay={160}>
            <Kpi testid="ov-tokens" title={<>Token 用量<Tip term="token" /></>}
              numValue={d && d.tokens ? d.tokens : null} decimals={0}
              suffix={d && d.cost != null ? `tokens · ¥${Number(d.cost).toFixed(2)}` : 'tokens'}
              go={`/stats?focus=billing&hours=${hours}`}
              hint="跳统计页并定位：Token 计费（KEY × 金额 / 每日金额）" />
          </AnimatedContent>
        </Col>
      </Row>
      </Spin>
      <Spin spinning={loading}>
      <Row gutter={[16, 16]}>
        <Col span={12} style={{ minWidth: 0 }}>
          <ChartPanel title={<>{hours <= 24 ? 'QPS' : 'RPD'}<Tip term={hours <= 24 ? 'qps' : undefined} text={hours <= 24 ? undefined : 'RPD（Requests Per Day）：按天统计的每日请求数。'} /></>} fill>
            {qpsEmpty ? (
              <Alert type="info" showIcon message={qpsEmpty} />
            ) : hours <= 24 ? (
              <>
                <T type="secondary" style={{ fontSize: 'var(--gw-fs-12)', display: 'block', marginBottom: 'var(--gw-sp-4)' }}>{'\u00A0'}</T>
                <UPlotChart height={300} yVal={qpsAxis} series={qpsSeries} />
              </>
            ) : (
              <>
                <T type="secondary" style={{ fontSize: 'var(--gw-fs-12)', display: 'block', marginBottom: 'var(--gw-sp-8)' }}>
                  窗口 {winCalls} 次调用 · {(ch.ts || []).length} 桶仅 {nzBuckets} 桶有流量，按日聚合（北京时区）
                </T>
                <div data-testid="ov-qps-daily">
                  {(dailyCounts && dailyCounts.length) ? (
                    <ActivityRibbon
                      data={dailyCounts.map((p) => ({ label: p.day.slice(5), value: p.v }))}
                      label="RPD"
                      unit="req"
                      color="#2563eb"
                      width="100%"
                      height={220}
                      formatValue={(n) => Number(n).toLocaleString('zh-CN')}
                      className="gw-activity-ribbon"
                    />
                  ) : <Alert type="info" showIcon message="暂无日请求数据" />}
                </div>
              </>
            )}
          </ChartPanel>
        </Col>
        <Col span={12} style={{ minWidth: 0 }}>
          <ChartPanel title={<>网关延迟分位<Tip term="p95" /></>}>
            {latEmpty ? (
              <Alert type="info" showIcon message={latEmpty} />
            ) : (
              <>
                {/* 与统计页同图同编码：点大小含义只在那里有提示，落地页补同款 */}
                <T type="secondary" style={{ fontSize: 'var(--gw-fs-12)', display: 'block', marginBottom: 'var(--gw-sp-4)' }}>
                  点大小 = 样本大小
                </T>
                <UPlotChart height={300} yVal={msAxis} series={latSeries} />
              </>
            )}
          </ChartPanel>
        </Col>
      </Row>
      </Spin>
      {d?.events && (
        <Spin spinning={loading}>
        {/* 跳转目标与「本地路由率」KPI 卡一致：降级三类事件（流式降级/本地路由/L2 不可用）
            落库 action 基本都是 route_local，审计页同一筛选即可见 */}
        <EventStreamCard events={d.events} go={`/audit?action=route_local&since=${since}`} />
        </Spin>
      )}
      <Row gutter={[16, 16]}>
        <Col span={12}>
          <SuggestionCard />
        </Col>
        <Col span={12}>
          {/* 总览只要 Provider+状态 两列（明细列去 Provider 管理页看） */}
          <ProviderHealthCard compact />
        </Col>
      </Row>
    </Space>
  );
}
