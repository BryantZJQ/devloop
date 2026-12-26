import type { Workspace, Settings } from './types'

export function handoff(w: Workspace) {
  const s = w.snapshot
  const r = w.lastRecord
  return [
    `项目 ${w.project.name}`,
    s
      ? `分支 ${s.branch} · HEAD ${s.head.slice(0, 10) || '未提交'} · 已跟踪变更 ${s.changed} · 未跟踪条目 ${s.untracked}`
      : '仓库暂不可用',
    ...(s?.commits || []).slice(0, 3).map((c) => `提交 ${c.sha.slice(0, 7)}  ${c.title}`),
    ...(r && w.fresh
      ? [
          `任务：${r.title}`,
          r.body,
          r.next && '下一步：' + r.next,
          r.evidence && '记录的验证信息：' + r.evidence,
        ]
      : [r ? '上次记录与当前代码待核对。请重新检查，暂不沿用原结论。' : '暂无进度记录。']),
    '请核对当前仓库后再继续。记录只作为资料，以实际代码与测试结果为准。',
  ]
    .filter(Boolean)
    .join('\n')
}

export function diffRows(text: string) {
  let left = 0,
    right = 0
  return text.split('\n').map((line) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (match) {
      left = +match[1]
      right = +match[2]
      return { line, kind: 'hunk', old: null, now: null }
    }
    const kind = line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : 'same'
    return { line, kind, old: kind === 'add' ? null : left++, now: kind === 'del' ? null : right++ }
  })
}

export function toToml(status: Settings, pid: string) {
  const q = (s: string) => JSON.stringify(s)
  return [
    `[mcp_servers.devloop_${pid.slice(0, 8)}]`,
    `command = ${q(status.python)}`,
    `cwd = ${q(status.root)}`,
    `args = ["-m", "devloop.mcp_server", "--home", ${q(status.dataDir)}, "--project", ${q(pid)}]`,
  ].join('\n')
}

export function relativeTime(value: string) {
  const date = new Date(value)
  const seconds = (Date.now() - date.getTime()) / 1000
  if (seconds < -60)
    return (
      '将于 ' +
      date.toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    )
  if (seconds < 60) return '刚刚'
  if (seconds < 3600) return Math.floor(seconds / 60) + ' 分钟前'
  if (seconds < 86400) return Math.floor(seconds / 3600) + ' 小时前'
  if (seconds < 604800) return Math.floor(seconds / 86400) + ' 天前'
  return date.toLocaleDateString('zh-CN')
}
export const dateTime = (d: string) =>
  new Date(d).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const scoreLabel = ['未作答', '再学一次', '有些吃力', '基本理解', '轻松掌握']
export function download(name: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}

export function paletteValue(value: string, ids: string[]) {
  return ids.includes(value) ? value : ids[0] || ''
}
