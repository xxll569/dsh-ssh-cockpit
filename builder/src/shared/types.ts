export type SshConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'needs_auth'
  | 'connected'
  | 'error'

export interface SshFileEntry {
  readonly name: string
  readonly path: string
  readonly kind: 'directory' | 'file' | 'symlink' | 'other'
  readonly size: number
  readonly mtime: number
  readonly mode: string
}

export interface SshFilePreview {
  readonly path: string
  readonly content: string
  readonly previousContent?: string
  readonly truncated: boolean
  readonly binary: boolean
  readonly size: number
  readonly mode: string
  readonly updatedByAi: boolean
  readonly updatedAt: number
}

export interface SshAiCommandRecord {
  readonly id: string
  readonly command: string
  readonly description?: string
  readonly status: 'running' | 'done' | 'error'
  readonly exitCode?: number
  readonly startedAt: number
  readonly durationMs?: number
}

export interface SshProcessInfo {
  readonly pid?: number
  readonly user?: string
  readonly cpu: number
  readonly mem: number
  readonly rssMb: number
  readonly command: string
}

export interface SshDiskInfo {
  readonly mount: string
  readonly usedGb: number
  readonly totalGb: number
  readonly availMb?: number
  readonly totalMb?: number
  readonly pct: number
}

export interface SshDiskUsageEntry {
  readonly path: string
  readonly name: string
  readonly sizeMb: number
  readonly pct: number
}

export interface SshDiskUsageReport {
  readonly rootPath: string
  readonly totalMb: number
  readonly entries: readonly SshDiskUsageEntry[]
  readonly sampledAt: number
}

export interface SshSystemMetrics {
  readonly cpuPct: number
  readonly cpuCores?: number
  readonly cpuUserPct?: number
  readonly cpuSysPct?: number
  readonly cpuIowaitPct?: number
  readonly memUsedMb: number
  readonly memTotalMb: number
  readonly memPct: number
  readonly memAvailableMb?: number
  readonly memFreeMb?: number
  readonly memBuffersMb?: number
  readonly memCachedMb?: number
  readonly swapUsedMb: number
  readonly swapTotalMb: number
  readonly swapPct: number
  readonly loadAvg: string
  readonly tasksText?: string
  readonly uptimeText?: string
  readonly netRxKbps?: number
  readonly netTxKbps?: number
  readonly tcpInuse?: number
  readonly tcpTw?: number
  readonly disk?: SshDiskInfo
  readonly disks?: readonly SshDiskInfo[]
  readonly topProcesses?: readonly SshProcessInfo[]
  readonly topCpuProcesses?: readonly SshProcessInfo[]
  readonly sampledAt: number
}

export interface SshSessionSnapshot {
  readonly sessionId: string
  readonly status: SshConnectionStatus
  readonly host: string
  readonly port: number
  readonly username: string
  readonly errorMessage?: string
  readonly osInfo?: string
  readonly rttMs?: number
  readonly metrics?: SshSystemMetrics
  readonly diskUsage?: SshDiskUsageReport
  readonly cwd: string
  readonly aiRunningCommand?: SshAiCommandRecord
  readonly recentCommands: readonly SshAiCommandRecord[]
  readonly activePreview?: SshFilePreview
  readonly terminalSeq: number
  readonly autoOpenSeq: number
  readonly treeRefreshSeq: number
}

export type SshWsServerMessage =
  | { readonly type: 'snapshot'; readonly snapshot: SshSessionSnapshot; readonly terminalBuffer?: string }
  | { readonly type: 'terminal-data'; readonly seq: number; readonly data: string }
  | { readonly type: 'state'; readonly snapshot: SshSessionSnapshot }
  | { readonly type: 'pong' }

export type SshWsClientMessage =
  | { readonly type: 'input'; readonly data: string }
  | { readonly type: 'resize'; readonly cols: number; readonly rows: number }
  | { readonly type: 'ping' }
