import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Command } from 'cmdk'
import {
  ArrowRight,
  BookOpen,
  CircleHelp,
  ClipboardList,
  CornerDownLeft,
  FileCode2,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  Paperclip,
  Play,
  Plus,
  Search,
  Settings2,
  SquarePen,
  TriangleAlert,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from './context'
import { api, importFile, message, useDebounce, useResource } from './api'
import { Copy, ErrorBox, ModelWait, Spin } from './parts'
import { paletteValue } from './workflow'
import type { Answer, Draft, Modal, Note, Page, ProgressSeed, Project, ReviewItem } from './types'

function Window({
  title,
  children,
  wide = false,
  locked = false,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  locked?: boolean
}) {
  const { show } = useApp()
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !locked) show()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={'dialog' + (wide ? ' wide' : '')}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            const dialog = event.currentTarget as HTMLElement
            const field = dialog.querySelector<HTMLElement>(
              'form input:not([type=file]):not([type=checkbox]),form textarea',
            )
            if (field) {
              event.preventDefault()
              field.focus()
            }
          }}
          onInteractOutside={(e) => {
            if (locked || ['新建笔记', '编辑笔记', '记录进度'].includes(title)) e.preventDefault()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
              e.preventDefault()
              e.currentTarget.querySelector('form')?.requestSubmit()
            }
          }}
        >
          <div className="dialog-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="iconbutton" disabled={locked} aria-label="关闭">
              <X />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Footer({
  submit,
  busy,
  disabled,
  extra,
  danger,
}: {
  submit: string
  busy: boolean
  disabled?: boolean
  extra?: ReactNode
  danger?: boolean
}) {
  return (
    <footer className="dialog-actions">
      {extra}
      <Dialog.Close type="button" className="button" disabled={busy}>
        取消
      </Dialog.Close>
      <button
        type="submit"
        className={'button ' + (danger ? 'danger' : 'primary')}
        disabled={disabled || busy}
      >
        {busy ? <Spin /> : null}
        {submit}
      </button>
    </footer>
  )
}

function AddProject() {
  const [path, set] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picking, pick] = useState(false)
  const { go, refresh } = useApp()
  const chooser = async () => {
    pick(true)
    setError('')
    try {
      const result = await api<{ path: string }>('/directory-selections', {})
      if (result.path) set(result.path)
    } catch (e) {
      setError(message(e))
    } finally {
      pick(false)
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!path.trim() || busy || picking) return
    setBusy(true)
    setError('')
    try {
      const p = await api<Project>('/projects', { path })
      refresh()
      go('work', undefined, p.id)
      toast.success('已接入 ' + p.name)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Window title="接入 Git 项目" locked={busy}>
      <form onSubmit={save}>
        <div className="form-body">
          <p className="lead">选择本机 Git 仓库的根目录。DevLoop 不会提交代码或切换分支。</p>
          <label>
            项目目录
            <div className="path-field">
              <input
                autoFocus
                value={path}
                onChange={(e) => set(e.target.value)}
                placeholder="例如 F:\Projects\my-app"
                maxLength={2048}
              />
              <button type="button" className="button" disabled={picking} onClick={chooser}>
                {picking ? <Spin /> : <FolderOpen />}浏览
              </button>
            </div>
          </label>
          <span className="hint">
            支持 Windows 绝对路径和 WSL 路径，如
            /home/你的用户名/projects/my-app。只接入你信任的项目。
          </span>
          {error && <ErrorBox error={error} />}
        </div>
        <Footer submit="接入项目" busy={busy} disabled={!path.trim() || picking} />
      </form>
    </Window>
  )
}

