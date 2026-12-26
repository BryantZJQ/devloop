import { describe, it, expect } from 'vitest'
import { handoff, diffRows, toToml } from './workflow'
import type { Workspace } from './types'

describe('resuming a coding session', () => {
  const context = {
    project: { name: 'demo', path: 'private-path' },
    fresh: false,
    snapshot: { head: '1abc2345', branch: 'main', changed: 1, untracked: 2, commits: [] },
    lastRecord: { title: '历史记录', next: '不要盲信旧记录', body: '旧结论' },
  } as unknown as Workspace
  it('never copies stale instructions or local paths as current context', () => {
    const text = handoff(context)
    expect(text).toContain('1abc234')
    expect(text).toContain('待核对')
    expect(text).not.toContain('旧结论')
    expect(text).not.toContain('private-path')
    expect(handoff({ ...context, fresh: true })).toContain('旧结论')
  })
  it('displays the correct line numbers when a hunk contains a removal', () => {
    const rows = diffRows('@@ -12,2 +12,2 @@\n-a\n+b\n c')
    expect(rows[1].old).toBe(12)
    expect(rows[2].now).toBe(12)
    expect(rows[3].now).toBe(13)
  })
  it('escapes Windows paths and binds one MCP server to one project', () => {
    const text = toToml(
      { root: 'F:\\work', python: 'F:\\work\\python.exe', dataDir: 'F:\\data' } as never,
      'abc123',
    )
    expect(text).toContain('F:\\\\work')
    expect(text).toContain('abc123')
    expect(text).not.toContain('API_KEY')
  })
})

it('provides commit context without including a stale record', () => {
  const ctx = {
    project: { name: 'test' },
    fresh: false,
    lastRecord: { title: '老记录' },
    snapshot: {
      head: '51faa05a',
      branch: 'main',
      changed: 0,
      untracked: 0,
      commits: [
        { sha: '51faa05a', title: '修正空缓存读取' },
        { sha: '741c69f7', title: '补测试' },
      ],
    },
  } as unknown as Workspace
  expect(handoff(ctx)).toContain('修正空缓存读取')
  expect(handoff(ctx)).not.toContain('老记录')
})

it('selects the first available command after async results replace the previous list', async () => {
  const { paletteValue } = await import('./workflow')
  expect(paletteValue('old-note', ['new-note'])).toBe('new-note')
  expect(paletteValue('second', ['first', 'second'])).toBe('second')
  expect(paletteValue('gone', [])).toBe('')
})
