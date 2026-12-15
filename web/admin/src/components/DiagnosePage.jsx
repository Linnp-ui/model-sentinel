import { useState, useRef, useMemo } from 'react';
import { Button, Input, Select, Tag, Space, Typography, Alert, Card, Tooltip, Segmented } from 'antd';
import { PlayCircleOutlined, EyeOutlined, SafetyOutlined } from '@ant-design/icons';
import { api, errText, message } from '../api.js';
import { RuleZh } from '../ruleNames.jsx';
import { Tip } from '../terms.jsx';
import { BorderGlow, CountUp, DecryptedText } from './reactbits/index.js';

const { Text } = Typography;

const PRESET_SAMPLES = [
  {
    key: 'safe',
    label: '正常研发问答',
    text: '请帮我对比 PostgreSQL 的 B-Tree 索引与 GIN 索引适用场景。',
  },
  {
    key: 'secret',
    label: '泄露 API Key',
    text: '排查部署失败日志：DEEPSEEK_API_KEY=sk-example-key 请帮忙看看配置。',
  },
  {
    key: 'pii',
    label: '身份证 + 薪酬',
    text: '姓名：张三，身份证号：110101199003072375，手机号：13800138000，本月实发工资 36500 元。',
  },
  {
    key: 'l2gray',
    label: '灰区财务简报',
    text: '2026年Q1华东大区未公开财务报表、毛利率预测与研发预算明细汇总，仅限管理层传阅。',
  },
];

function HighlightedText({ source, spans }) {
  const parts = useMemo(() => {
    if (!source) return [];
    if (!spans || !spans.length) return [{ text: source, span: null }];
    const out = [];
    let pos = 0;
    for (const sp of spans) {
      if (sp.start > pos) {
        out.push({ text: source.slice(pos, sp.start), span: null });
      }
      out.push({ text: source.slice(sp.start, sp.end), span: sp });
      pos = sp.end;
    }
    if (pos < source.length) {
      out.push({ text: source.slice(pos), span: null });
    }
    return out;
  }, [source, spans]);

  if (!source) return <Text type="secondary">（无文本输入）</Text>;

  return (
    <>
      {parts.map((p, idx) => {
        if (!p.span) return <span key={idx}>{p.text}</span>;
        const cls = p.span.category === 'secret'
          ? 'gw-span-secret'
          : p.span.category === 'pii'
            ? 'gw-span-pii'
            : 'gw-span-kw';
        return (
          <Tooltip key={idx} title={`${p.span.type} · 风险权重 +${p.span.weight}`}>
            <mark className={cls}>{p.text}</mark>
          </Tooltip>
        );
      })}
    </>
  );
}

