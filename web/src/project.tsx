import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Code2,
  FileText,
  FolderGit2,
  GitCommitHorizontal,
  History as HistoryIcon,
  Layers3,
  Play,
  Plus,
  ScanLine,
  SquarePen,
  TriangleAlert,
} from 'lucide-react'
import { useApp } from './context'
import { api, message, useResource } from './api'
import {
  Branch,
  CopyContext,
  Diff,
  Empty,
  ErrorBox,
  FileTitle,
  ModelWait,
  Pager,
  ProgressPanel,
  Skeleton,
  Spin,
  Stamp,
} from './parts'
import type {
  Note,
  Page,
  Preview,
  Progress,
  ProgressSeed,
  Review,
  Snapshot,
  Workspace,
} from './types'
import { relativeTime } from './workflow'

export function ProjectView() {
  const { workspace: w, workspaceError, nav, go, show, project, refresh } = useApp()
  const s = w?.snapshot
  const inChanges = nav.view === 'changes'
  const ref = inChanges && nav.id && nav.id !== 'draft' ? nav.id : s?.defaultRef
  const useDefault = ref === s?.defaultRef
  const other = useResource<Preview>(
    s && nav.view !== 'history' && !useDefault
      ? `/projects/${project!.id}/changes?ref=${encodeURIComponent(ref || '')}`
      : null,
    useApp().tick,
  )
  if (workspaceError) return <ErrorBox error={workspaceError} retry={refresh} />
  if (!w) return <Skeleton height={260} />
  const changes = useDefault ? { data: w.preview, error: w.previewError } : other
  return (
    <>
      <div className="page-title">
        <div className="namegroup">
          <h1 title={w.project.name}>{w.project.name}</h1>
          {s && <Branch name={s.branch} />}
        </div>
        <div className="actions">
          <button className="button" onClick={() => show({ type: 'record' })} disabled={!s}>
            <SquarePen />
            记录进度
          </button>
          {!inChanges && (
            <button className="button primary" onClick={() => go('changes')} disabled={!s}>
              <ScanLine />
              复盘改动
            </button>
          )}
        </div>
      </div>
      <div className="tabs">
        <button className={nav.view === 'work' ? 'selected' : ''} onClick={() => go('work')}>
          概览
        </button>
        <button className={inChanges ? 'selected' : ''} onClick={() => go('changes')}>
          代码变更{s && s.changed > 0 && <span className="count">{s.changed}</span>}
        </button>
        <button className={nav.view === 'history' ? 'selected' : ''} onClick={() => go('history')}>
          进度记录
        </button>
      </div>
      {w.error && <ErrorBox error={w.error} retry={refresh} />}
      {inChanges ? (
        s && (
          <ChangeSelector
            key={ref}
            w={w}
            s={s}
            chosenRef={ref || ''}
            changes={changes.data}
            error={changes.error}
          />
        )
      ) : nav.view === 'history' ? (
        <History workspace={w} />
      ) : (
        <Overview w={w} changes={changes.data} error={changes.error} />
      )}
    </>
  )
}

