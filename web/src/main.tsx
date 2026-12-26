import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  ChevronRight,
  CircleHelp,
  FolderPlus,
  GraduationCap,
  LayoutDashboard,
  Menu,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import * as Tooltip from '@radix-ui/react-tooltip'
import { Toaster, toast } from 'sonner'
import { WorkspaceContext, type Shell } from './context'
import { useResource } from './api'
import { Badge, Empty, ErrorBox, IconTip, Skeleton } from './parts'
import {
  labels,
  type Modal,
  type Navigation,
  type Page,
  type Project,
  type ReviewItem,
  type Route,
  type Settings,
  type Workspace,
} from './types'
import { ProjectView } from './project'
import { Coach } from './coach'
import { Modals } from './modals'
import { Preferences } from './settings'
import './base.css'
import './views.css'
import './dialogs.css'
import './responsive.css'

const Library = lazy(async () => ({ default: (await import('./library')).Library }))

const routes = [
  { id: 'work', icon: LayoutDashboard },
  { id: 'library', icon: BookOpen },
  { id: 'coach', icon: GraduationCap },
] as const

function readRoute(): Navigation {
  const [view, id] = location.hash.substring(1).split('/')
  return { view: Object.hasOwn(labels, view) ? (view as Route) : 'work', id }
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="startup">
        <ErrorBox
          error="这个视图未能打开，请重新载入工作台。"
          retry={() => {
            location.hash = 'work'
            location.reload()
          }}
        />
      </div>
    ) : (
      this.props.children
    )
  }
}

function App() {
  const [stopped, setStopped] = useState(false)
  if (stopped)
    return (
      <div className="startup">
        <img src="/loop.svg" width={38} alt="DevLoop" />
        <h2>已请求停止本地服务</h2>
        <p>数据保留在本机，可以关闭此页。下次双击 Start-DevLoop.cmd 重新打开。</p>
        <button className="button" onClick={() => location.reload()}>
          重新连接
        </button>
      </div>
    )
  return <Workspace onStopped={() => setStopped(true)} />
}

