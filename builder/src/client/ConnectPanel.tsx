import React, { useEffect, useState } from 'react'
import type { SshConnectionStatus } from '../shared/types.ts'

export interface RecentSshTarget {
  host: string
  port: number
  username: string
}

const RECENT_STORAGE_KEY = 'dsh.ssh-cockpit.recent.v1'

function loadRecentTargets(): RecentSshTarget[] {
  try {
    const raw = globalThis.localStorage?.getItem(RECENT_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is RecentSshTarget =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.host === 'string' &&
        typeof item.port === 'number' &&
        typeof item.username === 'string',
    ).slice(0, 6)
  } catch {
    return []
  }
}

function saveRecentTarget(target: RecentSshTarget): RecentSshTarget[] {
  const prev = loadRecentTargets()
  const filtered = prev.filter(
    t => !(t.host === target.host && t.port === target.port && t.username === target.username),
  )
  const next = [target, ...filtered].slice(0, 6)
  try {
    globalThis.localStorage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota error
  }
  return next
}

interface ConnectPanelProps {
  status: SshConnectionStatus
  initialHost: string
  initialPort: number
  initialUsername: string
  errorMessage?: string
  onConnect: (params: {
    host: string
    port: number
    username: string
    password?: string
    privateKeyPath?: string
  }) => Promise<void>
}

export function ConnectPanel(props: ConnectPanelProps): React.ReactElement {
  const { status, initialHost, initialPort, initialUsername, errorMessage, onConnect } = props
  const [host, setHost] = useState(initialHost || '')
  const [port, setPort] = useState(String(initialPort || 22))
  const [username, setUsername] = useState(initialUsername || 'root')
  const [password, setPassword] = useState('')
  const [privateKeyPath, setPrivateKeyPath] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [localError, setLocalError] = useState<string | undefined>()
  const [recent, setRecent] = useState<RecentSshTarget[]>(() => loadRecentTargets())

  useEffect(() => {
    if (initialHost) setHost(initialHost)
  }, [initialHost])
  useEffect(() => {
    if (initialPort) setPort(String(initialPort))
  }, [initialPort])
  useEffect(() => {
    if (initialUsername) setUsername(initialUsername)
  }, [initialUsername])

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!host.trim() || !username.trim()) {
      setLocalError('请填写服务器 IP/主机名 和用户名')
      return
    }
    const parsedPort = Number.parseInt(port, 10)
    const safePort = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 22

    setLocalError(undefined)
    setSubmitting(true)
    try {
      setRecent(saveRecentTarget({ host: host.trim(), port: safePort, username: username.trim() }))
      await onConnect({
        host: host.trim(),
        port: safePort,
        username: username.trim(),
        ...(password ? { password } : {}),
        ...(privateKeyPath.trim() ? { privateKeyPath: privateKeyPath.trim() } : {}),
      })
      setPassword('')
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const busy = submitting || status === 'connecting'
  const activeError = localError || errorMessage

  return (
    <div className="sshc-connect-wrap">
      {status === 'needs_auth' ? (
        <div className="sshc-notice-banner">
          ⚡ AI 请求连接远程主机，请在此输入密码并点击连接（密码仅直连服务器，不会进入对话记录）。
        </div>
      ) : null}

      <form className="sshc-connect-card" onSubmit={(e) => void handleSubmit(e)}>
        <div className="sshc-connect-title">
          <span>连接远程 SSH 服务器</span>
          <span className="sshc-pill">PTY + SFTP</span>
        </div>

        <div className="sshc-form-grid">
          <div className="sshc-field">
            <label htmlFor="sshc-host">主机 / IP</label>
            <input
              id="sshc-host"
              className="sshc-input"
              placeholder="例如 192.168.1.100"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              disabled={busy}
            />
          </div>
          <div className="sshc-field">
            <label htmlFor="sshc-port">端口</label>
            <input
              id="sshc-port"
              className="sshc-input"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              disabled={busy}
            />
          </div>
        </div>

        <div className="sshc-field">
          <label htmlFor="sshc-user">用户名</label>
          <input
            id="sshc-user"
            className="sshc-input"
            placeholder="例如 root / ubuntu"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={busy}
          />
        </div>

        <div className="sshc-field">
          <label htmlFor="sshc-pass">密码（留空则尝试本机默认 SSH 私钥）</label>
          <div className="sshc-input-wrap">
            <input
              id="sshc-pass"
              type={showPassword ? 'text' : 'password'}
              className="sshc-input"
              style={{ paddingRight: 48 }}
              placeholder="输入 SSH 登录密码"
              autoFocus={status === 'needs_auth'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className="sshc-eye-btn"
              onClick={() => setShowPassword(v => !v)}
              tabIndex={-1}
            >
              {showPassword ? '隐藏' : '显示'}
            </button>
          </div>
        </div>

        <div>
          <button
            type="button"
            className="sshc-btn"
            style={{ fontSize: 12, height: 26 }}
            onClick={() => setShowAdvanced(v => !v)}
          >
            {showAdvanced ? '▾ 收起私钥路径' : '▸ 指定私钥路径（可选）'}
          </button>
          {showAdvanced ? (
            <div className="sshc-field" style={{ marginTop: 10 }}>
              <label htmlFor="sshc-key">私钥文件路径</label>
              <input
                id="sshc-key"
                className="sshc-input"
                placeholder="例如 ~/.ssh/id_ed25519"
                value={privateKeyPath}
                onChange={(e) => setPrivateKeyPath(e.target.value)}
                disabled={busy}
              />
            </div>
          ) : null}
        </div>

        {activeError ? (
          <div className="sshc-error-banner" role="alert">
            {activeError}
          </div>
        ) : null}

        <button
          type="submit"
          className="sshc-btn sshc-btn-primary"
          style={{ height: 38, fontSize: 14, fontWeight: 600 }}
          disabled={busy}
        >
          {busy ? '正在建立 SSH 通道...' : '连接 SSH 并打开控制台'}
        </button>

        {recent.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 2 }}>
            <span style={{ fontSize: 12.5, color: 'var(--dsw-alias-label-tertiary, #64748b)' }}>最近连接（仅保存主机和用户名）</span>
            <div className="sshc-recent-row">
              {recent.map((item) => (
                <button
                  key={`${item.username}@${item.host}:${item.port}`}
                  type="button"
                  className="sshc-recent-chip"
                  onClick={() => {
                    setHost(item.host)
                    setPort(String(item.port))
                    setUsername(item.username)
                  }}
                >
                  {item.username}@{item.host}{item.port !== 22 ? `:${item.port}` : ''}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </form>
    </div>
  )
}
