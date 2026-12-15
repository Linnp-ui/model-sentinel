import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { App as AntdApp, Button, ConfigProvider, Tooltip, theme as antdTheme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { MoonOutlined, SunOutlined } from '@ant-design/icons';
import { registerAntdApp } from './api.js';

// 主题模式：light / dark，选择存 localStorage（gw-theme）。
// 深浅判定只此一处：antd 算法（ConfigProvider）、CSS 变量层（<html data-theme>）、
// Sider 主题、uPlot 轴色、热力图合成底色全从这里取。
// index.html 里有同口径的内联脚本（首屏前定 data-theme，否则深色用户闪一下白底）。
const KEY = 'gw-theme';
const Ctx = createContext(null);

const readMode = () => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'dark' ? 'dark' : 'light';
  } catch (e) {
    return 'light';
  }
};

// 深色下 antd 走 darkAlgorithm；语义色/主色换深色档——浅底上的深色文字
// （#389e0d 等）在深底上不可读，对比度是反的。
const TOKEN = {
  light: {
    colorPrimary: '#2563eb',
    colorLink: '#2563eb',
    colorTextDescription: '#475569',
    colorSuccess: '#15803d',
    colorWarning: '#b45309',
    colorError: '#dc2626',
    colorBgLayout: '#f8fafc',
    colorBgContainer: '#ffffff',
    colorBorderSecondary: '#e2e8f0',
    colorBorder: '#cbd5e1',
  },
  dark: {
    colorPrimary: '#60a5fa',
    colorLink: '#60a5fa',
    colorTextDescription: '#94a3b8',
    colorSuccess: '#4ade80',
    colorWarning: '#fbbf24',
    colorError: '#f87171',
    colorBgLayout: '#0b0f19',
    colorBgContainer: '#111827',
    colorBorderSecondary: '#1e293b',
    colorBorder: '#334155',
  },
};
const COMMON = {
  fontFamily: "'Plus Jakarta Sans', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, sans-serif",
  fontFamilyCode: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  fontSize: 14,
  fontSizeSM: 13,
  borderRadius: 10,
  motionDurationMid: '0.18s',
};

function AntdContextBridge() {
  const { message, modal } = AntdApp.useApp();
  registerAntdApp({ message, modal });
  useEffect(() => {
    registerAntdApp({ message, modal });
  }, [message, modal]);
  return null;
}

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(readMode);

  const isDark = mode === 'dark';

  // CSS 变量层靠 <html data-theme> 切换（theme.css 用 [data-theme='dark'] 选规则）
  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  }, [isDark]);

  const value = useMemo(() => ({
    mode,
    isDark,
    setMode: (m) => {
      setModeState(m);
      try { localStorage.setItem(KEY, m); } catch (e) { /* 隐私模式写不了：本次会话内仍生效 */ }
    },
  }), [mode, isDark]);

  return (
    <Ctx.Provider value={value}>
      <ConfigProvider locale={zhCN} theme={{
        algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: { ...COMMON, ...(isDark ? TOKEN.dark : TOKEN.light) },
        components: {
          Table: { headerBg: isDark ? '#0f172a' : '#f8fafc' },
          Card: { paddingLG: 18 },
          Menu: { itemBorderRadius: 8, itemMarginInline: 8 },
        },
      }}>
        <AntdApp>
          <AntdContextBridge />
          {children}
        </AntdApp>
      </ConfigProvider>
    </Ctx.Provider>
  );
}

export const useTheme = () => useContext(Ctx);

// 顶栏切换按钮：浅色/深色两态切换，图标=当前状态。
const MODES = [
  { key: 'light', label: '浅色', icon: <SunOutlined /> },
  { key: 'dark', label: '深色', icon: <MoonOutlined /> },
];

export function ThemeToggle() {
  const { mode, setMode } = useTheme();
  const i = Math.max(0, MODES.findIndex((m) => m.key === mode));
  const cur = MODES[i];
  const next = MODES[(i + 1) % MODES.length];
  const tip = `主题：${cur.label}（点击切换为${next.label}）`;
  return (
    <Tooltip title={tip}>
      <Button type="text" aria-label={tip} icon={cur.icon} onClick={() => setMode(next.key)} />
    </Tooltip>
  );
}
