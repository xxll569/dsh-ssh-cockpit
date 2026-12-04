import type { SshFileEntry, SshFilePreview, SshSessionSnapshot, SshWsServerMessage } from '../shared/types.ts'

interface TransportGlobal {
  __DSH_TRANSPORT__?: {
    fetch?: (input: string | URL, init: RequestInit) => Promise<Response>
  }
}

function getFetch(): (input: string | URL, init: RequestInit) => Promise<Response> {
  const custom = (globalThis as TransportGlobal).__DSH_TRANSPORT__?.fetch
  return custom ?? ((input, init) => globalThis.fetch(input, init))
}

export async function sshApi<T extends Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T & { ok: boolean; error?: string }> {
  const doFetch = getFetch()
  const response = await doFetch('api/ssh-cockpit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  })
  const rawText = await response.text()
  let data: (T & { ok: boolean; error?: string }) | undefined
  try {
    data = JSON.parse(rawText) as T & { ok: boolean; error?: string }
  } catch {
    throw new Error(rawText || `HTTP ${response.status}`)
  }
  if (!response.ok || !data.ok) {
    throw new Error(data.error || `HTTP ${response.status}`)
  }
  return data
}

export interface TransferProgress {
  readonly loaded: number
  readonly total: number
  readonly pct: number
}

const UPLOAD_CHUNK_BYTES = 512 * 1024

export async function uploadSshFile(
  sessionId: string,
  dirPath: string,
  file: File,
  onProgress?: (p: TransferProgress) => void,
): Promise<{ path: string; size: number }> {
  const maxBytes = 200 * 1024 * 1024
  if (file.size > maxBytes) {
    throw new Error(`文件过大（${Math.round(file.size / (1024 * 1024))} MB），单次上传上限为 200 MB`)
  }
  const doFetch = getFetch()
  onProgress?.({ loaded: 0, total: file.size, pct: 0 })

  const { uploadId } = await sshApi<{ uploadId: string; path: string }>('uploadStart', {
    sessionId,
    dir: dirPath,
    name: file.name,
  })

  try {
    let offset = 0
    while (offset < file.size) {
      const end = Math.min(file.size, offset + UPLOAD_CHUNK_BYTES)
      const chunkBytes = new Uint8Array(await file.slice(offset, end).arrayBuffer())
      const response = await doFetch('api/ssh-cockpit', {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          'x-ssh-action': 'uploadChunk',
          'x-ssh-session': encodeURIComponent(sessionId),
          'x-ssh-upload-id': uploadId,
        },
        body: chunkBytes,
      })
      const rawText = await response.text()
      let data: { ok: boolean; error?: string } | undefined
      try {
        data = JSON.parse(rawText) as { ok: boolean; error?: string }
      } catch {
        throw new Error(rawText || `HTTP ${response.status}`)
      }
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `上传分片失败 (HTTP ${response.status})`)
      }
      offset = end
      const pct = file.size > 0 ? Math.min(100, Math.round((offset / file.size) * 100)) : 100
      onProgress?.({ loaded: offset, total: file.size, pct })
    }

    const finished = await sshApi<{ path: string; size: number }>('uploadFinish', {
      sessionId,
      uploadId,
    })
    onProgress?.({ loaded: file.size, total: file.size, pct: 100 })
    return { path: finished.path, size: finished.size ?? file.size }
  } catch (err) {
    void sshApi('uploadAbort', { sessionId, uploadId }).catch(() => undefined)
    throw err
  }
}

export async function downloadSshFile(
  sessionId: string,
  filePath: string,
  onProgress?: (p: TransferProgress) => void,
): Promise<{ name: string; size: number }> {
  const doFetch = getFetch()
  const response = await doFetch('api/ssh-cockpit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'downloadFile', sessionId, path: filePath }),
  })
  const ct = response.headers.get('content-type')?.toLowerCase() ?? ''
  if (!response.ok || ct.includes('application/json')) {
    const rawText = await response.text()
    try {
      const errJson = JSON.parse(rawText) as { error?: string }
      throw new Error(errJson.error || `HTTP ${response.status}`)
    } catch (e) {
      if (e instanceof Error && e.message !== rawText) throw e
      throw new Error(rawText || `HTTP ${response.status}`)
    }
  }

  const totalHeader = Number(response.headers.get('x-ssh-file-size') || response.headers.get('content-length') || 0)
  const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : 0
  onProgress?.({ loaded: 0, total, pct: 0 })

  let blob: Blob
  const reader = response.body?.getReader()
  if (reader) {
    const chunks: BlobPart[] = []
    let loaded = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value && value.byteLength > 0) {
        chunks.push(new Uint8Array(value))
        loaded += value.byteLength
        const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 50
        onProgress?.({ loaded, total: total || loaded, pct })
      }
    }
    blob = new Blob(chunks)
    onProgress?.({ loaded: blob.size, total: blob.size, pct: 100 })
  } else {
    blob = await response.blob()
    onProgress?.({ loaded: blob.size, total: blob.size, pct: 100 })
  }

  const idx = filePath.lastIndexOf('/')
  const fileName = idx >= 0 ? filePath.slice(idx + 1) || 'download' : filePath
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return { name: fileName, size: blob.size }
}