function Workspace({ onStopped }: { onStopped: () => void }) {
  const [nav, setNav] = useState<Navigation>(readRoute)
  const [active, setActive] = useState(() => localStorage.getItem('project') || '')
  const [modal, show] = useState<Modal>()
  const [tick, bump] = useState(0)
  const [hidden, hide] = useState(() => localStorage.getItem('fold') === 'true')
  const [drawer, setDrawer] = useState(false)
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light')
  const content = useRef<HTMLElement>(null)
  const config = useResource<Settings>('/status', tick)
  const list = useResource<Page<Project>>('/projects?pageSize=100', tick)
  const projects = list.data?.items || []
  const project = projects.find((p) => p.id === active) || projects[0]
  const pid = project?.id
  const workspace = useResource<Workspace>(
    pid ? '/projects/' + pid + '?includeChanges=true' : null,
    tick,
  )
  const queue = useResource<Page<ReviewItem>>(
    pid ? '/reviews?projectId=' + pid + '&due=true&pageSize=5' : null,
    tick,
  )
  const refresh = useCallback(() => bump((t) => t + 1), [])
  const go = useCallback((view: Route, id?: string, selected?: string) => {
    setDrawer(false)
    show(undefined)
    if (selected) {
      localStorage.setItem('project', selected)
      setActive(selected)
    }
    setNav({ view, id })
    location.hash = view + (id ? '/' + id : '')
    content.current?.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme
    }
    apply()
    localStorage.setItem('theme', theme)
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    localStorage.setItem('fold', String(hidden))
  }, [hidden])
  useEffect(() => {
    document.title = labels[nav.view] + (project ? ' · ' + project.name : '') + ' — DevLoop'
  }, [nav, project])
  useEffect(() => {
    const changed = () => {
      show(undefined)
      setNav(readRoute())
    }
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing) return
      if (e.key === 'Escape') setDrawer(false)
      if (modal) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setDrawer(false)
        show({ type: 'search' })
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault()
        hide((h) => !h)
        return
      }
      if (
        (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]') ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return
      if (e.key === '?') show({ type: 'help' })
      if (e.key === 'n') show({ type: 'note' })
      if (e.key === 'r' && pid) go('changes')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go, modal, pid])
  useEffect(() => {
    const time = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !modal) refresh()
    }, 120000)
    const awake = () => {
      if (document.visibilityState === 'visible' && !modal) refresh()
    }
    document.addEventListener('visibilitychange', awake)
    return () => {
      clearInterval(time)
      document.removeEventListener('visibilitychange', awake)
    }
  }, [modal, refresh])

  if (!config.data || !list.data)
    return (
      <div className="startup">
        <img src="/loop.svg" width={38} alt="DevLoop" />
        {config.error || list.error ? (
          <ErrorBox error={config.error || list.error!} retry={() => location.reload()} />
        ) : (
          <Skeleton />
        )}
      </div>
    )
  const working = ['work', 'history', 'changes'].includes(nav.view)
  const loading = list.loading || workspace.loading
  const shell: Shell = {
    config: config.data,
    projects,
    project,
    workspace: workspace.data,
    workspaceError: workspace.error,
    loading,
    due: queue.data?.items || [],
    dueTotal: queue.data?.total || 0,
    nav,
    go,
    modal,
    show,
    refresh,
    tick,
    theme,
    setTheme,
  }
  const openAdd = () => {
    setDrawer(false)
    show({ type: 'add' })
  }
  return (
    <WorkspaceContext.Provider value={shell}>
      <div className={'shell' + (hidden ? ' folded' : '') + (drawer ? ' drawer-open' : '')}>
        {drawer && (
          <button className="shade" aria-label="关闭侧栏" onClick={() => setDrawer(false)} />
        )}
        <aside className="rail" aria-label="侧栏">
          <div className="brand">
            <img src="/loop.svg" alt="" width={27} />
            <strong>DevLoop</strong>
            <button
              className="iconbutton mobile"
              aria-label="收起菜单"
              onClick={() => setDrawer(false)}
            >
              <X />
            </button>
          </div>
          <button
            className="quickfind"
            onClick={() => {
              setDrawer(false)
              show({ type: 'search' })
            }}
          >
            <Search />
            <span>搜索或执行命令</span>
            <kbd>Ctrl K</kbd>
          </button>
          <nav>
            {routes.map(({ id, icon: Icon }) => (
              <button
                key={id}
                aria-current={(working && id === 'work') || nav.view === id ? 'page' : undefined}
                className={
                  'navitem ' + ((working && id === 'work') || nav.view === id ? 'active' : '')
                }
                onClick={() => go(id)}
              >
                <Icon />
                {labels[id]}
                {id === 'coach' && shell.dueTotal > 0 && (
                  <span className="count">{shell.dueTotal}</span>
                )}
              </button>
            ))}
          </nav>
          <div className="rail-group">
            <span>我的项目</span>
            <IconTip label="接入 Git 项目">
              <button aria-label="接入 Git 项目" className="iconbutton tiny" onClick={openAdd}>
                <Plus />
              </button>
            </IconTip>
          </div>
          <div className="projectlist">
            {projects.map((p) => (
              <button
                key={p.id}
                title={p.path}
                className={'navitem repo ' + (p.id === pid ? 'chosen' : '')}
                onClick={() => go('work', undefined, p.id)}
              >
                <Badge project={p} />
                <span className="ellipsis">{p.name}</span>
                {p.sample === 1 && <span className="demo-tag">示例</span>}
              </button>
            ))}
            <button className="navitem add-project" onClick={openAdd}>
              <FolderPlus />
              接入项目
            </button>
          </div>
          <div className="rail-bottom">
            <button
              aria-current={nav.view === 'settings' ? 'page' : undefined}
              className={'navitem ' + (nav.view === 'settings' ? 'active' : '')}
              onClick={() => go('settings')}
            >
              <Settings2 />
              设置
            </button>
            <button className="navitem" onClick={() => show({ type: 'help' })}>
              <CircleHelp />
              使用帮助<kbd>?</kbd>
            </button>
            <div className="profile">
              <span className="avatar">D</span>
              <span>
                <b>个人工作区</b>
                <small>本机存储</small>
              </span>
              <span className="status-dot" />
            </div>
          </div>
        </aside>
        <div className="stage">
          <header className="topbar">
            <IconTip label={hidden ? '展开侧栏 · Ctrl B' : '收起侧栏 · Ctrl B'}>
              <button
                className="iconbutton desktop"
                aria-label="切换侧栏"
                onClick={() => hide(!hidden)}
              >
                <PanelLeft />
              </button>
            </IconTip>
            <button
              className="iconbutton mobile"
              aria-label="打开侧栏"
              onClick={() => setDrawer(true)}
            >
              <Menu />
            </button>
            <i className="divider" />
            <button className="crumb" onClick={() => go(working ? 'work' : nav.view)}>
              {working ? '工作台' : labels[nav.view]}
            </button>
            {working && project && (
              <>
                <ChevronRight className="slash" />
                <span className="crumblast ellipsis">{project.name}</span>
              </>
            )}
            <div className="tools">
              <IconTip label="搜索 · Ctrl K">
                <button
                  className="iconbutton"
                  aria-label="搜索"
                  onClick={() => show({ type: 'search' })}
                >
                  <Search />
                </button>
              </IconTip>
              <IconTip label="刷新项目">
                <button
                  className="iconbutton"
                  aria-label="刷新项目"
                  onClick={() => {
                    refresh()
                    toast('正在重新读取本地数据')
                  }}
                  disabled={loading}
                >
                  <RefreshCw className={loading ? 'spin' : ''} />
                </button>
              </IconTip>
              <i className="divider" />
              <button className="model" onClick={() => go('settings')}>
                <span className={'status-dot' + (config.data.configured ? '' : ' offline')} />
                {config.data.configured ? 'DeepSeek' : '本地模式'}
              </button>
            </div>
          </header>
          <main ref={content}>
            <div className="page" key={pid}>
              {working ? (
                project ? (
                  <ProjectView />
                ) : (
                  <div className="welcome">
                    <Empty
                      title="从一个 Git 项目开始"
                      body="选择你想继续开发的本地仓库。DevLoop 只读取代码变化，不会修改文件。"
                    >
                      <button className="button primary" onClick={openAdd}>
                        <Plus />
                        接入项目
                      </button>
                    </Empty>
                  </div>
                )
              ) : nav.view === 'library' ? (
                <Suspense fallback={<Skeleton />}>
                  <Library />
                </Suspense>
              ) : nav.view === 'coach' ? (
                <Coach />
              ) : (
                <Preferences onStopped={onStopped} />
              )}
            </div>
          </main>
        </div>
      </div>
      {modal && <Modals key={modal.type} modal={modal} />}
      <Toaster
        className="toasts"
        position="bottom-center"
        theme={theme === 'auto' ? 'system' : theme === 'dark' ? 'dark' : 'light'}
        duration={2200}
        closeButton
      />
    </WorkspaceContext.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <Boundary>
    <Tooltip.Provider delayDuration={380}>
      <App />
    </Tooltip.Provider>
  </Boundary>,
)
