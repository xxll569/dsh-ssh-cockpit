import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SshFileEntry, SshFilePreview } from '../shared/types.ts'
import { downloadSshFile, sshApi, uploadSshFile, type TransferProgress } from './transport.ts'

interface ExplorerPaneProps {
  sessionId: string
  connected: boolean
  cwd: string
  treeRefreshSeq: number
  activePreview?: SshFilePreview
  jumpRequest?: { readonly path: string; readonly seq: number }
  onOpenPreview: (preview: SshFilePreview) => void
  onClosePreview: () => void
}

interface DiffLine {
  kind: 'same' | 'add' | 'del'
  lineNo?: number
  text: string
}

const MOVE_DRAG_MIME = 'application/x-sshc-move-path'

function friendlyActionError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  if (msg.includes('Unknown action')) {
    return '宿主服务尚未加载新版接口，请彻底退出并重启 DeepSeek Harness 桌面端（注意检查右下角系统托盘是否完全退出）'
  }
  return msg
}

function computeSimpleDiff(prevText: string, nextText: string): DiffLine[] {
  const a = prevText.split(/\r?\n/)
  const b = nextText.split(/\r?\n/)
  if (a.length * b.length > 250000) {
    return b.map((text, idx) => ({ kind: 'same', lineNo: idx + 1, text }))
  }
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', lineNo: j + 1, text: b[j] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'del', text: a[i] })
      i++
    } else {
      out.push({ kind: 'add', lineNo: j + 1, text: b[j] })
      j++
    }
  }
  while (i < m) {
    out.push({ kind: 'del', text: a[i] })
    i++
  }
  while (j < n) {
    out.push({ kind: 'add', lineNo: j + 1, text: b[j] })
    j++
  }
  return out
}

function ancestorPaths(targetPath: string): string[] {
  const clean = targetPath === '/' ? '/' : targetPath.replace(/\/+$/, '')
  if (!clean || clean === '/') return ['/']
  const parts = clean.split('/').filter(Boolean)
  const list = ['/']
  let cur = ''
  for (const part of parts) {
    cur += '/' + part
    list.push(cur)
  }
  return list
}

function parentDirOf(targetPath: string): string {
  const clean = targetPath.replace(/\/+$/, '')
  if (!clean || clean === '/') return '/'
  const idx = clean.lastIndexOf('/')
  return idx <= 0 ? '/' : clean.slice(0, idx)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function formatMtime(ms: number): string {
  if (!ms || ms <= 0) return '-'
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function RootDriveIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <rect x="3" y="4.5" width="18" height="6.5" rx="2" stroke="#3b82f6" strokeWidth="1.8" />
      <rect x="3" y="13" width="18" height="6.5" rx="2" stroke="#64748b" strokeWidth="1.8" />
      <circle cx="7" cy="7.75" r="1.1" fill="#22c55e" />
      <circle cx="7" cy="16.25" r="1.1" fill="#38bdf8" />
    </svg>
  )
}