function Overview({ w, changes, error }: { w: Workspace; changes?: Preview; error?: string }) {
  const { tick, go, show, due, dueTotal, refresh, config } = useApp()
  const s = w.snapshot
  const { data: notes, error: noteError } = useResource<Page<Note>>(
    `/notes?scope=project&projectId=${w.project.id}&pageSize=4`,
    tick,
  )
  const file = changes?.files[0]
  return (
    <div className="overview">
      <div className="column maincol">
        <section>
          <div className="section-title">
            <HistoryIcon />
            <h3>上次进度</h3>
          </div>
          <ProgressPanel
            workspace={w}
            onDraft={config.configured && file ? () => go('changes', 'draft') : undefined}
            onEdit={() => show({ type: 'record' })}
            onOpen={() => go('history', w.lastRecord?.id)}
          />
        </section>
        {s && (
          <section>
            <div className="section-title">
              <Code2 />
              <h3>{s.changed ? '未提交的改动' : '最近一次提交'}</h3>
              <button className="link end" onClick={() => go('changes')}>
                查看全部
                <ChevronRight />
              </button>
            </div>
            {error ? (
              <ErrorBox error={error} retry={refresh} />
            ) : !changes ? (
              <Skeleton />
            ) : file ? (
              <div className="diff-frame">
                <button className="diff-head" onClick={() => go('changes')}>
                  <FileTitle path={file.path} added={file.added} removed={file.removed} />
                </button>
                <Diff patch={file.patch} limit={8} />
                {w.project.sample === 1 && (
                  <button className="replay-row" onClick={() => show({ type: 'replay' })}>
                    <Play />
                    运行价格对照实验
                    <ArrowRight />
                  </button>
                )}
              </div>
            ) : (
              <div className="subtle-box">
                没有可显示的文本差异。{s.untracked > 0 ? '未跟踪的文件不会自动读取。' : ''}
              </div>
            )}
          </section>
        )}
        {s && s.commits.length > 0 && (
          <section>
            <div className="section-title">
              <GitCommitHorizontal />
              <h3>最近提交</h3>
            </div>
            <div className="commits">
              {s.commits.slice(0, 5).map((c) => (
                <button key={c.sha} onClick={() => go('changes', c.sha)}>
                  <span className="node" />
                  <span className="ellipsis">{c.title}</span>
                  <span className="mono">{c.sha.slice(0, 7)}</span>
                  <Stamp value={c.date} />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <div className="column sidecol">
        <section>
          <div className="section-title">
            <Layers3 />
            <h3>待复习</h3>
            <span className="count">{dueTotal}</span>
          </div>
          <div className="study-block">
            <div className="study-top">
              <StudyArt />
              <div className="mini-label">{dueTotal ? '今日练习' : '复盘教练'}</div>
              <h2>{due[0]?.title || '暂时没有到期的题目'}</h2>
            </div>
            <p>{due[0]?.question || '选一处代码改动，试着用自己的话讲明白。'}</p>
            <button
              className="study-link"
              onClick={() => (dueTotal ? go('coach', due[0].id) : go('changes'))}
            >
              {dueTotal ? '开始复习' : '挑选改动'}
              <ArrowRight />
            </button>
          </div>
        </section>
        <section>
          <div className="section-title">
            <BookOpen />
            <h3>项目笔记</h3>
            <button
              className="iconbutton end"
              aria-label="新建项目笔记"
              onClick={() => show({ type: 'note', seed: { projectId: w.project.id } })}
            >
              <Plus />
            </button>
          </div>
          {noteError ? (
            <ErrorBox error={noteError} />
          ) : !notes ? (
            <Skeleton />
          ) : notes.total ? (
            <>
              <div className="recent-notes">
                {notes.items.map((n) => (
                  <button key={n.id} onClick={() => go('library', n.id)}>
                    <FileText />
                    <div>
                      <strong>{n.title}</strong>
                      <small>{n.tags.slice(0, 2).join(' · ') || relativeTime(n.updated)}</small>
                    </div>
                    <ChevronRight className="end" />
                  </button>
                ))}
              </div>
              <button className="link" onClick={() => go('library')}>
                查看知识库
                <ArrowRight />
              </button>
            </>
          ) : (
            <button
              className="subtle-box"
              onClick={() => show({ type: 'note', seed: { projectId: w.project.id } })}
            >
              <Plus />
              记录第一条项目笔记
            </button>
          )}
        </section>
        {s && (
          <section className="repo-meta">
            <div className="section-title">
              <FolderGit2 />
              <h3>仓库信息</h3>
            </div>
            <dl>
              <dt>当前版本</dt>
              <dd className="mono">{s.head.slice(0, 9) || '尚无提交'}</dd>
              <dt>已跟踪改动</dt>
              <dd>{s.changed} 个文件</dd>
              <dt>未跟踪条目</dt>
              <dd>{s.untracked} 项</dd>
            </dl>
          </section>
        )}
      </div>
    </div>
  )
}

function StudyArt() {
  return (
    <svg className="study-art" width="94" height="80" viewBox="0 0 94 80" fill="none" aria-hidden>
      <path
        d="M19 21 52 7q4-2 6 2l16 38q2 4-2 6L39 67q-4 2-6-2L17 27q-2-4 2-6Z"
        fill="var(--blue-bg)"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="27"
        y="14"
        width="42"
        height="53"
        rx="5"
        fill="var(--surface)"
        stroke="currentColor"
        strokeWidth="1.5"
        transform="rotate(-4 27 14)"
      />
      <g transform="rotate(13 57 42)">
        <rect x="37" y="17" width="42" height="53" rx="5" fill="currentColor" />
        <path
          d="M46 51h23m-23 6h14M52 30l-5 5 5 5m12-10 5 5-5 5m-4-13-4 16"
          stroke="#fff"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}

function ChangeSelector({
  w,
  s,
  chosenRef,
  changes,
  error,
}: {
  w: Workspace
  s: Snapshot
  chosenRef: string
  changes?: Preview
  error?: string
}) {
  const { config, go, refresh, show, nav } = useApp()
  const [selected, setSelected] = useState<string[]>([])
  const [pending, setPending] = useState('')
  const busy = !!pending
  const drafting = nav.id === 'draft' && config.configured
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const [problem, setProblem] = useState('')
  const seen = useRef(false)
  useEffect(() => {
    if (!changes) return
    setSelected(seen.current ? [] : changes.files.slice(0, 1).map((f) => f.path))
    setProblem(seen.current ? '改动已刷新，请重新勾选要使用的文件。' : '')
    seen.current = true
  }, [changes?.preview])
  const files = changes?.files || []
  const chosen = files.filter((f) => selected.includes(f.path))
  const length = chosen.reduce((n, f) => n + f.patch.length, 0)
  const disabled =
    !changes || !chosen.length || length > 32000 || busy || changes.version !== s.version
  const choice = (name: string) => {
    setProblem('')
    setSelected((list) =>
      list.includes(name)
        ? list.filter((p) => p !== name)
        : list.length < 8
          ? [...list, name]
          : list,
    )
  }

  async function start(mode: 'local' | 'deepseek' | 'draft') {
    if (disabled || !changes) return
    setPending(mode)
    setProblem('')
    try {
      const base = `/projects/${w.project.id}`
      const selection = {
        confirmed: mode !== 'local',
        version: changes.version,
        preview: changes.preview,
        ref: chosenRef,
        paths: chosen.map((f) => f.path),
      }
      if (mode === 'draft') {
        const seed = await api<ProgressSeed>(base + '/drafts', selection)
        if (active.current) show({ type: 'record', seed })
      } else {
        const review = await api<Review>(base + '/reviews', { mode, ...selection })
        refresh()
        if (active.current) go('coach', review.id)
      }
    } catch (e) {
      setProblem(message(e))
    } finally {
      setPending('')
    }
  }
  return (
    <section>
      <div className="toolbar">
        <h2>{drafting ? '选择用于进度草稿的改动' : '选择复盘范围'}</h2>
        <select
          className="ref-select"
          disabled={busy || drafting}
          value={chosenRef}
          onChange={(e) => go('changes', e.target.value)}
          aria-label="比较范围"
        >
          <option value="worktree">工作区 · {s.changed} 项已跟踪改动</option>
          {s.commits.map((c) => (
            <option key={c.sha} value={c.sha}>
              {c.sha.slice(0, 7)} · {c.title}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <ErrorBox error={error} retry={refresh} />
      ) : !changes ? (
        <Skeleton height={250} />
      ) : (
        <>
          <p className="context-info">
            已跟踪的文本差异 · 最多选 8 个文件。
            {s.untracked > 0 && ` ${s.untracked} 个未跟踪条目未读取。`}
            {changes.excluded > 0 && ` 已略过 ${changes.excluded} 个敏感、非文本或超出上限的文件。`}
          </p>
          {!files.length ? (
            <Empty
              title="这次没有可复盘的文本"
              body="可以切换到最近一次提交，或在 Git 暂存新文件后刷新。"
              icon={<Code2 />}
            >
              {s.commits[0] && chosenRef === 'worktree' && (
                <button className="button" onClick={() => go('changes', s.head)}>
                  查看最近提交
                </button>
              )}
            </Empty>
          ) : (
            <div className="change-grid">
              <div className="file-list">
                <div className="section-title">
                  <h3>变更文件</h3>
                  <span className="count">{files.length}</span>
                  <button
                    className="link end"
                    disabled={busy}
                    onClick={() =>
                      setSelected(selected.length ? [] : files.slice(0, 8).map((f) => f.path))
                    }
                  >
                    {selected.length ? '清空' : '选择前 8 项'}
                  </button>
                </div>
                {files.map((f) => (
                  <label key={f.path} className={selected.includes(f.path) ? 'picked' : ''}>
                    <input
                      type="checkbox"
                      checked={selected.includes(f.path)}
                      onChange={() => choice(f.path)}
                      disabled={busy || (!selected.includes(f.path) && selected.length >= 8)}
                    />
                    <span className="break">{f.path}</span>
                  </label>
                ))}
              </div>
              <div className="chosen">
                <div className="section-title">
                  <h3>发送预览</h3>
                  <span className="muted end">
                    {chosen.length} 个文件 · {length.toLocaleString()} 字符
                  </span>
                </div>
                {chosen.length ? (
                  chosen.map((f) => (
                    <div className="diff-frame" key={f.path}>
                      <FileTitle path={f.path} added={f.added} removed={f.removed} />
                      <Diff patch={f.patch} />
                      {f.truncated && (
                        <p className="context-info">长文本已截断或省略，仅包含当前预览片段。</p>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="subtle-box">勾选一个文件查看差异。</div>
                )}
                {length > 32000 && <ErrorBox error="超过 32,000 字符，请减少选择。" />}
                {changes.version !== s.version && (
                  <ErrorBox error="仓库在读取期间有变化，请刷新后重试。" retry={refresh} />
                )}
                {w.project.sample === 1 && chosenRef === 'worktree' && (
                  <button className="link" onClick={() => show({ type: 'replay' })}>
                    <Play />
                    运行示例对照实验
                  </button>
                )}
                <div className="consent">
                  <p>
                    {config.configured
                      ? '点击下方发送按钮，只将所选文件的相对路径和上方差异交给 DeepSeek。请先检查是否含有隐私或密钥。'
                      : '没有配置 DeepSeek 密钥。你仍可使用本地模板复盘和自评。'}
                  </p>
                  {problem && <ErrorBox error={problem} />}
                  {pending === 'deepseek' && (
                    <ModelWait>可以切换页面。题目生成后可在复盘教练里查看。</ModelWait>
                  )}
                  {pending === 'draft' && (
                    <ModelWait>请留在当前页面查看草稿。切换页面后草稿不会保存。</ModelWait>
                  )}
                  <div className="actions">
                    {drafting ? (
                      <button
                        className="button"
                        onClick={() => show({ type: 'record' })}
                        disabled={busy}
                      >
                        手动记录
                      </button>
                    ) : (
                      <button className="button" onClick={() => start('local')} disabled={disabled}>
                        {pending === 'local' && <Spin />}本地复盘
                      </button>
                    )}
                    {config.configured && chosenRef === s.defaultRef && (
                      <button
                        className={'button' + (drafting ? ' primary' : '')}
                        onClick={() => start('draft')}
                        disabled={disabled}
                      >
                        {pending === 'draft' ? <Spin /> : <SquarePen />}
                        {pending === 'draft'
                          ? '正在起草…'
                          : drafting
                            ? '发送给 DeepSeek 起草进度'
                            : '发送并起草进度'}
                      </button>
                    )}
                    {!drafting && config.configured && (
                      <button
                        className="button primary"
                        onClick={() => start('deepseek')}
                        disabled={disabled}
                      >
                        {pending === 'deepseek' ? <Spin /> : <ScanLine />}
                        {pending === 'deepseek' ? '正在生成题目…' : '发送给 DeepSeek 并出题'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function History({ workspace: w }: { workspace: Workspace }) {
  const { show, nav, tick, refresh } = useApp()
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState<string | undefined>(nav.id)
  const { data, error } = useResource<Page<Progress>>(
    `/projects/${w.project.id}/records?page=${page}&pageSize=10`,
    tick,
  )
  return (
    <section className="history">
      <div className="toolbar">
        <h2>进度记录</h2>
        <CopyContext w={w} label="复制当前上下文" />
      </div>
      {error ? (
        <ErrorBox error={error} retry={refresh} />
      ) : !data ? (
        <Skeleton />
      ) : !data.total ? (
        <Empty
          title="还没有进度记录"
          body="保存做过的事和下一步，回来时可快速接续。"
          icon={<ClipboardList />}
        />
      ) : (
        <>
          {data.items.map((r, i) => {
            const latest = i === 0 && page === 1
            const open = opened === r.id || (opened === undefined && latest)
            const fresh = w.snapshot?.version === r.version
            return (
              <article className="history-row" key={r.id}>
                <button
                  className="history-title"
                  onClick={() => setOpened(open ? '' : r.id)}
                  aria-expanded={open}
                >
                  {open ? <ChevronDown /> : <ChevronRight />}
                  <strong>{r.title}</strong>
                  <Stamp value={r.created} />
                </button>
                {open && (
                  <div className="record-detail">
                    <div className="row">
                      <Branch name={r.branch} />
                      <span className="mono muted">{r.head.slice(0, 8)}</span>
                      {fresh ? (
                        <span className="verified">
                          <Check />
                          版本一致
                        </span>
                      ) : (
                        <span className="warning">
                          <TriangleAlert />
                          历史版本 · 待核对
                        </span>
                      )}
                    </div>
                    {r.body && (
                      <>
                        <h4>已完成与决策</h4>
                        <p>{r.body}</p>
                      </>
                    )}
                    {r.next && (
                      <>
                        <h4>{fresh ? '下一步' : '当时的下一步'}</h4>
                        <p>{r.next}</p>
                      </>
                    )}
                    {r.evidence && (
                      <>
                        <h4>验证记录</h4>
                        <p>{r.evidence}</p>
                      </>
                    )}
                    <button
                      className="button small"
                      disabled={!w.snapshot}
                      onClick={() => show({ type: 'record', seed: r })}
                    >
                      <SquarePen />
                      以此更新进度
                    </button>
                  </div>
                )}
              </article>
            )
          })}
          <Pager page={page} set={setPage} total={data.total} size={10} />
        </>
      )}
    </section>
  )
}