function Record({ seed }: { seed?: ProgressSeed }) {
  const { workspace: w, refresh, go, config } = useApp()
  const [version] = useState(seed?.citation ? seed.version : w?.snapshot?.version)
  const [title, setTitle] = useState(seed?.title || '')
  const [body, setBody] = useState(seed?.body || '')
  const [next, setNext] = useState(seed?.next || '')
  const [evidence, setEvidence] = useState(seed?.version ? '' : seed?.evidence || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const paper = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  const [confirmed, confirm] = useState(version)
  const changed = w?.snapshot?.version !== confirmed
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!w || !title.trim() || busy || changed || loading) return
    setBusy(true)
    try {
      await api('/projects/' + w.project.id + '/records', {
        title,
        body,
        next,
        evidence,
        version: confirmed,
      })
      refresh()
      go('work')
      toast.success('已保存进度')
    } catch (e) {
      setError(message(e))
      refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Window title="记录进度" wide locked={busy}>
      <form onSubmit={save}>
        <div className="form-body">
          <div className="meta row draft-head">
            {w?.project.name} · {w?.snapshot?.branch} ·{' '}
            {w?.snapshot?.head.slice(0, 8) || '尚无提交'}
            {config.configured && !seed && !title && !body && !next && !evidence && w?.snapshot && (
              <button type="button" className="link end" onClick={() => go('changes', 'draft')}>
                <FileCode2 />
                从改动起草
              </button>
            )}
          </div>
          {seed?.citation && (
            <div className="draft-citation">
              <strong>DeepSeek 草稿 · 请核对后保存</strong>
              <span>{seed.citation.path}</span>
              <code>{seed.citation.quote}</code>
            </div>
          )}
          <label>
            任务标题
            <input
              autoFocus
              value={title}
              required
              onChange={(e) => setTitle(e.target.value)}
              maxLength={180}
              placeholder="这次做了什么？"
            />
          </label>
          <label>
            完成情况与决策
            <textarea
              rows={4}
              value={body}
              maxLength={8000}
              onChange={(e) => setBody(e.target.value)}
              placeholder="改了哪些功能，为什么这么做，哪些地方仍需确认…"
            />
          </label>
          <label>
            下一步
            <textarea
              rows={2}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              maxLength={2000}
              placeholder="下次打开项目时，从哪一步开始？"
            />
          </label>
          <div className="row between">
            <label htmlFor="proof">验证记录</label>
            <input
              ref={paper}
              className="hidden"
              type="file"
              accept=".xml"
              onChange={async (e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!f) return
                setLoading(true)
                try {
                  const x = await importFile(f)
                  setEvidence(x.text.slice(0, 4000))
                } catch (e) {
                  setError(message(e))
                } finally {
                  setLoading(false)
                }
              }}
            />
            <button
              type="button"
              className="link"
              onClick={() => paper.current?.click()}
              disabled={loading}
            >
              <Paperclip />
              导入 JUnit XML
            </button>
          </div>
          <textarea
            id="proof"
            rows={2}
            maxLength={4000}
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            placeholder="本地测试、人工检查结果或尚未测试"
          />
          {error && <ErrorBox error={error} />}
          {changed && w?.snapshot && (
            <button
              type="button"
              className="button"
              onClick={() => {
                confirm(w.snapshot?.version)
                setError('')
                setEvidence('')
              }}
            >
              以新版本保存，清空旧验证信息
            </button>
          )}
        </div>
        <Footer
          submit="保存进度"
          disabled={!title.trim() || loading || changed}
          busy={busy}
          extra={<kbd>Ctrl Enter</kbd>}
        />
      </form>
    </Window>
  )
}

