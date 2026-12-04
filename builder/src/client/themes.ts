import type { ITheme } from '@xterm/xterm'

export type CockpitThemeId = 'auto' | 'cyber' | 'tokyo' | 'paper'

export interface CockpitThemeDef {
  readonly id: CockpitThemeId
  readonly label: string
  readonly xterm: ITheme
}

export const COCKPIT_THEMES: Record<CockpitThemeId, CockpitThemeDef> = {
  auto: {
    id: 'auto',
    label: '跟随宿主',
    xterm: {
      background: '#0b0e14',
      foreground: '#e6edf3',
      cursor: '#38bdf8',
      selectionBackground: 'rgba(56, 189, 248, 0.28)',
      black: '#1e222a',
      red: '#f87171',
      green: '#4ade80',
      yellow: '#fbbf24',
      blue: '#60a5fa',
      magenta: '#c084fc',
      cyan: '#22d3ee',
      white: '#e6edf3',
      brightBlack: '#6e7681',
      brightRed: '#fca5a5',
      brightGreen: '#86efac',
      brightYellow: '#fde047',
      brightBlue: '#93c5fd',
      brightMagenta: '#d8b4fe',
      brightCyan: '#67e8f9',
      brightWhite: '#ffffff',
    },
  },
  cyber: {
    id: 'cyber',
    label: '霓虹赛博',
    xterm: {
      background: '#070b14',
      foreground: '#e2f1ff',
      cursor: '#22d3ee',
      selectionBackground: 'rgba(34, 211, 238, 0.28)',
      black: '#111827',
      red: '#fb7185',
      green: '#34d399',
      yellow: '#fbbf24',
      blue: '#38bdf8',
      magenta: '#c084fc',
      cyan: '#22d3ee',
      white: '#e2f1ff',
      brightBlack: '#64748b',
      brightRed: '#fda4af',
      brightGreen: '#6ee7b7',
      brightYellow: '#fde047',
      brightBlue: '#7dd3fc',
      brightMagenta: '#d8b4fe',
      brightCyan: '#67e8f9',
      brightWhite: '#ffffff',
    },
  },
  tokyo: {
    id: 'tokyo',
    label: 'Tokyo Night',
    xterm: {
      background: '#1a1b26',
      foreground: '#c0caf5',
      cursor: '#7aa2f7',
      selectionBackground: 'rgba(122, 162, 247, 0.28)',
      black: '#15161e',
      red: '#f7768e',
      green: '#9ece6a',
      yellow: '#e0af68',
      blue: '#7aa2f7',
      magenta: '#bb9af7',
      cyan: '#7dcfff',
      white: '#a9b1d6',
      brightBlack: '#565f89',
      brightRed: '#ff9e64',
      brightGreen: '#9ece6a',
      brightYellow: '#e0af68',
      brightBlue: '#7aa2f7',
      brightMagenta: '#bb9af7',
      brightCyan: '#7dcfff',
      brightWhite: '#c0caf5',
    },
  },
  paper: {
    id: 'paper',
    label: '极简浅色',
    xterm: {
      background: '#f8fafc',
      foreground: '#0f172a',
      cursor: '#0284c7',
      selectionBackground: 'rgba(2, 132, 199, 0.2)',
      black: '#1e293b',
      red: '#dc2626',
      green: '#16a34a',
      yellow: '#ca8a04',
      blue: '#2563eb',
      magenta: '#9333ea',
      cyan: '#0891b2',
      white: '#475569',
      brightBlack: '#64748b',
      brightRed: '#ef4444',
      brightGreen: '#22c55e',
      brightYellow: '#eab308',
      brightBlue: '#3b82f6',
      brightMagenta: '#a855f7',
      brightCyan: '#06b6d4',
      brightWhite: '#0f172a',
    },
  },
}

export const COCKPIT_THEME_ORDER: readonly CockpitThemeId[] = ['auto', 'cyber', 'tokyo', 'paper']

const THEME_STORAGE_KEY = 'dsh.ssh-cockpit.theme.v1'

export function loadSavedTheme(): CockpitThemeId {
  try {
    const val = globalThis.localStorage?.getItem(THEME_STORAGE_KEY)
    if (val === 'auto' || val === 'cyber' || val === 'tokyo' || val === 'paper') {
      return val
    }
  } catch {
    // ignore storage errors
  }
  return 'auto'
}

export function saveTheme(themeId: CockpitThemeId): void {
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, themeId)
  } catch {
    // ignore storage errors
  }
}
