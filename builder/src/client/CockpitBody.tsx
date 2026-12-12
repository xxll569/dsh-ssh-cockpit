import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SshAiCommandRecord, SshConnectionStatus, SshFilePreview, SshSessionSnapshot } from '../shared/types.ts'
import { ConnectPanel } from './ConnectPanel.tsx'
import { ExplorerPane } from './ExplorerPane.tsx'
import { MonitorPane, type TelemetrySample } from './MonitorPane.tsx'
import { TerminalPane, type TerminalHandle } from './TerminalPane.tsx'
import { COCKPIT_THEMES, COCKPIT_THEME_ORDER, loadSavedTheme, saveTheme, type CockpitThemeId } from './themes.ts'
import { SessionStreamClient, sshApi, type ConnectionLike } from './transport.ts'

export interface CockpitBodyProps {
  sessionId: string
  connection?: ConnectionLike
}

type BottomTab = 'files' | 'monitor' | 'commands'

const MAX_CLIENT_CMD_HISTORY = 100

function cmdHistoryKey(sessionId: string): string {
  return `dsh.ssh-cockpit.cmd-history.v1.${sessionId}`
}

function loadLocalCmdHistory(sessionId: string): SshAiCommandRecord[] {
  try {
    const raw = globalThis.localStorage?.getItem(cmdHistoryKey(sessionId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is SshAiCommandRecord =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.command === 'string' &&
        typeof item.startedAt === 'number',
      )
      .slice(0, MAX_CLIENT_CMD_HISTORY)
  } catch {
    return []
  }
}

function saveLocalCmdHistory(sessionId: string, list: readonly SshAiCommandRecord[]): void {
  try {
    globalThis.localStorage?.setItem(cmdHistoryKey(sessionId), JSON.stringify(list.slice(0, MAX_CLIENT_CMD_HISTORY)))
  } catch {
    // ignore storage errors
  }
}

function mergeCmdHistory(
  incoming: readonly SshAiCommandRecord[],
  existing: readonly SshAiCommandRecord[],
): SshAiCommandRecord[] {
  const byId = new Map<string, SshAiCommandRecord>()
  for (const item of existing) byId.set(item.id, item)
  for (const item of incoming) byId.set(item.id, item)
  return Array.from(byId.values())
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_CLIENT_CMD_HISTORY)
}

function formatMiniRate(kbps?: number): string {
  if (kbps === undefined) return '0K'
  if (kbps >= 1024) return `${(kbps / 1024).toFixed(1)}M`
  return `${Math.round(kbps)}K`
}

function FolderTabIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 6.5C3 5.4 3.9 4.5 5 4.5H9.5L11.5 6.8H19C20.1 6.8 21 7.7 21 8.8V17.5C21 18.6 20.1 19.5 19 19.5H5C3.9 19.5 3 18.6 3 17.5V6.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

function ActivityTabIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polyline points="2.5 12.5 6.5 12.5 9.2 5.5 14.3 18.5 17.2 12.5 21.5 12.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function BoltTabIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M13 2.5L4.5 13.5H11.5L10.5 21.5L19.5 10.5H12.5L13 2.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