export interface ConnectionLike {
  openWebSocket(path: string): {
    readonly readyState: number
    send(data: string): void
    close(code?: number, reason?: string): void
    addEventListener(event: string, listener: (ev: { data?: unknown }) => void): void
    removeEventListener(event: string, listener: (ev: { data?: unknown }) => void): void
  }
}

export class SessionStreamClient {
  private readonly sessionId: string
  private readonly connection: ConnectionLike | undefined
  private ws: ReturnType<ConnectionLike['openWebSocket']> | undefined
  private pollTimer: ReturnType<typeof setInterval> | undefined
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined
  private lastSeq = 0
  private closed = false

  private readonly onSnapshotCb: (snap: SshSessionSnapshot, terminalBuffer?: string) => void
  private readonly onTerminalDataCb: (seq: number, data: string) => void
  private readonly onStateCb: (snap: SshSessionSnapshot) => void

  constructor(
    sessionId: string,
    connection: ConnectionLike | undefined,
    callbacks: {
      onSnapshot: (snap: SshSessionSnapshot, terminalBuffer?: string) => void
      onTerminalData: (seq: number, data: string) => void
      onState: (snap: SshSessionSnapshot) => void
    },
  ) {
    this.sessionId = sessionId
    this.connection = connection
    this.onSnapshotCb = callbacks.onSnapshot
    this.onTerminalDataCb = callbacks.onTerminalData
    this.onStateCb = callbacks.onState
  }

  start(): void {
    this.closed = false
    void this.fetchInitial()
    this.connectWs()
  }

  stop(): void {
    this.closed = true
    if (this.pollTimer) {
      clearInterval(this.pollTimer)
      this.pollTimer = undefined
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
    if (this.ws) {
      try { this.ws.close() } catch { /* ignore */ }
      this.ws = undefined
    }
  }

  sendInput(data: string): void {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ type: 'input', data }))
      return
    }
    void sshApi('input', { sessionId: this.sessionId, data }).catch(() => undefined)
  }

  sendResize(cols: number, rows: number): void {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify({ type: 'resize', cols, rows }))
      return
    }
    void sshApi('resize', { sessionId: this.sessionId, cols, rows }).catch(() => undefined)
  }

  private async fetchInitial(): Promise<void> {
    try {
      const res = await sshApi<{ snapshot: SshSessionSnapshot; terminalBuffer: string }>('getState', {
        sessionId: this.sessionId,
      })
      if (this.closed) return
      this.lastSeq = res.snapshot.terminalSeq
      this.onSnapshotCb(res.snapshot, res.terminalBuffer)
    } catch {
      // ignore initial fetch error; WS or poll will retry
    }
  }

  private connectWs(): void {
    if (this.closed || !this.connection) {
      this.ensurePolling()
      return
    }
    try {
      const sock = this.connection.openWebSocket(`/ssh-cockpit/ws?sessionId=${encodeURIComponent(this.sessionId)}`)
      this.ws = sock

      sock.addEventListener('open', () => {
        if (this.pollTimer) {
          clearInterval(this.pollTimer)
          this.pollTimer = undefined
        }
      })

      sock.addEventListener('message', (ev) => {
        if (this.closed || typeof ev.data !== 'string') return
        try {
          const msg = JSON.parse(ev.data) as SshWsServerMessage
          if (msg.type === 'snapshot') {
            this.lastSeq = msg.snapshot.terminalSeq
            this.onSnapshotCb(msg.snapshot, msg.terminalBuffer)
          } else if (msg.type === 'terminal-data') {
            if (msg.seq > this.lastSeq) {
              this.lastSeq = msg.seq
              this.onTerminalDataCb(msg.seq, msg.data)
            }
          } else if (msg.type === 'state') {
            this.onStateCb(msg.snapshot)
          }
        } catch {
          // ignore parse errors
        }
      })

      const onDrop = (): void => {
        if (this.ws === sock) this.ws = undefined
        if (this.closed) return
        this.ensurePolling()
        if (!this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = undefined
            this.connectWs()
          }, 2500)
        }
      }

      sock.addEventListener('close', onDrop)
      sock.addEventListener('error', onDrop)
    } catch {
      this.ensurePolling()
    }
  }

  private ensurePolling(): void {
    if (this.closed || this.pollTimer) return
    this.pollTimer = setInterval(async () => {
      if (this.closed) return
      try {
        const res = await sshApi<{ snapshot: SshSessionSnapshot; chunks: Array<{ seq: number; data: string }> }>('poll', {
          sessionId: this.sessionId,
          sinceSeq: this.lastSeq,
        })
        if (this.closed) return
        this.onStateCb(res.snapshot)
        for (const c of res.chunks) {
          if (c.seq > this.lastSeq) {
            this.lastSeq = c.seq
            this.onTerminalDataCb(c.seq, c.data)
          }
        }
      } catch {
        // ignore transient poll failure
      }
    }, 650)
  }
}

export type { SshFileEntry, SshFilePreview }
