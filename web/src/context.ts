import { createContext, useContext } from 'react'
import type { Modal, Navigation, Project, ReviewItem, Route, Settings, Workspace } from './types'

export type Shell = {
  config: Settings
  projects: Project[]
  project?: Project
  workspace?: Workspace
  workspaceError?: string
  loading: boolean
  due: ReviewItem[]
  dueTotal: number
  nav: Navigation
  go: (view: Route, id?: string, pid?: string) => void
  modal?: Modal
  show: (m?: Modal) => void
  refresh: () => void
  tick: number
  theme: string
  setTheme: (theme: string) => void
}
export const WorkspaceContext = createContext<Shell | null>(null)
export const useApp = () => useContext(WorkspaceContext)!