export function CockpitBody(props: CockpitBodyProps): React.ReactElement {
  const { sessionId, connection } = props
  const [snapshot, setSnapshot] = useState<SshSessionSnapshot>(() => ({
    sessionId,
    status: 'disconnected',
    host: '',
    port: 22,
    username: 'root',
    cwd: '/',
    recentCommands: [],
    terminalSeq: 0,
    autoOpenSeq: 0,
    treeRefreshSeq: 0,
  }))
  const [showConnectForm, setShowConnectForm] = useState(false)
  const [topPct, setTopPct] = useState(52)
  const [bottomCollapsed, setBottomCollapsed] = useState(false)
  const [bottomTab, setBottomTab] = useState<BottomTab>('files')
  const [refreshingMetrics, setRefreshingMetrics] = useState(false)
  const [jumpRequest, setJumpRequest] = useState<{ path: string; seq: number } | undefined>()
  const [history, setHistory] = useState<TelemetrySample[]>([])
  const [persistedCommands, setPersistedCommands] = useState<SshAiCommandRecord[]>(() => loadLocalCmdHistory(sessionId))
  const [dragging, setDragging] = useState(false)
  const [themeId, setThemeId] = useState<CockpitThemeId>(() => loadSavedTheme())

  const splitRef = useRef<HTMLDivElement | null>(null)
  const termHandleRef = useRef<TerminalHandle | null>(null)
  const pendingBufferRef = useRef<string | undefined>(undefined)
  const streamRef = useRef<SessionStreamClient | null>(null)
  const lastSampleAtRef = useRef<number>(0)
  const prevStatusRef = useRef<SshConnectionStatus>('disconnected')
  const lastReplaySeqRef = useRef<number | undefined>(undefined)
  const seenRemotePreviewKeyRef = useRef<string | undefined>(undefined)
  const dismissedPreviewKeyRef = useRef<string | undefined>(undefined)

  const recordSample = useCallback((snap: SshSessionSnapshot) => {
    const m = snap.metrics
    if (!m || m.sampledAt === lastSampleAtRef.current) return
    lastSampleAtRef.current = m.sampledAt
    setHistory((prev) => {
      const next = [
        ...prev,
        {
          ts: m.sampledAt,
          cpu: m.cpuPct,
          mem: m.memPct,
          rx: m.netRxKbps ?? 0,
          tx: m.netTxKbps ?? 0,
        },
      ]
      return next.length > 36 ? next.slice(next.length - 36) : next
    })
  }, [])

  const applyIncomingSnapshot = useCallback((snap: SshSessionSnapshot) => {
    const prevStatus = prevStatusRef.current
    prevStatusRef.current = snap.status
    const remotePreview = snap.activePreview
    const remoteKey = remotePreview ? `${remotePreview.path}:${remotePreview.updatedAt}` : undefined
    const isNewRemotePreview = Boolean(
      remotePreview &&
      remoteKey !== seenRemotePreviewKeyRef.current &&
      remoteKey !== dismissedPreviewKeyRef.current,
    )
    if (remoteKey) {
      seenRemotePreviewKeyRef.current = remoteKey
    }
    setSnapshot((prev) => ({
      ...snap,
      activePreview: isNewRemotePreview ? remotePreview : prev.activePreview,
    }))
    recordSample(snap)
    // Only auto-close the connect form on an actual transition into 'connected',
    // not on periodic 4s telemetry updates while the user is filling out "切换主机".
    if (snap.status === 'connected' && prevStatus !== 'connected') {
      setShowConnectForm(false)
    }
  }, [recordSample])

  useEffect(() => {
    setPersistedCommands(loadLocalCmdHistory(sessionId))
  }, [sessionId])

  useEffect(() => {
    if (snapshot.recentCommands.length === 0) return
    setPersistedCommands((prev) => {
      const merged = mergeCmdHistory(snapshot.recentCommands, prev)
      saveLocalCmdHistory(sessionId, merged)
      return merged
    })
  }, [sessionId, snapshot.recentCommands])

  const onMountHandle = useCallback((handle: TerminalHandle | null) => {
    termHandleRef.current = handle
    if (handle && pendingBufferRef.current !== undefined) {
      handle.resetAndWrite(pendingBufferRef.current)
      pendingBufferRef.current = undefined
    }
  }, [])

  const replayTerminalBuffer = useCallback((terminalBuffer: string, terminalSeq: number) => {
    // getState and the first WS frame both carry the same full buffer. Replaying it
    // twice resets the terminal (and its scroll position) for no reason, so skip a
    // replay whose sequence we already applied. Any new output advances the seq.
    if (lastReplaySeqRef.current !== undefined && lastReplaySeqRef.current === terminalSeq) {
      return
    }
    lastReplaySeqRef.current = terminalSeq
    if (termHandleRef.current) {
      termHandleRef.current.resetAndWrite(terminalBuffer)
    } else {
      pendingBufferRef.current = terminalBuffer
    }
  }, [])

  useEffect(() => {
    lastReplaySeqRef.current = undefined
    pendingBufferRef.current = undefined
    seenRemotePreviewKeyRef.current = undefined
    dismissedPreviewKeyRef.current = undefined
    const client = new SessionStreamClient(sessionId, connection, {
      onSnapshot(snap, terminalBuffer) {
        applyIncomingSnapshot(snap)
        if (terminalBuffer !== undefined) {
          replayTerminalBuffer(terminalBuffer, snap.terminalSeq)
        }
      },
      onTerminalData(_seq, data) {
        termHandleRef.current?.write(data)
      },
      onState(snap) {
        applyIncomingSnapshot(snap)
      },
    })
    streamRef.current = client
    client.start()
    return () => {
      client.stop()
      streamRef.current = null
    }
  }, [sessionId, connection, applyIncomingSnapshot, replayTerminalBuffer])

  // Switch to Files tab automatically when AI opens/updates a file preview
  const prevPreviewAtRef = useRef<number>(0)
  useEffect(() => {
    const at = snapshot.activePreview?.updatedAt ?? 0
    if (at > 0 && at !== prevPreviewAtRef.current) {
      prevPreviewAtRef.current = at
      setBottomTab('files')
      setBottomCollapsed(false)
    }
  }, [snapshot.activePreview?.updatedAt])

  const handleConnect = useCallback(async (params: {
    host: string
    port: number
    username: string
    password?: string
    privateKeyPath?: string
  }) => {
    setHistory([])
    lastSampleAtRef.current = 0
    seenRemotePreviewKeyRef.current = undefined
    dismissedPreviewKeyRef.current = undefined
    const res = await sshApi<{ snapshot: SshSessionSnapshot }>('connect', {
      sessionId,
      ...params,
    })
    prevStatusRef.current = res.snapshot.status
    setSnapshot(res.snapshot)
    recordSample(res.snapshot)
    setShowConnectForm(false)
  }, [sessionId, recordSample])

  const handleDisconnect = useCallback(async () => {
    try {
      const res = await sshApi<{ snapshot: SshSessionSnapshot }>('disconnect', { sessionId })
      prevStatusRef.current = res.snapshot.status
      seenRemotePreviewKeyRef.current = undefined
      dismissedPreviewKeyRef.current = undefined
      setSnapshot(res.snapshot)
      setHistory([])
      lastSampleAtRef.current = 0
    } catch {
      // ignore disconnect error
    }
  }, [sessionId])

  const handleRefreshTelemetry = useCallback(async () => {
    setRefreshingMetrics(true)
    try {
      const res = await sshApi<{ snapshot: SshSessionSnapshot }>('refreshTelemetry', { sessionId })
      applyIncomingSnapshot(res.snapshot)
    } catch {
      // ignore transient error
    } finally {
      setRefreshingMetrics(false)
    }
  }, [sessionId, applyIncomingSnapshot])

  const handleOpenInFiles = useCallback((targetPath: string) => {
    setBottomTab('files')
    setBottomCollapsed(false)
    setJumpRequest(prev => ({ path: targetPath, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  const handleUserInput = useCallback((data: string) => {
    streamRef.current?.sendInput(data)
  }, [])

  const handleResize = useCallback((cols: number, rows: number) => {
    streamRef.current?.sendResize(cols, rows)
  }, [])

  const handleOpenPreview = useCallback((preview: SshFilePreview) => {
    setSnapshot(prev => ({ ...prev, activePreview: preview }))
  }, [])

  const handleClosePreview = useCallback(() => {
    if (seenRemotePreviewKeyRef.current) {
      dismissedPreviewKeyRef.current = seenRemotePreviewKeyRef.current
    }
    setSnapshot(prev => ({ ...prev, activePreview: undefined }))
    void sshApi('clearPreview', { sessionId }).catch(() => undefined)
  }, [sessionId])

  const handleClearCommands = useCallback(async () => {
    setPersistedCommands([])
    saveLocalCmdHistory(sessionId, [])
    try {
      const res = await sshApi<{ snapshot: SshSessionSnapshot }>('clearCommands', { sessionId })
      applyIncomingSnapshot(res.snapshot)
    } catch {
      // ignore if older host doesn't expose clearCommands
    }
  }, [sessionId, applyIncomingSnapshot])

  // Vertical splitter drag
  useEffect(() => {
    if (!dragging) return
    const onMove = (e: MouseEvent) => {
      const container = splitRef.current
      if (!container) return
      const rect = container.getBoundingClientRect()
      if (rect.height <= 0) return
      const rel = ((e.clientY - rect.top) / rect.height) * 100
      if (bottomCollapsed && rel < 88) {
        setBottomCollapsed(false)
      }
      setTopPct(Math.max(20, Math.min(86, Math.round(rel))))
    }
    const onUp = () => setDragging(false)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [dragging, bottomCollapsed])

  const isConnected = snapshot.status === 'connected'
  const statusLabel =
    snapshot.status === 'connected' ? '已连接'
      : snapshot.status === 'connecting' ? '连接中'
        : snapshot.status === 'needs_auth' ? '等待凭据'
          : snapshot.status === 'error' ? '连接失败'
            : '未连接'

  const allCommands = useMemo(() => {
    const merged = mergeCmdHistory(snapshot.recentCommands, persistedCommands)
    return snapshot.aiRunningCommand
      ? [snapshot.aiRunningCommand, ...merged.filter(c => c.id !== snapshot.aiRunningCommand?.id)]
      : merged
  }, [snapshot.aiRunningCommand, snapshot.recentCommands, persistedCommands])

  return (
    <div className="sshc-root" data-theme={themeId}>
      <div className="sshc-header">
        <div className="sshc-header-top">
          <span className="sshc-status-dot" data-status={snapshot.status} title={statusLabel} />
          <span className="sshc-target" title={snapshot.host ? `${snapshot.username}@${snapshot.host}:${snapshot.port}` : 'Remote SSH Cockpit'}>
            {snapshot.host ? `${snapshot.username}@${snapshot.host}:${snapshot.port}` : 'SSH 远程控制台'}
          </span>
          {snapshot.osInfo ? <span className="sshc-pill">{snapshot.osInfo}</span> : null}
          {snapshot.status === 'connecting' ? (
            <span className="sshc-pill sshc-pill-live" title={snapshot.errorMessage ?? '正在重新建立 SSH 连接'}>
              正在自动重连…
            </span>
          ) : null}
          {snapshot.rttMs !== undefined && isConnected ? (
            <span className="sshc-pill">{snapshot.rttMs}ms</span>
          ) : null}
          {snapshot.aiRunningCommand ? (
            <span className="sshc-pill sshc-pill-live">AI 执行中</span>
          ) : null}
          <select
            className="sshc-select"
            aria-label="切换控制台风格"
            title="切换控制台风格"
            value={themeId}
            onChange={(e) => {
              const next = e.target.value as CockpitThemeId
              setThemeId(next)
              saveTheme(next)
            }}
          >
            {COCKPIT_THEME_ORDER.map((id) => (
              <option key={id} value={id}>{COCKPIT_THEMES[id].label}</option>
            ))}
          </select>
          {isConnected ? (
            <>
              <button
                type="button"
                className="sshc-btn"
                onClick={() => setShowConnectForm(v => !v)}
              >
                {showConnectForm ? '返回控制台' : '切换主机'}
              </button>
              <button
                type="button"
                className="sshc-btn sshc-btn-danger"
                onClick={() => void handleDisconnect()}
              >
                断开
              </button>
            </>
          ) : null}
        </div>
      </div>

      {(!isConnected || showConnectForm) ? (
        <ConnectPanel
          status={snapshot.status}
          initialHost={snapshot.host}
          initialPort={snapshot.port}
          initialUsername={snapshot.username}
          errorMessage={snapshot.errorMessage}
          onConnect={handleConnect}
        />
      ) : null}

      {isConnected ? (
        <div
          className="sshc-split"
          ref={splitRef}
          style={{ display: showConnectForm ? 'none' : 'flex' }}
        >
          <TerminalPane
            heightPct={topPct}
            expandedFull={bottomCollapsed}
            themeId={themeId}
            aiRunningCommand={snapshot.aiRunningCommand}
            connected={isConnected}
            onMountHandle={onMountHandle}
            onUserInput={handleUserInput}
            onResize={handleResize}
          />

          <div
            className="sshc-splitter"
            data-dragging={dragging ? 'true' : 'false'}
            onMouseDown={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDoubleClick={() => setBottomCollapsed(v => !v)}
            title="拖动调整终端与底部面板高度（双击可快速收起/展开）"
          >
            <div className="sshc-splitter-grip" />
          </div>

          <div className="sshc-bottom-pane" data-collapsed={bottomCollapsed ? 'true' : 'false'}>
            <div className="sshc-tabbar">
              <div className="sshc-tabs-left">
                <button
                  type="button"
                  className="sshc-tab-btn"
                  data-active={bottomTab === 'files' ? 'true' : 'false'}
                  onClick={() => {
                    setBottomTab('files')
                    if (bottomCollapsed) setBottomCollapsed(false)
                  }}
                >
                  <FolderTabIcon />
                  <span>文件管理</span>
                </button>
                <button
                  type="button"
                  className="sshc-tab-btn"
                  data-active={bottomTab === 'monitor' ? 'true' : 'false'}
                  onClick={() => {
                    setBottomTab('monitor')
                    if (bottomCollapsed) setBottomCollapsed(false)
                  }}
                >
                  <ActivityTabIcon />
                  <span>系统监控</span>
                  {snapshot.metrics ? (
                    <span className="sshc-tab-badge">
                      {snapshot.metrics.cpuPct}%
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className="sshc-tab-btn"
                  data-active={bottomTab === 'commands' ? 'true' : 'false'}
                  onClick={() => {
                    setBottomTab('commands')
                    if (bottomCollapsed) setBottomCollapsed(false)
                  }}
                >
                  <BoltTabIcon />
                  <span>AI 命令</span>
                  {allCommands.length > 0 ? (
                    <span className="sshc-tab-badge">{allCommands.length}</span>
                  ) : null}
                </button>
              </div>

              <div className="sshc-tabs-right">
                {snapshot.metrics && bottomTab !== 'monitor' ? (
                  <button
                    type="button"
                    className="sshc-mini-stats"
                    onClick={() => {
                      setBottomTab('monitor')
                      if (bottomCollapsed) setBottomCollapsed(false)
                    }}
                    title="点击查看完整系统监控面板"
                  >
                    <span>CPU {snapshot.metrics.cpuPct}%</span>
                    <span>内存 {snapshot.metrics.memPct}%</span>
                    <span className="sshc-mini-stats-net">
                      ↓{formatMiniRate(snapshot.metrics.netRxKbps)} ↑{formatMiniRate(snapshot.metrics.netTxKbps)}
                    </span>
                  </button>
                ) : null}

                <button
                  type="button"
                  className="sshc-btn"
                  style={{ height: 24, fontSize: 11.5, padding: '0 8px' }}
                  onClick={() => setBottomCollapsed(v => !v)}
                  title={bottomCollapsed ? '展开底部面板' : '收起底部面板，给终端留出更大空间'}
                >
                  {bottomCollapsed ? '▴ 展开' : '▾ 收起'}
                </button>
              </div>
            </div>

            <div style={{ display: !bottomCollapsed && bottomTab === 'files' ? 'flex' : 'none', flex: 1, minHeight: 0, flexDirection: 'column' }}>
              <ExplorerPane
                sessionId={sessionId}
                connected={isConnected}
                cwd={snapshot.cwd}
                treeRefreshSeq={snapshot.treeRefreshSeq}
                activePreview={snapshot.activePreview}
                jumpRequest={jumpRequest}
                onOpenPreview={handleOpenPreview}
                onClosePreview={handleClosePreview}
              />
            </div>
            {!bottomCollapsed && bottomTab === 'monitor' ? (
              <MonitorPane
                metrics={snapshot.metrics}
                rttMs={snapshot.rttMs}
                osInfo={snapshot.osInfo}
                history={history}
                onRefresh={() => void handleRefreshTelemetry()}
                refreshing={refreshingMetrics}
                onOpenInFiles={handleOpenInFiles}
              />
            ) : !bottomCollapsed && bottomTab === 'commands' ? (
              <div className="sshc-cmd-list">
                <div className="sshc-mon-top" style={{ marginBottom: 2 }}>
                  <span style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary, #64748b)' }}>
                    共 {allCommands.length} 条记录（本地持久化，最多保留 100 条）
                  </span>
                  {allCommands.length > 0 ? (
                    <button
                      type="button"
                      className="sshc-btn"
                      style={{ height: 22, fontSize: 11 }}
                      onClick={() => void handleClearCommands()}
                    >
                      清空记录
                    </button>
                  ) : null}
                </div>
                {allCommands.length === 0 ? (
                  <div className="sshc-empty">
                    <div style={{ fontSize: 18 }}>⚡</div>
                    <div>暂无 AI 远程命令记录</div>
                    <div style={{ fontSize: 12, opacity: 0.75 }}>
                      当你在左侧对话中让 AI 执行排查或修改时，每条指令和耗时都会记录在这里
                    </div>
                  </div>
                ) : (
                  allCommands.map((cmd) => (
                    <div key={cmd.id} className="sshc-cmd-item">
                      <div className="sshc-cmd-top">
                        <span
                          className={`sshc-pill ${cmd.status === 'running' ? 'sshc-pill-live' : ''}`}
                          style={
                            cmd.status === 'done'
                              ? { color: '#16a34a', borderColor: 'rgba(22, 163, 74, 0.35)' }
                              : cmd.status === 'error'
                                ? { color: '#dc2626', borderColor: 'rgba(220, 38, 38, 0.35)' }
                                : undefined
                          }
                        >
                          {cmd.status === 'running'
                            ? '执行中...'
                            : cmd.status === 'done'
                              ? `✓ exit ${cmd.exitCode ?? 0}`
                              : `✗ exit ${cmd.exitCode ?? -1}`}
                        </span>
                        <span style={{ fontFamily: 'var(--sshc-mono)', fontSize: 11, color: 'var(--dsw-alias-label-tertiary, #64748b)' }}>
                          {cmd.durationMs !== undefined ? `${(cmd.durationMs / 1000).toFixed(2)}s · ` : ''}
                          {new Date(cmd.startedAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="sshc-cmd-code">{cmd.command}</div>
                      {cmd.description ? (
                        <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-secondary, #64748b)' }}>
                          {cmd.description}
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
