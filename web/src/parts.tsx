import { useState, useEffect, type ReactNode } from 'react'
import * as Tooltip from '@radix-ui/react-tooltip'
import * as Dialog from '@radix-ui/react-dialog'
import { api, message } from './api'
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Clock3,
  FileCode2,
  Flag,
  FolderGit2,
  GitBranch,
  LoaderCircle,
  Plus,
  RefreshCcw,
  TriangleAlert,
} from 'lucide-react'
import { toast } from 'sonner'
import { dateTime, diffRows, handoff, relativeTime } from './workflow'
import type { Workspace, Project } from './types'

export const IconTip = ({ label, children }: { label: string; children: ReactNode }) => (
  <Tooltip.Root>
    <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content className="tooltip" sideOffset={6}>
        {label}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
)

export const Spin = () => <LoaderCircle size={16} className="spin" aria-label="处理中" />
export function ModelWait({ children }: { children: ReactNode }) {
  const [seconds, tick] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = window.setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return seconds >= 6 ? (
    <div className="model-wait">
      <span role="status">正在等待 DeepSeek 返回结果</span> · {seconds} 秒<small>{children}</small>
    </div>
  ) : null
}
export function Skeleton({ height = 132 }: { height?: number }) {
  return (
    <div role="status" aria-label="正在读取" className="loading" style={{ height }}>
      <i />
      <i />
      <i />
    </div>
  )
}
export function ErrorBox({ error, retry }: { error: string; retry?: () => void }) {
  return (
    <div className="errorbox" role="alert">
      <AlertCircle />
      <span>{error}</span>
      {retry && (
        <button className="link" onClick={retry}>
          <RefreshCcw />
          重试
        </button>
      )}
    </div>
  )
}
export function Empty({
  title,
  body,
  children,
  icon,
}: {
  title: string
  body?: string
  children?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="emptyicon">{icon || <FolderGit2 />}</div>
      <strong>{title}</strong>
      {body && <p>{body}</p>}
      {children}
    </div>
  )
}
export function Copy({
  text,
  label = '复制',
  className = 'button',
  disabled = false,
}: {
  text: string | (() => Promise<string>)
  label?: string
  className?: string
  disabled?: boolean
}) {
  const [copied, set] = useState(false)
  const [busy, wait] = useState(false)
  const [manual, show] = useState('')
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || busy}
        aria-label={label}
        onClick={async () => {
          wait(true)
          try {
            const value = typeof text === 'function' ? await text() : text
            try {
              await navigator.clipboard.writeText(value)
              set(true)
              toast.success(label + '成功')
              setTimeout(() => set(false), 1800)
            } catch {
              show(value)
            }
          } catch (e) {
            toast.error(message(e))
          } finally {
            wait(false)
          }
        }}
      >
        {busy ? <Spin /> : copied ? <Check /> : <Clipboard />}
        {copied ? '已复制' : label}
      </button>
      {manual && (
        <Dialog.Root
          open
          onOpenChange={(open) => {
            if (!open) show('')
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="overlay" />
            <Dialog.Content className="dialog" aria-describedby={undefined}>
              <div className="dialog-head">
                <Dialog.Title>手动复制</Dialog.Title>
              </div>
              <div className="form-body">
                <p>当前浏览器无法直接写入剪贴板，请按 Ctrl + C 或长按复制。</p>
                <textarea
                  readOnly
                  rows={9}
                  aria-label="待复制的内容"
                  onFocus={(e) => e.target.select()}
                  value={manual}
                />
              </div>
              <footer className="dialog-actions">
                <Dialog.Close className="button">完成</Dialog.Close>
              </footer>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </>
  )
}
export function CopyContext({ w, label }: { w: Workspace; label: string }) {
  return (
    <Copy
      className="button small"
      label={label}
      text={async () => {
        const latest = await api<Workspace>('/projects/' + w.project.id)
        if (!latest.fresh && latest.lastRecord) toast('当前进度待核对，已跳过旧结论')
        return handoff(latest)
      }}
    />
  )
}
export function Badge({ project }: { project: Project }) {
  const index = project.sample ? 0 : parseInt(project.id[0], 16) % 5
  return (
    <span className={'projectmark tone' + index} aria-hidden>
      {project.name[0].toUpperCase()}
    </span>
  )
}
export function Pager({
  page,
  set,
  total,
  size,
}: {
  page: number
  set: (n: number) => void
  total: number
  size: number
}) {
  if (total <= size) return null
  return (
    <div className="pager">
      <button
        aria-label="上一页"
        className="iconbutton"
        disabled={page === 1}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft />
      </button>
      <span>
        {page} / {Math.ceil(total / size)}
      </span>
      <button
        aria-label="下一页"
        className="iconbutton"
        disabled={page * size >= total}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
export const Tags = ({ tags }: { tags: string[] }) => (
  <span className="tags">
    {tags.map((t) => (
      <span key={t}>{t}</span>
    ))}
  </span>
)
export function ProgressPanel({
  workspace: w,
  onEdit,
  onOpen,
  onDraft,
}: {
  workspace: Workspace
  onEdit: () => void
  onOpen: () => void
  onDraft?: () => void
}) {
  const r = w.lastRecord
  if (!r)
    return (
      <div className="resume zero">
        <h2>留下这次的进度</h2>
        <p>记下当前任务和下一步。下次打开时，DevLoop 会核对仓库是否有变化。</p>
        {onDraft ? (
          <button className="button" onClick={onDraft}>
            <FileCode2 />
            从改动起草
          </button>
        ) : (
          <button className="button" disabled={!w.snapshot} onClick={onEdit}>
            <Plus />
            添加第一条进度
          </button>
        )}
      </div>
    )
  return (
    <div className="resume">
      <div className="row between">
        <div className="muted row">
          <Clock3 />
          {relativeTime(r.created)}
          <i className="divider" />
          <span className="mono">{r.head.slice(0, 7) || r.branch}</span>
        </div>
        {w.fresh ? (
          <span className="verified">
            <CheckCheck /> 版本一致
          </span>
        ) : (
          <span className="warning">
            <TriangleAlert />
            待核对
          </span>
        )}
      </div>
      <h2>{r.title}</h2>
      {w.fresh ? (
        <>
          <p>{r.body}</p>
          {r.next && (
            <div className="nextline">
              <Flag />
              <div>
                <b>下一步</b>
                <span>{r.next}</span>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="stale-text">
          {w.snapshot
            ? '项目分支或工作区已经变化。请先核对历史记录，再更新进度。'
            : '无法确认当前代码版本。记录仅供回看。'}
        </p>
      )}
      <div className="row resume-actions">
        <CopyContext w={w} label="复制上下文" />
        <button className="quiet small" onClick={onOpen}>
          {w.fresh ? '查看详情' : '核对记录'}
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}
export function Diff({ patch, limit, quote }: { patch: string; limit?: number; quote?: string }) {
  const rows = diffRows(patch)
  const pos = rows.findIndex((r) => r.kind === 'add' || r.kind === 'del')
  const start = limit ? Math.max(0, Math.min(pos - 3, rows.length - limit)) : 0
  return (
    <div className="diff" tabIndex={0}>
      <code>
        {rows.slice(start, limit ? start + limit : undefined).map((r, i) => (
          <span
            className={'diffrow ' + r.kind + (quote && r.line.includes(quote) ? ' cited' : '')}
            key={i}
          >
            <i>{r.old}</i>
            <i>{r.now}</i>
            <span>{r.line || ' '}</span>
          </span>
        ))}
      </code>
    </div>
  )
}
export function FileTitle({
  path,
  added,
  removed,
}: {
  path: string
  added?: number
  removed?: number
}) {
  return (
    <div className="filetitle">
      <FileCode2 />
      <span className="mono ellipsis" title={path}>
        {path}
      </span>
      {added !== undefined && (
        <span className="row delta">
          <b>+{added}</b>
          <em>−{removed}</em>
        </span>
      )}
    </div>
  )
}
export const Branch = ({ name }: { name: string }) => (
  <span className="branch mono" title={name}>
    <GitBranch />
    <span className="ellipsis">{name}</span>
  </span>
)
export const Stamp = ({ value }: { value: string }) => (
  <time dateTime={value} title={new Date(value).toLocaleString('zh-CN')}>
    {dateTime(value)}
  </time>
)
