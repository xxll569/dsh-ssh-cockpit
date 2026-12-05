import React, { useCallback, useEffect, useRef, useState } from 'react'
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

  // Auto-follow (stick to bottom). Only genuine user scroll gestures turn it off;
  // resizing, refitting, writing a fresh buffer, or pressing 到底部 turn it back on.
  const autoFollowRef = useRef(true)
  const [autoFollow, setAutoFollowState] = useState(true)
  const programmaticScrollRef = useRef(false)
  const programmaticTimerRef = useRef<number | null>(null)

  const setAutoFollow = useCallback((next: boolean) => {
    if (autoFollowRef.current === next) return
    autoFollowRef.current = next
    setAutoFollowState(next)
  }, [])

  const markProgrammaticScroll = useCallback(() => {
    programmaticScrollRef.current = true
    if (programmaticTimerRef.current !== null) window.clearTimeout(programmaticTimerRef.current)
    programmaticTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false
      programmaticTimerRef.current = null
    }, 120)
  }, [])

  const isAtBottom = useCallback((term: Terminal): boolean => {
    const buffer = term.buffer.active
    // baseY is the last scrollable line; viewportY at baseY means fully scrolled down.
    return buffer.viewportY >= buffer.baseY
  }, [])

  const scrollToBottomNow = useCallback((term?: Terminal | null) => {
    const target = term ?? termRef.current
    if (!target) return
    markProgrammaticScroll()
    target.scrollToBottom()
  }, [markProgrammaticScroll])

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
      scrollback: 10000,
      convertEol: false,
      scrollOnUserInput: true,
      smoothScrollDuration: 0,
      fastScrollSensitivity: 5,
      scrollSensitivity: 1.2,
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
        // Refitting changes viewport height and can silently push the view off the
        // bottom; restore following whenever the user has not scrolled away.
        if (autoFollowRef.current) scrollToBottomNow(term)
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
        if (autoFollowRef.current) scrollToBottomNow(term)
      })
    }

    termRef.current = term
    fitRef.current = fit

    const dataSub = term.onData((data) => {
      onUserInputRef.current(data)
    })

    // --- Detect deliberate user scrolling (wheel / keys / scrollbar drag) ---
    const recheckAfterUserGesture = () => {
      window.requestAnimationFrame(() => {
        if (programmaticScrollRef.current) return
        setAutoFollow(isAtBottom(term))
      })
    }

    const onWheel = (event: WheelEvent) => {
      // Only a wheel-up gesture away from the bottom stops following.
      if (event.deltaY < 0) {
        window.requestAnimationFrame(() => {
          if (programmaticScrollRef.current) return
          setAutoFollow(isAtBottom(term))
        })
      } else {
        recheckAfterUserGesture()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'PageUp' || (event.key === 'Home' && event.ctrlKey)) {
        setAutoFollow(false)
        return
      }
      if (event.key === 'PageDown' || event.key === 'End' || (event.key === 'Home' && !event.ctrlKey)) {
        window.requestAnimationFrame(() => {
          if (programmaticScrollRef.current) return
          setAutoFollow(isAtBottom(term))
        })
      }
    }
    const onNativeScroll = () => {
      // Scrollbar drags land here; programmatic scrolls are ignored via the flag.
      if (programmaticScrollRef.current) return
      window.requestAnimationFrame(() => {
        if (programmaticScrollRef.current) return
        setAutoFollow(isAtBottom(term))
      })
    }

    el.addEventListener('wheel', onWheel, { passive: true })
    el.addEventListener('keydown', onKeyDown, true)
    el.addEventListener('scroll', onNativeScroll, true)

    const resizeObserver = new ResizeObserver(() => {
      refitAndSync()
    })
    resizeObserver.observe(el)

    onMountHandle({
      resetAndWrite(text: string) {
        term.reset()
        setAutoFollow(true)
        if (text) term.write(text, () => scrollToBottomNow(term))
        scrollToBottomNow(term)
      },
      write(chunk: string) {
        if (!chunk) return
        // Scroll after the chunk has actually been parsed into the buffer.
        term.write(chunk, () => {
          if (autoFollowRef.current) scrollToBottomNow(term)
        })
      },
      clear() {
        term.clear()
        setAutoFollow(true)
      },
      scrollToBottom() {
        setAutoFollow(true)
        scrollToBottomNow(term)
      },
      focus() {
        term.focus()
      },
    })

    return () => {
      cancelledFonts = true
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current)
        programmaticTimerRef.current = null
      }
      onMountHandle(null)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('keydown', onKeyDown, true)
      el.removeEventListener('scroll', onNativeScroll, true)
      resizeObserver.disconnect()
      dataSub.dispose()
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [onMountHandle, setAutoFollow, isAtBottom, scrollToBottomNow])

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = COCKPIT_THEMES[themeId].xterm
    }
  }, [themeId])

  // Re-assert bottom alignment when the pane becomes visible or its height changes.
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (autoFollowRef.current) scrollToBottomNow()
    }, 60)
    return () => window.clearTimeout(id)
  }, [heightPct, expandedFull, scrollToBottomNow])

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
            data-active={autoFollow ? 'true' : 'false'}
            style={{ height: 20, fontSize: 10, padding: '0 6px', opacity: autoFollow ? 1 : 0.7 }}
            onClick={() => {
              if (autoFollow) {
                setAutoFollow(false)
              } else {
                setAutoFollow(true)
                scrollToBottomNow()
              }
            }}
            title={autoFollow ? '自动滚动已开启（点击暂停）' : '自动滚动已暂停（点击恢复并回到底部）'}
          >
            {autoFollow ? '⇩ 自动滚动' : '⇩ 已暂停'}
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 20, fontSize: 10, padding: '0 6px' }}
            onClick={() => {
              termRef.current?.clear()
              setAutoFollow(true)
            }}
            title="清屏"
          >
            清屏
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 20, fontSize: 10, padding: '0 6px' }}
            onClick={() => {
              setAutoFollow(true)
              scrollToBottomNow()
            }}
            title="回到底部并恢复自动跟随"
          >
            到底部
          </button>
        </div>
      </div>
      <div className="sshc-xterm-host" ref={hostRef} onClick={() => termRef.current?.focus()} />
    </div>
  )
}
