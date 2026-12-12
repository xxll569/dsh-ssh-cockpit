import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { WebSocketServer, type WebSocket } from 'ws'
import { SshSessionController, type SessionListener } from './ssh-session.ts'
import type { SshWsClientMessage, SshWsServerMessage } from '../shared/types.ts'

export const name = 'ssh-cockpit'
export const inject = ['tools', 'connection', 'systemPrompt']

const API_ROUTE = '/api/ssh-cockpit'
const WS_ROUTE = '/ssh-cockpit/ws'

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function getSessionIdFromExec(exec: ToolRunContext): string {
  const agent = exec.agent as { id?: string } | undefined
  return agent?.id ?? 'default'
}

export function apply(ctx: Context): void {
  const sessions = new Map<string, SshSessionController>()
  const globalWatchers = new Set<(sessionId: string, autoOpenSeq: number, status: string) => void>()

  const getOrCreateSession = (sessionId: string): SshSessionController => {
    let ctrl = sessions.get(sessionId)
    if (!ctrl) {
      ctrl = new SshSessionController(sessionId)
      ctrl.subscribe({
        onTerminalData() {
          // handled per-socket
        },
        onState(snapshot) {
          for (const cb of globalWatchers) {
            cb(snapshot.sessionId, snapshot.autoOpenSeq, snapshot.status)
          }
        },
      })
      sessions.set(sessionId, ctrl)
    }
    return ctrl
  }

  // Cleanup all SSH sessions on plugin unload
  ctx.effect(() => () => {
    for (const ctrl of sessions.values()) {
      ctrl.dispose()
    }
    sessions.clear()
    globalWatchers.clear()
  }, 'ssh-cockpit: sessions')

  // 1. Exact Fetch route on /api/ssh-cockpit (works across Web HTTP & Desktop IPC)
  ctx.effect(() => ctx.connection.fetch.register({
    path: API_ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request: Request): Promise<Response> => {
      const headerAction = request.headers.get('x-ssh-action')

      if (headerAction === 'uploadFile') {
        const sid = decodeURIComponent(request.headers.get('x-ssh-session') || 'default').trim() || 'default'
        const dirPath = decodeURIComponent(request.headers.get('x-ssh-dir') || '/')
        const fileName = decodeURIComponent(request.headers.get('x-ssh-name') || '')
        try {
          const ctrl = getOrCreateSession(sid)
          const data = Buffer.from(await request.arrayBuffer())
          const uploaded = await ctrl.writeBinaryFile(dirPath, fileName, data)
          return jsonResponse({ ok: true, ...uploaded })
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          return jsonResponse({ ok: false, error: msg }, 200)
        }
      }

      if (headerAction === 'uploadChunk') {
        const sid = decodeURIComponent(request.headers.get('x-ssh-session') || 'default').trim() || 'default'
        const uploadId = request.headers.get('x-ssh-upload-id') || ''
        try {
          const ctrl = getOrCreateSession(sid)
          const chunk = Buffer.from(await request.arrayBuffer())
          const res = await ctrl.writeUploadChunk(uploadId, chunk)
          return jsonResponse({ ok: true, ...res })
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          return jsonResponse({ ok: false, error: msg }, 200)
        }
      }

      let body: Record<string, unknown>
      try {
        body = (await request.json()) as Record<string, unknown>
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400)
      }

      const action = typeof body.action === 'string' ? body.action : ''
      const sessionId = typeof body.sessionId === 'string' && body.sessionId.trim().length > 0
        ? body.sessionId.trim()
        : 'default'

      try {
        if (action === 'listActiveSessions') {
          const active = Array.from(sessions.values()).map(s => {
            const snap = s.getSnapshot()
            return {
              sessionId: snap.sessionId,
              status: snap.status,
              autoOpenSeq: snap.autoOpenSeq,
              host: snap.host,
            }
          })
          return jsonResponse({ ok: true, active })
        }

        const ctrl = getOrCreateSession(sessionId)

        if (action === 'getState') {
          return jsonResponse({
            ok: true,
            snapshot: ctrl.getSnapshot(),
            terminalBuffer: ctrl.getTerminalBuffer(),
          })
        }

        if (action === 'poll') {
          const sinceSeq = typeof body.sinceSeq === 'number' ? body.sinceSeq : 0
          const polled = ctrl.pollSince(sinceSeq)
          return jsonResponse({ ok: true, ...polled })
        }

        if (action === 'connect') {
          const host = typeof body.host === 'string' ? body.host : ''
          const username = typeof body.username === 'string' ? body.username : ''
          const port = typeof body.port === 'number' ? body.port : 22
          const password = typeof body.password === 'string' && body.password.length > 0 ? body.password : undefined
          const privateKeyPath = typeof body.privateKeyPath === 'string' && body.privateKeyPath.trim().length > 0
            ? body.privateKeyPath.trim()
            : undefined
          const cols = typeof body.cols === 'number' ? body.cols : undefined
          const rows = typeof body.rows === 'number' ? body.rows : undefined

          if (!host.trim() || !username.trim()) {
            return jsonResponse({ ok: false, error: 'Host and username are required' }, 400)
          }

          try {
            const snapshot = await ctrl.connect({
              host,
              port,
              username,
              password,
              privateKeyPath,
              cols,
              rows,
            })
            return jsonResponse({ ok: true, snapshot })
          } catch (connectErr) {
            const errMsg = connectErr instanceof Error ? connectErr.message : String(connectErr)
            return jsonResponse({ ok: false, error: errMsg, snapshot: ctrl.getSnapshot() }, 200)
          }
        }

        if (action === 'disconnect') {
          return jsonResponse({ ok: true, snapshot: ctrl.disconnect() })
        }

        if (action === 'input') {
          if (typeof body.data === 'string') {
            ctrl.writeUserInput(body.data)
          }
          return jsonResponse({ ok: true })
        }

        if (action === 'resize') {
          if (typeof body.cols === 'number' && typeof body.rows === 'number') {
            ctrl.resize(body.cols, body.rows)
          }
          return jsonResponse({ ok: true })
        }

        if (action === 'listDir') {
          const targetPath = typeof body.path === 'string' ? body.path : undefined
          const result = await ctrl.listDir(targetPath)
          return jsonResponse({ ok: true, ...result })
        }

        if (action === 'readFile') {
          const targetPath = typeof body.path === 'string' ? body.path : ''
          if (!targetPath.trim()) {
            return jsonResponse({ ok: false, error: 'File path is required' }, 400)
          }
          const revealInUi = body.revealInUi !== false
          const preview = await ctrl.readFile(targetPath, { updatedByAi: false, revealInUi })
          return jsonResponse({ ok: true, preview })
        }

        if (action === 'downloadFile') {
          const targetPath = typeof body.path === 'string' ? body.path : ''
          if (!targetPath.trim()) {
            return jsonResponse({ ok: false, error: 'File path is required' }, 400)
          }
          try {
            const file = await ctrl.openBinaryDownloadStream(targetPath)
            return new Response(file.stream, {
              status: 200,
              headers: {
                'content-type': 'application/octet-stream',
                'content-length': String(file.size),
                'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
                'x-ssh-file-size': String(file.size),
              },
            })
          } catch (dlErr) {
            const msg = dlErr instanceof Error ? dlErr.message : String(dlErr)
            return jsonResponse({ ok: false, error: msg }, 200)
          }
        }

        if (action === 'uploadStart') {
          const dirPath = typeof body.dir === 'string' ? body.dir : '/'
          const fileName = typeof body.name === 'string' ? body.name : ''
          const started = ctrl.startBinaryUpload(dirPath, fileName)
          return jsonResponse({ ok: true, ...started })
        }

        if (action === 'uploadFinish') {
          const uploadId = typeof body.uploadId === 'string' ? body.uploadId : ''
          const finished = await ctrl.finishBinaryUpload(uploadId)
          return jsonResponse({ ok: true, ...finished })
        }

        if (action === 'uploadAbort') {
          const uploadId = typeof body.uploadId === 'string' ? body.uploadId : ''
          ctrl.abortBinaryUpload(uploadId)
          return jsonResponse({ ok: true })
        }

        if (action === 'movePath') {
          const from = typeof body.from === 'string' ? body.from : ''
          const to = typeof body.to === 'string' ? body.to : ''
          if (!from.trim() || !to.trim()) {
            return jsonResponse({ ok: false, error: '源路径和目标路径不能为空' }, 400)
          }
          const moved = await ctrl.movePath(from, to)
          return jsonResponse({ ok: true, ...moved })
        }

        if (action === 'deletePath') {
          const targetPath = typeof body.path === 'string' ? body.path : ''
          if (!targetPath.trim()) {
            return jsonResponse({ ok: false, error: '目标路径不能为空' }, 400)
          }
          const deleted = await ctrl.deletePath(targetPath)
          return jsonResponse({ ok: true, ...deleted })
        }

        if (action === 'statKind') {
          const targetPath = typeof body.path === 'string' ? body.path : ''
          if (!targetPath.trim()) {
            return jsonResponse({ ok: false, error: 'Path is required' }, 400)
          }
          const kind = await ctrl.statKind(targetPath)
          return jsonResponse({ ok: true, kind })
        }

        if (action === 'resolveTarget') {
          const targetPath = typeof body.path === 'string' ? body.path : ''
          const resolved = await ctrl.resolveTarget(targetPath)
          return jsonResponse({ ok: true, ...resolved })
        }

        if (action === 'refreshTelemetry') {
          const snapshot = await ctrl.refreshTelemetry()
          return jsonResponse({ ok: true, snapshot })
        }

        if (action === 'clearCommands') {
          const snapshot = ctrl.clearCommandHistory()
          return jsonResponse({ ok: true, snapshot })
        }

        if (action === 'clearPreview') {
          const snapshot = ctrl.clearPreview()
          return jsonResponse({ ok: true, snapshot })
        }

        if (action === 'scanDiskUsage') {
          const targetPath = typeof body.path === 'string' ? body.path : undefined
          const report = await ctrl.scanDiskUsage(targetPath)
          return jsonResponse({ ok: true, report })
        }

        return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return jsonResponse({ ok: false, error: msg }, 500)
      }
    },
  }), 'ssh-cockpit: fetch route')

  // 2. WebSocket upgrade route for low-latency terminal streaming & state push
  const webServer = ctx.get('webServer')
  if (webServer) {
    const wss = new WebSocketServer({ noServer: true })
    ctx.effect(() => () => {
      for (const client of wss.clients) {
        try { client.close() } catch { /* ignore */ }
      }
      wss.close()
    }, 'ssh-cockpit: wss')

    ctx.effect(() => webServer.registerUpgrade({
      path: WS_ROUTE,
      handler: (req, socket, head) => {
        const admission = ctx.connection.admit(req)
        if ('rejection' in admission) {
          socket.write(`HTTP/1.1 ${admission.rejection} Forbidden\r\nConnection: close\r\n\r\n`)
          socket.destroy()
          return
        }

        const reqUrl = new URL(req.url ?? WS_ROUTE, 'http://localhost')
        const sessionId = reqUrl.searchParams.get('sessionId')?.trim() || 'default'

        wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
          const send = (msg: SshWsServerMessage | { type: 'auto-open'; sessionId: string; autoOpenSeq: number; status: string }): void => {
            if (ws.readyState !== 1) return
            try {
              ws.send(JSON.stringify(msg))
            } catch {
              // ignore send failures on closing socket
            }
          }

          if (sessionId === '__watch__') {
            // Notify client whenever ANY session bumps autoOpenSeq
            for (const s of sessions.values()) {
              const snap = s.getSnapshot()
              if (snap.autoOpenSeq > 0) {
                send({ type: 'auto-open', sessionId: snap.sessionId, autoOpenSeq: snap.autoOpenSeq, status: snap.status })
              }
            }
            const onGlobal = (sid: string, autoOpenSeq: number, status: string): void => {
              send({ type: 'auto-open', sessionId: sid, autoOpenSeq, status })
            }
            globalWatchers.add(onGlobal)
            ws.on('message', (raw) => {
              try {
                const parsed = JSON.parse(String(raw)) as SshWsClientMessage
                if (parsed.type === 'ping') send({ type: 'pong' })
              } catch { /* ignore */ }
            })
            ws.once('close', () => {
              globalWatchers.delete(onGlobal)
            })
            return
          }

          const ctrl = getOrCreateSession(sessionId)
          send({
            type: 'snapshot',
            snapshot: ctrl.getSnapshot(),
            terminalBuffer: ctrl.getTerminalBuffer(),
          })

          const listener: SessionListener = {
            onTerminalData(seq, data) {
              send({ type: 'terminal-data', seq, data })
            },
            onState(snapshot) {
              send({ type: 'state', snapshot })
            },
          }
          const unsub = ctrl.subscribe(listener)

          ws.on('message', (raw) => {
            try {
              const msg = JSON.parse(String(raw)) as SshWsClientMessage
              if (msg.type === 'input' && typeof msg.data === 'string') {
                ctrl.writeUserInput(msg.data)
              } else if (msg.type === 'resize' && typeof msg.cols === 'number' && typeof msg.rows === 'number') {
                ctrl.resize(msg.cols, msg.rows)
              } else if (msg.type === 'ping') {
                send({ type: 'pong' })
              }
            } catch {
              // ignore malformed client frame
            }
          })

          ws.once('close', () => {
            unsub()
          })
        })
      },
    }), 'ssh-cockpit: ws upgrade')
  }

  // 3. System prompt guidance for the model
  ctx.systemPrompt.section({
    name: 'plugin:ssh-cockpit',
    order: 900,
    text: [
      'When the user asks to inspect, debug, or edit a remote server over SSH, prefer the `ssh_*` tools (`ssh_status`, `ssh_connect`, `ssh_exec`, `ssh_list_dir`, `ssh_read_file`, `ssh_write_file`) instead of running raw `ssh`/`scp` inside `pwsh` or `bash`.',
      'The `ssh_*` tools automatically open and stream live terminal output, remote directory trees, and file previews into the user\'s Right Sidebar Remote SSH Cockpit.',
      'Security rule: NEVER ask the user to paste an SSH password in chat, and NEVER accept or pass passwords in tool arguments. If authentication is needed, call `ssh_connect` (with host, port, username if known) or direct the user to enter their IP, username, and password directly in the Right Sidebar Remote SSH panel and click Connect.',
    ].join(' '),
  })

  // 4. Model-facing tools
  const textOutput = {
    schema: { type: 'string' } as const,
    render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: String(value) }],
  }

  const sshStatusTool: ToolDefinition = {
    name: 'ssh_status',
    description: 'Check the current session\'s Remote SSH Cockpit connection status, remote host, OS, and working directory. Also ensures the Right Sidebar SSH panel opens if active.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => true,
    async execute(_args, exec) {
      const sid = getSessionIdFromExec(exec)
      const ctrl = getOrCreateSession(sid)
      ctrl.touchAutoOpen()
      const snap = ctrl.getSnapshot()
      if (snap.status !== 'connected') {
        return JSON.stringify({
          status: snap.status,
          host: snap.host || null,
          port: snap.port,
          username: snap.username || null,
          error: snap.errorMessage ?? null,
          hint: 'Right Sidebar Remote SSH panel has been opened. Ask the user to fill Host/IP, Username, and Password and click Connect in the right panel.',
        }, null, 2)
      }
      return JSON.stringify({
        status: snap.status,
        host: snap.host,
        port: snap.port,
        username: snap.username,
        osInfo: snap.osInfo ?? null,
        rttMs: snap.rttMs ?? null,
        cwd: snap.cwd,
      }, null, 2)
    },
  }

  const sshConnectTool: ToolDefinition = {
    name: 'ssh_connect',
    description: 'Open the Right Sidebar Remote SSH Cockpit panel pre-filled with host, port, and username so the user can enter their password (or connect via default SSH key if passwordless). Never accepts a password.',
    parameters: {
      type: 'object',
      properties: {
        host: { type: 'string', description: 'Remote hostname or IP address' },
        username: { type: 'string', description: 'SSH username' },
        port: { type: 'integer', description: 'SSH port (default 22)' },
      },
      required: ['host', 'username'],
      additionalProperties: false,
    },
    output: textOutput,
    async execute(rawArgs, exec) {
      const args = rawArgs as { host: string; username: string; port?: number }
      const sid = getSessionIdFromExec(exec)
      const ctrl = getOrCreateSession(sid)
      const snap = ctrl.getSnapshot()
      const port = args.port && args.port > 0 ? args.port : 22

      if (snap.status === 'connected' && snap.host === args.host.trim() && snap.username === args.username.trim() && snap.port === port) {
        ctrl.touchAutoOpen()
        return `Already connected to ${snap.username}@${snap.host}:${snap.port} (cwd: ${snap.cwd}).`
      }

      // Pre-fill form in UI and open right panel; only try passwordless if user didn't want password prompt
      ctrl.requestCredentialsFromAi(args.host.trim(), port, args.username.trim())
      return `Opened the Remote SSH Cockpit in the Right Sidebar pre-filled with ${args.username.trim()}@${args.host.trim()}:${port}. Please ask the user to enter their password and click Connect in the right panel, then tell you once connected.`
    },
  }

  const sshExecTool: ToolDefinition = {
    name: 'ssh_exec',
    description: 'Execute a shell command on the connected remote SSH host inside the live visible terminal. Updates the synced remote working directory (`cwd`) and streams output live to the Right Sidebar terminal.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to execute on the remote server' },
        description: { type: 'string', description: 'Short 5-10 word summary of what this command does' },
        timeoutMs: { type: 'integer', description: 'Optional timeout in milliseconds (default 25000, max 120000)' },
      },
      required: ['command', 'description'],
      additionalProperties: false,
    },
    output: textOutput,
    async execute(rawArgs, exec) {
      const args = rawArgs as { command: string; description: string; timeoutMs?: number }
      const sid = getSessionIdFromExec(exec)
      const ctrl = getOrCreateSession(sid)
      const snap = ctrl.getSnapshot()
      if (snap.status !== 'connected') {
        ctrl.touchAutoOpen()
        throw new Error('SSH is not connected yet. The Remote SSH panel is open on the right — please ask the user to connect first.')
      }
      const res = await ctrl.execCommand(args.command, args.description, args.timeoutMs ?? 25000, exec.signal)
      const body = res.output.trimEnd()
      return `[cwd: ${res.cwd}]\n[exit code: ${res.exitCode}]\n${body}`
    },
  }

  const sshListDirTool: ToolDefinition = {
    name: 'ssh_list_dir',
    description: 'List files and subdirectories in a remote directory via SFTP without cluttering the terminal.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Remote directory path (absolute or relative to current cwd; omit for current cwd)' },
      },
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => true,
    async execute(rawArgs, exec) {
      const args = (rawArgs ?? {}) as { path?: string }
      const sid = getSessionIdFromExec(exec)
      const ctrl = getOrCreateSession(sid)
      if (ctrl.getSnapshot().status !== 'connected') {
        ctrl.touchAutoOpen()
        throw new Error('SSH is not connected yet. Ask the user to connect in the Right Sidebar Remote SSH panel.')
      }
      ctrl.touchAutoOpen()
      const res = await ctrl.listDir(args.path)
      const lines = res.entries.slice(0, 200).map(e => `${e.mode}  ${String(e.size).padStart(9)}  ${e.name}${e.kind === 'directory' ? '/' : ''}`)
      const suffix = res.entries.length > 200 ? `\n... (${res.entries.length - 200} more entries omitted)` : ''
      return `Directory: ${res.path} (${res.entries.length} entries)\n${lines.join('\n')}${suffix}`
    },
  }

  const sshReadFileTool: ToolDefinition = {
    name: 'ssh_read_file',
    description: 'Read a remote UTF-8 text file via SFTP and automatically open it in the Right Sidebar File Preview pane so the user can see it.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Remote file path (absolute or relative to current cwd)' },
        offset: { type: 'integer', description: '1-based start line (default 1)' },
        limit: { type: 'integer', description: 'Max number of lines to return (default 400)' },
      },
      required: ['path'],
      additionalProperties: false,
    },
    output: textOutput,
    isConcurrencySafe: () => true,
    async execute(rawArgs, exec) {
      const args = rawArgs as { path: string; offset?: number; limit?: number }
      const sid = getSessionIdFromExec(exec)
      const ctrl = getOrCreateSession(sid)
      if (ctrl.getSnapshot().status !== 'connected') {
        ctrl.touchAutoOpen()
        throw new Error('SSH is not connected yet. Ask the user to connect in the Right Sidebar Remote SSH panel.')
      }
      const preview = await ctrl.readFile(args.path, { updatedByAi: false, revealInUi: true })
      if (preview.binary) {
        return `File ${preview.path} is binary (${preview.size} bytes).`
      }
      const allLines = preview.content.split(/\r?\n/)
      const start = Math.max(1, args.offset ?? 1)
      const maxLines = Math.max(1, Math.min(2000, args.limit ?? 400))
      const slice = allLines.slice(start - 1, start - 1 + maxLines)
      const numbered = slice.map((line, idx) => `${start + idx}: ${line}`).join('\n')
      return `File: ${preview.path} (${allLines.length} lines, ${preview.size} bytes${preview.truncated ? ', preview truncated at 256 KiB' : ''})\n${numbered}`
    },
  }

  const sshWriteFileTool: ToolDefinition = {
    name: 'ssh_write_file',
    description: 'Write or overwrite a remote UTF-8 text file via SFTP and highlight the update in the Right Sidebar File Preview pane.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Remote file path (absolute or relative to current cwd)' },
        content: { type: 'string', description: 'Full UTF-8 file content to write' },
      },
      required: ['path', 'content'],
      additionalProperties: false,
    },
    output: textOutput,
    async execute(rawArgs, exec) {
      const args = rawArgs as { path: string; content: string }
      const sid = getSessionIdFromExec(exec)
      const ctrl = getOrCreateSession(sid)
      if (ctrl.getSnapshot().status !== 'connected') {
        ctrl.touchAutoOpen()
        throw new Error('SSH is not connected yet. Ask the user to connect in the Right Sidebar Remote SSH panel.')
      }
      const preview = await ctrl.writeFile(args.path, args.content)
      return `Wrote ${preview.size} bytes to ${preview.path}. Updated preview is displayed in the Right Sidebar.`
    },
  }

  ctx.tools.register(sshStatusTool)
  ctx.tools.register(sshConnectTool)
  ctx.tools.register(sshExecTool)
  ctx.tools.register(sshListDirTool)
  ctx.tools.register(sshReadFileTool)
  ctx.tools.register(sshWriteFileTool)
}