export function ExplorerPane(props: ExplorerPaneProps): React.ReactElement {
  const {
    sessionId,
    connected,
    cwd,
    treeRefreshSeq,
    activePreview,
    jumpRequest,
    onOpenPreview,
    onClosePreview,
  } = props

  const [expanded, setExpanded] = useState<Record<string, boolean>>({ '/': true })
  const [dirMap, setDirMap] = useState<Record<string, SshFileEntry[]>>({})
  const [loadingDirs, setLoadingDirs] = useState<Record<string, boolean>>({})
  const [dirErrors, setDirErrors] = useState<Record<string, string>>({})
  const [showDiff, setShowDiff] = useState(true)
  const [loadingFile, setLoadingFile] = useState(false)
  const [fileError, setFileError] = useState<string | undefined>()

  const [browsedPath, setBrowsedPath] = useState<string>(cwd || '/')
  const [pathInput, setPathInput] = useState<string>(cwd || '/')
  const [jumping, setJumping] = useState(false)
  const [jumpError, setJumpError] = useState<string | undefined>()

  const [transferring, setTransferring] = useState(false)
  const [transferLabel, setTransferLabel] = useState<string | undefined>()
  const [transferProgress, setTransferProgress] = useState<TransferProgress | undefined>()
  const [transferError, setTransferError] = useState<string | undefined>()
  const [dragUploadOver, setDragUploadOver] = useState(false)
  const [dropTreePath, setDropTreePath] = useState<string | undefined>()
  const draggingPathRef = useRef<string | undefined>(undefined)

  const [renameTarget, setRenameTarget] = useState<SshFileEntry | undefined>()
  const [renameInput, setRenameInput] = useState('')
  const [moveTarget, setMoveTarget] = useState<SshFileEntry | undefined>()
  const [moveDestDir, setMoveDestDir] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<SshFileEntry | undefined>()
  const [opBusy, setOpBusy] = useState(false)
  const [opError, setOpError] = useState<string | undefined>()
  const [ctxMenu, setCtxMenu] = useState<{ entry: SshFileEntry; x: number; y: number } | undefined>()

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const transferClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (transferClearTimerRef.current) {
        clearTimeout(transferClearTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(undefined)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(undefined)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenu])

  const openEntryMenu = useCallback((entry: SshFileEntry, clientX: number, clientY: number) => {
    const maxW = typeof window !== 'undefined' ? window.innerWidth : 1200
    const maxH = typeof window !== 'undefined' ? window.innerHeight : 800
    setCtxMenu({
      entry,
      x: Math.max(8, Math.min(clientX, maxW - 155)),
      y: Math.max(8, Math.min(clientY, maxH - 180)),
    })
  }, [])
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const setRowRef = useCallback((path: string, el: HTMLButtonElement | null) => {
    if (el) rowRefs.current.set(path, el)
    else rowRefs.current.delete(path)
  }, [])

  const scrollRowIntoView = useCallback((targetPath: string) => {
    setTimeout(() => {
      const el = rowRefs.current.get(targetPath)
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 60)
  }, [])

  const loadDirectory = useCallback(async (dirPath: string): Promise<void> => {
    setLoadingDirs(prev => ({ ...prev, [dirPath]: true }))
    setDirErrors(prev => {
      if (!(dirPath in prev)) return prev
      const next = { ...prev }
      delete next[dirPath]
      return next
    })
    try {
      const res = await sshApi<{ path: string; entries: SshFileEntry[] }>('listDir', {
        sessionId,
        path: dirPath,
      })
      setDirMap(prev => ({ ...prev, [res.path]: res.entries }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setDirErrors(prev => ({ ...prev, [dirPath]: msg }))
    } finally {
      setLoadingDirs(prev => ({ ...prev, [dirPath]: false }))
    }
  }, [sessionId])

  const refreshVisibleDirs = useCallback(async (extraDir?: string) => {
    const openKeys = Object.keys(expanded).filter(k => expanded[k] && !(k in dirErrors))
    const targets = Array.from(new Set([browsedPath, ...(extraDir ? [extraDir] : []), ...openKeys]))
    await Promise.all(targets.map(k => loadDirectory(k)))
  }, [browsedPath, expanded, dirErrors, loadDirectory])

  const prevConnectedRef = useRef(false)
  const prevCwdRef = useRef<string | undefined>(undefined)
  const prevRefreshSeqRef = useRef<number>(treeRefreshSeq)
  const refreshVisibleDirsRef = useRef(refreshVisibleDirs)
  refreshVisibleDirsRef.current = refreshVisibleDirs
  const browsedPathRef = useRef(browsedPath)
  browsedPathRef.current = browsedPath

  // Follow cwd changes only on initial connect or when cwd actually changes;
  // when only treeRefreshSeq increments (upload / rename / delete / AI write),
  // keep the user's current browsedPath and just refresh visible directories.
  useEffect(() => {
    if (!connected) {
      prevConnectedRef.current = false
      prevCwdRef.current = undefined
      prevRefreshSeqRef.current = treeRefreshSeq
      return
    }
    const cwdChanged = !prevConnectedRef.current || prevCwdRef.current !== cwd
    if (cwdChanged) {
      prevConnectedRef.current = true
      prevCwdRef.current = cwd
      prevRefreshSeqRef.current = treeRefreshSeq
      const target = cwd || '/'
      setBrowsedPath(target)
      setPathInput(target)
      const ancestors = ancestorPaths(target)
      setExpanded(prev => {
        const next = { ...prev }
        for (const a of ancestors) next[a] = true
        return next
      })
      void Promise.all(ancestors.map(a => loadDirectory(a))).then(() => {
        scrollRowIntoView(target)
      })
      return
    }
    if (prevRefreshSeqRef.current !== treeRefreshSeq) {
      prevRefreshSeqRef.current = treeRefreshSeq
      void refreshVisibleDirsRef.current()
    }
  }, [connected, cwd, treeRefreshSeq, loadDirectory, scrollRowIntoView])

  // Sync left tree selection when AI opens a new file preview
  const prevPreviewPathRef = useRef<string | undefined>(activePreview?.path)
  useEffect(() => {
    if (!connected) {
      prevPreviewPathRef.current = undefined
      return
    }
    const nextPath = activePreview?.path
    if (!nextPath || nextPath === prevPreviewPathRef.current) return
    prevPreviewPathRef.current = nextPath
    const parent = parentDirOf(nextPath)
    setBrowsedPath(parent)
    setPathInput(parent)
    const ancestors = ancestorPaths(parent)
    setExpanded(prev => {
      const next = { ...prev }
      for (const a of ancestors) next[a] = true
      return next
    })
    void loadDirectory(parent)
  }, [connected, activePreview?.path, loadDirectory])

  const handleOpenFile = useCallback(async (filePath: string) => {
    setLoadingFile(true)
    setFileError(undefined)
    try {
      const res = await sshApi<{ preview: SshFilePreview }>('readFile', {
        sessionId,
        path: filePath,
        revealInUi: false,
      })
      onOpenPreview(res.preview)
    } catch (err) {
      setFileError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingFile(false)
    }
  }, [sessionId, onOpenPreview])

  const selectDirectory = useCallback((dirPath: string, toggleExpand: boolean) => {
    // When Move Picker is open, clicking a folder in the left tree picks it as the destination!
    if (moveTarget) {
      setMoveDestDir(dirPath)
      setExpanded(prev => ({ ...prev, [dirPath]: true }))
      void loadDirectory(dirPath)
      return
    }
    setBrowsedPath(dirPath)
    setPathInput(dirPath)
    setJumpError(undefined)
    setRenameTarget(undefined)
    setDeleteTarget(undefined)
    setOpError(undefined)
    onClosePreview()
    setExpanded(prev => {
      const nextOpen = toggleExpand ? !prev[dirPath] : true
      return { ...prev, [dirPath]: nextOpen }
    })
    void loadDirectory(dirPath)
  }, [moveTarget, loadDirectory, onClosePreview])

  const jumpToPath = useCallback(async (rawPath: string) => {
    if (!connected || !rawPath.trim()) return
    setJumping(true)
    setJumpError(undefined)
    try {
      let resolved: { path: string; kind: 'directory' | 'file' | 'other' }
      try {
        resolved = await sshApi<{ path: string; kind: 'directory' | 'file' | 'other' }>('resolveTarget', {
          sessionId,
          path: rawPath.trim(),
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (!msg.includes('Unknown action')) throw err
        const listRes = await sshApi<{ path: string; entries: SshFileEntry[] }>('listDir', {
          sessionId,
          path: rawPath.trim(),
        })
        resolved = { path: listRes.path, kind: 'directory' }
      }

      const targetDir = resolved.kind === 'directory' ? resolved.path : parentDirOf(resolved.path)
      setBrowsedPath(targetDir)
      setPathInput(targetDir)

      const ancestors = ancestorPaths(targetDir)
      setExpanded(prev => {
        const next = { ...prev }
        for (const a of ancestors) next[a] = true
        return next
      })
      await Promise.all(ancestors.map(a => loadDirectory(a)))
      if (resolved.kind === 'file') {
        await handleOpenFile(resolved.path)
      } else {
        onClosePreview()
      }
      scrollRowIntoView(targetDir)
    } catch (err) {
      setJumpError(err instanceof Error ? err.message : String(err))
    } finally {
      setJumping(false)
    }
  }, [connected, sessionId, onClosePreview, loadDirectory, handleOpenFile, scrollRowIntoView])

  const lastJumpSeqRef = useRef(0)
  useEffect(() => {
    if (!jumpRequest || jumpRequest.seq <= lastJumpSeqRef.current) return
    lastJumpSeqRef.current = jumpRequest.seq
    void jumpToPath(jumpRequest.path)
  }, [jumpRequest, jumpToPath])

  const handleClickRightEntry = useCallback(async (entry: SshFileEntry) => {
    if (entry.kind === 'directory') {
      await jumpToPath(entry.path)
      return
    }
    if (entry.kind === 'symlink') {
      try {
        const res = await sshApi<{ kind: 'directory' | 'file' | 'other' }>('statKind', {
          sessionId,
          path: entry.path,
        })
        if (res.kind === 'directory') {
          await jumpToPath(entry.path)
          return
        }
      } catch {
        // fallback to readFile
      }
    }
    await handleOpenFile(entry.path)
  }, [handleOpenFile, jumpToPath, sessionId])

  const handleRefreshTree = useCallback(() => {
    setJumpError(undefined)
    void refreshVisibleDirs()
  }, [refreshVisibleDirs])

  const handleUploadFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files)
    if (!connected || list.length === 0) return
    if (transferClearTimerRef.current) {
      clearTimeout(transferClearTimerRef.current)
      transferClearTimerRef.current = null
    }
    setTransferring(true)
    setTransferError(undefined)
    try {
      let totalUploadedBytes = 0
      for (let idx = 0; idx < list.length; idx++) {
        const f = list[idx]
        const prefix = list.length > 1 ? `(${idx + 1}/${list.length}) ` : ''
        setTransferLabel(`上传 ${prefix}${f.name}`)
        setTransferProgress({ loaded: 0, total: f.size, pct: 0 })
        const res = await uploadSshFile(sessionId, browsedPath, f, (p) => {
          setTransferProgress(p)
        })
        totalUploadedBytes += res.size
      }
      setTransferLabel(
        list.length === 1
          ? `已上传 ${list[0].name} 到 ${browsedPath}`
          : `已上传 ${list.length} 个文件到 ${browsedPath}`,
      )
      setTransferProgress({ loaded: totalUploadedBytes, total: totalUploadedBytes, pct: 100 })
      await loadDirectory(browsedPath)
      transferClearTimerRef.current = setTimeout(() => {
        setTransferLabel(undefined)
        setTransferProgress(undefined)
        transferClearTimerRef.current = null
      }, 2500)
    } catch (err) {
      setTransferError(friendlyActionError(err))
      setTransferLabel(undefined)
      setTransferProgress(undefined)
    } finally {
      setTransferring(false)
    }
  }, [connected, sessionId, browsedPath, loadDirectory])

  const handleDownloadFile = useCallback(async (filePath: string) => {
    if (!connected) return
    if (transferClearTimerRef.current) {
      clearTimeout(transferClearTimerRef.current)
      transferClearTimerRef.current = null
    }
    setTransferring(true)
    setTransferError(undefined)
    const name = filePath.split('/').pop() || filePath
    setTransferLabel(`下载 ${name}`)
    setTransferProgress({ loaded: 0, total: 0, pct: 0 })
    try {
      const res = await downloadSshFile(sessionId, filePath, (p) => {
        setTransferProgress(p)
      })
      setTransferLabel(`已保存 ${res.name} (${formatBytes(res.size)})`)
      setTransferProgress({ loaded: res.size, total: res.size, pct: 100 })
      transferClearTimerRef.current = setTimeout(() => {
        setTransferLabel(undefined)
        setTransferProgress(undefined)
        transferClearTimerRef.current = null
      }, 2500)
    } catch (err) {
      setTransferError(friendlyActionError(err))
      setTransferLabel(undefined)
      setTransferProgress(undefined)
    } finally {
      setTransferring(false)
    }
  }, [connected, sessionId])

  const executeMove = useCallback(async (fromPath: string, toTarget: string) => {
    setOpBusy(true)
    setOpError(undefined)
    try {
      const res = await sshApi<{ from: string; to: string }>('movePath', {
        sessionId,
        from: fromPath,
        to: toTarget,
      })
      setMoveTarget(undefined)
      setRenameTarget(undefined)

      const openKeys = Object.keys(expanded).filter(
        k => expanded[k] && !(k in dirErrors) && k !== res.from && !k.startsWith(`${res.from}/`),
      )
      let nextBrowsed = browsedPathRef.current
      if (nextBrowsed === res.from || nextBrowsed.startsWith(`${res.from}/`)) {
        nextBrowsed = `${res.to}${nextBrowsed.slice(res.from.length)}`
        setBrowsedPath(nextBrowsed)
        setPathInput(nextBrowsed)
      }
      setExpanded((prev) => {
        const next: Record<string, boolean> = {}
        for (const [k, v] of Object.entries(prev)) {
          if (k === res.from || k.startsWith(`${res.from}/`)) {
            next[`${res.to}${k.slice(res.from.length)}`] = v
          } else {
            next[k] = v
          }
        }
        return next
      })
      setDirMap((prev) => {
        const next: Record<string, SshFileEntry[]> = {}
        for (const [k, v] of Object.entries(prev)) {
          if (k !== res.from && !k.startsWith(`${res.from}/`)) {
            next[k] = v
          }
        }
        return next
      })

      const targets = Array.from(new Set([nextBrowsed, parentDirOf(res.from), parentDirOf(res.to), ...openKeys]))
      await Promise.all(targets.map(k => loadDirectory(k)))

      if (res.from !== res.to) {
        if (transferClearTimerRef.current) clearTimeout(transferClearTimerRef.current)
        setTransferError(undefined)
        setTransferProgress(undefined)
        setTransferLabel(`已移动 ${res.from.split('/').pop() || res.from} → ${res.to}`)
        transferClearTimerRef.current = setTimeout(() => {
          setTransferLabel(undefined)
          transferClearTimerRef.current = null
        }, 2500)
      }
    } catch (err) {
      setOpError(friendlyActionError(err))
    } finally {
      setOpBusy(false)
    }
  }, [sessionId, expanded, dirErrors, loadDirectory])

  const handleConfirmRename = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    if (!renameTarget) return
    const nextName = renameInput.trim()
    if (!nextName || nextName.includes('/')) {
      setOpError('请输入有效的新名称（不能包含 /）')
      return
    }
    const parent = parentDirOf(renameTarget.path)
    const nextPath = parent === '/' ? `/${nextName}` : `${parent}/${nextName}`
    await executeMove(renameTarget.path, nextPath)
  }, [renameTarget, renameInput, executeMove])

  const handleConfirmMove = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    if (!moveTarget || !moveDestDir.trim()) return
    const dest = moveDestDir.trim().replace(/\/+$/, '') || '/'
    if (dest === parentDirOf(moveTarget.path)) {
      setOpError('目标目录与当前所在目录相同，请点击左侧目录树、下方文件夹芯片或输入其他目标目录')
      return
    }
    await executeMove(moveTarget.path, dest)
  }, [moveTarget, moveDestDir, executeMove])

  const isInternalDrag = useCallback((e: React.DragEvent): boolean => {
    if (draggingPathRef.current) return true
    const types = Array.from(e.dataTransfer?.types ?? [])
    return types.includes(MOVE_DRAG_MIME)
  }, [])

  const handleDropToFolder = useCallback((e: React.DragEvent, targetDir: string) => {
    setDropTreePath(undefined)
    const sourcePath = e.dataTransfer?.getData(MOVE_DRAG_MIME) || draggingPathRef.current
    draggingPathRef.current = undefined
    if (!sourcePath) return
    e.preventDefault()
    e.stopPropagation()
    if (parentDirOf(sourcePath) === targetDir || sourcePath === targetDir || targetDir.startsWith(`${sourcePath}/`)) {
      return
    }
    void executeMove(sourcePath, targetDir)
  }, [executeMove])

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return
    const deletedPath = deleteTarget.path
    setOpBusy(true)
    setOpError(undefined)
    try {
      await sshApi('deletePath', {
        sessionId,
        path: deletedPath,
      })
      setDeleteTarget(undefined)

      const openKeys = Object.keys(expanded).filter(
        k => expanded[k] && !(k in dirErrors) && k !== deletedPath && !k.startsWith(`${deletedPath}/`),
      )
      let nextBrowsed = browsedPathRef.current
      if (nextBrowsed === deletedPath || nextBrowsed.startsWith(`${deletedPath}/`)) {
        nextBrowsed = parentDirOf(deletedPath)
        setBrowsedPath(nextBrowsed)
        setPathInput(nextBrowsed)
      }
      setExpanded((prev) => {
        const next: Record<string, boolean> = {}
        for (const [k, v] of Object.entries(prev)) {
          if (k !== deletedPath && !k.startsWith(`${deletedPath}/`)) {
            next[k] = v
          }
        }
        return next
      })
      setDirMap((prev) => {
        const next: Record<string, SshFileEntry[]> = {}
        for (const [k, v] of Object.entries(prev)) {
          if (k !== deletedPath && !k.startsWith(`${deletedPath}/`)) {
            next[k] = v
          }
        }
        return next
      })

      const targets = Array.from(new Set([nextBrowsed, parentDirOf(deletedPath), ...openKeys]))
      await Promise.all(targets.map(k => loadDirectory(k)))
    } catch (err) {
      setOpError(friendlyActionError(err))
    } finally {
      setOpBusy(false)
    }
  }, [deleteTarget, sessionId, expanded, dirErrors, loadDirectory])

  // Left column: folders-only tree
  const renderFolderNodes = (dirPath: string, depth: number): React.ReactNode => {
    if (dirErrors[dirPath]) {
      return (
        <div
          key={`${dirPath}:err`}
          className="sshc-dir-err"
          style={{ paddingLeft: depth * 14 + 18 }}
          title={dirErrors[dirPath]}
        >
          ⚠ {dirErrors[dirPath]}
        </div>
      )
    }
    const rawEntries = dirMap[dirPath]
    if (!rawEntries) {
      if (loadingDirs[dirPath]) {
        return (
          <div key={`${dirPath}:loading`} style={{ paddingLeft: depth * 14 + 20, fontSize: 11, color: '#7d8590', lineHeight: '22px' }}>
            加载中...
          </div>
        )
      }
      return null
    }

    const folderEntries = rawEntries.filter(
      e => e.kind === 'directory' || (e.kind === 'symlink' && e.path in dirMap),
    )
    if (folderEntries.length === 0) {
      return null
    }

    return folderEntries.map((entry) => {
      const isOpen = !!expanded[entry.path]
      const isSelected = moveTarget ? moveDestDir === entry.path : browsedPath === entry.path
      const isCwd = cwd === entry.path
      const isDropTarget = dropTreePath === entry.path

      return (
        <React.Fragment key={entry.path}>
          <button
            ref={(el) => setRowRef(entry.path, el)}
            type="button"
            className="sshc-tree-row"
            style={{ paddingLeft: depth * 14 + 8 }}
            data-active={isSelected ? 'true' : 'false'}
            data-cwd={isCwd ? 'true' : 'false'}
            data-drop-target={isDropTarget ? 'true' : 'false'}
            title={moveTarget ? `点击选择目标目录 ${entry.path}` : `${entry.path}（右键可重命名/移动/删除）`}
            onClick={() => selectDirectory(entry.path, isSelected && !moveTarget)}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              openEntryMenu(entry, e.clientX, e.clientY)
            }}
            onDragOver={(e) => {
              if (isInternalDrag(e)) {
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (dropTreePath !== entry.path) setDropTreePath(entry.path)
              }
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
              if (dropTreePath === entry.path) setDropTreePath(undefined)
            }}
            onDrop={(e) => handleDropToFolder(e, entry.path)}
          >
            <span
              style={{ width: 14, textAlign: 'center', opacity: 0.75, fontSize: 10, flex: 'none' }}
              onClick={(e) => {
                e.stopPropagation()
                setExpanded(prev => ({ ...prev, [entry.path]: !prev[entry.path] }))
                if (!expanded[entry.path]) void loadDirectory(entry.path)
              }}
            >
              {isOpen ? '▾' : '▸'}
            </span>
            <span style={{ flex: 'none', fontSize: 12 }}>
              {isOpen ? '📂' : '📁'}
            </span>
            <span className="sshc-tree-name">{entry.name}</span>
          </button>
          {isOpen ? renderFolderNodes(entry.path, depth + 1) : null}
        </React.Fragment>
      )
    })
  }

  const diffLines = useMemo(() => {
    if (!activePreview || activePreview.binary) return []
    if (showDiff && activePreview.updatedByAi && activePreview.previousContent !== undefined) {
      return computeSimpleDiff(activePreview.previousContent, activePreview.content)
    }
    return activePreview.content.split(/\r?\n/).map((text, idx): DiffLine => ({
      kind: 'same',
      lineNo: idx + 1,
      text,
    }))
  }, [activePreview, showDiff])

  const rightEntries = dirMap[browsedPath] ?? []
  const rightLoading = !!loadingDirs[browsedPath]
  const rightError = dirErrors[browsedPath]

  const quickMoveDirs = useMemo(() => {
    if (!moveTarget) return []
    const parent = parentDirOf(moveTarget.path)
    const grand = parentDirOf(parent)
    const siblings = rightEntries
      .filter(e => e.kind === 'directory' && e.path !== moveTarget.path)
      .slice(0, 6)
      .map(e => ({ label: `📁 ${e.name}`, path: e.path }))
    const base: Array<{ label: string; path: string }> = []
    if (parent !== '/') base.push({ label: `↑ 上一级 (${grand})`, path: grand })
    if (cwd && cwd !== parent) base.push({ label: `cwd (${cwd})`, path: cwd })
    if (parent !== '/') base.push({ label: '/', path: '/' })
    return [...base, ...siblings]
  }, [moveTarget, rightEntries, cwd])

  return (
    <div className="sshc-explorer-wrap">
      <div className="sshc-explorer-toolbar">
        <form
          className="sshc-path-form"
          onSubmit={(e) => {
            e.preventDefault()
            void jumpToPath(pathInput)
          }}
        >
          <input
            type="text"
            className="sshc-path-input"
            value={pathInput}
            placeholder="输入远程目录或文件路径，按 Enter 跳转"
            disabled={!connected || jumping}
            onChange={(e) => {
              setPathInput(e.target.value)
              if (jumpError) setJumpError(undefined)
            }}
          />
          <button
            type="submit"
            className="sshc-btn"
            style={{ height: 28, fontSize: 12, padding: '0 10px' }}
            disabled={!connected || jumping}
            title="跳转到指定路径"
          >
            {jumping ? '...' : '跳转'}
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 28, fontSize: 12, padding: '0 8px' }}
            disabled={!connected || jumping || browsedPath === '/'}
            onClick={() => void jumpToPath(parentDirOf(browsedPath))}
            title="返回上一级目录"
          >
            ↑
          </button>
        </form>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleUploadFiles(e.target.files)
              }
              e.target.value = ''
            }}
          />
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 28, fontSize: 12 }}
            disabled={!connected || transferring}
            onClick={() => fileInputRef.current?.click()}
            title={`上传本地文件到 ${browsedPath}`}
          >
            ↑ 上传
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 28, fontSize: 12 }}
            disabled={!connected}
            onClick={handleRefreshTree}
            title="刷新目录与文件列表"
          >
            ↻ 刷新
          </button>
        </div>
      </div>

      {jumpError ? (
        <div className="sshc-jump-err">跳转失败：{jumpError}</div>
      ) : null}

      {opError ? (
        <div className="sshc-jump-err" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>操作失败：{opError}</span>
          <button type="button" className="sshc-btn" style={{ height: 18, fontSize: 10, padding: '0 5px' }} onClick={() => setOpError(undefined)}>✕</button>
        </div>
      ) : null}

      {transferError ? (
        <div className="sshc-jump-err" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>传输失败：{transferError}</span>
          <button type="button" className="sshc-btn" style={{ height: 18, fontSize: 10, padding: '0 5px' }} onClick={() => setTransferError(undefined)}>✕</button>
        </div>
      ) : transferLabel ? (
        <div className="sshc-transfer-bar">
          <div className="sshc-transfer-top">
            <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {transferLabel}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
              {transferProgress && transferProgress.total > 0 ? (
                <span style={{ fontFamily: 'var(--sshc-mono)', fontSize: 11.5 }}>
                  {transferProgress.pct}% · {formatBytes(transferProgress.loaded)} / {formatBytes(transferProgress.total)}
                </span>
              ) : null}
              {!transferring ? (
                <button
                  type="button"
                  className="sshc-btn"
                  style={{ height: 18, fontSize: 10, padding: '0 5px' }}
                  onClick={() => {
                    setTransferLabel(undefined)
                    setTransferProgress(undefined)
                  }}
                >
                  ✕
                </button>
              ) : null}
            </div>
          </div>
          {transferProgress ? (
            <div className="sshc-progress-track">
              <div
                className="sshc-progress-fill"
                style={{ width: `${Math.min(100, Math.max(2, transferProgress.pct))}%` }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {renameTarget ? (
        <form className="sshc-inline-op" onSubmit={(e) => void handleConfirmRename(e)}>
          <span style={{ fontWeight: 600, flex: 'none' }}>重命名：</span>
          <input
            type="text"
            className="sshc-path-input"
            style={{ height: 26, fontSize: 12, flex: '1 1 160px' }}
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            disabled={opBusy}
            autoFocus
            placeholder="输入新名称"
          />
          <button type="submit" className="sshc-btn sshc-btn-primary" style={{ height: 26, fontSize: 11.5 }} disabled={opBusy}>
            {opBusy ? '处理中...' : '确认'}
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 26, fontSize: 11.5 }}
            disabled={opBusy}
            onClick={() => setRenameTarget(undefined)}
          >
            取消
          </button>
        </form>
      ) : null}

      {moveTarget ? (
        <form className="sshc-move-panel" onSubmit={(e) => void handleConfirmMove(e)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, flex: 'none' }}>
              移动 <code style={{ fontFamily: 'var(--sshc-mono)' }}>{moveTarget.name}</code> 到：
            </span>
            <input
              type="text"
              className="sshc-path-input"
              style={{ height: 26, fontSize: 12, flex: '1 1 180px' }}
              value={moveDestDir}
              onChange={(e) => setMoveDestDir(e.target.value)}
              disabled={opBusy}
              placeholder="点击左侧目录树或下方快捷目录，或直接输入目标目录"
            />
            <button type="submit" className="sshc-btn sshc-btn-primary" style={{ height: 26, fontSize: 11.5 }} disabled={opBusy}>
              {opBusy ? '移动中...' : '移动到此'}
            </button>
            <button
              type="button"
              className="sshc-btn"
              style={{ height: 26, fontSize: 11.5 }}
              disabled={opBusy}
              onClick={() => setMoveTarget(undefined)}
            >
              取消
            </button>
          </div>
          <div className="sshc-move-chips">
            <span style={{ fontSize: 11, color: 'var(--dsw-alias-label-tertiary, #64748b)' }}>
              提示：点左侧目录树可直接选目标，也可平时直接把右侧文件拖进左侧文件夹
            </span>
            {quickMoveDirs.map((item) => (
              <button
                key={item.path}
                type="button"
                className={`sshc-btn ${moveDestDir === item.path ? 'sshc-btn-active' : ''}`}
                style={{ height: 21, fontSize: 11, padding: '0 7px' }}
                onClick={() => setMoveDestDir(item.path)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </form>
      ) : null}

      {deleteTarget ? (
        <div className="sshc-inline-op" data-danger="true">
          <span style={{ flex: 1, minWidth: 160, fontWeight: 500 }}>
            确定删除{deleteTarget.kind === 'directory' ? '目录（含内部全部文件）' : '文件'}：
            <code style={{ fontFamily: 'var(--sshc-mono)', marginLeft: 4 }}>{deleteTarget.path}</code> ？
          </span>
          <button
            type="button"
            className="sshc-btn sshc-btn-danger"
            style={{ height: 26, fontSize: 11.5, fontWeight: 600 }}
            disabled={opBusy}
            onClick={() => void handleConfirmDelete()}
          >
            {opBusy ? '删除中...' : '确认删除'}
          </button>
          <button
            type="button"
            className="sshc-btn"
            style={{ height: 26, fontSize: 11.5 }}
            disabled={opBusy}
            onClick={() => setDeleteTarget(undefined)}
          >
            取消
          </button>
        </div>
      ) : null}

      <div className="sshc-explorer-body">
        <div className="sshc-tree-col">
          {!connected ? (
            <div className="sshc-empty">连接 SSH 后即可浏览远程目录</div>
          ) : (
            <>
              <button
                ref={(el) => setRowRef('/', el)}
                type="button"
                className="sshc-tree-row"
                style={{ paddingLeft: 8 }}
                data-active={(moveTarget ? moveDestDir === '/' : browsedPath === '/') ? 'true' : 'false'}
                data-cwd={cwd === '/' ? 'true' : 'false'}
                data-drop-target={dropTreePath === '/' ? 'true' : 'false'}
                onClick={() => selectDirectory('/', browsedPath === '/' && !moveTarget)}
                onDragOver={(e) => {
                  if (isInternalDrag(e)) {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (dropTreePath !== '/') setDropTreePath('/')
                  }
                }}
                onDragLeave={(e) => {
                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                  if (dropTreePath === '/') setDropTreePath(undefined)
                }}
                onDrop={(e) => handleDropToFolder(e, '/')}
              >
                <span
                  style={{ width: 14, textAlign: 'center', opacity: 0.75, fontSize: 10, flex: 'none' }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setExpanded(prev => ({ ...prev, '/': !prev['/'] }))
                  }}
                >
                  {expanded['/'] ? '▾' : '▸'}
                </span>
                <span style={{ flex: 'none', display: 'inline-flex', alignItems: 'center' }}>
                  <RootDriveIcon />
                </span>
                <span className="sshc-tree-name">/</span>
              </button>
              {expanded['/'] ? renderFolderNodes('/', 1) : null}
            </>
          )}
        </div>

        <div
          className="sshc-preview-col sshc-drop-zone"
          onDragOver={(e) => {
            if (!connected || activePreview || isInternalDrag(e)) return
            if (e.dataTransfer?.types?.includes('Files')) {
              e.preventDefault()
              setDragUploadOver(true)
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
            setDragUploadOver(false)
          }}
          onDrop={(e) => {
            setDragUploadOver(false)
            if (!connected || activePreview) return
            if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
              e.preventDefault()
              void handleUploadFiles(e.dataTransfer.files)
            }
          }}
        >
          {dragUploadOver ? (
            <div className="sshc-drop-overlay">
              松开即可上传到 {browsedPath}
            </div>
          ) : null}
          {activePreview ? (
            <>
              <div className="sshc-preview-header">
                <button
                  type="button"
                  className="sshc-btn"
                  style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                  onClick={onClosePreview}
                  title="返回目录文件列表"
                >
                  ← 返回
                </button>
                <span className="sshc-preview-path" title={activePreview.path}>
                  {activePreview.path}
                </span>
                {activePreview.updatedByAi ? (
                  <span className="sshc-badge-ai">AI 已更新</span>
                ) : null}
                {activePreview.updatedByAi && activePreview.previousContent !== undefined ? (
                  <button
                    type="button"
                    className="sshc-btn"
                    style={{ height: 20, fontSize: 10, padding: '0 6px' }}
                    onClick={() => setShowDiff(v => !v)}
                  >
                    {showDiff ? '完整内容' : '对比改动'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="sshc-btn"
                  style={{ height: 20, fontSize: 10, padding: '0 6px' }}
                  disabled={transferring || !connected}
                  onClick={() => void handleDownloadFile(activePreview.path)}
                  title="下载该文件到本地"
                >
                  ↓ 下载
                </button>
                <button
                  type="button"
                  className="sshc-btn"
                  style={{ height: 20, fontSize: 10, padding: '0 6px' }}
                  disabled={loadingFile || !connected}
                  onClick={() => void handleOpenFile(activePreview.path)}
                  title="重新读取文件"
                >
                  ↻
                </button>
                <button
                  type="button"
                  className="sshc-btn"
                  style={{ height: 20, fontSize: 11, padding: '0 6px' }}
                  onClick={onClosePreview}
                  title="关闭当前预览"
                >
                  ✕
                </button>
              </div>

              {fileError ? (
                <div style={{ padding: 10 }}>
                  <div className="sshc-error-banner">{fileError}</div>
                </div>
              ) : activePreview.binary ? (
                <div className="sshc-empty">二进制文件（{activePreview.size} bytes），不支持文本预览</div>
              ) : (
                <div className="sshc-code-scroll">
                  {activePreview.truncated ? (
                    <div className="sshc-notice-banner" style={{ margin: '0 8px 6px' }}>
                      文件较大，已截取前 256 KiB 显示
                    </div>
                  ) : null}
                  {diffLines.map((line, idx) => (
                    <div key={idx} className="sshc-code-line" data-diff={line.kind}>
                      <span className="sshc-line-no">
                        {line.kind === 'del' ? '-' : line.kind === 'add' ? `+${line.lineNo ?? ''}` : (line.lineNo ?? '')}
                      </span>
                      <span className="sshc-line-text">{line.text || ' '}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="sshc-preview-header">
                <span className="sshc-preview-path" title={browsedPath}>
                  {browsedPath}
                </span>
                <span className="sshc-pill">
                  {rightLoading ? '加载中...' : `${rightEntries.length} 项`}
                </span>
              </div>

              {rightError ? (
                <div style={{ padding: 10 }}>
                  <div className="sshc-error-banner">{rightError}</div>
                </div>
              ) : !connected ? (
                <div className="sshc-empty">连接 SSH 后即可查看远程文件</div>
              ) : rightLoading && rightEntries.length === 0 ? (
                <div className="sshc-empty">正在读取目录...</div>
              ) : rightEntries.length === 0 ? (
                <div className="sshc-empty">该目录为空（可拖拽本地文件到此处上传）</div>
              ) : (
                <div style={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
                  <table className="sshc-dir-table">
                    <thead>
                      <tr>
                        <th>名称</th>
                        <th>大小</th>
                        <th>修改时间</th>
                        <th>权限</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rightEntries.map((entry) => {
                        const icon = entry.kind === 'directory' ? '📁' : entry.kind === 'symlink' ? '↪' : '📄'
                        const isRowDrop = entry.kind === 'directory' && dropTreePath === entry.path
                        return (
                          <tr
                            key={entry.path}
                            className="sshc-dir-row"
                            data-drop-target={isRowDrop ? 'true' : 'false'}
                            draggable={!opBusy}
                            onDragStart={(e) => {
                              draggingPathRef.current = entry.path
                              e.dataTransfer.setData(MOVE_DRAG_MIME, entry.path)
                              e.dataTransfer.setData('text/plain', entry.path)
                              e.dataTransfer.effectAllowed = 'move'
                            }}
                            onDragEnd={() => {
                              draggingPathRef.current = undefined
                              setDropTreePath(undefined)
                            }}
                            onDragOver={entry.kind === 'directory' ? (e) => {
                              if (isInternalDrag(e) && draggingPathRef.current !== entry.path) {
                                e.preventDefault()
                                e.stopPropagation()
                                e.dataTransfer.dropEffect = 'move'
                                if (dropTreePath !== entry.path) setDropTreePath(entry.path)
                              }
                            } : undefined}
                            onDragLeave={entry.kind === 'directory' ? (e) => {
                              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                              if (dropTreePath === entry.path) setDropTreePath(undefined)
                            } : undefined}
                            onDrop={entry.kind === 'directory' ? (e) => handleDropToFolder(e, entry.path) : undefined}
                            onClick={() => void handleClickRightEntry(entry)}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              openEntryMenu(entry, e.clientX, e.clientY)
                            }}
                            title={`${entry.path}（右键可下载/改名/移动/删除，或拖拽到左侧文件夹移动）`}
                          >
                            <td style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              <span style={{ marginRight: 6 }}>{icon}</span>
                              <span>{entry.name}</span>
                            </td>
                            <td className="sshc-col-meta">
                              {entry.kind === 'directory' ? '-' : formatBytes(entry.size)}
                            </td>
                            <td className="sshc-col-meta">{formatMtime(entry.mtime)}</td>
                            <td className="sshc-col-meta">{entry.mode}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {ctxMenu ? (
        <div
          className="sshc-ctx-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="sshc-ctx-item"
            onClick={() => {
              const target = ctxMenu.entry
              setCtxMenu(undefined)
              void handleClickRightEntry(target)
            }}
          >
            <span>{ctxMenu.entry.kind === 'directory' ? '打开目录' : '预览文件'}</span>
          </button>
          {ctxMenu.entry.kind !== 'directory' ? (
            <button
              type="button"
              className="sshc-ctx-item"
              onClick={() => {
                const target = ctxMenu.entry
                setCtxMenu(undefined)
                void handleDownloadFile(target.path)
              }}
            >
              <span>下载到本地</span>
            </button>
          ) : null}
          <div className="sshc-ctx-sep" />
          <button
            type="button"
            className="sshc-ctx-item"
            onClick={() => {
              const target = ctxMenu.entry
              setCtxMenu(undefined)
              setMoveTarget(undefined)
              setDeleteTarget(undefined)
              setOpError(undefined)
              setRenameTarget(target)
              setRenameInput(target.name)
            }}
          >
            <span>重命名</span>
          </button>
          <button
            type="button"
            className="sshc-ctx-item"
            onClick={() => {
              const target = ctxMenu.entry
              setCtxMenu(undefined)
              setRenameTarget(undefined)
              setDeleteTarget(undefined)
              setOpError(undefined)
              setMoveTarget(target)
              setMoveDestDir(parentDirOf(target.path))
            }}
          >
            <span>移动到...</span>
          </button>
          <div className="sshc-ctx-sep" />
          <button
            type="button"
            className="sshc-ctx-item"
            data-danger="true"
            onClick={() => {
              const target = ctxMenu.entry
              setCtxMenu(undefined)
              setRenameTarget(undefined)
              setMoveTarget(undefined)
              setOpError(undefined)
              setDeleteTarget(target)
            }}
          >
            <span>删除</span>
          </button>
        </div>
      ) : null}
    </div>
  )
}
