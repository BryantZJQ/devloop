import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Diff, ProgressPanel } from './parts'
import type { Workspace } from './types'

test('code and untrusted text remain inert, old records are clearly labelled', () => {
  const code = renderToStaticMarkup(<Diff patch={'@@ -1 +1 @@\n-a\n+<script>oops()</script>'} />)
  expect(code).toContain('&lt;script&gt;')
  expect(code).not.toContain('<script>')
  const w = {
    project: { name: 'DevLoop' },
    lastRecord: {
      head: 'af01abcd',
      created: new Date().toISOString(),
      title: '一次旧任务',
      next: '旧下一步',
    },
    fresh: false,
  } as Workspace
  const card = renderToStaticMarkup(
    <ProgressPanel workspace={w} onEdit={() => {}} onOpen={() => {}} />,
  )
  expect(card).toContain('待核对')
  expect(card).toContain('一次旧任务')
  expect(card).not.toContain('旧下一步')
})
