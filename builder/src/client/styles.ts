import xtermCss from '@xterm/xterm/css/xterm.css'

export const STYLE_TAG_ID = 'dsh-ssh-cockpit/styles'

const COCKPIT_CSS = `
.sshc-root {
  --sshc-ui-font: "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --sshc-mono: "JetBrains Mono", "JetBrainsMono Nerd Font", "Cascadia Mono", Consolas, ui-monospace, monospace;
  --sshc-term-bg: #0b0e14;
  --sshc-term-bar-bg: rgba(255, 255, 255, 0.04);
  --sshc-term-bar-fg: #9da7b3;
  --sshc-term-bar-title: #cbd5e1;
  --sshc-term-border: rgba(255, 255, 255, 0.08);
  --sshc-scan-a: #38bdf8;
  --sshc-scan-b: #a855f7;
  --sshc-hud-bg: rgba(56, 189, 248, 0.14);
  --sshc-hud-border: rgba(56, 189, 248, 0.4);
  --sshc-hud-fg: #7dd3fc;
  --sshc-accent: #2563eb;
  --sshc-accent-soft: rgba(37, 99, 235, 0.12);
  --sshc-track-bg: rgba(148, 163, 184, 0.24);
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  min-width: 0;
  background: var(--dsw-alias-bg-base, #ffffff);
  color: var(--dsw-alias-label-primary, #0f172a);
  font-family: var(--sshc-ui-font);
  font-size: 13px;
  -webkit-font-smoothing: antialiased;
  position: relative;
  overflow: hidden;
}

.sshc-root[data-theme="cyber"] {
  --dsw-alias-bg-base: #080c16;
  --dsw-alias-bg-layer-1: #0d1323;
  --dsw-alias-bg-layer-2: #141c33;
  --dsw-alias-bg-layer-3: #1c2747;
  --dsw-alias-label-primary: #e2f1ff;
  --dsw-alias-label-secondary: #8ea9c9;
  --dsw-alias-label-tertiary: #647d9e;
  --dsw-alias-border-l2: rgba(34, 211, 238, 0.34);
  --dsw-alias-border-l3: rgba(56, 189, 248, 0.2);
  --dsw-alias-brand-primary: #06b6d4;
  --dsw-alias-state-error-primary: #fb7185;
  --sshc-term-bg: #070b14;
  --sshc-term-bar-bg: rgba(34, 211, 238, 0.06);
  --sshc-term-bar-fg: #8ea9c9;
  --sshc-term-bar-title: #67e8f9;
  --sshc-term-border: rgba(34, 211, 238, 0.22);
  --sshc-scan-a: #22d3ee;
  --sshc-scan-b: #c084fc;
  --sshc-accent: #06b6d4;
  --sshc-accent-soft: rgba(6, 182, 212, 0.16);
  --sshc-track-bg: rgba(148, 163, 184, 0.2);
}

.sshc-root[data-theme="tokyo"] {
  --dsw-alias-bg-base: #1a1b26;
  --dsw-alias-bg-layer-1: #16161e;
  --dsw-alias-bg-layer-2: #24283b;
  --dsw-alias-bg-layer-3: #2f3549;
  --dsw-alias-label-primary: #c0caf5;
  --dsw-alias-label-secondary: #9aa5ce;
  --dsw-alias-label-tertiary: #6873a1;
  --dsw-alias-border-l2: rgba(122, 162, 247, 0.32);
  --dsw-alias-border-l3: rgba(122, 162, 247, 0.18);
  --dsw-alias-brand-primary: #7aa2f7;
  --dsw-alias-state-error-primary: #f7768e;
  --sshc-term-bg: #1a1b26;
  --sshc-term-bar-bg: #16161e;
  --sshc-term-bar-fg: #9aa5ce;
  --sshc-term-bar-title: #7aa2f7;
  --sshc-term-border: rgba(122, 162, 247, 0.2);
  --sshc-scan-a: #7aa2f7;
  --sshc-scan-b: #bb9af7;
  --sshc-accent: #7aa2f7;
  --sshc-accent-soft: rgba(122, 162, 247, 0.16);
  --sshc-track-bg: rgba(148, 163, 184, 0.2);
}

.sshc-root[data-theme="paper"] {
  --dsw-alias-bg-base: #ffffff;
  --dsw-alias-bg-layer-1: #f8fafc;
  --dsw-alias-bg-layer-2: #f1f5f9;
  --dsw-alias-bg-layer-3: #e2e8f0;
  --dsw-alias-label-primary: #0f172a;
  --dsw-alias-label-secondary: #475569;
  --dsw-alias-label-tertiary: #64748b;
  --dsw-alias-border-l2: rgba(15, 23, 42, 0.2);
  --dsw-alias-border-l3: rgba(15, 23, 42, 0.12);
  --dsw-alias-brand-primary: #2563eb;
  --dsw-alias-state-error-primary: #dc2626;
  --sshc-term-bg: #f8fafc;
  --sshc-term-bar-bg: #f1f5f9;
  --sshc-term-bar-fg: #475569;
  --sshc-term-bar-title: #0f172a;
  --sshc-term-border: rgba(15, 23, 42, 0.12);
  --sshc-scan-a: #2563eb;
  --sshc-scan-b: #7c3aed;
  --sshc-hud-bg: rgba(37, 99, 235, 0.1);
  --sshc-hud-border: rgba(37, 99, 235, 0.35);
  --sshc-hud-fg: #1d4ed8;
  --sshc-accent: #2563eb;
  --sshc-accent-soft: rgba(37, 99, 235, 0.1);
  --sshc-track-bg: rgba(15, 23, 42, 0.12);
}

.sshc-header {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 12px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.04));
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.18));
  flex: none;
}

.sshc-header-top {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.sshc-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  background: #6e7681;
  transition: background 0.2s ease, box-shadow 0.2s ease;
}

.sshc-status-dot[data-status="connected"] {
  background: #16a34a;
  box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.22), 0 0 8px rgba(22, 163, 74, 0.55);
  animation: sshc-pulse-green 2.4s infinite;
}

.sshc-status-dot[data-status="connecting"] {
  background: #0284c7;
  box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.25);
  animation: sshc-pulse-blue 1s infinite;
}

.sshc-status-dot[data-status="needs_auth"] {
  background: #d97706;
  box-shadow: 0 0 0 3px rgba(217, 119, 6, 0.25);
}

.sshc-status-dot[data-status="error"] {
  background: var(--dsw-alias-state-error-primary, #dc2626);
  box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.22);
}

@keyframes sshc-pulse-green {
  0%, 100% { box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.25), 0 0 8px rgba(22, 163, 74, 0.5); }
  50% { box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.1), 0 0 12px rgba(22, 163, 74, 0.75); }
}

@keyframes sshc-pulse-blue {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.25); opacity: 0.7; }
}

.sshc-target {
  font-family: var(--sshc-mono);
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, inherit);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 120px;
  min-width: 0;
}

.sshc-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22));
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08));
  color: var(--dsw-alias-label-secondary, #64748b);
  white-space: nowrap;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 0 1 auto;
}

.sshc-pill-live {
  border-color: rgba(37, 99, 235, 0.45);
  background: var(--sshc-accent-soft);
  color: var(--sshc-accent);
}

.sshc-select {
  height: 26px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.26));
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--sshc-ui-font);
  font-size: 12px;
  font-weight: 500;
  outline: none;
  cursor: pointer;
  flex: none;
}

.sshc-select:hover {
  border-color: var(--dsw-alias-border-l2, rgba(128,128,128,0.42));
}

.sshc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.26));
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--sshc-ui-font);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
  flex: none;
}

.sshc-btn:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,0.16));
  border-color: var(--dsw-alias-border-l2, rgba(128,128,128,0.42));
}

.sshc-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sshc-btn-active {
  border-color: var(--sshc-accent);
  background: var(--sshc-accent-soft);
  color: var(--sshc-accent);
}

.sshc-btn[data-active="true"] {
  border-color: var(--sshc-accent);
  background: var(--sshc-accent-soft);
  color: var(--sshc-accent);
}

.sshc-btn-primary {
  background: var(--dsw-alias-brand-primary, #2563eb);
  border-color: var(--dsw-alias-brand-primary, #2563eb);
  color: #ffffff;
}

.sshc-btn-primary:hover:not(:disabled) {
  filter: brightness(1.08);
  background: var(--dsw-alias-brand-primary, #2563eb);
  border-color: var(--dsw-alias-brand-primary, #2563eb);
}

.sshc-btn-danger {
  color: var(--dsw-alias-state-error-primary, #dc2626);
  border-color: rgba(220, 38, 38, 0.35);
}

.sshc-btn-danger:hover:not(:disabled) {
  background: rgba(220, 38, 38, 0.12);
}

.sshc-header-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.sshc-cwd {
  font-family: var(--sshc-mono);
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #64748b);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

/* Connect Panel */
.sshc-connect-wrap {
  padding: 16px 14px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sshc-connect-card {
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.24));
  border-radius: 12px;
  padding: 16px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.04));
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sshc-connect-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, inherit);
}

.sshc-form-grid {
  display: grid;
  grid-template-columns: 1fr 96px;
  gap: 10px;
}

.sshc-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sshc-field label {
  font-size: 13px;
  color: var(--dsw-alias-label-secondary, #64748b);
  font-weight: 500;
}

.sshc-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.sshc-input {
  width: 100%;
  box-sizing: border-box;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.3));
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 14px;
  font-family: var(--sshc-mono);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.sshc-input::placeholder {
  font-family: var(--sshc-ui-font);
  font-size: 13px;
  color: var(--dsw-alias-label-tertiary, #94a3b8);
}

.sshc-input:focus {
  border-color: var(--sshc-accent);
  box-shadow: 0 0 0 3px var(--sshc-accent-soft);
}

.sshc-eye-btn {
  position: absolute;
  right: 8px;
  background: transparent;
  border: none;
  color: var(--dsw-alias-label-tertiary, #64748b);
  cursor: pointer;
  font-family: var(--sshc-ui-font);
  font-size: 12.5px;
  padding: 4px 6px;
}

.sshc-eye-btn:hover {
  color: var(--dsw-alias-label-primary, inherit);
}

.sshc-recent-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.sshc-recent-chip {
  font-family: var(--sshc-mono);
  font-size: 12.5px;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.25));
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08));
  color: var(--dsw-alias-label-secondary, inherit);
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.sshc-recent-chip:hover {
  border-color: var(--sshc-accent);
  color: var(--sshc-accent);
}

.sshc-error-banner {
  padding: 10px 12px;
  border-radius: 9px;
  background: rgba(220, 38, 38, 0.1);
  border: 1px solid rgba(220, 38, 38, 0.35);
  color: var(--dsw-alias-state-error-primary, #dc2626);
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-word;
}

.sshc-notice-banner {
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--sshc-accent-soft);
  border: 1px solid rgba(37, 99, 235, 0.3);
  color: var(--sshc-accent);
  font-size: 12.5px;
  line-height: 1.5;
}

/* Split layout */
.sshc-split {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.sshc-top-pane {
  display: flex;
  flex-direction: column;
  min-height: 120px;
  position: relative;
  overflow: hidden;
  background: var(--sshc-term-bg, #0b0e14);
}

.sshc-term-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  background: var(--sshc-term-bar-bg, rgba(255, 255, 255, 0.04));
  border-bottom: 1px solid var(--sshc-term-border, rgba(255, 255, 255, 0.08));
  font-size: 12px;
  color: var(--sshc-term-bar-fg, #9da7b3);
  flex: none;
  position: relative;
}

.sshc-term-bar[data-ai-running="true"]::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--sshc-scan-a, #38bdf8), var(--sshc-scan-b, #a855f7), var(--sshc-scan-a, #38bdf8), transparent);
  background-size: 200% 100%;
  animation: sshc-scan 1.4s linear infinite;
}

@keyframes sshc-scan {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.sshc-ai-hud {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--sshc-hud-bg, rgba(56, 189, 248, 0.14));
  border: 1px solid var(--sshc-hud-border, rgba(56, 189, 248, 0.4));
  color: var(--sshc-hud-fg, #7dd3fc);
  font-family: var(--sshc-mono);
  font-size: 12px;
  max-width: 65%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sshc-xterm-host {
  flex: 1;
  min-height: 0;
  padding: 6px 6px 2px 10px;
  overflow: hidden;
}

.sshc-xterm-host .xterm {
  height: 100%;
}

.sshc-xterm-host .xterm-viewport {
  background-color: transparent !important;
}

.sshc-xterm-host .xterm-cursor {
  transition: opacity 90ms ease;
}

.sshc-splitter {
  height: 8px;
  flex: none;
  cursor: row-resize;
  background: var(--dsw-alias-bg-layer-2, #e2e8f0);
  border-top: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22));
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22));
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s ease;
}

.sshc-splitter:hover, .sshc-splitter[data-dragging="true"] {
  background: var(--sshc-accent-soft);
}

.sshc-splitter-grip {
  width: 44px;
  height: 3px;
  border-radius: 999px;
  background: var(--dsw-alias-label-tertiary, rgba(100, 116, 139, 0.55));
}

/* Bottom Tabbed Workspace */
.sshc-bottom-pane {
  flex: 1;
  min-height: 140px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-base, #ffffff);
  container-type: inline-size;
}

.sshc-bottom-pane[data-collapsed="true"] {
  flex: none;
  min-height: 0;
  height: auto;
}

.sshc-tabbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 10px;
  height: 34px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.04));
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.2));
  flex: none;
}

.sshc-tabs-left {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 100%;
  min-width: 0;
}

.sshc-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 10px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #64748b);
  font-family: var(--sshc-ui-font);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.sshc-tab-btn:hover {
  color: var(--dsw-alias-label-primary, inherit);
}

.sshc-tab-btn[data-active="true"] {
  color: var(--sshc-accent);
  border-bottom-color: var(--sshc-accent);
  font-weight: 600;
}

.sshc-tab-badge {
  font-family: var(--sshc-mono);
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.14));
  color: var(--dsw-alias-label-secondary, #64748b);
}

.sshc-tabs-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.sshc-mini-stats {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22));
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08));
  font-family: var(--sshc-mono);
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary, #475569);
  cursor: pointer;
  white-space: nowrap;
}

.sshc-mini-stats:hover {
  border-color: var(--sshc-accent);
  color: var(--dsw-alias-label-primary, inherit);
}

@container (max-width: 540px) {
  .sshc-mini-stats-net {
    display: none;
  }
}

@container (max-width: 420px) {
  .sshc-mini-stats {
    display: none;
  }
}

/* Explorer */
.sshc-explorer-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.sshc-explorer-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.16));
  background: var(--dsw-alias-bg-base, transparent);
  flex: none;
}

.sshc-path-form {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: 1 1 140px;
  min-width: 0;
}

.sshc-path-input {
  flex: 1 1 80px;
  min-width: 0;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.28));
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.05));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--sshc-mono);
  font-size: 12.5px;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.sshc-path-input:focus {
  border-color: var(--sshc-accent);
  box-shadow: 0 0 0 2px var(--sshc-accent-soft);
}

.sshc-jump-err {
  padding: 5px 10px;
  font-size: 12px;
  color: var(--dsw-alias-state-error-primary, #dc2626);
  background: rgba(220, 38, 38, 0.08);
  border-bottom: 1px solid rgba(220, 38, 38, 0.22);
  flex: none;
}

.sshc-transfer-bar {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--sshc-accent);
  background: var(--sshc-accent-soft);
  border-bottom: 1px solid rgba(37, 99, 235, 0.22);
  flex: none;
}

.sshc-transfer-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sshc-progress-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--sshc-track-bg);
  overflow: hidden;
}

.sshc-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--sshc-accent);
  transition: width 0.15s ease;
}

.sshc-inline-op {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 10px;
  font-size: 12px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.05));
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22));
  flex: none;
}

.sshc-inline-op[data-danger="true"] {
  background: rgba(220, 38, 38, 0.08);
  border-bottom-color: rgba(220, 38, 38, 0.25);
  color: var(--dsw-alias-state-error-primary, #dc2626);
}

.sshc-drop-zone {
  position: relative;
}

.sshc-drop-overlay {
  position: absolute;
  inset: 6px;
  z-index: 10;
  border: 2px dashed var(--sshc-accent);
  border-radius: 10px;
  background: var(--sshc-accent-soft);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  color: var(--sshc-accent);
  pointer-events: none;
}

.sshc-explorer-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(155px, 34%) 1fr;
  overflow: hidden;
}

.sshc-tree-col {
  border-right: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.2));
  overflow-y: auto;
  overflow-x: hidden;
  padding: 4px 0;
  min-height: 0;
}

@container (max-width: 480px) {
  .sshc-explorer-body {
    grid-template-columns: 1fr;
    grid-template-rows: 42% 58%;
  }
  .sshc-tree-col {
    border-right: none;
    border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.2));
  }
}

.sshc-tree-row {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--sshc-ui-font);
  font-size: 12.5px;
  line-height: 26px;
  height: 26px;
  padding-right: 8px;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sshc-tree-row:hover {
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.12));
}

.sshc-tree-row[data-active="true"] {
  background: var(--sshc-accent-soft);
  color: var(--sshc-accent);
  font-weight: 600;
}

.sshc-tree-row[data-cwd="true"] {
  border-left: 2px solid #16a34a;
}

.sshc-tree-row[data-drop-target="true"] {
  background: var(--sshc-accent-soft);
  outline: 1.5px dashed var(--sshc-accent);
  outline-offset: -2px;
  color: var(--sshc-accent);
  font-weight: 600;
}

.sshc-tree-name {
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}

.sshc-dir-err {
  font-size: 11.5px;
  color: var(--dsw-alias-state-error-primary, #dc2626);
  line-height: 22px;
  padding-right: 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sshc-preview-col {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.sshc-preview-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.16));
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.03));
  font-size: 12px;
  flex: none;
}

.sshc-preview-path {
  font-family: var(--sshc-mono);
  color: var(--dsw-alias-label-primary, inherit);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.sshc-badge-ai {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(22, 163, 74, 0.14);
  color: #16a34a;
  border: 1px solid rgba(22, 163, 74, 0.35);
  flex: none;
}

.sshc-code-scroll {
  flex: 1;
  overflow: auto;
  padding: 8px 0;
  font-family: var(--sshc-mono);
  font-size: 15px;
  line-height: 1.55;
  tab-size: 2;
}

.sshc-code-line {
  display: flex;
  padding: 0 12px 0 0;
  white-space: pre;
}

.sshc-code-line[data-diff="add"] {
  background: var(--dsw-alias-file-diff-added-bg, rgba(22, 163, 74, 0.14));
}

.sshc-code-line[data-diff="del"] {
  background: var(--dsw-alias-file-diff-deleted-bg, rgba(220, 38, 38, 0.14));
}

.sshc-line-no {
  width: 48px;
  padding-right: 12px;
  text-align: right;
  color: var(--dsw-alias-label-tertiary, #6e7681);
  user-select: none;
  flex: none;
}

.sshc-line-text {
  flex: 1;
  min-width: 0;
}

.sshc-dir-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}

.sshc-dir-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  text-align: left;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary, #64748b);
  background: var(--dsw-alias-bg-layer-1, #f8fafc);
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.18));
  white-space: nowrap;
}

.sshc-dir-row {
  cursor: pointer;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.1));
  transition: background 0.12s ease;
}

.sshc-dir-row:hover {
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.12));
}

.sshc-dir-row[data-drop-target="true"] {
  background: var(--sshc-accent-soft);
  outline: 1.5px dashed var(--sshc-accent);
  outline-offset: -2px;
}

.sshc-dir-row td {
  padding: 6px 10px;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary, inherit);
}

.sshc-dir-row td.sshc-col-meta {
  font-family: var(--sshc-mono);
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary, #64748b);
}

/* System Monitor Dashboard */
.sshc-mon-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sshc-mon-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.sshc-mon-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.sshc-mon-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

@container (max-width: 520px) {
  .sshc-mon-grid {
    grid-template-columns: 1fr;
  }
}

.sshc-mon-card {
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.2));
  border-radius: 10px;
  padding: 10px 12px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.03));
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.sshc-mon-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sshc-mon-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, inherit);
}

.sshc-mon-big {
  font-family: var(--sshc-mono);
  font-size: 16px;
  font-weight: 700;
}

.sshc-mon-net-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--sshc-mono);
  font-size: 12px;
  font-weight: 600;
}

.sshc-mon-track {
  width: 100%;
  height: 7px;
  border-radius: 999px;
  background: var(--sshc-track-bg);
  overflow: hidden;
}

.sshc-mon-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.35s ease, background-color 0.25s ease;
}

.sshc-spark {
  width: 100%;
  height: 42px;
  display: block;
}

.sshc-mon-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-family: var(--sshc-mono);
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #64748b);
  flex-wrap: wrap;
}

.sshc-disk-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.sshc-disk-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.sshc-disk-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--sshc-mono);
  font-size: 11.5px;
}

.sshc-disk-mount {
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sshc-disk-val {
  color: var(--dsw-alias-label-secondary, #64748b);
  flex: none;
}

.sshc-proc-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sshc-mono);
  font-size: 11.5px;
}

.sshc-proc-table th {
  text-align: left;
  font-family: var(--sshc-ui-font);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary, #64748b);
  padding: 4px 8px 5px 0;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.18));
}

.sshc-proc-table td {
  padding: 5px 8px 5px 0;
  color: var(--dsw-alias-label-primary, inherit);
  white-space: nowrap;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.08));
}

.sshc-du-link {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--sshc-mono);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sshc-du-link:hover:not(:disabled) {
  color: var(--sshc-accent);
  text-decoration: underline;
}

.sshc-fs-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sshc-mono);
  font-size: 11.5px;
}

.sshc-fs-table th {
  font-family: var(--sshc-ui-font);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary, #64748b);
  text-align: left;
  padding: 3px 6px 4px;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.18));
}

.sshc-fs-row {
  cursor: pointer;
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.08));
}

.sshc-fs-row:hover {
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.1));
}

.sshc-fs-mount {
  padding: 4px 6px;
  color: var(--dsw-alias-label-primary, inherit);
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sshc-fs-size {
  position: relative;
  padding: 4px 6px;
  text-align: right;
  color: var(--dsw-alias-label-primary, inherit);
  white-space: nowrap;
}

.sshc-fs-bar {
  position: absolute;
  top: 2px;
  bottom: 2px;
  right: 0;
  border-radius: 3px;
  pointer-events: none;
  transition: width 0.3s ease;
}

.sshc-fs-size-text {
  position: relative;
  z-index: 1;
}

/* AI Commands History Tab */
.sshc-cmd-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sshc-cmd-item {
  border: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.2));
  border-radius: 9px;
  padding: 8px 10px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.03));
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sshc-cmd-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sshc-cmd-code {
  font-family: var(--sshc-mono);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, inherit);
  word-break: break-all;
}

.sshc-move-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  font-size: 12px;
  background: var(--dsw-alias-bg-layer-1, rgba(128,128,128,0.05));
  border-bottom: 1px solid var(--dsw-alias-border-l3, rgba(128,128,128,0.22));
  flex: none;
}

.sshc-move-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
}

.sshc-row-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #64748b);
  cursor: pointer;
  font-size: 12px;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.sshc-row-icon-btn:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,0.18));
  border-color: var(--dsw-alias-border-l3, rgba(128,128,128,0.25));
  color: var(--dsw-alias-label-primary, inherit);
}

.sshc-ctx-menu {
  position: fixed;
  z-index: 9999;
  min-width: 138px;
  padding: 4px;
  border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.28));
  background: var(--dsw-alias-bg-base, #ffffff);
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sshc-ctx-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--sshc-ui-font);
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}

.sshc-ctx-item:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.14));
}

.sshc-ctx-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.sshc-ctx-item[data-danger="true"] {
  color: var(--dsw-alias-state-error-primary, #dc2626);
}

.sshc-ctx-item[data-danger="true"]:hover {
  background: rgba(220, 38, 38, 0.12);
}

.sshc-ctx-sep {
  height: 1px;
  margin: 2px 4px;
  background: var(--dsw-alias-border-l3, rgba(128,128,128,0.18));
}

.sshc-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px;
  font-size: 13px;
  color: var(--dsw-alias-label-tertiary, #64748b);
  text-align: center;
}
`

export function mountCockpitStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  const selector = `style[data-plugin-css=${JSON.stringify(STYLE_TAG_ID)}]`
  const existing = document.querySelector(selector)
  if (existing) return () => {}
  const style = document.createElement('style')
  style.setAttribute('data-plugin-css', STYLE_TAG_ID)
  style.textContent = `${xtermCss}\n${COCKPIT_CSS}`
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}
