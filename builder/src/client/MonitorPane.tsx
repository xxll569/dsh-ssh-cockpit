import React, { useMemo, useState } from 'react'
import type { SshDiskInfo, SshProcessInfo, SshSystemMetrics } from '../shared/types.ts'

export interface TelemetrySample {
  readonly ts: number
  readonly cpu: number
  readonly mem: number
  readonly rx: number
  readonly tx: number
}

interface MonitorPaneProps {
  metrics?: SshSystemMetrics
  rttMs?: number
  osInfo?: string
  history: readonly TelemetrySample[]
  onRefresh: () => void
  refreshing: boolean
  onOpenInFiles?: (path: string) => void
}

function meterColor(pct: number): string {
  if (pct >= 85) return '#ef4444'
  if (pct >= 65) return '#f59e0b'
  return '#10b981'
}

function formatMem(mb: number): string {
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`
}

function formatCompactSize(mb?: number, fallbackGb?: number): string {
  if (mb !== undefined) {
    if (mb >= 1024) {
      const gb = mb / 1024
      return Number.isInteger(gb) ? `${gb}G` : `${gb.toFixed(1).replace(/\.0$/, '')}G`
    }
    return `${mb}M`
  }
  if (fallbackGb !== undefined) {
    return `${fallbackGb}G`
  }
  return '-'
}

function formatAvailTotal(d: SshDiskInfo): string {
  const avail = formatCompactSize(d.availMb, Math.max(0, Math.round((d.totalGb - d.usedGb) * 10) / 10))
  const total = formatCompactSize(d.totalMb, d.totalGb)
  return `${avail}/${total}`
}

function formatRate(kbps?: number): string {
  if (kbps === undefined) return '0 B/s'
  if (kbps >= 1024) return `${(kbps / 1024).toFixed(2)} MB/s`
  if (kbps >= 1) return `${kbps.toFixed(1)} KB/s`
  return `${Math.round(kbps * 1024)} B/s`
}

function Sparkline(props: {
  values: readonly number[]
  max?: number
  color: string
  secondaryValues?: readonly number[]
  secondaryColor?: string
}): React.ReactElement {
  const { values, max, color, secondaryValues, secondaryColor } = props
  const width = 220
  const height = 42

  const computedMax = useMemo(() => {
    if (max !== undefined && max > 0) return max
    const all = secondaryValues ? [...values, ...secondaryValues] : values
    const peak = Math.max(1, ...all)
    return peak * 1.15
  }, [values, secondaryValues, max])

  const buildPoints = (arr: readonly number[]): string => {
    if (arr.length === 0) return ''
    if (arr.length === 1) {
      const y = height - (Math.min(computedMax, Math.max(0, arr[0])) / computedMax) * (height - 6) - 3
      return `0,${y.toFixed(1)} ${width},${y.toFixed(1)}`
    }
    return arr
      .map((val, idx) => {
        const x = (idx / (arr.length - 1)) * width
        const ratio = Math.min(1, Math.max(0, val / computedMax))
        const y = height - ratio * (height - 6) - 3
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
  }

  const pts = buildPoints(values)
  const areaPts = pts ? `0,${height} ${pts} ${width},${height}` : ''
  const secPts = secondaryValues ? buildPoints(secondaryValues) : ''

  return (
    <svg className="sshc-spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" y1={height * 0.5} x2={width} y2={height * 0.5} stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 3" />
      {areaPts ? <polygon points={areaPts} fill={color} fillOpacity="0.16" /> : null}
      {pts ? <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {secPts && secondaryColor ? (
        <polyline points={secPts} fill="none" stroke={secondaryColor} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="3 2" />
      ) : null}
    </svg>
  )
}

export function MonitorPane(props: MonitorPaneProps): React.ReactElement {
  const { metrics, rttMs, osInfo, history, onRefresh, refreshing, onOpenInFiles } = props
  const [procSort, setProcSort] = useState<'mem' | 'cpu'>('mem')

  if (!metrics) {
    return (
      <div className="sshc-empty">
        <div>正在采集远程系统指标...</div>
        <div style={{ fontSize: 12, opacity: 0.75 }}>
          如果刚更新过插件，请先完全重启 DSH 桌面端以加载新版采样服务
        </div>
        <button type="button" className="sshc-btn" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? '采样中...' : '↻ 立即刷新'}
        </button>
      </div>
    )
  }

  const cpuSeries = history.map(h => h.cpu)
  const memSeries = history.map(h => h.mem)
  const rxSeries = history.map(h => h.rx)
  const txSeries = history.map(h => h.tx)

  const processes: readonly SshProcessInfo[] =
    procSort === 'cpu' && metrics.topCpuProcesses && metrics.topCpuProcesses.length > 0
      ? metrics.topCpuProcesses
      : (metrics.topProcesses ?? [])

  const disks = metrics.disks ?? (metrics.disk ? [metrics.disk] : [])

  return (
    <div className="sshc-mon-scroll">
      <div className="sshc-mon-top">
        <div className="sshc-mon-summary">
          {osInfo ? <span className="sshc-pill">{osInfo}</span> : null}
          {metrics.uptimeText ? <span className="sshc-pill">运行 {metrics.uptimeText}</span> : null}
          {metrics.loadAvg ? <span className="sshc-pill">负载 {metrics.loadAvg}</span> : null}
          {metrics.tasksText ? <span className="sshc-pill">任务 {metrics.tasksText}</span> : null}
          {rttMs !== undefined ? <span className="sshc-pill">延迟 {rttMs}ms</span> : null}
        </div>
        <button
          type="button"
          className="sshc-btn"
          style={{ height: 22, fontSize: 11 }}
          onClick={onRefresh}
          disabled={refreshing}
        >
          {refreshing ? '采样中...' : '↻ 立即采样'}
        </button>
      </div>

      <div className="sshc-mon-grid">
        {/* CPU Card */}
        <div className="sshc-mon-card">
          <div className="sshc-mon-card-head">
            <span className="sshc-mon-title">CPU 使用率</span>
            <span className="sshc-mon-big" style={{ color: meterColor(metrics.cpuPct) }}>
              {metrics.cpuPct}%
            </span>
          </div>
          <div className="sshc-mon-track">
            <div
              className="sshc-mon-fill"
              style={{ width: `${Math.min(100, Math.max(2, metrics.cpuPct))}%`, backgroundColor: meterColor(metrics.cpuPct) }}
            />
          </div>
          <Sparkline values={cpuSeries} max={100} color={meterColor(metrics.cpuPct)} />
          <div className="sshc-mon-foot">
            <span>{metrics.cpuCores ? `${metrics.cpuCores} 核` : 'CPU'}</span>
            {metrics.cpuUserPct !== undefined ? (
              <span>用户 {metrics.cpuUserPct}% · 系统 {metrics.cpuSysPct ?? 0}% · IO {metrics.cpuIowaitPct ?? 0}%</span>
            ) : null}
          </div>
        </div>

        {/* Memory & Swap Card */}
        <div className="sshc-mon-card">
          <div className="sshc-mon-card-head">
            <span className="sshc-mon-title">内存与 Swap</span>
            <span className="sshc-mon-big" style={{ color: meterColor(metrics.memPct) }}>
              {metrics.memPct}%
            </span>
          </div>
          <div className="sshc-mon-track">
            <div
              className="sshc-mon-fill"
              style={{ width: `${Math.min(100, Math.max(2, metrics.memPct))}%`, backgroundColor: meterColor(metrics.memPct) }}
            />
          </div>
          <Sparkline values={memSeries} max={100} color="#3b82f6" />
          <div className="sshc-mon-foot">
            <span>{formatMem(metrics.memUsedMb)} / {formatMem(metrics.memTotalMb)}</span>
            <span>
              Swap: {metrics.swapTotalMb > 0 ? `${metrics.swapPct}% (${formatMem(metrics.swapUsedMb)})` : '未启用'}
            </span>
          </div>
          {metrics.memCachedMb !== undefined ? (
            <div className="sshc-mon-foot" style={{ opacity: 0.8 }}>
              <span>可用 {formatMem(metrics.memAvailableMb ?? 0)}</span>
              <span>缓存 {formatMem(metrics.memCachedMb)} · Buffer {formatMem(metrics.memBuffersMb ?? 0)}</span>
            </div>
          ) : null}
        </div>

        {/* Network & TCP Card */}
        <div className="sshc-mon-card">
          <div className="sshc-mon-card-head">
            <span className="sshc-mon-title">网络流量</span>
            <span className="sshc-mon-net-badges">
              <span style={{ color: '#10b981' }}>↓ {formatRate(metrics.netRxKbps)}</span>
              <span style={{ color: '#38bdf8' }}>↑ {formatRate(metrics.netTxKbps)}</span>
            </span>
          </div>
          <Sparkline
            values={rxSeries}
            color="#10b981"
            secondaryValues={txSeries}
            secondaryColor="#38bdf8"
          />
          <div className="sshc-mon-foot">
            <span>TCP 连接: {metrics.tcpInuse ?? '-'}</span>
            <span>TIME_WAIT: {metrics.tcpTw ?? '-'}</span>
          </div>
        </div>

        {/* Simple Disk Usage Table (FinalShell style: 路径 | 可用/大小) */}
        <div className="sshc-mon-card">
          <div className="sshc-mon-card-head" style={{ marginBottom: 2 }}>
            <span className="sshc-mon-title">磁盘用量</span>
            <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-tertiary, #64748b)' }}>
              {disks.length} 个分区
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="sshc-fs-table">
              <thead>
                <tr>
                  <th>路径</th>
                  <th style={{ textAlign: 'right' }}>可用/大小</th>
                </tr>
              </thead>
              <tbody>
                {disks.map((d) => {
                  const pct = Math.min(100, Math.max(0, d.pct))
                  const barBg = pct >= 85
                    ? 'rgba(239, 68, 68, 0.18)'
                    : pct >= 65
                      ? 'rgba(245, 158, 11, 0.18)'
                      : 'rgba(16, 185, 129, 0.16)'
                  return (
                    <tr
                      key={d.mount}
                      className="sshc-fs-row"
                      title={`${d.mount} 已用 ${pct}%${onOpenInFiles ? '（点击在文件管理中打开）' : ''}`}
                      onClick={() => onOpenInFiles?.(d.mount)}
                    >
                      <td className="sshc-fs-mount">{d.mount}</td>
                      <td className="sshc-fs-size">
                        <span
                          className="sshc-fs-bar"
                          style={{ width: `${pct}%`, background: barBg }}
                        />
                        <span className="sshc-fs-size-text">{formatAvailTotal(d)}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Top Processes Table */}
      <div className="sshc-mon-card">
        <div className="sshc-mon-card-head" style={{ marginBottom: 4 }}>
          <span className="sshc-mon-title">进程资源排行</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`sshc-btn ${procSort === 'mem' ? 'sshc-btn-active' : ''}`}
              style={{ height: 22, fontSize: 11, padding: '0 8px' }}
              onClick={() => setProcSort('mem')}
            >
              按内存
            </button>
            <button
              type="button"
              className={`sshc-btn ${procSort === 'cpu' ? 'sshc-btn-active' : ''}`}
              style={{ height: 22, fontSize: 11, padding: '0 8px' }}
              onClick={() => setProcSort('cpu')}
            >
              按 CPU
            </button>
          </div>
        </div>
        {processes.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--dsw-alias-label-tertiary, #64748b)', padding: '6px 0' }}>
            暂无进程数据
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="sshc-proc-table">
              <thead>
                <tr>
                  <th>PID</th>
                  <th>用户</th>
                  <th>内存</th>
                  <th>CPU</th>
                  <th>命令</th>
                </tr>
              </thead>
              <tbody>
                {processes.map((p, idx) => (
                  <tr key={`${p.pid ?? idx}-${p.command}`}>
                    <td style={{ opacity: 0.7 }}>{p.pid ?? '-'}</td>
                    <td style={{ opacity: 0.8 }}>{p.user ?? '-'}</td>
                    <td>
                      <span style={{ fontWeight: 600, color: p.mem >= 30 ? '#f59e0b' : 'inherit' }}>
                        {formatMem(p.rssMb)}
                      </span>{' '}
                      <span style={{ opacity: 0.65 }}>({p.mem}%)</span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, color: p.cpu >= 50 ? '#ef4444' : 'inherit' }}>
                        {p.cpu}%
                      </span>
                    </td>
                    <td style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.command}>
                      {p.command}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
