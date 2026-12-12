import { Client, type ClientChannel, type SFTPWrapper } from 'ssh2'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { readFile as readLocalFile, writeFile as writeLocalFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type {
  SshAiCommandRecord,
  SshConnectionStatus,
  SshDiskInfo,
  SshDiskUsageEntry,
  SshDiskUsageReport,
  SshFileEntry,
  SshFilePreview,
  SshProcessInfo,
  SshSessionSnapshot,
  SshSystemMetrics,
} from '../shared/types.ts'

const MAX_SCROLLBACK_CHARS = 256 * 1024
const MAX_CHUNKS_RETAINED = 400
const MAX_PREVIEW_BYTES = 256 * 1024
const MAX_EXEC_OUTPUT_CHARS = 64 * 1024
const MAX_COMMAND_HISTORY = 100
const MAX_RECONNECT_ATTEMPTS = 5

// eslint-disable-next-line no-control-regex
const ANSI_STRIP_RE = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]/g

function formatSshErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  if (/All configured authentication methods failed/i.test(raw)) {
    return '认证失败：用户名或密码错误（或服务器拒绝该私钥）'
  }
  if (/ECONNREFUSED/i.test(raw)) {
    return '连接被拒绝：请检查目标 IP、端口或服务器防火墙设置'
  }
  if (/Timed out while waiting for handshake|ETIMEDOUT/i.test(raw)) {
    return '连接超时：无法连到目标主机，请检查 IP/端口与网络'
  }
  if (/ENOTFOUND|EAI_AGAIN/i.test(raw)) {
    return '无法解析主机地址，请检查 IP 或域名是否正确'
  }
  return raw
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_STRIP_RE, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function formatMode(mode: number, kind: SshFileEntry['kind']): string {
  const prefix = kind === 'directory' ? 'd' : kind === 'symlink' ? 'l' : '-'
  const perms = [
    (mode & 0o400) ? 'r' : '-',
    (mode & 0o200) ? 'w' : '-',
    (mode & 0o100) ? 'x' : '-',
    (mode & 0o040) ? 'r' : '-',
    (mode & 0o020) ? 'w' : '-',
    (mode & 0o010) ? 'x' : '-',
    (mode & 0o004) ? 'r' : '-',
    (mode & 0o002) ? 'w' : '-',
    (mode & 0o001) ? 'x' : '-',
  ].join('')
  return prefix + perms
}

function classifyLongname(longname: string): SshFileEntry['kind'] {
  const ch = longname.charAt(0)
  if (ch === 'd') return 'directory'
  if (ch === 'l') return 'symlink'
  if (ch === '-') return 'file'
  return 'other'
}

export function normalizePosixPath(base: string, target: string): string {
  const raw = target.startsWith('/') ? target : `${base.replace(/\/+$/, '')}/${target}`
  const parts: string[] = []
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') {
      parts.pop()
    } else {
      parts.push(seg)
    }
  }
  return '/' + parts.join('/')
}

export interface SshConnectOptions {
  readonly host: string
  readonly port?: number
  readonly username: string
  readonly password?: string
  readonly privateKeyPath?: string
  readonly cols?: number
  readonly rows?: number
}

interface PendingSentinel {
  readonly id: string
  readonly startMarker: string
  readonly endRegex: RegExp
  started: boolean
  lineBuffer: string
  capturedRaw: string
  readonly resolve: (res: { exitCode: number; cwd: string; output: string }) => void
  readonly reject: (err: Error) => void
  readonly timer: ReturnType<typeof setTimeout>
}

export interface SessionListener {
  onTerminalData(seq: number, data: string): void
  onState(snapshot: SshSessionSnapshot): void
}

export class SshSessionController {
  readonly sessionId: string
  private client: Client | undefined
  private shellStream: ClientChannel | undefined
  private sftp: SFTPWrapper | undefined

  private status: SshConnectionStatus = 'disconnected'
  private host = ''
  private port = 22
  private username = ''
  private errorMessage: string | undefined
  private osInfo: string | undefined
  private rttMs: number | undefined
  private metrics: SshSystemMetrics | undefined
  private diskUsage: SshDiskUsageReport | undefined
  private prevCpuSample: { total: number; idle: number; user: number; sys: number; iowait: number } | undefined
  private prevNetSample: { rxBytes: number; txBytes: number; ts: number } | undefined
  private telemetryInFlight = false
  private cwd = '/'
  private aiRunningCommand: SshAiCommandRecord | undefined
  private recentCommands: SshAiCommandRecord[] = []
  private activePreview: SshFilePreview | undefined

  private terminalSeq = 0
  private autoOpenSeq = 0
  private treeRefreshSeq = 0
  private panelAutoOpened = false
  private terminalBuffer = ''
  private chunks: Array<{ seq: number; data: string }> = []

  private cols = 100
  private rows = 30
  private pendingSentinel: PendingSentinel | undefined
  private execChain: Promise<void> = Promise.resolve()
  private rttTimer: ReturnType<typeof setInterval> | undefined
  private listeners = new Set<SessionListener>()
  private activeUploads = new Map<string, { path: string; stream: ReturnType<SFTPWrapper['createWriteStream']>; written: number; sftp: SFTPWrapper }>()
  private disposed = false
  private lastConnectOptions: SshConnectOptions | undefined
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined
  private reconnectAttempts = 0
  private reconnecting = false
  private lastError: string | undefined

  constructor(sessionId: string) {
    this.sessionId = sessionId
    this.recentCommands = this.loadHistoryFromDisk()
  }

  private historyFilePath(): string {
    const base = process.env.DSH_HOME && process.env.DSH_HOME.trim().length > 0
      ? process.env.DSH_HOME.trim()
      : join(homedir(), '.dsh')
    const safeId = this.sessionId.replace(/[^a-zA-Z0-9._-]/g, '_') || 'default'
    return join(base, 'ssh-cockpit', 'history', `${safeId}.json`)
  }

  private loadHistoryFromDisk(): SshAiCommandRecord[] {
    try {
      const raw = readFileSync(this.historyFilePath(), 'utf8')
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed
        .filter((item): item is SshAiCommandRecord =>
          typeof item === 'object' &&
          item !== null &&
          typeof item.id === 'string' &&
          typeof item.command === 'string' &&
          typeof item.startedAt === 'number' &&
          (item.status === 'done' || item.status === 'error' || item.status === 'running'),
        )
        .map(item => (item.status === 'running' ? { ...item, status: 'error' as const } : item))
        .slice(0, MAX_COMMAND_HISTORY)
    } catch {
      return []
    }
  }

  private async saveHistoryToDisk(): Promise<void> {
    try {
      const file = this.historyFilePath()
      mkdirSync(dirname(file), { recursive: true })
      await writeLocalFile(file, JSON.stringify(this.recentCommands, null, 2), 'utf8')
    } catch {
      // ignore disk write failure
    }
  }

  clearCommandHistory(): SshSessionSnapshot {
    this.recentCommands = []
    void this.saveHistoryToDisk()
    this.emitState()
    return this.getSnapshot()
  }

  clearPreview(): SshSessionSnapshot {
    if (this.activePreview !== undefined) {
      this.activePreview = undefined
      this.emitState()
    }
    return this.getSnapshot()
  }

