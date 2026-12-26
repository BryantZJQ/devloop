import { useEffect, useState } from 'react'
import {
  BookOpen,
  ChevronLeft,
  Download,
  FileText,
  GraduationCap,
  MessageSquareText,
  Plus,
  Search,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { toast } from 'sonner'
import { useApp } from './context'
import { api, message, useDebounce, useResource } from './api'
import { download, relativeTime } from './workflow'
import {
  Copy,
  Empty,
  ErrorBox,
  IconTip,
  ModelWait,
  Pager,
  Skeleton,
  Spin,
  Stamp,
  Tags,
} from './parts'
import type { Note, Page } from './types'

export function Library() {
  const { tick, project, projects, refresh, go, nav, show, config } = useApp()
  const [input, setInput] = useState('')
  const query = useDebounce(input.trim())
  const [terms, selectTerms] = useState<{ query: string; words: string[]; picked: string[] }>()
  const [expanding, loading] = useState(false)
  const expansion = terms?.query === query && query === input.trim() ? terms : undefined
  const search = expansion?.picked.join(' ') || query
  const [scope, setScope] = useState(project ? 'context' : 'personal')
  const [page, setPage] = useState(1)
  const { data, error } = useResource<Page<Note>>(
    `/notes?scope=${scope}&q=${encodeURIComponent(search)}&projectId=${project?.id || ''}&page=${page}&pageSize=12`,
    tick,
  )
  const loaded = data?.items.find((n) => n.id === nav.id)
  const extra = useResource<Note>(nav.id && !loaded ? '/notes/' + nav.id : null, tick)
  const current = nav.id ? loaded || extra.data : data?.items[0]
  const [removing, confirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const reset = () => {
    setPage(1)
    if (nav.id) go('library')
  }
  useEffect(() => {
    confirm(false)
  }, [current?.id])
  async function expand() {
    if (!query || expanding || query !== input.trim()) return
    loading(true)
    reset()
    try {
      const result = await api<{ terms: string[] }>('/search-terms', {
        question: query,
        confirmed: true,
      })
      selectTerms({ query, words: result.terms, picked: result.terms })
    } catch (e) {
      toast.error(message(e))
    } finally {
      loading(false)
    }
  }
  const create = () =>
    show({
      type: 'note',
      seed:
        scope === 'personal'
          ? { projectId: null }
          : scope === 'project'
            ? { projectId: project?.id }
            : undefined,
    })
  async function remove() {
    setBusy(true)
    try {
      await api('/notes/' + current!.id, {}, 'DELETE')
      confirm(false)
      go('library')
      setPage(1)
      refresh()
      toast.success('笔记已删除')
    } catch (e) {
      toast.error(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="page-title">
        <div className="namegroup">
          <h1>知识库</h1>
          {data && <span className="count">{data.total}</span>}
        </div>
        <div className="actions">
          <button
            className="button"
            disabled={!data?.total}
            onClick={() => show({ type: 'ask', notes: data!.items, question: input })}
          >
            <MessageSquareText />
            问笔记
          </button>
          <button className="button primary" onClick={create}>
            <Plus />
            新建笔记
          </button>
        </div>
      </div>
      <div className="tabs filters">
        {[
          [...(project ? ['context', '当前与通用'] : ['personal', '通用笔记'])],
          ...(project
            ? [
                ['project', '仅此项目'],
                ['personal', '通用笔记'],
              ]
            : []),
          ['all', '全部项目'],
        ].map(([key, text]) => (
          <button
            key={key}
            className={key === scope ? 'selected' : ''}
            onClick={() => {
              setScope(key)
              reset()
            }}
          >
            {text}
          </button>
        ))}
      </div>
      <div className={'notebook ' + (nav.id ? 'reading' : '')}>
        <div className="note-list">
          <div className="search-field">
            <Search />
            <input
              type="search"
              aria-label="搜索笔记"
              placeholder="搜索标题、标签、正文"
              value={input}
              maxLength={200}
              onChange={(e) => {
                setInput(e.target.value)
                selectTerms(undefined)
                reset()
              }}
            />
          </div>
          {config.configured && query.length >= 2 && query === input.trim() && (
            <div className="expansion">
              {expansion ? (
                <>
                  <div className="row between">
                    <small>点选关键词调整结果</small>
                    <button
                      className="link"
                      onClick={() => {
                        selectTerms(undefined)
                        reset()
                      }}
                    >
                      还原搜索
                    </button>
                  </div>
                  <div className="terms">
                    {expansion.words.map((word) => (
                      <button
                        key={word}
                        aria-pressed={expansion.picked.includes(word)}
                        onClick={() => {
                          reset()
                          selectTerms({
                            ...expansion,
                            picked: expansion.picked.includes(word)
                              ? expansion.picked.filter((p) => p !== word)
                              : [...expansion.picked, word],
                          })
                        }}
                      >
                        {word}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <button className="link" disabled={expanding} onClick={expand}>
                    {expanding ? <Spin /> : <Search />}
                    {expanding ? '正在找关键词…' : '发给 DeepSeek 拓展搜索'}
                  </button>
                  <small>仅发送上面的搜索词，不含笔记。</small>
                  {expanding && <ModelWait>可以继续浏览笔记或修改本地搜索词。</ModelWait>}
                </>
              )}
            </div>
          )}
          {error ? (
            <ErrorBox error={error} retry={refresh} />
          ) : !data ? (
            <Skeleton />
          ) : data.total === 0 ? (
            <Empty
              title={query ? '没有匹配的笔记' : '这里还没有笔记'}
              body={
                query
                  ? '试试短一点的关键词，或切换到全部项目。'
                  : '新建笔记，或导入截图、文档和文字。'
              }
              icon={<BookOpen />}
            >
              {query ? (
                <button
                  className="button"
                  onClick={() => {
                    setInput('')
                    selectTerms(undefined)
                    reset()
                  }}
                >
                  清除搜索
                </button>
              ) : (
                <button className="button" onClick={create}>
                  添加笔记
                </button>
              )}
            </Empty>
          ) : (
            <>
              {data.items.map((n) => (
                <button
                  key={n.id}
                  className={'note-row ' + (n.id === current?.id ? 'selected' : '')}
                  onClick={() => go('library', n.id)}
                >
                  <strong>
                    <FileText />
                    <span>{n.title}</span>
                  </strong>
                  <span className="preline">
                    {n.body
                      .replace(/[#*>~]/g, ' ')
                      .trim()
                      .slice(0, 150)}
                  </span>
                  <small>
                    {n.projectId ? projects.find((p) => p.id === n.projectId)?.name : '通用笔记'} ·{' '}
                    {relativeTime(n.updated)}
                  </small>
                </button>
              ))}
              <Pager page={page} set={setPage} total={data.total} size={12} />
            </>
          )}
        </div>
        <div className="note-detail" key={current?.id}>
          <button className="link mobile" onClick={() => go('library')}>
            <ChevronLeft />
            笔记列表
          </button>
          {extra.error && nav.id && !loaded ? (
            <ErrorBox error={extra.error} />
          ) : !current ? (
            nav.id ? (
              <Skeleton />
            ) : null
          ) : (
            <>
              <div className="row between">
                <span className="meta">
                  <Stamp value={current.updated} /> 更新
                </span>
                <div className="actions">
                  <button
                    className="quiet small"
                    onClick={() => show({ type: 'note', seed: current })}
                  >
                    <SquarePen />
                    编辑
                  </button>
                  <IconTip label="导出 Markdown">
                    <button
                      className="iconbutton"
                      aria-label="导出笔记"
                      onClick={() =>
                        download(
                          current.title + '.md',
                          '# ' + current.title + '\n\n' + current.body + '\n\n' + current.source,
                        )
                      }
                    >
                      <Download />
                    </button>
                  </IconTip>
                  <IconTip label="删除笔记">
                    <button
                      className="iconbutton"
                      aria-label="删除笔记"
                      onClick={() => confirm(true)}
                    >
                      <Trash2 />
                    </button>
                  </IconTip>
                </div>
              </div>
              {removing && (
                <div className="errorbox">
                  <span>删除后不能恢复，确认删除这条笔记？</span>
                  <button className="button danger small" onClick={remove} disabled={busy}>
                    确认删除
                  </button>
                  <button
                    className="iconbutton"
                    aria-label="取消删除"
                    onClick={() => confirm(false)}
                  >
                    <X />
                  </button>
                </div>
              )}
              <h2>{current.title}</h2>
              <Tags tags={current.tags} />
              <div className="prose">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    a: ({ href, children }) =>
                      /^https?:\/\//i.test(href || '') ? (
                        <a href={href} target="_blank" rel="noreferrer">
                          {children}
                        </a>
                      ) : (
                        <span>{children}</span>
                      ),
                    img: ({ alt }) => <i>{alt || '图片'}</i>,
                  }}
                >
                  {current.body}
                </ReactMarkdown>
              </div>
              {current.source && (
                <div className="origin">
                  来源　
                  {/^https?:\/\//i.test(current.source) ? (
                    <a target="_blank" rel="noopener noreferrer" href={current.source}>
                      {current.source}
                    </a>
                  ) : (
                    current.source
                  )}
                </div>
              )}
              <div className="actions">
                <Copy text={current.body} label="复制正文" className="button small" />
                <button
                  className="button small"
                  onClick={() => show({ type: 'ask', notes: [current], question: '' })}
                >
                  <MessageSquareText />
                  问这条笔记
                </button>
                {current.reviewId && (
                  <button
                    className="button small"
                    onClick={() => go('coach', current.reviewId!, current.projectId || undefined)}
                  >
                    <GraduationCap />
                    回看复盘
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
