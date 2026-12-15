import { useEffect, useMemo, useState } from 'react';
import { Modal, Input, Typography, Tag, Space, Button, Spin } from 'antd';
import { SearchOutlined, ThunderboltOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { api } from '../api.js';
import { SpotlightCard, DecryptedText } from './reactbits/index.js';

const { Text } = Typography;

const QUICK_ROUTES = [
  { key: 'overview', title: '总览仪表盘', group: '观测', keywords: 'overview dashboard qps kpi 概览' },
  { key: 'keys', title: 'API KEY 管理', group: '接入', keywords: 'api key token 密钥 登记' },
  { key: 'rules', title: 'L1 / L2 安全规则管理', group: '安全策略', keywords: 'rules policy yaml 规则 拦截 策略' },
  { key: 'review', title: '规则测试与路由检查器', group: '安全策略', keywords: 'review inspect dry run 诊断 脱敏 测试' },
  { key: 'keyrules', title: 'KEY 黑白名单', group: '安全策略', keywords: 'blacklist whitelist keyrules 黑名单 白名单' },
  { key: 'modelpolicy', title: '模型策略与别名路由', group: '路由与模型', keywords: 'model policy alias 候选 模型 限额' },
  { key: 'provider', title: 'Provider 与熔断管理', group: '路由与模型', keywords: 'provider circuit health 上游 熔断 探活' },
  { key: 'stats', title: '统计与计费可视化', group: '观测', keywords: 'stats billing token cost 费用 统计' },
  { key: 'l2', title: 'L2 语义影子与标注', group: '观测', keywords: 'l2 shadow divergence retrain 影子 分歧' },
  { key: 'audit', title: '审计日志明细', group: '观测', keywords: 'audit logs csv 审计 检索' },
  { key: 'password', title: '管理员密码设置', group: '系统', keywords: 'password auth 密码' },
];

export default function CommandPalette({ open, onClose, onNavigate, onToggleTheme }) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [inspectRes, setInspectRes] = useState(null);
  const [inspecting, setInspecting] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIdx(0);
      setInspectRes(null);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return QUICK_ROUTES;
    return QUICK_ROUTES.filter(
      (r) => r.title.toLowerCase().includes(q)
        || r.group.toLowerCase().includes(q)
        || r.keywords.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [filtered.length, query]);

  const runQuickInspect = async () => {
    const text = query.trim();
    if (!text) return;
    setInspecting(true);
    try {
      const r = await api('/route-inspect', {
        method: 'POST',
        body: JSON.stringify({ text, channel: 'text' }),
      });
      setInspectRes(r);
    } catch {
      setInspectRes(null);
    }
    setInspecting(false);
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={640}
      destroyOnHidden
      title={
        <Space size="small">
          <ThunderboltOutlined style={{ color: 'var(--gw-primary)' }} />
          <span>快速跳转与即时策略干跑</span>
        </Space>
      }
    >
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <Input
          autoFocus
          allowClear
          prefix={<SearchOutlined />}
          placeholder="输入页面名称（如 审计 / 规则 / 熔断），或直接输入任意文本做即时安全干跑…"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setInspectRes(null); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && filtered.length > 0) {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % filtered.length);
            } else if (e.key === 'ArrowUp' && filtered.length > 0) {
              e.preventDefault();
              setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
            }
          }}
          onPressEnter={() => {
            if (filtered.length > 0 && query.trim().length < 16) {
              const chosen = filtered[activeIdx] || filtered[0];
              onNavigate(chosen.key);
              onClose();
            } else if (query.trim()) {
              runQuickInspect();
            }
          }}
        />

        {query.trim().length > 0 && (
          <SpotlightCard
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: 8,
              border: '1px solid var(--gw-border)',
              background: 'var(--gw-bg)',
            }}
          >
            <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>
              将「{query.trim().slice(0, 28)}{query.trim().length > 28 ? '…' : ''}」送入 L1→L2 引擎试跑
            </Text>
            <Button size="small" type="primary" loading={inspecting} onClick={runQuickInspect}>
              即时检测
            </Button>
          </SpotlightCard>
        )}

        {inspecting && <div style={{ textAlign: 'center', padding: 12 }}><Spin size="small" /></div>}

        {inspectRes && (
          <SpotlightCard
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--gw-border)',
              background: 'var(--gw-surface)',
            }}
          >
            <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
              <Space size="small">
                <Tag color={inspectRes.final_action === 'allow' ? 'green' : inspectRes.final_action === 'route_local' ? 'orange' : 'red'}>
                  <DecryptedText text={inspectRes.final_action} triggerKey={inspectRes.final_rule} />
                </Tag>
                <Text strong>命中：{inspectRes.final_rule}</Text>
                <Text type="secondary" className="gw-tabular">
                  风险分 {inspectRes.l1?.findings?.risk_score ?? 0}
                </Text>
              </Space>
              <Text code className="gw-mono">
                {inspectRes.routing?.provider || inspectRes.routing?.error}
                {inspectRes.routing?.model ? ` / ${inspectRes.routing.model}` : ''}
              </Text>
            </Space>
          </SpotlightCard>
        )}

        <div className="gw-cmd-list" style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
          {filtered.map((item, idx) => {
            const isActive = idx === activeIdx;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => { onNavigate(item.key); onClose(); }}
                onMouseEnter={() => setActiveIdx(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: `1px solid ${isActive ? 'var(--gw-border)' : 'transparent'}`,
                  background: isActive ? 'var(--gw-bg)' : 'transparent',
                  color: 'var(--gw-text)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background-color 120ms ease, border-color 120ms ease',
                }}
              >
                <Space size="small">
                  <Text strong>{item.title}</Text>
                  <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>· {item.group}</Text>
                </Space>
                <ArrowRightOutlined style={{ fontSize: 12, color: isActive ? 'var(--gw-primary)' : 'var(--gw-faint)' }} />
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div style={{ padding: 16, textAlign: 'center' }}>
              <Text type="secondary">未匹配到页面，可点击上方「即时检测」测试这段文本</Text>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--gw-border)' }}>
          <Text type="secondary" style={{ fontSize: 'var(--gw-fs-12)' }}>
            ↑/↓ 选择 · Enter 跳转 · Esc 关闭
          </Text>
          <Button size="small" onClick={() => { onToggleTheme(); }}>
            切换深浅主题
          </Button>
        </div>
      </Space>
    </Modal>
  );
}

