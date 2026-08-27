import type { RecordModel } from 'pocketbase'

export interface User extends RecordModel {
  email: string
  name: string
  avatar?: string
}

export interface Team extends RecordModel {
  name: string
  description?: string
  creator: string
  automations_enabled: boolean
}

export interface TeamMember extends RecordModel {
  team: string
  user: string
  role: 'admin' | 'member'
  status: 'invited' | 'active'
  expand?: {
    user?: User
    team?: Team
  }
}

export interface Invitation extends RecordModel {
  team: string
  email: string
  role: 'admin' | 'member'
  token: string
  status: 'pending' | 'accepted' | 'revoked'
  invited_by?: string
  expires_at: string
  expand?: {
    team?: Team
    invited_by?: User
  }
}

export interface PipelineStage extends RecordModel {
  team: string
  name: string
  position: number
  color: string
  is_closed: boolean
  follow_up_after_days?: number | null
}

export interface Deal extends RecordModel {
  team: string
  title: string
  company: string
  contact_name?: string
  contact_email?: string
  contact_phone?: string
  value: number
  stage: string
  owner?: string
  expected_close_date?: string
  closed_at?: string
  notes?: string
  last_activity_at?: string
  expand?: {
    stage?: PipelineStage
    owner?: User
    team?: Team
  }
}

export interface Activity extends RecordModel {
  deal: string
  type: 'call' | 'email' | 'meeting' | 'follow-up' | 'note'
  title: string
  due_at?: string
  completed: boolean
  completed_at?: string
  created_by?: string
  expand?: {
    deal?: Deal
    created_by?: User
  }
}

export interface Notification extends RecordModel {
  user: string
  title: string
  message?: string
  link?: string
  read: boolean
}