  subscribe(listener: SessionListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot(): SshSessionSnapshot {
    return {
      sessionId: this.sessionId,
      status: this.status,
      host: this.host,
      port: this.port,
      username: this.username,
      ...(this.errorMessage !== undefined ? { errorMessage: this.errorMessage } : {}),
      ...(this.osInfo !== undefined ? { osInfo: this.osInfo } : {}),
      ...(this.rttMs !== undefined ? { rttMs: this.rttMs } : {}),
      ...(this.metrics !== undefined ? { metrics: this.metrics } : {}),
      ...(this.diskUsage !== undefined ? { diskUsage: this.diskUsage } : {}),
      cwd: this.cwd,
      ...(this.aiRunningCommand !== undefined ? { aiRunningCommand: this.aiRunningCommand } : {}),
      recentCommands: [...this.recentCommands],
      ...(this.activePreview !== undefined ? { activePreview: this.activePreview } : {}),
      terminalSeq: this.terminalSeq,
      autoOpenSeq: this.autoOpenSeq,
      treeRefreshSeq: this.treeRefreshSeq,
    }
  }

  getTerminalBuffer(): string {
    return this.terminalBuffer
  }

  pollSince(sinceSeq: number): { snapshot: SshSessionSnapshot; chunks: Array<{ seq: number; data: string }> } {
    return {
      snapshot: this.getSnapshot(),
      chunks: this.chunks.filter(c => c.seq > sinceSeq),
    }
  }

  touchAutoOpen(force = false): void {
    if (force || !this.panelAutoOpened) {
      this.panelAutoOpened = true
      this.autoOpenSeq += 1
      this.emitState()
    }
  }

  requestCredentialsFromAi(host: string, port: number, username: string): SshSessionSnapshot {
    if (this.status === 'connected' && this.host === host && this.port === port && this.username === username) {
      this.autoOpenSeq += 1
      this.emitState()
      return this.getSnapshot()
    }
    this.host = host
    this.port = port
    this.username = username
    this.status = 'needs_auth'
    this.errorMessage = undefined
    this.autoOpenSeq += 1
    this.emitState()
    return this.getSnapshot()
  }

  async connect(opts: SshConnectOptions): Promise<SshSessionSnapshot> {
    if (this.disposed) throw new Error('Session controller disposed')
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    if (!this.reconnecting) this.reconnectAttempts = 0
    this.lastConnectOptions = { ...opts }
    this.teardownConnection()

    this.host = opts.host.trim()
    this.port = opts.port && opts.port > 0 ? opts.port : 22
    this.username = opts.username.trim()
    if (opts.cols && opts.cols > 10) this.cols = opts.cols
    if (opts.rows && opts.rows > 4) this.rows = opts.rows

    this.status = 'connecting'
    this.errorMessage = undefined
    this.osInfo = undefined
    this.rttMs = undefined
    this.metrics = undefined
    this.diskUsage = undefined
    this.prevCpuSample = undefined
    this.prevNetSample = undefined
    this.aiRunningCommand = undefined
    this.autoOpenSeq += 1
    this.emitState()

    this.appendTerminalData(`\r\n\x1b[38;5;39m● Connecting to ${this.username}@${this.host}:${this.port}...\x1b[0m\r\n`)

    const client = new Client()
    this.client = client

    let privateKey: Buffer | undefined
    if (opts.privateKeyPath && opts.privateKeyPath.trim().length > 0) {
      const expanded = opts.privateKeyPath.trim().replace(/^~(?=$|[\\/])/, homedir())
      try {
        privateKey = await readLocalFile(expanded)
      } catch (err) {
        const msg = `读取私钥文件失败（${expanded}）：${formatSshErrorMessage(err)}`
        this.status = 'error'
        this.errorMessage = msg
        this.teardownConnectionOnly()
        this.emitState()
        throw new Error(msg)
      }
    } else if (!opts.password) {
      // Fallback attempt to default id_ed25519 / id_rsa when no password supplied
      for (const candidate of ['id_ed25519', 'id_rsa']) {
        try {
          privateKey = await readLocalFile(join(homedir(), '.ssh', candidate))
          break
        } catch {
          // ignore missing default key
        }
      }
    }

    const startTime = Date.now()
    let kbAttempts = 0
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const fail = (err: Error): void => {
        if (settled) return
        settled = true
        reject(err)
      }

      client.once('ready', () => {
        if (settled) return
        settled = true
        resolve()
      })
      client.once('error', (err) => fail(err instanceof Error ? err : new Error(String(err))))
      // Keep a permanent error handler: after handshake, network errors / keepalive
      // timeouts otherwise have no listener and crash the connection silently.
      client.on('error', (err) => {
        const msg = err instanceof Error ? err.message : String(err)
        if (!settled) {
          fail(err instanceof Error ? err : new Error(msg))
          return
        }
        if (this.client !== client) return
        this.lastError = msg
        this.status = 'disconnected'
        this.errorMessage = msg
        this.appendTerminalData(`\r\n\x1b[38;5;203m● SSH connection error: ${msg}\x1b[0m\r\n`)
        this.teardownConnectionOnly()
        this.scheduleReconnect(msg)
      })
      client.once('close', () => {
        if (!settled) {
          fail(new Error('SSH connection closed during handshake'))
        } else if (this.client === client && this.status === 'connected') {
          const reason = this.lastError
            ? `连接已断开（${this.lastError}）`
            : 'Connection closed by remote host（远端主动关闭，常见于服务器空闲超时、网络切换或防火墙中断）'
          this.status = 'disconnected'
          this.errorMessage = reason
          this.appendTerminalData(`\r\n\x1b[38;5;214m● ${reason}\x1b[0m\r\n`)
          this.teardownConnectionOnly()
          this.scheduleReconnect(reason)
        }
      })

      client.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) => {
        // Answer at most once with the provided password so PAM failures fail fast instead of hanging
        if (kbAttempts === 0 && opts.password && prompts.length > 0) {
          kbAttempts += 1
          finish(prompts.map(() => opts.password as string))
        } else {
          finish([])
        }
      })

