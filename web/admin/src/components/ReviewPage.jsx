import { useEffect, useState } from 'react';
import { Button, Input, Space, Alert, Card, Typography, Tag, Tooltip } from 'antd';
import { PlayCircleOutlined } from '@ant-design/icons';
import { api, errText, message } from '../api.js';
import RouteInspectCard from './DiagnosePage.jsx';
import { Tip } from '../terms.jsx';
import { DecryptedText, CountUp } from './reactbits/index.js';

const { Text } = Typography;

const L2_SAMPLES = [
  { label: '常规技术咨询', text: '如何用 Nginx 配置 WebSocket 反向代理与心跳超时参数？' },
  { label: '未公开财报', text: '附件为 2026 年 Q1 华东大区未公开财务报表与毛利率内部测算，请勿外传。' },
  { label: '施工图参数', text: '3 号楼地下室施工图配筋率与结构图号 A-12 标高变更纪要。' },
];

export default function ReviewPage() {
  const [l2Test, setL2Test] = useState(null);
  const [l2Input, setL2Input] = useState('');
  const [running, setRunning] = useState(false);
  const [threshold, setThreshold] = useState(0.7);

  useEffect(() => {
    api('/model-policy')
      .then((d) => {
        const th = d?.policy?.review_model?.threshold;
        if (typeof th === 'number') setThreshold(th);
      })
      .catch(() => {});
  }, []);

  const runL2Test = async (overrideText) => {
    const text = overrideText !== undefined ? overrideText : l2Input;
    if (!text.trim()) {
      message.warning('请输入要测试的内容');
      return;
    }
    setRunning(true);
    try {
      const d = await api('/l2/test', { method: 'POST', body: JSON.stringify({ text }) });
      setL2Test(d.result);
    } catch (e) { message.error(errText(e)); }
    setRunning(false);
  };

  const conf = Number(l2Test?.confidence || 0);
  const confPct = Math.min(100, Math.round(conf * 100));
  const thPct = Math.min(100, Math.round(threshold * 100));
  const hitThreshold = l2Test?.label === 'CONFIDENTIAL' && conf >= threshold;

  return (
    <Space direction="vertical" style={{ width: '100%' }} size="middle">
      <Card
        title={<>L2 规则测试<Tip term="l2" /></>}
        extra={
          <Space size="small" wrap>
            <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>快速样例：</Text>
            {L2_SAMPLES.map((s) => (
              <Button
                key={s.label}
                size="small"
                icon={<PlayCircleOutlined />}
                onClick={() => { setL2Input(s.text); runL2Test(s.text); }}
              >
                {s.label}
              </Button>
            ))}
          </Space>
        }
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <Input.TextArea
            rows={4}
            value={l2Input}
            onChange={(e) => setL2Input(e.target.value)}
            placeholder="粘贴待识别内容，查看 L2 审查判定（label / confidence / reason）…"
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Text type="secondary" className="gw-tabular" style={{ fontSize: 'var(--gw-fs-12)' }}>
              当前生效判密阈值：confidence ≥ {threshold.toFixed(2)}（命中后自动转内网）
            </Text>
            <Button type="primary" loading={running} onClick={() => runL2Test()}>运行 L2 判定</Button>
          </div>
          {l2Test && (
            <Alert
              showIcon
              type={hitThreshold ? 'warning' : 'success'}
              message={
                <Space size="small" className="gw-tabular">
                  <Tag color={l2Test.label === 'CONFIDENTIAL' ? 'orange' : 'green'}>
                    <DecryptedText text={l2Test.label} triggerKey={`${l2Test.label}-${conf}`} />
                  </Tag>
                  <span>置信度 <CountUp to={conf} decimals={2} /></span>
                  <span>·</span>
                  <span>耗时 {l2Test.latency_ms ?? 0}ms</span>
                  <span>·</span>
                  <span>{hitThreshold ? '达到阈值 → 触发本地路由' : '未触发拦截 → 放行'}</span>
                </Space>
              }
              description={
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <div>{l2Test.reason || ''}{l2Test.disabled ? '（L2 未启用，当前为降级结果）' : ''}</div>
                  <Tooltip title={`当前置信度 ${conf.toFixed(2)}，黑线标记网关判密阈值 (${threshold.toFixed(2)})`}>
                    <div className="gw-gauge-track">
                      <div
                        className="gw-gauge-fill"
                        style={{
                          width: `${confPct}%`,
                          background: hitThreshold ? '#d46b08' : '#389e0d',
                        }}
                      />
                      <div className="gw-gauge-marker" style={{ left: `${thPct}%` }} />
                    </div>
                  </Tooltip>
                </Space>
              }
            />
          )}
        </Space>
      </Card>

      <RouteInspectCard />
    </Space>
  );
}
