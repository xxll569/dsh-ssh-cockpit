import React, { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import type { SshAiCommandRecord } from '../shared/types.ts'
import { COCKPIT_THEMES, type CockpitThemeId } from './themes.ts'

export interface TerminalHandle {
  resetAndWrite(text: string): void
  write(chunk: string): void
  clear(): void
  scrollToBottom(): void
  focus(): void
}

interface TerminalPaneProps {
  heightPct: number
  expandedFull?: boolean
  themeId: CockpitThemeId
  aiRunningCommand?: SshAiCommandRecord
  connected: boolean
  onMountHandle: (handle: TerminalHandle | null) => void
  onUserInput: (data: string) => void
  onResize: (cols: number, rows: number) => void
}

export function TerminalPane(props: TerminalPaneProps): React.ReactElement {
  const { heightPct, expandedFull, themeId, aiRunningCommand, connected, onMountHandle, onUserInput, onResize } = props
  const hostRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const [elapsedMs, setElapsedMs] = useState(0)

  const onUserInputRef = useRef(onUserInput)
  onUserInputRef.current = onUserInput
  const onResizeRef = useRef(onResize)
  onResizeRef.current = onResize

  useEffect(() => {
    if (!aiRunningCommand) {
      setElapsedMs(0)
      return
    }
    const update = () => setElapsedMs(Math.max(0, Date.now() - aiRunningCommand.startedAt))
    update()
    const timer = setInterval(update, 100)
    return () => clearInterval(timer)
  }, [aiRunningCommand?.id, aiRunningCommand?.startedAt])

  useEffect(() => {
    const el = hostRef.current
    if (!el) return

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      cursorWidth: 2,
      cursorInactiveStyle: 'bar',
      fontSize: 15,
      lineHeight: 1.32,
      fontFamily: '"JetBrains Mono", "JetBrainsMono Nerd Font", "Cascadia Mono", Consolas, Menlo, Monaco, "Courier New", monospace',
      scrollback: 5000,
      convertEol: false,
      theme: COCKPIT_THEMES[themeId].xterm,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)
    const refitAndSync = () => {
      try {
        fit.fit()
        if (term.cols > 0 && term.rows > 0) {
          onResizeRef.current(term.cols, term.rows)
        }
      } catch {
        // ignore resize error when hidden
      }
    }
    refitAndSync()
    let cancelledFonts = false
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (cancelledFonts) return
        refitAndSync()
        try { term.refresh(0, Math.max(0, term.rows - 1)) } catch { /* ignore */ }
      })
    }

    termRef.current = term
    fitRef.current = fit

    const dataSub = term.onData((data) => {
      onUserInputRef.current(data)
    })

    const resizeObserver = new ResizeObserver(() => {
      try {
        fit.fit()
        if (term.cols > 0 && term.rows > 0) {
          onResizeRef.current(term.cols, term.rows)
        }
      } catch {
        // ignore resize error when hidden
      }
    })
    resizeObserver.observe(el)

    onMountHandle({
      resetAndWrite(text: string) {
        term.reset()
        if (text) term.write(text)
      },
      write(chunk: string) {
        if (chunk) term.write(chunk)
      },
      clear() {
        term.clear()
      },
      scrollToBottom() {
        term.scrollToBottom()
      },
      focus() {
        term.focus()
      },
    })

    return () => {
      cancelledFonts = true
      onMountHandle(null)
      resizeObserver.disconnect()
      dataSub.dispose()
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [onMountHandle])

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = COCKPIT_THEMES[themeId].xterm
    }
  }, [themeId])

  return (
    <div
      className="sshc-top-pane"
      style={expandedFull ? { flex: 1, minHeight: 0 } : { height: `${heightPct}%` }}
    >
      <div className="sshc-term-bar" data-ai-running={aiRunningCommand ? 'true' : 'false'}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
          <span style={{ fontWeight: 600, color: 'var(--sshc-term-bar-title, #cbd5e1)' }}>LIVE TERMINAL</span>
          {aiRunningCommand ? (
            <span className="sshc-ai-hud" title={aiRunningCommand.command}>
              <span>⚡</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{aiRunningCommand.command}</span>
              <span style={{ opacity: 0.8 }}>{(elapsedMs / 1000).toFixed(1)}s</span>
            </span>
          ) : (
            <span style={{ color: 'var(--sshc-term-bar-fg, #6e7681)', fontSize: 11 }}>
              {connected ? '可随时点击终端接管输入' : '未连接'}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 20, fontSize: 10, padding: '0 6px' }}
            onClick={() => termRef.current?.clear()}
            title="清屏"
          >
            清屏
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 20, fontSize: 10, padding: '0 6px' }}
            onClick={() => termRef.current?.scrollToBottom()}
            title="回到底部"
          >
            到底部
          </button>
        </div>
      </div>
      <div className="sshc-xterm-host" ref={hostRef} onClick={() => termRef.current?.focus()} />
    </div>
  )
}
