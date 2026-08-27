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

export type SchoolShift = 'matutino' | 'vespertino'
export type PostVisitStatus = 'pendente' | 'enviado' | 'respondido'
export type NegotiationStatus = 'pendente' | 'em_andamento' | 'concluido'

export interface Deal extends RecordModel {
  team: string
  title: string
  company?: string
  contact_name?: string
  contact_email?: string
  contact_phone?: string
  value?: number
  stage: string
  owner?: string
  expected_close_date?: string
  closed_at?: string
  notes?: string
  last_activity_at?: string

  // Dados da criança
  child_name?: string
  child_dob?: string
  grade?: string
  shift?: SchoolShift

  // Dados dos pais
  father_name?: string
  mother_name?: string

  // Rastreamento do fluxo escolar
  visit_date?: string
  post_visit_sent_at?: string
  post_visit_feedback?: string
  post_visit_status?: PostVisitStatus
  negotiation_notes?: string
  negotiation_status?: NegotiationStatus
  registration_link_sent_at?: string
  registration_completed_at?: string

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

// Available school grades list for reference/dropdowns
export const SCHOOL_GRADES = [
  'Infantil 1',
  'Infantil 2',
  'Infantil 3',
  'Infantil 4',
  'Infantil 5',
  '1º Ano',
  '2º Ano',
  '3º Ano',
  '4º Ano',
  '5º Ano',
  '6º Ano',
  '7º Ano',
  '8º Ano',
  '9º Ano',
  '1ª Série EM',
  '2ª Série EM',
  '3ª Série EM',
] as const

/**
 * Auto-calculate school grade based on birthdate and March 31 cutoff
 * Cutoff rule: Age child will turn by March 31 of current/target school year.
 */
export function calculateGradeFromDob(
  dobString: string,
  targetYear = new Date().getFullYear(),
): string {
  if (!dobString) return ''

  const parts = dobString.split('T')[0].split('-')
  if (parts.length < 3) return ''

  const birthYear = parseInt(parts[0], 10)
  const birthMonth = parseInt(parts[1], 10) // 1-indexed (1..12)
  const birthDay = parseInt(parts[2], 10)

  if (isNaN(birthYear) || isNaN(birthMonth) || isNaN(birthDay)) return ''

  // Age on March 31 of targetYear
  let ageOnCutoff = targetYear - birthYear
  // If birth month > 3 (April to Dec) or (month == 3 and day > 31), the child has NOT turned that age yet by March 31
  if (birthMonth > 3 || (birthMonth === 3 && birthDay > 31)) {
    ageOnCutoff -= 1
  }

  if (ageOnCutoff <= 1) return 'Infantil 1'
  if (ageOnCutoff === 2) return 'Infantil 2'
  if (ageOnCutoff === 3) return 'Infantil 3'
  if (ageOnCutoff === 4) return 'Infantil 4'
  if (ageOnCutoff === 5) return 'Infantil 5'
  if (ageOnCutoff === 6) return '1º Ano'
  if (ageOnCutoff === 7) return '2º Ano'
  if (ageOnCutoff === 8) return '3º Ano'
  if (ageOnCutoff === 9) return '4º Ano'
  if (ageOnCutoff === 10) return '5º Ano'
  if (ageOnCutoff === 11) return '6º Ano'
  if (ageOnCutoff === 12) return '7º Ano'
  if (ageOnCutoff === 13) return '8º Ano'
  if (ageOnCutoff === 14) return '9º Ano'
  if (ageOnCutoff === 15) return '1ª Série EM'
  if (ageOnCutoff === 16) return '2ª Série EM'
  if (ageOnCutoff >= 17) return '3ª Série EM'

  return 'Infantil 1'
}
