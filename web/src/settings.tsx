import { useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  Database,
  FolderOpen,
  HardDriveDownload,
  Monitor,
  Moon,
  Plus,
  Settings2,
  Sun,
} from 'lucide-react'
import { toast } from 'sonner'
import { api, message } from './api'
import { useApp } from './context'
import { toToml } from './workflow'
import { Copy, Spin } from './parts'

export function Preferences({ onStopped }: { onStopped: () => void }) {
  const { theme, setTheme, config, project: p, go, show } = useApp()
  const [file, setFile] = useState('')
  const [busy, wait] = useState(false)
  const [stopping, confirm] = useState(false)
  async function backup() {
    wait(true)
    try {
      const result = await api<{ path: string }>('/backups', {})
      setFile(result.path)
      toast.success('已创建并检查本地备份')
    } catch (e) {
      toast.error(message(e))
    } finally {
      wait(false)
    }
  }
  async function shutdown() {
    wait(true)
    try {
      await api('/sessions/stop', {})
      onStopped()
    } catch (e) {
      toast.error(message(e))
      wait(false)
    }
  }
  return (
    <>
      <div className="page-title">
        <h1>设置</h1>
        <span className="muted mono">v{config.version}</span>
      </div>
      <div className="settings">
        <section>
          <div className="section-title">
            <Settings2 />
            <h3>工作区</h3>
          </div>
          <div className="setting-row">
            <div>
              <strong>外观</strong>
              <p>保存在当前浏览器中</p>
            </div>
            <div className="segmented">
              {[
                { id: 'light', name: '浅色', icon: Sun },
                { id: 'dark', name: '深色', icon: Moon },
                { id: 'auto', name: '跟随系统', icon: Monitor },
              ].map((t) => (
                <button
                  key={t.id}
                  className={theme === t.id ? 'selected' : ''}
                  onClick={() => setTheme(t.id)}
                >
                  <t.icon />
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <div className="setting-row">
            <div>
              <strong>DeepSeek · {config.model}</strong>
              <p>从服务端读取 DEEPSEEK_API_KEY。变更后请重启服务。只有你点击发送后才会请求模型。</p>
            </div>
            <span className={config.configured ? 'verified' : 'muted'}>
              {config.configured ? '已配置密钥' : '离线模式'}
            </span>
          </div>
          <div className="setting-row">
            <div>
              <strong>本地数据目录</strong>
              <p className="mono break">{config.dataDir}</p>
            </div>
            <Copy text={config.dataDir} label="复制路径" className="button small" />
          </div>
          <div className="setting-row">
            <div>
              <strong>本地备份</strong>
              <p>
                备份所有项目的笔记、进度和复盘，包含已保存的代码片段。请妥善保管。原始仓库需要单独备份。
              </p>
              {file && (
                <>
                  <p className="mono break">{file}</p>
                  <Copy text={file} label="复制备份路径" className="link" />
                </>
              )}
            </div>
            <button className="button small" disabled={busy} onClick={backup}>
              {busy && !stopping ? <Spin /> : <HardDriveDownload />}创建备份
            </button>
          </div>
        </section>
        <section>
          <div className="section-title">
            <FolderOpen />
            <h3>当前项目</h3>
            <button className="link end" onClick={() => show({ type: 'add' })}>
              <Plus />
              接入项目
            </button>
          </div>
          {p ? (
            <div className="setting-row">
              <div>
                <strong>{p.name}</strong>
                <p className="mono break">{p.path}</p>
              </div>
              <button onClick={() => show({ type: 'remove' })} className="quiet danger-text">
                移除项目
              </button>
            </div>
          ) : (
            <p>尚未选择项目。</p>
          )}
        </section>
        {p && (
          <section>
            <div className="section-title">
              <Database />
              <h3>MCP 只读接入</h3>
            </div>
            <p>
              以下是当前项目的 Codex TOML
              配置。手动添加并重启客户端后，它可查询版本有效的进度、本项目笔记和待复习题目。通用笔记和其他项目不会提供给它。
            </p>
            <pre className="codepad">{toToml(config, p.id)}</pre>
            <div className="row between">
              <span className="hint">请仅提供给可信的客户端。未自动修改任何配置。</span>
              <Copy text={toToml(config, p.id)} label="复制配置" className="button small" />
            </div>
          </section>
        )}
        <section>
          <div className="section-title">
            <BookOpen />
            <h3>使用与隐私</h3>
          </div>
          <p>
            本地 Git
            读取会忽略未跟踪文件正文和部分敏感文件。自动遮盖常见密钥不能覆盖所有情况，发送给模型前请再次检查。离线模式使用本地模板和自评。
          </p>
          <button className="link" onClick={() => show({ type: 'help' })}>
            使用帮助与快捷键 <ChevronRight />
          </button>
          <button className="link" onClick={() => go('work')}>
            返回工作台
            <ChevronRight />
          </button>
        </section>
        <section className="setting-row">
          <div>
            <strong>本地服务</strong>
            <p>
              {stopping
                ? '所有 DevLoop 页面都会断开连接。请先保存其他页面中的内容。'
                : '关闭网页后服务仍会运行。停止后可用启动脚本重新打开。'}
            </p>
          </div>
          {stopping ? (
            <div className="actions">
              <button className="button small" disabled={busy} onClick={() => confirm(false)}>
                取消
              </button>
              <button className="button small danger" disabled={busy} onClick={shutdown}>
                确认停止
              </button>
            </div>
          ) : (
            <button className="quiet danger-text" disabled={busy} onClick={() => confirm(true)}>
              停止服务
            </button>
          )}
        </section>
      </div>
    </>
  )
}