function EditNote({ seed }: { seed?: Partial<Draft> | Note }) {
  const { project, projects, go, refresh } = useApp()
  const editing = !!seed && 'id' in seed
  const [title, setTitle] = useState(seed?.title || '')
  const [pid, setPid] = useState(
    (seed ? seed.projectId : project?.sample ? null : project?.id) || '',
  )
  const [body, setBody] = useState(seed?.body || '')
  const [tags, setTags] = useState(seed?.tags?.join('，') || '')
  const [source, setSource] = useState(seed?.source || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  async function addFile(f: File) {
    setLoading(true)
    setError('')
    try {
      const item = await importFile(f)
      if (!title) setTitle(item.title)
      if (!source) setSource(item.source)
      setBody((prev) => (prev ? prev + '\n\n' : '') + item.text)
      if (item.truncated) toast.warning('最多导入 40 页或 60,000 字符，内容已截断。')
      else toast.success('提取完成，请核对正文后保存')
    } catch (e) {
      setError(message(e))
    } finally {
      setLoading(false)
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !body.trim() || busy || loading) return
    if (body.length > 60000) {
      setError('合并后的笔记超过 60,000 字符，请分成几篇保存。')
      return
    }
    const keywords = tags.split(/[,，;；\s]+/).filter(Boolean)
    if (keywords.length > 12 || keywords.some((t) => t.length > 45)) {
      setError('最多 12 个标签，每个不超过 45 个字符。')
      return
    }
    setBusy(true)
    try {
      const note = await api<Note>(
        editing ? '/notes/' + seed.id : '/notes',
        {
          title,
          body,
          tags: keywords,
          source,
          projectId: pid || null,
          reviewId: pid === seed?.projectId ? seed.reviewId : null,
          ...(editing ? { updated: seed.updated } : {}),
        },
        editing ? 'PUT' : 'POST',
      )
      refresh()
      go('library', note.id, pid || undefined)
      toast.success('笔记已保存')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Window title={editing ? '编辑笔记' : '新建笔记'} wide locked={busy}>
      <form
        onSubmit={save}
        onPaste={(e) => {
          const f = e.clipboardData.files[0]
          if (!loading && f?.type.startsWith('image/')) {
            e.preventDefault()
            void addFile(f)
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const f = e.dataTransfer.files[0]
          if (f && !loading) void addFile(f)
        }}
      >
        <div className="form-body">
          <label>
            标题
            <input
              value={title}
              required
              onChange={(e) => setTitle(e.target.value)}
              maxLength={180}
              placeholder="例如　缓存更新时机"
            />
          </label>
          <div className="row between">
            <label htmlFor="note-content">正文</label>
            <input
              type="file"
              className="hidden"
              ref={file}
              accept=".md,.txt,.mdx,.markdown,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (f) void addFile(f)
              }}
            />
            <button
              type="button"
              className="link"
              disabled={loading}
              onClick={() => file.current?.click()}
            >
              {loading ? <Spin /> : <Paperclip />}
              {loading ? '正在本地提取…' : '从文件提取文字'}
            </button>
          </div>
          <textarea
            className="note-editor"
            id="note-content"
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="支持 Markdown。可以粘贴截图，或拖入 PDF、图片、TXT、Markdown（8 MB 内）。只保存文字。"
          />
          <div className="twofields">
            <label>
              归属
              <select value={pid} onChange={(e) => setPid(e.target.value)}>
                <option value="">通用笔记</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.sample ? ' · 示例' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              标签
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="用逗号或空格分隔"
              />
            </label>
          </div>
          <label>
            来源
            <input
              value={source}
              maxLength={2000}
              onChange={(e) => setSource(e.target.value)}
              placeholder="链接或出处（只保存地址）"
            />
          </label>
          {seed?.reviewId && pid !== seed.projectId && (
            <span className="warning">更改归属会解除原复盘关联，请确认正文不含私密信息。</span>
          )}
          {body.length > 60000 && <ErrorBox error="正文超过 60,000 字符，请分开保存。" />}
          {error && <ErrorBox error={error} />}
        </div>
        <Footer
          submit="保存笔记"
          disabled={!title.trim() || !body.trim() || loading || body.length > 60000}
          busy={busy}
          extra={<kbd>Ctrl Enter</kbd>}
        />
      </form>
    </Window>
  )
}

function Ask({ notes, question }: { notes: Note[]; question: string }) {
  const { config, go } = useApp()
  const [text, setText] = useState(question)
  const [selected, set] = useState([notes[0].id])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Answer>()
  const matches = notes.filter((n) => selected.includes(n.id))
  async function ask(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || !matches.length || busy || result || !config.configured) return
    setBusy(true)
    setError('')
    try {
      setResult(
        await api<Answer>('/answers', {
          question: text,
          confirmed: true,
          notes: matches.map((n) => ({ id: n.id, updated: n.updated })),
        }),
      )
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Window title="向笔记提问" wide>
      <form onSubmit={ask}>
        <div className="form-body">
          <label>
            问题
            <textarea
              rows={2}
              disabled={busy}
              required
              maxLength={1000}
              placeholder="这几条笔记里，哪一步最容易遗漏？"
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setResult(undefined)
              }}
            />
          </label>
          {result ? (
            <div className="qa">
              <p>{result.answer}</p>
              {result.citations.map((c, i) => (
                <button key={i} type="button" onClick={() => go('library', c.id)}>
                  <strong>
                    引文 {i + 1}　{c.title}
                  </strong>
                  <q>{c.quote}</q>
                </button>
              ))}
              <div className="row">
                <Copy
                  label="复制回答"
                  text={[
                    result.answer,
                    ...result.citations.map((c, i) => `[${i + 1}] ${c.title} · ${c.quote}`),
                  ].join('\n\n')}
                  className="button small"
                />
                <button className="link" type="button" onClick={() => setResult(undefined)}>
                  重新选择资料
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="row between">
                <b>选择资料</b>
                <small>{matches.length} / 5</small>
              </div>
              <div className="sources">
                {notes.map((n) => (
                  <label key={n.id}>
                    <input
                      type="checkbox"
                      disabled={busy || (!selected.includes(n.id) && selected.length >= 5)}
                      checked={selected.includes(n.id)}
                      onChange={() =>
                        set((list) =>
                          list.includes(n.id) ? list.filter((v) => v !== n.id) : [...list, n.id],
                        )
                      }
                    />
                    {n.title}
                  </label>
                ))}
              </div>
              <details className="preview">
                <summary>预览拟发送的标题和正文</summary>
                {matches.map((n) => (
                  <pre key={n.id}>
                    {n.title + '\n' + Array.from(n.body).slice(0, 3500).join('')}
                  </pre>
                ))}
              </details>
              <span className="hint">
                仅发送你的问题和勾选的笔记，每条取前 3,500 字符。请核实引用与原文。
              </span>
            </>
          )}
          {busy && (
            <ModelWait>
              可以关闭窗口继续本地搜索。已发送的请求无法撤回，此次回答不会保存。
            </ModelWait>
          )}
          {!config.configured && (
            <ErrorBox error="未读取到环境变量 DEEPSEEK_API_KEY。关键词搜索仍可用。" />
          )}
          {error && <ErrorBox error={error} />}
        </div>
        {result ? (
          <footer className="dialog-actions">
            <Dialog.Close type="button" className="button">
              完成
            </Dialog.Close>
          </footer>
        ) : (
          <Footer
            submit={busy ? '生成中…' : '发送给 DeepSeek'}
            busy={busy}
            disabled={!text.trim() || !matches.length || !config.configured}
          />
        )}
      </form>
    </Window>
  )
}

