import { useState } from 'react'
import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookPlus,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  FileCode2,
  FileText,
  GraduationCap,
  History,
  RefreshCcw,
  ScanLine,
  SquarePen,
  TriangleAlert,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from './context'
import { api, message, useResource } from './api'
import { dateTime, scoreLabel } from './workflow'
import {
  Diff,
  Empty,
  ErrorBox,
  FileTitle,
  ModelWait,
  Pager,
  Skeleton,
  Spin,
  Stamp,
  Tags,
} from './parts'
import type { Attempt, Note, Page, Review, ReviewItem } from './types'

export function Coach() {
  const { nav, project, go } = useApp()
  return (
    <>
      <div className="page-title">
        <h1>复盘教练</h1>
        {project && (
          <div className="actions">
            <button className="button primary" onClick={() => go('changes')}>
              <ScanLine />
              复盘改动
            </button>
          </div>
        )}
      </div>
      {nav.id ? <Lesson key={nav.id} id={nav.id} /> : <ReviewList />}
    </>
  )
}

function ReviewList() {
  const { project, tick, refresh, go, dueTotal, show } = useApp()
  const [only, setOnly] = useState(false)
  const [page, setPage] = useState(1)
  const { data, error } = useResource<Page<ReviewItem>>(
    project ? `/reviews?projectId=${project.id}&page=${page}&due=${only}&pageSize=12` : null,
    tick,
  )
  if (!project)
    return (
      <Empty
        title="先接入一个项目"
        body="根据实际代码变化练习，记录自己理解不够清楚的地方。"
        icon={<GraduationCap />}
      >
        <button className="button" onClick={() => show({ type: 'add' })}>
          接入项目
        </button>
      </Empty>
    )
  return (
    <>
      <div className="tabs">
        <button
          className={!only ? 'selected' : ''}
          onClick={() => {
            setOnly(false)
            setPage(1)
          }}
        >
          全部复盘
        </button>
        <button
          className={only ? 'selected' : ''}
          onClick={() => {
            setOnly(true)
            setPage(1)
          }}
        >
          待复习 <span className="count">{dueTotal}</span>
        </button>
        <span className="muted end ellipsis">{project.name}</span>
      </div>
      {error ? (
        <ErrorBox error={error} retry={refresh} />
      ) : !data ? (
        <Skeleton />
      ) : data.total ? (
        <>
          <div className="review-list">
            {data.items.map((r) => (
              <button className="review-row" key={r.id} onClick={() => go('coach', r.id)}>
                <div className="review-main">
                  <div className="row">
                    <strong>{r.title}</strong>
                    <span className="micro-tag">{r.mode === 'local' ? '本地' : 'DeepSeek'}</span>
                  </div>
                  <p>{r.question}</p>
                  <div className="row muted">
                    <Stamp value={r.created} />·{' '}
                    {r.count ? `练习 ${r.count} 次 · ${scoreLabel[r.lastRating!]}` : '未作答'}
                  </div>
                </div>
                <span className={'review-due ' + (new Date(r.due) <= new Date() ? 'active' : '')}>
                  <AlarmClock />
                  {new Date(r.due) <= new Date() ? '待复习' : dateTime(r.due)}
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
          <Pager page={page} set={setPage} total={data.total} size={12} />
        </>
      ) : (
        <Empty
          title={only ? '到期的练习已完成' : '还没有复盘'}
          body="选一处改动，试着预测行为，再对照代码验证。"
          icon={<GraduationCap />}
        >
          <button className="button" onClick={() => go('changes')}>
            选择改动
            <ArrowRight />
          </button>
        </Empty>
      )}
    </>
  )
}

function Lesson({ id }: { id: string }) {
  const { go, tick, refresh, project } = useApp()
  const { data, error } = useResource<Review>(`/reviews/${id}`, tick)
  return (
    <div className="lesson">
      <button className="link back" onClick={() => go('coach')}>
        <ArrowLeft />
        全部复盘
      </button>
      {error ? (
        <ErrorBox error={error} retry={refresh} />
      ) : !data ? (
        <Skeleton height={300} />
      ) : data.projectId !== project?.id ? (
        <Empty title="这条复盘属于另一个项目">
          <button className="button" onClick={() => go('coach', id, data.projectId)}>
            切换到对应项目
          </button>
        </Empty>
      ) : (
        <Practice r={data} />
      )}
    </div>
  )
}

function Practice({ r }: { r: Review }) {
  const { config, refresh, show, due, go, project } = useApp()
  const [answer, setAnswer] = useState('')
  const [reveal, setReveal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState<Attempt & { due: string }>()
  const [preview, setPreview] = useState(false)
  async function submit(rating?: number) {
    if (!answer.trim() || busy) return
    setProblem('')
    setBusy(true)
    try {
      const response = await api<Attempt & { due: string }>(`/reviews/${r.id}/attempts`, {
        mode: rating ? 'self' : 'deepseek',
        answer,
        confirmed: !rating,
        rating,
      })
      setDone(response)
      setReveal(true)
      refresh()
      toast.success('已保存本次练习')
    } catch (e) {
      setProblem(message(e))
    } finally {
      setBusy(false)
    }
  }
  const next = due.find((d) => d.id !== r.id)
  const memo = () =>
    show({
      type: 'note',
      seed: {
        projectId: r.projectId,
        reviewId: r.id,
        title: r.title,
        tags: r.tags,
        source: `${project?.name} · ${r.citation.path} · ${r.ref === 'worktree' ? '工作区 ' + r.head.slice(0, 8) : r.ref.slice(0, 8)}`,
        body: [
          `## ${r.question}`,
          r.expected,
          '## 代码依据',
          r.citation.path + '\n\n~~~\n' + r.citation.quote + '\n~~~',
          ...(done ? ['## 我的回答', done.answer, done.feedback] : []),
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
    })
  return (
    <>
      {r.fresh !== true && (
        <div className="notice">
          <TriangleAlert />
          当前版本与题目记录不一致或暂时不可读。练习只依据保存时的差异。
        </div>
      )}
      <div className="lesson-grid">
        <div>
          <div className="row meta">
            <span className="micro-tag">{r.mode === 'local' ? '本地模板' : 'DeepSeek'}</span>
            <Stamp value={r.created} />
            <span className="mono">{r.ref === 'worktree' ? '工作区' : r.ref.slice(0, 7)}</span>
          </div>
          <h2>{r.title}</h2>
          <Tags tags={r.tags} />
          <p className="question">{r.question}</p>
          {!done ? (
            <>
              <textarea
                className="response"
                placeholder="写下你的判断和理由，或者先说说哪里没想明白…"
                aria-label="我的回答"
                value={answer}
                maxLength={4000}
                disabled={busy}
                onChange={(e) => setAnswer(e.target.value)}
              />
              {problem && <ErrorBox error={problem} />}
              {busy && !reveal && (
                <ModelWait>可以切换页面。成功后可在本题的作答记录里查看点评。</ModelWait>
              )}
              {!reveal ? (
                <>
                  <div className="actions answer-actions">
                    <button className="button" onClick={() => setReveal(true)} disabled={busy}>
                      查看参考思路并自评
                    </button>
                    {config.configured && (
                      <button
                        className="button primary"
                        disabled={!answer.trim() || busy}
                        onClick={() => submit()}
                      >
                        {busy ? <Spin /> : <GraduationCap />}
                        {busy ? '正在点评…' : '发送给 DeepSeek 点评'}
                      </button>
                    )}
                  </div>
                  {config.configured && (
                    <p className="context-info">
                      点评会发送题目、你的回答和{' '}
                      <button className="link" onClick={() => setPreview(!preview)}>
                        {r.evidence.length} 份已选代码差异
                      </button>
                      。
                    </p>
                  )}
                  {preview && (
                    <div className="evidence-preview">
                      {r.evidence.map((e) => (
                        <pre key={e.path}>{e.path + '\n' + e.patch}</pre>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </>
          ) : (
            <div className="result-box">
              <span className="verified">
                <CheckCheck />
                {done.mode === 'self' ? '自评' : 'DeepSeek 点评'} · {scoreLabel[done.rating]}
              </span>
              <p>{done.feedback || done.answer}</p>
              {done.followUp && (
                <p>
                  <b>想一想</b>　{done.followUp}
                </p>
              )}
              <small>
                <AlarmClock />
                下次复习 {dateTime(done.due)}
              </small>
            </div>
          )}
          {reveal && (
            <div className="reference">
              <h3>参考思路</h3>
              <p>{r.expected}</p>
              <blockquote>
                <span>{r.citation.path}</span>
                <code>{r.citation.quote}</code>
              </blockquote>
              {!done ? (
                <>
                  <p className="muted">写下自己的理解，再自评。结果仅用于安排下次复习。</p>
                  <div className="ratings">
                    {scoreLabel.slice(1).map((label, i) => (
                      <button
                        className="button small"
                        disabled={busy || !answer.trim()}
                        key={label}
                        onClick={() => submit(i + 1)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="actions">
                  <button className="button primary" onClick={memo}>
                    <BookPlus />
                    保存为笔记
                  </button>
                  {next ? (
                    <button className="button" onClick={() => go('coach', next.id)}>
                      下一题
                      <ArrowRight />
                    </button>
                  ) : (
                    <button
                      className="button"
                      onClick={() => {
                        setDone(undefined)
                        setReveal(false)
                        setAnswer('')
                        setPreview(false)
                      }}
                    >
                      <RefreshCcw />
                      再练一次
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="attempts">
            <div className="section-title">
              <History />
              <h3>作答记录</h3>
              <span className="count">{r.count}</span>
            </div>
            {r.attempts.length === 0 ? (
              <p className="muted">提交后会根据本次表现安排复习。</p>
            ) : (
              r.attempts.map((a) => (
                <details key={a.id}>
                  <summary>
                    {dateTime(a.created)} · {a.mode === 'self' ? '自评' : 'DeepSeek'} ·{' '}
                    {scoreLabel[a.rating]}
                  </summary>
                  <p>{a.answer}</p>
                  {a.feedback && <p>{a.feedback}</p>}
                  {a.followUp && <p>{a.followUp}</p>}
                </details>
              ))
            )}
          </div>
        </div>
        <div className="source-pane">
          <div className="section-title">
            <FileCode2 />
            <h3>代码依据</h3>
          </div>
          {r.evidence.map((e) => (
            <div className="diff-frame" key={e.path}>
              <FileTitle path={e.path} />
              <Diff
                patch={e.patch}
                quote={r.citation.path === e.path ? r.citation.quote : undefined}
              />
            </div>
          ))}
          {reveal && (
            <>
              <div className="section-title">
                <ClipboardList />
                <h3>复盘摘要</h3>
              </div>
              <p>{r.summary}</p>
              <p>{r.next}</p>
              <div className="actions">
                {!done && (
                  <button className="button small" onClick={memo}>
                    <BookPlus />
                    存为笔记
                  </button>
                )}
                {r.fresh && (
                  <button
                    className="button small"
                    onClick={() =>
                      show({
                        type: 'record',
                        seed: { title: r.title, body: r.summary, next: r.next },
                      })
                    }
                  >
                    <SquarePen />
                    记录进度
                  </button>
                )}
              </div>
              <RelatedNotes review={r} />
            </>
          )}
        </div>
      </div>
    </>
  )
}

function RelatedNotes({ review }: { review: Review }) {
  const { go, tick } = useApp()
  const query = Array.from([...review.tags, review.title, review.citation.path].join(' '))
    .slice(0, 180)
    .join('')
  const { data } = useResource<Page<Note>>(
    `/notes?scope=context&projectId=${review.projectId}&q=${encodeURIComponent(query)}&pageSize=4`,
    tick,
  )
  if (!data?.items.length) return null
  return (
    <>
      <div className="section-title">
        <BookOpen />
        <h3>相关笔记</h3>
      </div>
      <div className="recent-notes">
        {data.items.slice(0, 3).map((n) => (
          <button key={n.id} onClick={() => go('library', n.id)}>
            <FileText />
            <div>
              <strong>{n.title}</strong>
              <small>
                {n.reviewId === review.id ? '本题笔记' : n.projectId ? '当前项目' : '通用笔记'}
              </small>
            </div>
            <ChevronRight className="end" />
          </button>
        ))}
      </div>
    </>
  )
}