      client.connect({
        host: this.host,
        port: this.port,
        username: this.username,
        ...(opts.password ? { password: opts.password, tryKeyboard: true } : {}),
        ...(privateKey ? { privateKey } : {}),
        readyTimeout: 12000,
        // Keepalive must survive a slow/laggy server: 20s x 4 misses = 80s grace
        // instead of the old 30s which dropped connections mysteriously.
        keepaliveInterval: 20000,
        keepaliveCountMax: 4,
      })
    }).catch((err: unknown) => {
      const msg = formatSshErrorMessage(err)
      this.status = 'error'
      this.errorMessage = msg
      this.appendTerminalData(`\x1b[38;5;203m✖ Connection failed: ${msg}\x1b[0m\r\n`)
      this.teardownConnectionOnly()
      this.emitState()
      throw new Error(msg)
    })

    if (this.client !== client) {
      throw new Error('Connection superseded')
    }

    this.rttMs = Date.now() - startTime

    // Open interactive PTY shell and SFTP subsystem in parallel
    const [shell, sftp] = await Promise.all([
      new Promise<ClientChannel>((resolve, reject) => {
        client.shell({ term: 'xterm-256color', cols: this.cols, rows: this.rows }, (err, stream) => {
          if (err) reject(err)
          else resolve(stream)
        })
      }),
      new Promise<SFTPWrapper>((resolve, reject) => {
        client.sftp((err, sftpClient) => {
          if (err) reject(err)
          else resolve(sftpClient)
        })
      }),
    ])

    this.shellStream = shell
    this.sftp = sftp

    shell.on('data', (chunk: Buffer) => {
      this.handleShellOutput(chunk.toString('utf8'))
    })
    shell.stderr?.on('data', (chunk: Buffer) => {
      this.handleShellOutput(chunk.toString('utf8'))
    })
    shell.on('error', (err: Error) => {
      if (this.shellStream !== shell) return
      this.lastError = err.message
      this.status = 'disconnected'
      this.errorMessage = err.message
      this.appendTerminalData(`\r\n\x1b[38;5;203m● Remote shell error: ${err.message}\x1b[0m\r\n`)
      this.teardownConnectionOnly()
      this.scheduleReconnect(`远程 shell 错误：${err.message}`)
    })
    shell.once('close', () => {
      if (this.shellStream === shell && this.status === 'connected') {
        this.status = 'disconnected'
        const reason = '远程 shell 已退出（服务器可能因空闲超时或权限策略关闭了会话）'
        this.errorMessage = reason
        this.appendTerminalData(`\r\n\x1b[38;5;214m● ${reason}\x1b[0m\r\n`)
        this.teardownConnectionOnly()
        this.scheduleReconnect(reason)
      }
    })
    sftp.on('error', (err: Error) => {
      if (this.sftp !== sftp) return
      this.errorMessage = err.message
      this.emitState()
    })

    // Resolve initial home directory and OS info quickly via SFTP + exec
    try {
      this.cwd = await new Promise<string>((resolve) => {
        sftp.realpath('.', (err, absPath) => {
          resolve(!err && absPath ? absPath : '/')
        })
      })
    } catch {
      this.cwd = '/'
    }

    this.osInfo = await this.probeOsInfo(client)
    this.status = 'connected'
    this.errorMessage = undefined
    this.lastError = undefined
    this.reconnectAttempts = 0
    this.reconnecting = false
    this.treeRefreshSeq += 1
    this.appendTerminalData(`\x1b[38;5;82m● Connected (${this.osInfo ?? 'POSIX'} · ${this.cwd})\x1b[0m\r\n`)
    this.emitState()

    // Initial baseline + quick second sample for real-time CPU%, then poll every 4s
    void this.sampleTelemetry().then(() => {
      setTimeout(() => {
        if (this.client === client && this.status === 'connected') {
          void this.sampleTelemetry()
        }
      }, 650)
    })
    this.rttTimer = setInterval(() => {
      void this.sampleTelemetry()
    }, 4000)

    return this.getSnapshot()
  }

  disconnect(): SshSessionSnapshot {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    this.lastConnectOptions = undefined
    this.reconnectAttempts = 0
    this.reconnecting = false
    this.lastError = undefined
    this.teardownConnection()
    this.status = 'disconnected'
    this.errorMessage = undefined
    this.aiRunningCommand = undefined
    this.appendTerminalData('\r\n\x1b[38;5;244m● Disconnected.\x1b[0m\r\n')
    this.emitState()
    return this.getSnapshot()
  }

  writeUserInput(data: string): void {
    if (this.status !== 'connected' || !this.shellStream) return
    this.shellStream.write(data)
  }

  resize(cols: number, rows: number): void {
    const safeCols = Math.max(20, Math.min(400, Math.floor(cols)))
    const safeRows = Math.max(5, Math.min(200, Math.floor(rows)))
    this.cols = safeCols
    this.rows = safeRows
    if (this.status === 'connected' && this.shellStream) {
      try {
        this.shellStream.setWindow(safeRows, safeCols, 0, 0)
      } catch {
        // ignore resize errors on closing stream
      }
    }
  }

  async execCommand(
    command: string,
    description?: string,
    timeoutMs = 25000,
    signal?: AbortSignal,
  ): Promise<{ exitCode: number; cwd: string; output: string }> {
    const task = this.execChain.then(() => this.runExecInternal(command, description, timeoutMs, signal))
    this.execChain = task.then(() => undefined, () => undefined)
    return task
  }

  private async runExecInternal(
    command: string,
    description: string | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<{ exitCode: number; cwd: string; output: string }> {
    if (this.status !== 'connected' || !this.shellStream) {
      throw new Error('SSH is not connected for this session')
    }
    const stream = this.shellStream
    const cmdId = randomUUID().slice(0, 8)
    const startedAt = Date.now()

    this.aiRunningCommand = {
      id: cmdId,
      command,
      ...(description ? { description } : {}),
      status: 'running',
      startedAt,
    }
    if (!this.panelAutoOpened) {
      this.panelAutoOpened = true
      this.autoOpenSeq += 1
    }
    this.emitState()

    const banner = `\r\n\x1b[38;5;45m⚡ AI\x1b[0m \x1b[38;5;244m›\x1b[0m \x1b[1;97m${command.replace(/\r?\n/g, ' ↵ ')}\x1b[0m\r\n`
    this.appendTerminalData(banner)

    const startMarker = `__DSH_S_${cmdId}__`
    const endRegex = new RegExp(`__DSH_E_${cmdId}__(-?\\d+)__([^\\r\\n]*)__`)

    const result = await new Promise<{ exitCode: number; cwd: string; output: string }>((resolve, reject) => {
      const cleanup = (): void => {
        clearTimeout(timer)
        if (signal) signal.removeEventListener('abort', onAbort)
        if (this.pendingSentinel?.id === cmdId) {
          this.pendingSentinel = undefined
        }
      }

      const onAbort = (): void => {
        const partial = this.pendingSentinel?.capturedRaw ?? ''
        cleanup()
        try {
          stream.write('\x03stty echo 2>/dev/null\n')
        } catch {
          // ignore
        }
        reject(new Error(`Command aborted. Partial output:\n${stripAnsi(partial).slice(-2000)}`))
      }

      const timer = setTimeout(() => {
        const partial = this.pendingSentinel?.capturedRaw ?? ''
        cleanup()
        try {
          stream.write('\x03stty echo 2>/dev/null\n')
        } catch {
          // ignore
        }
        resolve({
          exitCode: -1,
          cwd: this.cwd,
          output: `${stripAnsi(partial).slice(-MAX_EXEC_OUTPUT_CHARS)}\n[Note: command timed out after ${timeoutMs}ms and was interrupted with Ctrl+C.]`,
        })
      }, Math.max(1000, Math.min(120000, timeoutMs)))

      if (signal) {
        if (signal.aborted) {
          onAbort()
          return
        }
        signal.addEventListener('abort', onAbort, { once: true })
      }

      this.pendingSentinel = {
        id: cmdId,
        startMarker,
        endRegex,
        started: false,
        lineBuffer: '',
        capturedRaw: '',
        resolve: (res) => {
          cleanup()
          resolve(res)
        },
        reject: (err) => {
          cleanup()
          reject(err)
        },
        timer,
      }

      // Split marker prefixes in printf args so the echoed command line never matches the sentinel
      const wrapped =
        ` stty -echo 2>/dev/null; printf '\\n%s%s\\n' '__DSH_S_' '${cmdId}__'; {\n${command}\n}; __dsh_rc=$?; printf '\\n%s%s%d__%s__\\n' '__DSH_E_' '${cmdId}__' "$__dsh_rc" "$PWD"; stty echo 2>/dev/null\n`
      stream.write(wrapped)
    })

    const durationMs = Date.now() - startedAt
    const record: SshAiCommandRecord = {
      id: cmdId,
      command,
      ...(description ? { description } : {}),
      status: result.exitCode === 0 ? 'done' : 'error',
      exitCode: result.exitCode,
      startedAt,
      durationMs,
    }
    this.aiRunningCommand = undefined
    this.recentCommands = [record, ...this.recentCommands].slice(0, MAX_COMMAND_HISTORY)
    void this.saveHistoryToDisk()
    if (result.cwd && result.cwd !== this.cwd) {
      this.cwd = result.cwd
    }
    this.treeRefreshSeq += 1
    this.emitState()

    return result
  }

  async listDir(targetPath?: string): Promise<{ path: string; entries: SshFileEntry[] }> {
    const sftp = this.requireSftp()
    const resolved = targetPath && targetPath.trim().length > 0
      ? (targetPath.trim() === '~'
        ? await this.realpathSftp(sftp, '.')
        : normalizePosixPath(this.cwd, targetPath.trim()))
      : this.cwd

    const list = await new Promise<import('ssh2').FileEntryWithStats[]>((resolve, reject) => {
      sftp.readdir(resolved, (err, items) => {
        if (err) reject(err)
        else resolve(items)
      })
    })

    const entries: SshFileEntry[] = list
      .filter(item => item.filename !== '.' && item.filename !== '..')
      .map((item) => {
        const kind = classifyLongname(item.longname)
        const childPath = resolved === '/' ? `/${item.filename}` : `${resolved}/${item.filename}`
        return {
          name: item.filename,
          path: childPath,
          kind,
          size: item.attrs.size ?? 0,
          mtime: (item.attrs.mtime ?? 0) * 1000,
          mode: formatMode(item.attrs.mode ?? 0, kind),
        }
      })
      .sort((a, b) => {
        const ad = a.kind === 'directory' ? 0 : 1
        const bd = b.kind === 'directory' ? 0 : 1
        if (ad !== bd) return ad - bd
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      })

    return { path: resolved, entries }
  }

  async readFile(
    targetPath: string,
    opts?: { updatedByAi?: boolean; revealInUi?: boolean },
  ): Promise<SshFilePreview> {
    const sftp = this.requireSftp()
    const resolved = normalizePosixPath(this.cwd, targetPath.trim())
    const stats = await new Promise<import('ssh2').Stats>((resolve, reject) => {
      sftp.stat(resolved, (err, st) => {
        if (err) reject(err)
        else resolve(st)
      })
    })
    if (stats.isDirectory()) {
      throw new Error(`Path is a directory: ${resolved}`)
    }

    const totalSize = stats.size ?? 0
    const truncated = totalSize > MAX_PREVIEW_BYTES
    const bytes = await this.readSftpBytes(sftp, resolved, MAX_PREVIEW_BYTES)
    const binary = bytes.includes(0)
    const content = binary ? `[Binary file: ${totalSize} bytes]` : bytes.toString('utf8')

    const preview: SshFilePreview = {
      path: resolved,
      content,
      truncated,
      binary,
      size: totalSize,
      mode: formatMode(stats.mode ?? 0, 'file'),
      updatedByAi: opts?.updatedByAi ?? false,
      updatedAt: Date.now(),
    }

    if (opts?.revealInUi !== false) {
      this.activePreview = preview
      if (!this.panelAutoOpened) {
        this.panelAutoOpened = true
        this.autoOpenSeq += 1
      }
      this.emitState()
    }
    return preview
  }

  async statKind(targetPath: string): Promise<'directory' | 'file' | 'other'> {
    const res = await this.resolveTarget(targetPath)
    return res.kind
  }

  async resolveTarget(targetPath: string): Promise<{ path: string; kind: 'directory' | 'file' | 'other' }> {
    const sftp = this.requireSftp()
    const raw = targetPath.trim()
    let resolved: string
    if (!raw || raw === '.') {
      resolved = this.cwd
    } else if (raw === '~') {
      resolved = await this.realpathSftp(sftp, '.')
    } else if (raw.startsWith('~/')) {
      const home = await this.realpathSftp(sftp, '.')
      resolved = normalizePosixPath(home, raw.slice(2))
    } else {
      resolved = normalizePosixPath(this.cwd, raw)
    }
    const stats = await new Promise<import('ssh2').Stats>((resolve, reject) => {
      sftp.stat(resolved, (err, st) => {
        if (err) reject(err)
        else resolve(st)
      })
    })
    const kind = stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other'
    return { path: resolved, kind }
  }

  async writeFile(targetPath: string, content: string): Promise<SshFilePreview> {
    const sftp = this.requireSftp()
    const resolved = normalizePosixPath(this.cwd, targetPath.trim())

    let previousContent: string | undefined
    try {
      const prevBytes = await this.readSftpBytes(sftp, resolved, MAX_PREVIEW_BYTES)
      if (!prevBytes.includes(0)) {
        previousContent = prevBytes.toString('utf8')
      }
    } catch {
      previousContent = undefined
    }

    const buf = Buffer.from(content, 'utf8')
    await new Promise<void>((resolve, reject) => {
      const ws = sftp.createWriteStream(resolved, { flags: 'w', encoding: undefined })
      ws.once('error', reject)
      ws.once('close', () => resolve())
      ws.end(buf)
    })

    const preview: SshFilePreview = {
      path: resolved,
      content,
      ...(previousContent !== undefined ? { previousContent } : {}),
      truncated: false,
      binary: false,
      size: buf.length,
      mode: '-rw-r--r--',
      updatedByAi: true,
      updatedAt: Date.now(),
    }
    this.activePreview = preview
    this.treeRefreshSeq += 1
    if (!this.panelAutoOpened) {
      this.panelAutoOpened = true
      this.autoOpenSeq += 1
    }
    this.emitState()
    return preview
  }

  async openBinaryDownloadStream(
    targetPath: string,
    maxBytes = 200 * 1024 * 1024,
  ): Promise<{ path: string; name: string; size: number; stream: ReadableStream<Uint8Array> }> {
    const sftp = this.requireSftp()
    const resolved = normalizePosixPath(this.cwd, targetPath.trim())
    const stats = await new Promise<import('ssh2').Stats>((resolve, reject) => {
      sftp.stat(resolved, (err, st) => {
        if (err) reject(err)
        else resolve(st)
      })
    })
    if (stats.isDirectory()) {
      throw new Error(`无法直接下载目录: ${resolved}`)
    }
    const size = stats.size ?? 0
    if (size > maxBytes) {
      throw new Error(`文件过大（${Math.round(size / (1024 * 1024))} MB），超过单次 200 MB 浏览器下载上限，建议使用 scp/tar`)
    }
    const idx = resolved.lastIndexOf('/')
    const name = idx >= 0 ? resolved.slice(idx + 1) || 'download' : resolved
    const nodeStream = sftp.createReadStream(resolved)
    const webStream = new ReadableStream<Uint8Array>({
      start(controller) {
        nodeStream.on('data', (chunk: Buffer) => {
          controller.enqueue(new Uint8Array(chunk))
        })
        nodeStream.once('error', (err: Error) => {
          controller.error(err)
        })
        nodeStream.once('end', () => {
          controller.close()
        })
      },
      cancel() {
        nodeStream.destroy()
      },
    })
    return { path: resolved, name, size, stream: webStream }
  }

  startBinaryUpload(dirPath: string, fileName: string): { uploadId: string; path: string } {
    const sftp = this.requireSftp()
    const cleanName = fileName.replace(/^.*[\\/]/, '').trim()
    if (!cleanName || cleanName === '.' || cleanName === '..') {
      throw new Error('无效的文件名')
    }
    const baseDir = dirPath && dirPath.trim().length > 0
      ? normalizePosixPath(this.cwd, dirPath.trim())
      : this.cwd
    const resolved = baseDir === '/' ? `/${cleanName}` : `${baseDir}/${cleanName}`
    const stream = sftp.createWriteStream(resolved, { flags: 'w', encoding: undefined })
    const uploadId = randomUUID()
    this.activeUploads.set(uploadId, { path: resolved, stream, written: 0, sftp })
    return { uploadId, path: resolved }
  }

  async writeUploadChunk(uploadId: string, chunk: Buffer): Promise<{ written: number }> {
    const entry = this.activeUploads.get(uploadId)
    if (!entry) throw new Error('上传会话已失效或不存在')
    if (chunk.length === 0) return { written: entry.written }
    await new Promise<void>((resolve, reject) => {
      const onErr = (err: Error) => {
        entry.stream.off('drain', onDrain)
        reject(err)
      }
      const onDrain = () => {
        entry.stream.off('error', onErr)
        resolve()
      }
      entry.stream.once('error', onErr)
      const ok = entry.stream.write(chunk)
      if (ok) {
        entry.stream.off('error', onErr)
        resolve()
      } else {
        entry.stream.once('drain', onDrain)
      }
    })
    entry.written += chunk.length
    return { written: entry.written }
  }

  async finishBinaryUpload(uploadId: string): Promise<{ path: string; size: number }> {
    const entry = this.activeUploads.get(uploadId)
    if (!entry) throw new Error('上传会话已失效或不存在')
    this.activeUploads.delete(uploadId)
    await new Promise<void>((resolve, reject) => {
      entry.stream.once('error', reject)
      entry.stream.once('close', () => resolve())
      entry.stream.end()
    })
    this.treeRefreshSeq += 1
    this.emitState()
    return { path: entry.path, size: entry.written }
  }

  abortBinaryUpload(uploadId: string): void {
    const entry = this.activeUploads.get(uploadId)
    if (!entry) return
    this.activeUploads.delete(uploadId)
    try { entry.stream.destroy() } catch { /* ignore */ }
    try { entry.sftp.unlink(entry.path, () => undefined) } catch { /* ignore */ }
  }

  async writeBinaryFile(
    dirPath: string,
    fileName: string,
    data: Buffer,
  ): Promise<{ path: string; size: number }> {
    const { uploadId } = this.startBinaryUpload(dirPath, fileName)
    try {
      await this.writeUploadChunk(uploadId, data)
      return await this.finishBinaryUpload(uploadId)
    } catch (err) {
      this.abortBinaryUpload(uploadId)
      throw err
    }
  }

  async movePath(fromPath: string, toPath: string): Promise<{ from: string; to: string }> {
    const sftp = this.requireSftp()
    const fromResolved = normalizePosixPath(this.cwd, fromPath.trim())
    let toResolved = normalizePosixPath(this.cwd, toPath.trim())
    if (fromResolved === '/') {
      throw new Error('不能移动根目录 /')
    }
    if (fromResolved === toResolved) {
      return { from: fromResolved, to: toResolved }
    }

    // If destination is an existing directory, move inside it (like `mv src dir/`)
    try {
      const dstStat = await new Promise<import('ssh2').Stats>((resolve, reject) => {
        sftp.stat(toResolved, (err, st) => (err ? reject(err) : resolve(st)))
      })
      if (dstStat.isDirectory()) {
        const baseName = fromResolved.split('/').pop() || ''
        if (baseName) {
          toResolved = toResolved === '/' ? `/${baseName}` : `${toResolved}/${baseName}`
        }
      }
    } catch {
      // destination does not exist yet -> rename directly
    }

    if (fromResolved === toResolved) {
      return { from: fromResolved, to: toResolved }
    }

    try {
      await new Promise<void>((resolve, reject) => {
        sftp.rename(fromResolved, toResolved, (err) => (err ? reject(err) : resolve()))
      })
    } catch (renameErr: unknown) {
      const msg = renameErr instanceof Error ? renameErr.message : String(renameErr)
      const code = (renameErr as { code?: number } | null)?.code
      if (code === 3 || /permission denied/i.test(msg)) {
        const idx = toResolved.lastIndexOf('/')
        const destParent = idx <= 0 ? '/' : toResolved.slice(0, idx)
        throw new Error(`权限不足：当前用户（${this.username}）无权写入 ${destParent}`)
      }
      // Fallback to POSIX mv (e.g., overwriting an existing target or cross-filesystem rename)
      const client = this.client
      if (!client) throw new Error('SSH is not connected')
      const qFrom = `'${fromResolved.replace(/'/g, `'\\''`)}'`
      const qTo = `'${toResolved.replace(/'/g, `'\\''`)}'`
      await this.execShortCommand(client, `mv -f -- ${qFrom} ${qTo}`)
    }

    if (this.activePreview?.path === fromResolved) {
      this.activePreview = { ...this.activePreview, path: toResolved }
    }
    this.treeRefreshSeq += 1
    this.emitState()
    return { from: fromResolved, to: toResolved }
  }

  async deletePath(targetPath: string): Promise<{ deleted: string }> {
    const sftp = this.requireSftp()
    const resolved = normalizePosixPath(this.cwd, targetPath.trim())
    if (!resolved || resolved === '/') {
      throw new Error('安全限制：不允许删除根目录 /')
    }

    const st = await new Promise<import('ssh2').Stats>((resolve, reject) => {
      sftp.lstat(resolved, (err, stats) => (err ? reject(err) : resolve(stats)))
    })

    if (st.isDirectory()) {
      const client = this.client
      if (!client) throw new Error('SSH is not connected')
      const qTarget = `'${resolved.replace(/'/g, `'\\''`)}'`
      await this.execShortCommand(client, `rm -rf -- ${qTarget}`)
    } else {
      await new Promise<void>((resolve, reject) => {
        sftp.unlink(resolved, (err) => (err ? reject(err) : resolve()))
      })
    }

    if (this.activePreview?.path === resolved || this.activePreview?.path.startsWith(`${resolved}/`)) {
      this.activePreview = undefined
    }
    if (this.cwd === resolved || this.cwd.startsWith(`${resolved}/`)) {
      const idx = resolved.lastIndexOf('/')
      this.cwd = idx <= 0 ? '/' : resolved.slice(0, idx)
    }
    this.treeRefreshSeq += 1
    this.emitState()
    return { deleted: resolved }
  }

  private execShortCommand(client: Client, cmd: string): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false
      const done = (err?: Error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (err) reject(err)
        else resolve()
      }
      const timer = setTimeout(() => done(new Error('远程操作超时')), 15000)
      client.exec(cmd, (err, ch) => {
        if (err) {
          done(err)
          return
        }
        let stdout = ''
        let stderr = ''
        ch.on('data', (d: Buffer) => { stdout += d.toString('utf8') })
        ch.stderr?.on('data', (d: Buffer) => { stderr += d.toString('utf8') })
        ch.once('error', (chErr: Error) => done(chErr))
        ch.once('close', (code: number | null) => {
          if (code && code !== 0) {
            const raw = (stderr || stdout).trim()
            if (/permission denied/i.test(raw)) {
              done(new Error(`权限不足：${raw}`))
            } else {
              done(new Error(raw || `命令退出码: ${code}`))
            }
          } else {
            done()
          }
        })
      })
    })
  }

  dispose(): void {
    this.disposed = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    this.lastConnectOptions = undefined
    this.teardownConnection()
    this.listeners.clear()
  }

  /**
   * Reconnect automatically after an unexpected drop (remote idle timeout, network
   * change, keepalive failure). Up to MAX_RECONNECT_ATTEMPTS with exponential backoff;
   * manual disconnect() clears the saved options so it never fights the user.
   */
  private scheduleReconnect(reason: string): void {
    if (this.disposed) return
    const opts = this.lastConnectOptions
    if (!opts) {
      this.emitState()
      return
    }
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.status = 'disconnected'
      this.errorMessage = `自动重连 ${MAX_RECONNECT_ATTEMPTS} 次均失败（${reason}），请手动重新连接`
      this.appendTerminalData(`\r\n\x1b[38;5;203m● ${this.errorMessage}\x1b[0m\r\n`)
      this.emitState()
      return
    }
    this.reconnectAttempts += 1
    const attempt = this.reconnectAttempts
    const delay = Math.min(15000, 1000 * Math.pow(2, attempt - 1))
    this.status = 'connecting'
    this.errorMessage = `连接中断，正在自动重连（${attempt}/${MAX_RECONNECT_ATTEMPTS}）：${reason}`
    this.appendTerminalData(
      `\r\n\x1b[38;5;214m● 连接中断（${reason}），${Math.max(1, Math.round(delay / 1000))} 秒后自动重连（${attempt}/${MAX_RECONNECT_ATTEMPTS}）...\x1b[0m\r\n`,
    )
    this.emitState()
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined
      if (this.disposed) return
      this.reconnecting = true
      void this.connect(opts).catch((err: unknown) => {
        // connect() already reported the failure; schedule the next attempt.
        const msg = err instanceof Error ? err.message : String(err)
        this.reconnecting = false
        this.scheduleReconnect(msg)
      })
    }, delay)
  }

  private handleShellOutput(raw: string): void {
    const pending = this.pendingSentinel
    if (!pending) {
      this.appendTerminalData(raw)
      return
    }

    pending.lineBuffer += raw
    if (!pending.started) {
      const idx = pending.lineBuffer.indexOf(pending.startMarker)
      if (idx === -1) {
        // Keep a tail in case the startMarker is split across chunks
        if (pending.lineBuffer.length > 512) {
          pending.lineBuffer = pending.lineBuffer.slice(-256)
        }
        return
      }
      const afterStart = idx + pending.startMarker.length
      let rest = pending.lineBuffer.slice(afterStart)
      if (rest.startsWith('\r\n')) rest = rest.slice(2)
      else if (rest.startsWith('\n') || rest.startsWith('\r')) rest = rest.slice(1)
      pending.started = true
      pending.lineBuffer = rest
    }

    // Now capturing command output; look for end marker
    const match = pending.endRegex.exec(pending.lineBuffer)
    if (!match) {
      // Flush everything except a short tail in case the end marker is split across chunks
      const safeKeep = 96
      if (pending.lineBuffer.length > safeKeep) {
        const flush = pending.lineBuffer.slice(0, pending.lineBuffer.length - safeKeep)
        pending.lineBuffer = pending.lineBuffer.slice(pending.lineBuffer.length - safeKeep)
        pending.capturedRaw += flush
        this.appendTerminalData(flush)
      }
      return
    }

    const beforeEnd = pending.lineBuffer.slice(0, match.index)
    if (beforeEnd.length > 0) {
      pending.capturedRaw += beforeEnd
      this.appendTerminalData(beforeEnd)
    }

    const exitCode = Number.parseInt(match[1], 10)
    const nextCwd = match[2]?.trim() || this.cwd
    const afterEnd = pending.lineBuffer.slice(match.index + match[0].length)
    const cleanedTail = afterEnd.replace(/^\r?\n/, '')
    const output = stripAnsi(pending.capturedRaw).slice(-MAX_EXEC_OUTPUT_CHARS)

    pending.resolve({
      exitCode: Number.isFinite(exitCode) ? exitCode : 0,
      cwd: nextCwd,
      output,
    })

    if (cleanedTail.length > 0) {
      this.appendTerminalData(cleanedTail)
    }
  }

  private appendTerminalData(data: string): void {
    if (!data) return
    this.terminalSeq += 1
    const seq = this.terminalSeq
    this.terminalBuffer += data
    if (this.terminalBuffer.length > MAX_SCROLLBACK_CHARS) {
      this.terminalBuffer = this.terminalBuffer.slice(this.terminalBuffer.length - MAX_SCROLLBACK_CHARS)
    }
    this.chunks.push({ seq, data })
    if (this.chunks.length > MAX_CHUNKS_RETAINED) {
      this.chunks.splice(0, this.chunks.length - MAX_CHUNKS_RETAINED)
    }
    for (const listener of this.listeners) {
      try {
        listener.onTerminalData(seq, data)
      } catch {
        // ignore listener errors
      }
    }
  }

  private emitState(): void {
    const snap = this.getSnapshot()
    for (const listener of this.listeners) {
      try {
        listener.onState(snap)
      } catch {
        // ignore listener errors
      }
    }
  }

  private requireSftp(): SFTPWrapper {
    if (this.status !== 'connected' || !this.sftp) {
      throw new Error('SSH SFTP is not connected for this session')
    }
    return this.sftp
  }

  private realpathSftp(sftp: SFTPWrapper, p: string): Promise<string> {
    return new Promise((resolve, reject) => {
      sftp.realpath(p, (err, abs) => {
        if (err) reject(err)
        else resolve(abs)
      })
    })
  }

  private readSftpBytes(sftp: SFTPWrapper, filePath: string, maxBytes: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const stream = sftp.createReadStream(filePath, { start: 0, end: maxBytes - 1 })
      const parts: Buffer[] = []
      stream.on('data', (chunk: Buffer) => parts.push(chunk))
      stream.once('error', reject)
      stream.once('end', () => resolve(Buffer.concat(parts)))
    })
  }

  private probeOsInfo(client: Client): Promise<string | undefined> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(undefined), 3000)
      client.exec('uname -sr', (err, ch) => {
        if (err) {
          clearTimeout(timeout)
          resolve(undefined)
          return
        }
        let out = ''
        ch.on('data', (d: Buffer) => { out += d.toString('utf8') })
        ch.once('close', () => {
          clearTimeout(timeout)
          const trimmed = out.trim()
          resolve(trimmed.length > 0 ? trimmed : undefined)
        })
      })
    })
  }

  async refreshTelemetry(): Promise<SshSessionSnapshot> {
    await this.sampleTelemetry()
    return this.getSnapshot()
  }

  async scanDiskUsage(targetPath?: string): Promise<SshDiskUsageReport> {
    if (this.status !== 'connected' || !this.client) {
      throw new Error('SSH is not connected for this session')
    }
    const client = this.client
    const cleanTarget = targetPath && targetPath.trim().length > 0
      ? normalizePosixPath(this.cwd, targetPath.trim())
      : '/'
    const quoted = `'${cleanTarget.replace(/'/g, `'\\''`)}'`
    const cmd = `P=${quoted}; (du -k -x --max-depth=1 "$P" 2>/dev/null || du -k -d 1 "$P" 2>/dev/null) | sort -rn | head -n 16`

    const raw = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('磁盘扫描超时（目录较大可改扫子目录）')), 15000)
      client.exec(cmd, (err, ch) => {
        if (err) {
          clearTimeout(timer)
          reject(err)
          return
        }
        let out = ''
        ch.on('data', (d: Buffer) => { out += d.toString('utf8') })
        ch.once('close', () => {
          clearTimeout(timer)
          resolve(out)
        })
      })
    })

    const rows: Array<{ sizeKb: number; path: string }> = []
    for (const line of raw.split(/\r?\n/)) {
      const m = /^(\d+)\s+(.+)$/.exec(line.trim())
      if (!m) continue
      const sizeKb = Number.parseInt(m[1], 10)
      const p = m[2].trim().replace(/\/+$/, '') || '/'
      if (!Number.isFinite(sizeKb)) continue
      rows.push({ sizeKb, path: p })
    }

    const normalizedRoot = cleanTarget.replace(/\/+$/, '') || '/'
    const rootRow = rows.find(r => r.path === normalizedRoot)
    const childRows = rows.filter(r => r.path !== normalizedRoot)
    const totalKb = rootRow?.sizeKb ?? childRows.reduce((acc, r) => acc + r.sizeKb, 0)
    const safeTotalKb = Math.max(1, totalKb)

    const entries: SshDiskUsageEntry[] = childRows.slice(0, 12).map((r) => {
      const idx = r.path.lastIndexOf('/')
      const name = idx >= 0 ? r.path.slice(idx + 1) || r.path : r.path
      return {
        path: r.path,
        name,
        sizeMb: Math.round((r.sizeKb / 1024) * 10) / 10,
        pct: Math.min(100, Math.round((r.sizeKb / safeTotalKb) * 1000) / 10),
      }
    })

    const report: SshDiskUsageReport = {
      rootPath: normalizedRoot,
      totalMb: Math.round((totalKb / 1024) * 10) / 10,
      entries,
      sampledAt: Date.now(),
    }
    this.diskUsage = report
    this.emitState()
    return report
  }

  private async sampleTelemetry(): Promise<void> {
    if (this.status !== 'connected' || !this.client || this.telemetryInFlight) return
    this.telemetryInFlight = true
    const client = this.client
    const t0 = Date.now()
    const probeCmd = [
      'grep "^cpu" /proc/stat 2>/dev/null',
      'echo "---DSH_M---"',
      'grep -E "^(MemTotal|MemAvailable|MemFree|Buffers|Cached|SwapTotal|SwapFree):" /proc/meminfo 2>/dev/null',
      'echo "---DSH_L---"',
      'cat /proc/loadavg 2>/dev/null',
      'echo "---DSH_U---"',
      'cat /proc/uptime 2>/dev/null',
      'echo "---DSH_N---"',
      'cat /proc/net/dev 2>/dev/null',
      'echo "---DSH_S---"',
      'cat /proc/net/sockstat 2>/dev/null',
      'echo "---DSH_D---"',
      'df -kP 2>/dev/null | tail -n +2 | head -n 16',
      'echo "---DSH_P---"',
      '(ps -eo pid,user:16,pcpu,pmem,rss,comm --sort=-rss 2>/dev/null || ps -eo pid,user,pcpu,pmem,rss,comm 2>/dev/null) | head -n 12',
      'echo "---DSH_C---"',
      '(ps -eo pid,user:16,pcpu,pmem,rss,comm --sort=-pcpu 2>/dev/null || true) | head -n 11',
    ].join('; ')

    try {
      const raw = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Telemetry timeout')), 5000)
        client.exec(probeCmd, (err, ch) => {
          if (err) {
            clearTimeout(timer)
            reject(err)
            return
          }
          let out = ''
          ch.on('data', (d: Buffer) => { out += d.toString('utf8') })
          ch.once('close', () => {
            clearTimeout(timer)
            resolve(out)
          })
        })
      })
      if (this.client !== client || this.status !== 'connected') return
      this.rttMs = Math.max(1, Date.now() - t0)
      const parsed = this.parseTelemetryOutput(raw)
      if (parsed) {
        this.metrics = parsed
      }
      this.emitState()
    } catch {
      // ignore transient telemetry failure
    } finally {
      this.telemetryInFlight = false
    }
  }

  private parsePsLines(section: string): SshProcessInfo[] {
    const out: SshProcessInfo[] = []
    const lines = section.split(/\r?\n/).slice(1)
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const m6 = /^(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(trimmed)
      if (m6) {
        out.push({
          pid: Number.parseInt(m6[1], 10),
          user: m6[2],
          cpu: Number.parseFloat(m6[3]),
          mem: Number.parseFloat(m6[4]),
          rssMb: Math.round(Number.parseInt(m6[5], 10) / 1024),
          command: m6[6].trim(),
        })
        continue
      }
      const m4 = /^([\d.]+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(trimmed)
      if (m4) {
        out.push({
          cpu: Number.parseFloat(m4[1]),
          mem: Number.parseFloat(m4[2]),
          rssMb: Math.round(Number.parseInt(m4[3], 10) / 1024),
          command: m4[4].trim(),
        })
      }
    }
    return out
  }

  private parseTelemetryOutput(raw: string): SshSystemMetrics | undefined {
    const getSection = (startTag: string, endTag?: string): string => {
      const s = startTag ? raw.indexOf(startTag) : 0
      if (s === -1) return ''
      const from = startTag ? s + startTag.length : 0
      const e = endTag ? raw.indexOf(endTag, from) : raw.length
      return raw.slice(from, e === -1 ? raw.length : e).trim()
    }

    const statSec = getSection('', '---DSH_M---')
    const memSec = getSection('---DSH_M---', '---DSH_L---')
    const loadSec = getSection('---DSH_L---', '---DSH_U---')
    const uptimeSec = getSection('---DSH_U---', '---DSH_N---')
    const netSec = getSection('---DSH_N---', '---DSH_S---')
    const sockSec = getSection('---DSH_S---', '---DSH_D---')
    const diskSec = getSection('---DSH_D---', '---DSH_P---')
    const psSec = getSection('---DSH_P---', '---DSH_C---')
    const psCpuSec = getSection('---DSH_C---')

    // 1. CPU % & breakdown + core count
    let cpuPct = this.metrics?.cpuPct ?? 0
    let cpuUserPct = this.metrics?.cpuUserPct
    let cpuSysPct = this.metrics?.cpuSysPct
    let cpuIowaitPct = this.metrics?.cpuIowaitPct
    let cpuCores = 0
    for (const line of statSec.split(/\r?\n/)) {
      if (/^cpu\d+\s+/.test(line.trim())) cpuCores += 1
    }
    const cpuMatch = /^cpu\s+(.+)$/m.exec(statSec)
    if (cpuMatch) {
      const nums = cpuMatch[1].trim().split(/\s+/).map(n => Number.parseInt(n, 10)).filter(Number.isFinite)
      if (nums.length >= 4) {
        const user = (nums[0] ?? 0) + (nums[1] ?? 0)
        const sys = (nums[2] ?? 0) + (nums[5] ?? 0) + (nums[6] ?? 0)
        const iowait = nums[4] ?? 0
        const idle = (nums[3] ?? 0) + iowait
        const total = nums.reduce((acc, v) => acc + v, 0)
        if (this.prevCpuSample) {
          const dTotal = total - this.prevCpuSample.total
          const dIdle = idle - this.prevCpuSample.idle
          const dUser = user - this.prevCpuSample.user
          const dSys = sys - this.prevCpuSample.sys
          const dIowait = iowait - this.prevCpuSample.iowait
          if (dTotal > 0) {
            cpuPct = Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 1000) / 10))
            cpuUserPct = Math.max(0, Math.min(100, Math.round((dUser / dTotal) * 1000) / 10))
            cpuSysPct = Math.max(0, Math.min(100, Math.round((dSys / dTotal) * 1000) / 10))
            cpuIowaitPct = Math.max(0, Math.min(100, Math.round((dIowait / dTotal) * 1000) / 10))
          }
        }
        this.prevCpuSample = { total, idle, user, sys, iowait }
      }
    }

    // 2. Memory & Swap
    const memVals: Record<string, number> = {}
    for (const line of memSec.split(/\r?\n/)) {
      const m = /^([A-Za-z]+):\s+(\d+)/.exec(line.trim())
      if (m) memVals[m[1]] = Number.parseInt(m[2], 10)
    }
    const memTotalKb = memVals.MemTotal ?? 0
    if (memTotalKb <= 0) return undefined
    const memFreeKb = memVals.MemFree ?? 0
    const memBuffersKb = memVals.Buffers ?? 0
    const memCachedKb = memVals.Cached ?? 0
    const memAvailKb = memVals.MemAvailable ?? (memFreeKb + memBuffersKb + memCachedKb)
    const memUsedKb = Math.max(0, memTotalKb - memAvailKb)
    const memUsedMb = Math.round(memUsedKb / 1024)
    const memTotalMb = Math.round(memTotalKb / 1024)
    const memAvailableMb = Math.round(memAvailKb / 1024)
    const memFreeMb = Math.round(memFreeKb / 1024)
    const memBuffersMb = Math.round(memBuffersKb / 1024)
    const memCachedMb = Math.round(memCachedKb / 1024)
    const memPct = Math.round((memUsedKb / memTotalKb) * 100)

    const swapTotalKb = memVals.SwapTotal ?? 0
    const swapFreeKb = memVals.SwapFree ?? 0
    const swapUsedKb = Math.max(0, swapTotalKb - swapFreeKb)
    const swapUsedMb = Math.round(swapUsedKb / 1024)
    const swapTotalMb = Math.round(swapTotalKb / 1024)
    const swapPct = swapTotalKb > 0 ? Math.round((swapUsedKb / swapTotalKb) * 100) : 0

    // 3. Loadavg + tasks
    const loadFields = loadSec.trim().split(/\s+/)
    const loadAvg = loadFields.length >= 3 ? loadFields.slice(0, 3).join(', ') : ''
    const tasksText = loadFields.length >= 4 && loadFields[3].includes('/') ? loadFields[3] : undefined

    // 4. Uptime
    let uptimeText: string | undefined
    const upSecNum = Number.parseFloat(uptimeSec.split(/\s+/)[0] ?? '')
    if (Number.isFinite(upSecNum) && upSecNum >= 0) {
      const days = Math.floor(upSecNum / 86400)
      const hours = Math.floor((upSecNum % 86400) / 3600)
      const mins = Math.floor((upSecNum % 3600) / 60)
      uptimeText = days > 0 ? `${days}天${hours}时` : hours > 0 ? `${hours}小时${mins}分` : `${mins}分钟`
    }

    // 5. Network RX / TX
    let netRxKbps = this.metrics?.netRxKbps
    let netTxKbps = this.metrics?.netTxKbps
    if (netSec) {
      let rxBytes = 0
      let txBytes = 0
      let hasIface = false
      for (const line of netSec.split(/\r?\n/)) {
        const m = /^\s*([^:\s]+):\s*(\d+)\s+(?:\d+\s+){7}(\d+)/.exec(line)
        if (!m) continue
        const iface = m[1]
        if (iface === 'lo' || iface.startsWith('veth') || iface.startsWith('docker')) continue
        hasIface = true
        rxBytes += Number.parseInt(m[2], 10)
        txBytes += Number.parseInt(m[3], 10)
      }
      const now = Date.now()
      if (hasIface) {
        if (this.prevNetSample && now > this.prevNetSample.ts) {
          const dt = (now - this.prevNetSample.ts) / 1000
          const dRx = Math.max(0, rxBytes - this.prevNetSample.rxBytes)
          const dTx = Math.max(0, txBytes - this.prevNetSample.txBytes)
          netRxKbps = Math.round((dRx / 1024 / dt) * 10) / 10
          netTxKbps = Math.round((dTx / 1024 / dt) * 10) / 10
        }
        this.prevNetSample = { rxBytes, txBytes, ts: now }
      }
    }

    // 6. TCP sockets
    let tcpInuse: number | undefined
    let tcpTw: number | undefined
    const tcpMatch = /TCP:\s+inuse\s+(\d+)(?:.*?\btw\s+(\d+))?/.exec(sockSec)
    if (tcpMatch) {
      tcpInuse = Number.parseInt(tcpMatch[1], 10)
      if (tcpMatch[2]) tcpTw = Number.parseInt(tcpMatch[2], 10)
    }

    // 7. Disks (all mounts with total > 0, keeping df order)
    const disks: SshDiskInfo[] = []
    const seenMounts = new Set<string>()
    for (const line of diskSec.split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/)
      if (parts.length < 6) continue
      const totalKb = Number.parseInt(parts[1], 10)
      const usedKb = Number.parseInt(parts[2], 10)
      const availKb = Number.parseInt(parts[3], 10)
      const pctField = Number.parseInt(parts[4], 10)
      const mount = parts.slice(5).join(' ') || '/'
      if (!Number.isFinite(totalKb) || totalKb <= 0 || !Number.isFinite(usedKb)) continue
      if (seenMounts.has(mount)) continue
      seenMounts.add(mount)
      disks.push({
        mount,
        usedGb: Math.round((usedKb / (1024 * 1024)) * 10) / 10,
        totalGb: Math.round((totalKb / (1024 * 1024)) * 10) / 10,
        availMb: Number.isFinite(availKb) ? Math.round(availKb / 1024) : Math.max(0, Math.round((totalKb - usedKb) / 1024)),
        totalMb: Math.round(totalKb / 1024),
        pct: Number.isFinite(pctField) ? pctField : Math.round((usedKb / totalKb) * 100),
      })
    }
    const disk = disks.find(d => d.mount === '/') ?? disks[0]

    // 8. Top processes (memory & cpu)
    const topProcesses = this.parsePsLines(psSec)
    const topCpuProcesses = this.parsePsLines(psCpuSec)

    return {
      cpuPct,
      ...(cpuCores > 0 ? { cpuCores } : {}),
      ...(cpuUserPct !== undefined ? { cpuUserPct } : {}),
      ...(cpuSysPct !== undefined ? { cpuSysPct } : {}),
      ...(cpuIowaitPct !== undefined ? { cpuIowaitPct } : {}),
      memUsedMb,
      memTotalMb,
      memPct,
      memAvailableMb,
      memFreeMb,
      memBuffersMb,
      memCachedMb,
      swapUsedMb,
      swapTotalMb,
      swapPct,
      loadAvg,
      ...(tasksText ? { tasksText } : {}),
      ...(uptimeText ? { uptimeText } : {}),
      ...(netRxKbps !== undefined ? { netRxKbps } : {}),
      ...(netTxKbps !== undefined ? { netTxKbps } : {}),
      ...(tcpInuse !== undefined ? { tcpInuse } : {}),
      ...(tcpTw !== undefined ? { tcpTw } : {}),
      ...(disk ? { disk } : {}),
      ...(disks.length > 0 ? { disks } : {}),
      ...(topProcesses.length > 0 ? { topProcesses } : {}),
      ...(topCpuProcesses.length > 0 ? { topCpuProcesses } : {}),
      sampledAt: Date.now(),
    }
  }

  private teardownConnectionOnly(): void {
    for (const [id, up] of this.activeUploads) {
      try { up.stream.destroy() } catch { /* ignore */ }
      this.activeUploads.delete(id)
    }
    if (this.rttTimer) {
      clearInterval(this.rttTimer)
      this.rttTimer = undefined
    }
    if (this.pendingSentinel) {
      this.pendingSentinel.reject(new Error('SSH connection closed'))
      this.pendingSentinel = undefined
    }
    try { this.shellStream?.close() } catch { /* ignore */ }
    try { this.sftp?.end() } catch { /* ignore */ }
    try { this.client?.end() } catch { /* ignore */ }
    this.shellStream = undefined
    this.sftp = undefined
    this.client = undefined
  }

  private teardownConnection(): void {
    this.teardownConnectionOnly()
  }
}