function Palette() {
  const { projects, go, project, show, tick } = useApp()
  const [query, set] = useState('')
  const [active, select] = useState('')
  const q = useDebounce(query, 140)
  const notes = useResource<Page<Note>>('/notes?pageSize=6&q=' + encodeURIComponent(q), tick)
  const reviews = useResource<Page<ReviewItem>>(
    project ? '/reviews?pageSize=10&projectId=' + project.id : null,
    tick,
  )
  const match = (label: string) => label.toLowerCase().includes(query.toLowerCase())
  const commands = [
    { title: '新建笔记', icon: Plus, fn: () => show({ type: 'note' }), key: 'N' },
    { title: '接入项目', icon: FolderOpen, fn: () => show({ type: 'add' }) },
    ...(project
      ? [
          { title: '复盘改动', icon: FileCode2, fn: () => go('changes'), key: 'R' },
          { title: '记录进度', icon: SquarePen, fn: () => show({ type: 'record' }) },
        ]
      : []),
    { title: '工作台', icon: LayoutDashboard, fn: () => go('work') },
    { title: '知识库', icon: BookOpen, fn: () => go('library') },
    { title: '复盘教练', icon: GraduationCap, fn: () => go('coach') },
    { title: '设置与 MCP', icon: Settings2, fn: () => go('settings') },
    { title: '使用帮助', icon: CircleHelp, fn: () => show({ type: 'help' }), key: '?' },
  ]
  const waiting = q !== query || notes.loading
  const groups = [
    {
      label: '命令',
      items: commands.filter((c) => match(c.title)).map((c) => ({ ...c, id: c.title })),
    },
    {
      label: '切换项目',
      items: projects
        .filter((p) => match(p.name))
        .map((p) => ({
          id: p.id,
          title: p.name,
          fn: () => go('work', undefined, p.id),
          icon: FolderOpen,
        })),
    },
    {
      label: '知识库',
      items: (waiting ? [] : notes.data?.items || []).map((n) => ({
        id: n.id,
        title: n.title,
        fn: () => go('library', n.id, n.projectId || undefined),
        icon: FileText,
      })),
    },
    {
      label: '本项目复盘',
      items: (reviews.data?.items || [])
        .filter((r) => match(r.title))
        .map((r) => ({
          id: r.id,
          title: r.title,
          fn: () => go('coach', r.id),
          icon: GraduationCap,
        })),
    },
  ].filter((g) => g.items.length > 0)
  const value = paletteValue(
    active,
    groups.flatMap((g) => g.items.map((i) => i.id)),
  )
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) show()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="palette" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">快速搜索</Dialog.Title>
          <Command shouldFilter={false} value={value} onValueChange={select} loop label="搜索命令">
            <div className="palette-top">
              <Search />
              <Command.Input
                autoFocus
                placeholder="搜索命令、项目、全部笔记或近期复盘…"
                maxLength={180}
                value={query}
                onValueChange={(v) => {
                  select('')
                  set(v)
                }}
              />
              <kbd>Esc</kbd>
            </div>
            <Command.List>
              <Command.Empty>{waiting ? '正在搜索…' : '没有匹配结果'}</Command.Empty>
              {groups.map((g) => (
                <Command.Group key={g.label} heading={g.label}>
                  {g.items.map((c) => (
                    <Command.Item key={c.id} value={c.id} onSelect={c.fn}>
                      <c.icon />
                      {c.title}
                      {'key' in c && typeof c.key === 'string' && <kbd>{c.key}</kbd>}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
            <div className="palette-bottom">
              <span>↑ ↓ 选择</span>
              <span>
                <CornerDownLeft /> 打开
              </span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Replay() {
  const { project, go, due } = useApp()
  const [busy, set] = useState(false)
  const [result, save] = useState<{ first: number; before: number; after: number }>()
  const [error, warn] = useState('')
  async function run() {
    set(true)
    try {
      save(await api(`/projects/${project?.id}/experiments`, {}))
    } catch (e) {
      warn(message(e))
    } finally {
      set(false)
    }
  }
  return (
    <Window title="价格对照实验">
      <div className="form-body replay">
        <p>
          商品原价 100 元，用户查看后，价格被缓存。现在把数据库价格改成 80 元，再次查询会拿到多少？
        </p>
        {result ? (
          <div className="price-grid">
            <div>
              <span>只更新数据库</span>
              <b>¥{result.before}</b>
              <small>仍命中原缓存</small>
            </div>
            <div>
              <span>更新后移除缓存</span>
              <b>¥{result.after}</b>
              <small>重新读取数据库</small>
            </div>
          </div>
        ) : (
          <pre className="codepad">
            database[product_id] = value{'\n'}+ prices.pop(product_id, None)
          </pre>
        )}
        <span className="hint">
          运行内置的内存示例。没有访问外部数据库，也不会执行你的项目代码。
        </span>
        {error && <ErrorBox error={error} />}
      </div>
      <footer className="dialog-actions">
        {result && (
          <button
            className="button primary"
            onClick={() => (due[0] ? go('coach', due[0].id) : go('changes'))}
          >
            进入复盘
            <ArrowRight />
          </button>
        )}
        <button className={'button ' + (!result ? 'primary' : '')} onClick={run} disabled={busy}>
          {busy ? <Spin /> : <Play />}
          {result ? '再运行一次' : '运行实验'}
        </button>
      </footer>
    </Window>
  )
}

function RemoveProject() {
  const { project: p, go, refresh, projects } = useApp()
  const [name, set] = useState('')
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  if (!p) return null
  async function run(e: FormEvent) {
    e.preventDefault()
    if (!p || name !== p.name || busy) return
    wait(true)
    try {
      await api('/projects/' + p.id, { name }, 'DELETE')
      localStorage.removeItem('project')
      go('work', undefined, projects.find((x) => x.id !== p.id)?.id)
      refresh()
      toast.success('已移除项目，原仓库未改动')
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Window title="移除项目" locked={busy}>
      <form onSubmit={run}>
        <div className="form-body">
          <div className="notice">
            <TriangleAlert />
            将永久删除此项目在 DevLoop 里的进度、项目笔记和复盘。通用笔记和原始 Git 目录会保留。
          </div>
          <label>
            输入项目名 {p.name} 确认
            <input value={name} onChange={(e) => set(e.target.value)} />
          </label>
          {error && <ErrorBox error={error} />}
        </div>
        <Footer submit="确认移除" busy={busy} danger disabled={name !== p.name} />
      </form>
    </Window>
  )
}

function Help() {
  return (
    <Window title="使用帮助">
      <div className="form-body">
        <div className="help-entry">
          <FileCode2 />
          <div>
            <b>从一个改动开始</b>
            <p>接入 Git 根目录，在「代码变更」中切换到工作区或某次提交，检查勾选的文本。</p>
          </div>
        </div>
        <div className="help-entry">
          <GraduationCap />
          <div>
            <b>复盘并保存理解</b>
            <p>选择本地复盘或 DeepSeek 出题。先回答，再看依据。自评或点评后会安排下次练习。</p>
          </div>
        </div>
        <div className="help-entry">
          <ClipboardList />
          <div>
            <b>随时接续</b>
            <p>收工前记录进度。下次打开时，工作台会核对分支、提交和工作区差异，支持复制上下文。</p>
          </div>
        </div>
        <div className="keygrid">
          {[
            ['快速搜索', 'Ctrl K'],
            ['收起侧栏', 'Ctrl B'],
            ['新建笔记', 'N'],
            ['选择改动', 'R'],
            ['保存表单', 'Ctrl Enter'],
            ['使用帮助', '?'],
          ].map(([label, key]) => (
            <div className="row between" key={key}>
              {label}
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </Window>
  )
}

export function Modals({ modal: m }: { modal: Modal }) {
  switch (m.type) {
    case 'add':
      return <AddProject />
    case 'remove':
      return <RemoveProject />
    case 'note':
      return <EditNote seed={m.seed} />
    case 'record':
      return <Record seed={m.seed} />
    case 'ask':
      return <Ask notes={m.notes} question={m.question} />
    case 'search':
      return <Palette />
    case 'help':
      return <Help />
    case 'replay':
      return <Replay />
  }
}
