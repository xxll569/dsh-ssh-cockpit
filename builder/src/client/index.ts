import React from 'react'
import { CockpitBody } from './CockpitBody.tsx'
import { mountCockpitStyles } from './styles.ts'
import { sshApi, type ConnectionLike } from './transport.ts'

const PLUGIN_ID = '@local/dsh-ssh-cockpit'
const TAB_KIND = 'ssh-cockpit'

interface TabTitleProps {
  useTabInfo?: () => { tab?: { title?: string } }
}

const h = React.createElement

function CockpitTitle(_props: TabTitleProps): React.ReactElement {
  return h(
    'span',
    { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
    h('span', {
      style: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        background: '#38bdf8',
        display: 'inline-block',
      },
    }),
    h('span', null, '远程 SSH'),
  )
}

function GuideSshIcon(): React.ReactElement {
  return h(
    'svg',
    { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
    h('rect', { x: 2.5, y: 4, width: 19, height: 16, rx: 3, stroke: 'currentColor', strokeWidth: 1.6 }),
    h('path', { d: 'M6.5 9.5L9.5 12L6.5 14.5', stroke: '#38bdf8', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('path', { d: 'M11.5 14.5H16.5', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' }),
  )
}

interface SidebarRightLike {
  openTabIn(sessionId: string, kind: string, options?: unknown): void
  tabsIn(sessionId: string): Array<{ id: string; kind: string }>
  mounted?: {
    getSnapshot(): string | undefined
    subscribe(listener: () => void): () => void
  }
}

interface UiSessionLike {
  adapter: {
    current: {
      getSnapshot(): { key?: string }
      subscribe(listener: () => void): () => void
    }
  }
}

interface ClientCtxLike {
  effect(fn: () => (() => void) | void, label?: string): () => void
  slots: {
    inject(name: string, factory: () => () => void): () => void
    register(opts: Record<string, unknown>, component: React.ComponentType<any>): () => void
  }
  sidebarRightTabs: {
    register(def: Record<string, unknown>): () => void
  }
  sidebarRight: SidebarRightLike
  connection?: ConnectionLike
  uiSession?: UiSessionLike
}

export const inject = ['slots', 'sidebarRightTabs', 'sidebarRight', 'connection', 'uiSession']

export function apply(ctx: ClientCtxLike): void {
  ctx.effect(() => mountCockpitStyles(), 'ssh-cockpit: styles')

  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: PLUGIN_ID,
    kind: TAB_KIND,
    priority: 'extension',
    keepMounted: true,
    title: () => '远程 SSH',
    guide: [{
      id: 'remote-ssh',
      order: 25,
      title: () => 'SSH 远程控制台',
      description: () => '输入 IP/用户名/密码连接远程主机，上下分屏联动终端与文件树',
      icon: GuideSshIcon,
    }],
  }), 'ssh-cockpit: tab definition')

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    {
      name: 'sidebar.right.pane.tab',
      key: PLUGIN_ID,
      inject: (sessionId: string) => ({
        sessionId,
        connection: ctx.connection,
      }),
    },
    CockpitBody,
  )), 'ssh-cockpit: tab body')

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
    {
      name: 'sidebar.right.pane.tab.title',
      key: PLUGIN_ID,
    },
    CockpitTitle,
  )), 'ssh-cockpit: tab title')

  // Auto-open right sidebar SSH panel whenever Host triggers an autoOpenSeq bump for a session
  ctx.effect(() => {
    let disposed = false
    const latestSeq = new Map<string, number>()
    const openedSeq = new Map<string, number>()
    let ws: ReturnType<ConnectionLike['openWebSocket']> | undefined
    let pollTimer: ReturnType<typeof setInterval> | undefined
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined

    const flushAutoOpen = () => {
      if (disposed) return
      const mountedSid = ctx.sidebarRight.mounted?.getSnapshot()
      const currentSid = mountedSid ?? ctx.uiSession?.adapter.current.getSnapshot().key
      if (!currentSid) return

      const seq = latestSeq.get(currentSid) ?? 0
      const doneSeq = openedSeq.get(currentSid) ?? 0
      if (seq <= doneSeq) return

      try {
        ctx.sidebarRight.openTabIn(currentSid, TAB_KIND)
        const hasTab = ctx.sidebarRight.tabsIn(currentSid).some(t => t.kind === TAB_KIND)
        if (hasTab) {
          openedSeq.set(currentSid, seq)
        } else {
          setTimeout(() => flushAutoOpen(), 150)
        }
      } catch {
        setTimeout(() => flushAutoOpen(), 150)
      }
    }

    const recordAutoOpen = (sessionId: string, autoOpenSeq: number) => {
      if (disposed || autoOpenSeq <= 0) return
      const prev = latestSeq.get(sessionId) ?? 0
      if (autoOpenSeq <= prev) return
      latestSeq.set(sessionId, autoOpenSeq)
      flushAutoOpen()
    }

    const unsubMounted = ctx.sidebarRight.mounted?.subscribe(() => flushAutoOpen())
    const unsubSession = ctx.uiSession?.adapter.current.subscribe(() => flushAutoOpen())

    const startPoll = () => {
      if (disposed || pollTimer) return
      pollTimer = setInterval(async () => {
        if (disposed) return
        try {
          const res = await sshApi<{ active: Array<{ sessionId: string; autoOpenSeq: number }> }>('listActiveSessions')
          for (const item of res.active) {
            recordAutoOpen(item.sessionId, item.autoOpenSeq)
          }
        } catch {
          // ignore transient poll error
        }
      }, 1500)
    }

    const connectWatcher = () => {
      if (disposed || !ctx.connection) {
        startPoll()
        return
      }
      try {
        const sock = ctx.connection.openWebSocket('/ssh-cockpit/ws?sessionId=__watch__')
        ws = sock
        sock.addEventListener('open', () => {
          if (pollTimer) {
            clearInterval(pollTimer)
            pollTimer = undefined
          }
        })
        sock.addEventListener('message', (ev) => {
          if (disposed || typeof ev.data !== 'string') return
          try {
            const msg = JSON.parse(ev.data) as { type?: string; sessionId?: string; autoOpenSeq?: number }
            if (msg.type === 'auto-open' && typeof msg.sessionId === 'string' && typeof msg.autoOpenSeq === 'number') {
              recordAutoOpen(msg.sessionId, msg.autoOpenSeq)
            }
          } catch {
            // ignore
          }
        })
        const onDrop = () => {
          if (ws === sock) ws = undefined
          if (disposed) return
          startPoll()
          if (!reconnectTimer) {
            reconnectTimer = setTimeout(() => {
              reconnectTimer = undefined
              connectWatcher()
            }, 3000)
          }
        }
        sock.addEventListener('close', onDrop)
        sock.addEventListener('error', onDrop)
      } catch {
        startPoll()
      }
    }

    connectWatcher()

    return () => {
      disposed = true
      unsubMounted?.()
      unsubSession?.()
      if (pollTimer) clearInterval(pollTimer)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      if (ws) {
        try { ws.close() } catch { /* ignore */ }
      }
    }
  }, 'ssh-cockpit: auto-open watcher')
}
