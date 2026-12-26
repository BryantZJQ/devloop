export type Page<T> = { items: T[]; total: number; page: number; pageSize: number }
export type Settings = {
  version: string
  model: string
  configured: boolean
  dataDir: string
  root: string
  python: string
}
export type Project = {
  id: string
  name: string
  path: string
  sample: number
  created: string
  lastRecordAt: string | null
}
export type Commit = { title: string; sha: string; date: string }
export type Snapshot = {
  head: string
  branch: string
  version: string
  commits: Commit[]
  untracked: number
  changed: number
  defaultRef: string
}
export type Progress = {
  id: string
  projectId: string
  title: string
  body: string
  next: string
  evidence: string
  branch: string
  version: string
  head: string
  created: string
}
export type ProgressSeed = Partial<Progress> & { citation?: { path: string; quote: string } }
export type Workspace = {
  project: Project
  snapshot: Snapshot | null
  preview?: Preview
  previewError?: string
  error: string
  lastRecord: Progress | null
  fresh: boolean | null
}
export type Evidence = { path: string; patch: string }
export type Change = Evidence & { added: number; removed: number; truncated: boolean }
export type Preview = {
  ref: string
  version: string
  preview: string
  excluded: number
  files: Change[]
}
export type Draft = {
  title: string
  body: string
  tags: string[]
  projectId: string | null
  reviewId: string | null
  source: string
}
export type Note = Draft & { id: string; updated: string; created: string }
export type ImportText = { title: string; text: string; source: string; truncated: boolean }
export type Citation = { number: number; quote: string; id: string; title: string }
export type Answer = { answer: string; citations: Citation[] }
export type ReviewItem = {
  id: string
  projectId: string
  ref: string
  version: string
  title: string
  mode: 'local' | 'deepseek'
  created: string
  count: number
  due: string
  lastRating: number | null
  question: string
  tags: string[]
  head: string
  branch: string
}
export type Attempt = {
  id: string
  created: string
  mode: 'self' | 'deepseek'
  answer: string
  rating: number
  feedback: string
  followUp: string
}
export type Review = ReviewItem & {
  expected: string
  summary: string
  next: string
  citation: { path: string; quote: string }
  evidence: Evidence[]
  attempts: Attempt[]
  fresh: boolean | null
}
export type Route = 'work' | 'changes' | 'history' | 'library' | 'coach' | 'settings'
export type Navigation = { view: Route; id?: string }
export type Modal =
  | { type: 'add' | 'search' | 'remove' | 'replay' | 'help' }
  | { type: 'record'; seed?: ProgressSeed }
  | { type: 'note'; seed?: Partial<Draft> | Note }
  | { type: 'ask'; notes: Note[]; question: string }
export const labels: Record<Route, string> = {
  work: '工作台',
  changes: '代码变更',
  history: '进度记录',
  library: '知识库',
  coach: '复盘教练',
  settings: '设置',
}