// ---------------- 运维诊断：路由检查器（L1→L2→路由 全链干跑 + 风险片段高亮） ----------------
export default function RouteInspectCard() {
  const [text, setText] = useState('');
  const [channel, setChannel] = useState('check');
  const [picked, setPicked] = useState([]);
  const [res, setRes] = useState(null);
  const [running, setRunning] = useState(false);
  const [viewMode, setViewMode] = useState('highlight');
  const fileRef = useRef(null);

  const pickFiles = async (e) => {
    const fs = [...(e.target.files || [])];
    try {
      const adds = await Promise.all(fs.map((f) => new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok({ filename: f.name, file_data: r.result });
        r.onerror = no;
        r.readAsDataURL(f);
      })));
      const byName = new Map(picked.map((f) => [f.filename, f]));
      for (const f of adds) byName.set(f.filename, f);
      const next = [...byName.values()].slice(0, 5);
      setPicked(next);
      if (next.length < byName.size) {
        message.warning(`最多 5 个文件，已忽略多余的 ${byName.size - next.length} 个`);
      }
    } catch (err) { message.error(errText(err)); }
    if (fileRef.current) fileRef.current.value = '';
  };

  const clearFiles = () => {
    setPicked([]);
    if (fileRef.current) fileRef.current.value = '';
  };

  const runWith = async (overrideText) => {
    const payloadText = overrideText !== undefined ? overrideText : text;
    if (!payloadText.trim() && !picked.length) {
      message.warning('文本 / 文件至少给一个');
      return;
    }
    setRunning(true);
    try {
      setRes(await api('/route-inspect', {
        method: 'POST',
        body: JSON.stringify({
          text: payloadText,
          channel: picked.length ? channel : '',
          files: picked,
        }),
      }));
    } catch (e) { message.error(errText(e)); }
    setRunning(false);
  };

  const actTag = (a) => a === 'allow' ? <Tag color="green">allow</Tag>
    : a === 'route_local' ? <Tag color="orange">route_local</Tag> : <Tag color="red">{a}</Tag>;

  const findings = res?.l1?.findings || {};
  const riskScore = Number(findings.risk_score || 0);
  const grayFloor = Number(res?.l2?.gray_floor ?? 20);
  const gaugePct = Math.min(100, Math.round((riskScore / 200) * 100));
  const floorPct = Math.min(100, Math.round((grayFloor / 200) * 100));
  const gaugeColor = riskScore >= 90 ? '#cf1322' : riskScore >= grayFloor ? '#d46b08' : '#389e0d';

  return (
    <Card
      title={
        <Tooltip title="用和线上一样的流程走一遍：先过 L1 关键词关，再看要不要过 L2 语义关，最后告诉你这条内容会去哪（放行 / 拦截 / 转内网）。只做演练：不落审计、不限流、不转发上游。">
          <span style={{ cursor: 'help' }}>路由检查器</span>
        </Tooltip>
      }
      extra={
        <Space size="small" wrap>
          <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>典型样例：</Text>
          {PRESET_SAMPLES.map((p) => (
            <Button
              key={p.key}
              size="small"
              icon={<PlayCircleOutlined />}
              onClick={() => { setText(p.text); runWith(p.text); }}
            >
              {p.label}
            </Button>
          ))}
        </Space>
      }
    >
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <Input.TextArea
          rows={5}
          placeholder="待审查文本（L1 命中即返回；L1 放行且风险分 ≥ 灰区下限（默认 20）才送 L2；文件通道有解析内容时直接送 L2）"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--gw-sp-8)', alignItems: 'center' }}>
          <Select style={{ width: 300 }} value={channel} onChange={setChannel} options={[
            { value: 'check', label: '文件通道：文件全量解析（magic+OCR+表格）' },
            { value: 'chat', label: '文件通道：workbuddy image_url 内联图' },
            { value: 'responses', label: '文件通道：codex input_file 块' },
          ]} />
          <Tip text="通道 = 客户端把文件/图片送进来的方式，不同客户端格式不一样；选错可能解析不出内容。" />
          <input ref={fileRef} className="file-pick" type="file" multiple aria-label="选择文件" onChange={pickFiles} />
          {picked.length > 0 && <Tag color="blue">已选 {picked.length} 个：{picked.map((f) => f.filename).join('、')}</Tag>}
          {picked.length > 0 && <Button size="small" onClick={clearFiles}>清除文件</Button>}
          <Button type="primary" loading={running} onClick={() => runWith()} style={{ marginLeft: 'auto' }}>运行检查</Button>
        </div>

        {res && (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <Alert
              type={res.final_action === 'allow' ? 'success' : res.final_action === 'route_local' ? 'warning' : 'error'}
              showIcon
              message={
                <Space wrap className="gw-tabular">
                  <span>终判：<Tag color={res.final_action === 'allow' ? 'green' : res.final_action === 'route_local' ? 'orange' : 'red'}><DecryptedText text={res.final_action} triggerKey={`${res.final_rule}-${riskScore}`} /></Tag>（<RuleZh name={res.final_rule} />）</span>
                  <Text code className="gw-mono">
                    去向：{res.routing.provider || res.routing.error}
                    {res.routing.local ? '（内网）' : '（外网）'}
                    {res.routing.model ? ` / ${res.routing.model}` : ''}
                  </Text>
                </Space>
              }
              description={
                <Space direction="vertical" size={6} style={{ width: '100%' }}>
                  <Space size="small" wrap className="gw-tabular">
                    <span>L1：<RuleZh name={res.l1.rule} /> {actTag(res.l1.action)}（{res.l1.latency_ms ?? 1}ms）</span>
                    {res.l2.triggered
                      ? <span>L2：{res.l2.label} conf={Number(res.l2.confidence || 0).toFixed(2)}（{res.l2.latency_ms}ms）</span>
                      : <span>L2 跳过：{res.l2.skipped || '-'}</span>}
                    {res.channel && res.channel !== 'text' && <span>通道：{res.channel}</span>}
                  </Space>
                  {res.l2.triggered && res.l2.reason && <div>L2 理由：{res.l2.reason}</div>}
                  {res.l2.triggered && res.l2.degraded && <div><Tag color="volcano">L2 降级兜底（超时/坏 JSON/熔断）</Tag></div>}
                  {res.files && res.files.length > 0 && res.files.map((f, i) => (
                    <div key={i}>文件 {f.filename}{f.ext ? `.${f.ext}` : ''}{f.parsed_chars != null ? `（解析 ${f.parsed_chars} 字）` : ''}：{f.note || ''}</div>
                  ))}
                  {res.routing.gateway_key && !res.routing.gateway_key.configured && res.routing.gateway_key.note
                    && <div><Tag color="red">{res.routing.gateway_key.note}</Tag></div>}
                  <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>
                    {res.uncovered && res.uncovered.length
                      ? `本次干跑不生效的维度：${res.uncovered.join('、')}（当前策略真写了这些条件，此处恒不命中）`
                      : '当前策略用到的条件维度，本次干跑全部生效'}
                  </Text>
                </Space>
              }
            />

            <BorderGlow>
              <div style={{ padding: '14px 16px', borderRadius: 10, background: 'var(--gw-surface)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <Space size="middle" className="gw-tabular">
                    <Text strong>综合风险评分：<CountUp to={riskScore} /> / 200</Text>
                    <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>
                      密钥 {findings.secret_hits ?? 0} · 个人敏感 {findings.sensitive_hits ?? 0} · 关键词 {findings.keyword_hits ?? 0} · 灰区下限 {grayFloor}
                    </Text>
                  </Space>
                  {(findings.matched_types?.length > 0 || findings.keywords?.length > 0) && (
                    <Space size={4} wrap>
                      {(findings.matched_types || []).map((t) => <Tag key={t} color="red">{t}</Tag>)}
                      {(findings.keywords || []).slice(0, 6).map((k) => <Tag key={k} color="blue">{k}</Tag>)}
                    </Space>
                  )}
                </div>
                <Tooltip title={`当前风险分 ${riskScore}，黑线标记 L2 灰区下限 (${grayFloor})`}>
                  <div className="gw-gauge-track">
                    <div className="gw-gauge-fill" style={{ width: `${gaugePct}%`, background: gaugeColor }} />
                    <div className="gw-gauge-marker" style={{ left: `${floorPct}%` }} />
                  </div>
                </Tooltip>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <Text strong style={{ fontSize: 'var(--gw-fs-13)' }}>检测片段标注与脱敏预览</Text>
                  <Segmented
                    size="small"
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: 'highlight', label: '原文风险高亮', icon: <EyeOutlined /> },
                      { value: 'redacted', label: '脱敏对照文本', icon: <SafetyOutlined /> },
                    ]}
                  />
                </div>
                <div className="gw-inspect-box">
                  {viewMode === 'redacted'
                    ? (res.l1?.redacted_text || text || '（空）')
                    : <HighlightedText source={text} spans={res.l1?.spans} />}
                </div>
              </div>
            </BorderGlow>
          </Space>
        )}
      </Space>
    </Card>
  );
}
