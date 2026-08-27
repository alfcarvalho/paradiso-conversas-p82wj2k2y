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
  logo?: string
}

export type UserRole = 'admin' | 'secretaria' | 'financeiro' | 'coordenador' | 'member'

export interface TeamMember extends RecordModel {
  team: string
  user: string
  role: UserRole
  status: 'invited' | 'active'
  expand?: {
    user?: User
    team?: Team
  }
}

export interface Invitation extends RecordModel {
  team: string
  email: string
  role: UserRole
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

export type SchoolShift = 'matutino' | 'vespertino' | 'integral'
export type PostVisitStatus = 'pendente' | 'enviado' | 'respondido'
export type NegotiationStatus = 'pendente' | 'em_andamento' | 'concluido'
export type LeadOrigin = 'site' | 'indicacao' | 'redes_sociais' | 'evento' | 'outdoor' | 'outro'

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

  // Pilar 1 & Integrações
  visit_conductor?: string
  visit_notes?: string
  origin?: LeadOrigin
  referred_by?: string

  expand?: {
    stage?: PipelineStage
    owner?: User
    team?: Team
    referred_by?: Deal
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

// --- PILAR 2: MATRÍCULA / REMATRÍCULA ---
export type EnrollmentType = 'nova_matricula' | 'rematricula'
export type EnrollmentStatus = 'pendente_documentos' | 'confirmada' | 'cancelada'
export type CancellationReason = 'mudanca' | 'valor' | 'metodologia' | 'outro'
export type RematriculaIntention = 'sim' | 'nao' | 'indeciso'

export interface EnrollmentDocumentStatus {
  rg_cpf_aluno?: 'pendente' | 'entregue'
  rg_cpf_responsaveis?: 'pendente' | 'entregue'
  comprovante_residencia?: 'pendente' | 'entregue'
  declaracao_transferencia?: 'pendente' | 'entregue'
  carteira_vacinacao?: 'pendente' | 'entregue'
  foto_3x4?: 'pendente' | 'entregue'
  [key: string]: 'pendente' | 'entregue' | undefined
}

export interface EnrollmentRiskFlags {
  inadimplencia?: boolean
  faltas_frequentes?: boolean
  reclamacoes?: boolean
}

export interface Enrollment extends RecordModel {
  team: string
  deal?: string
  student_name: string
  student_dob?: string
  grade?: string
  shift?: SchoolShift
  father_name?: string
  mother_name?: string
  contact_phone?: string
  contact_email?: string
  enrollment_type: EnrollmentType
  status: EnrollmentStatus
  documents_status?: EnrollmentDocumentStatus
  cancellation_reason?: CancellationReason
  cancellation_notes?: string
  risk_flags?: EnrollmentRiskFlags
  intention?: RematriculaIntention
  expand?: {
    deal?: Deal
    team?: Team
  }
}

// --- PILAR 3: FIDELIZAÇÃO (RELACIONAMENTO) ---
export type InteractionType =
  | 'ligacao'
  | 'whatsapp'
  | 'email'
  | 'reuniao_presencial'
  | 'evento'
  | 'outro'

export interface FamilyInteraction extends RecordModel {
  team: string
  deal?: string
  type: InteractionType
  interaction_date?: string
  description: string
  responsible?: string
  expand?: {
    deal?: Deal
    responsible?: User
  }
}

export type OccurrenceType = 'elogio' | 'ocorrencia_leve' | 'ocorrencia_grave'

export interface Occurrence extends RecordModel {
  team: string
  deal?: string
  student_name?: string
  type: OccurrenceType
  date?: string
  description: string
  action_taken?: string
  author?: string
  expand?: {
    deal?: Deal
    author?: User
  }
}

export type SchoolEventType = 'missa' | 'adoracao' | 'festa' | 'reuniao_pais' | 'palestra' | 'outro'

export interface SchoolEvent extends RecordModel {
  team: string
  name: string
  type: SchoolEventType
  event_date: string
  description?: string
  location?: string
}

export interface EventAttendance extends RecordModel {
  team: string
  event: string
  deal?: string
  attendees_count?: number
  notes?: string
  confirmed?: boolean
  expand?: {
    event?: SchoolEvent
    deal?: Deal
  }
}

export interface SatisfactionSurvey extends RecordModel {
  team: string
  deal?: string
  survey_date: string
  score: number // 0-10
  comments?: string
  categories?: Record<string, number>
  followup_status?: 'pendente' | 'contatado' | 'resolvido'
  expand?: {
    deal?: Deal
  }
}

export type ReferralStatus = 'aguardando' | 'matriculada' | 'perdida'

export interface Referral extends RecordModel {
  team: string
  referrer_deal: string
  referred_deal?: string
  referred_name?: string
  referred_phone?: string
  status: ReferralStatus
  referral_date?: string
  reward_notes?: string
  thanked?: boolean
  expand?: {
    referrer_deal?: Deal
    referred_deal?: Deal
  }
}

// --- MÓDULOS DE IA, WHATSAPP & AUTOMAÇÕES ---
export type KnowledgeSection =
  | 'about_school'
  | 'practical_info'
  | 'enrollment_process'
  | 'annual_events'
  | 'faq'
  | 'message_templates'
  | 'handoff_rules'

export interface KnowledgeItem extends RecordModel {
  team: string
  section: KnowledgeSection
  title: string
  content?: string
  metadata?: any
  order?: number
}

export type WhatsAppConvStatus = 'bot_active' | 'human_takeover' | 'closed' | 'waiting_family'

export interface WhatsAppMessage {
  sender: 'family' | 'bot' | 'human'
  text: string
  timestamp: string
}

export interface WhatsAppConversation extends RecordModel {
  team: string
  deal?: string
  phone_number: string
  family_name?: string
  last_message?: string
  last_message_at?: string
  status: WhatsAppConvStatus
  handoff_reason?: string
  message_count?: number
  sentiment?: 'positive' | 'neutral' | 'negative' | 'frustrated'
  messages_history?: WhatsAppMessage[]
  expand?: {
    deal?: Deal
    team?: Team
  }
}

export type TriggerKey =
  | 'visit_confirmation'
  | 'visit_reminder'
  | 'post_visit'
  | 'student_birthday'
  | 'pending_document'
  | 'referral_thanks'

export interface AutomationConfig extends RecordModel {
  team: string
  trigger_key: TriggerKey
  title: string
  description?: string
  enabled: boolean
  channel: 'whatsapp' | 'email' | 'both'
  template_whatsapp?: string
  template_email_subject?: string
  template_email_body?: string
  delay_rule?: string
}

export interface AutomationLog extends RecordModel {
  team: string
  deal?: string
  trigger_key: string
  recipient_name?: string
  recipient_contact?: string
  channel: 'whatsapp' | 'email'
  status: 'enviado' | 'falhou' | 'pendente'
  message_preview?: string
  sent_at?: string
  error_details?: string
  expand?: {
    deal?: Deal
  }
}

// --- LGPD AUDIT LOG ---
export interface AgentAuditLog extends RecordModel {
  team?: string
  user?: string
  user_email?: string
  user_role?: string
  channel: 'assistant_nexo' | 'whatsapp_bot' | 'system'
  query: string
  collections_accessed?: string[]
  anonymized_pii?: boolean
  created: string
}

// --- MÓDULO 9: GESTÃO DE ALUNOS ---
export type StudentPlan =
  | 'integral'
  | 'semi_integral'
  | 'medio'
  | 'fundamental_1'
  | 'fundamental_2'
  | 'infantil'

export type StudentStatus = 'ativo' | 'transferido' | 'concluiu' | 'desistente'

export interface Student extends RecordModel {
  team: string
  deal?: string
  full_name: string
  date_of_birth?: string
  grade: string
  class?: string
  shift: SchoolShift
  plan: StudentPlan
  additional_meals: boolean
  father_name?: string
  mother_name?: string
  father_phone?: string
  mother_phone?: string
  family_email?: string
  enrollment_year: number
  status: StudentStatus
  notes?: string
  expand?: {
    deal?: Deal
    team?: Team
  }
}

// --- MÓDULO 10: SÉRIES E TURMAS ---
export type SchoolSegment = 'Infantil' | 'Fundamental 1' | 'Fundamental 2' | 'Médio'

export interface SchoolGrade extends RecordModel {
  team: string
  name: string
  segment: SchoolSegment
  order: number
  capacity: number
  expand?: {
    team?: Team
  }
}

export interface SchoolClass extends RecordModel {
  team: string
  grade: string
  name: string // "Turma A", "Turma B"
  shift: SchoolShift
  capacity: number
  expand?: {
    grade?: SchoolGrade
    team?: Team
  }
}

// Available school grades fallback list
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

export const LEAD_ORIGIN_LABELS: Record<LeadOrigin, string> = {
  site: 'Site / Portal',
  indicacao: 'Indicação de Família',
  redes_sociais: 'Redes Sociais (Instagram/Facebook)',
  evento: 'Evento / Feira Escolar',
  outdoor: 'Outdoor / Fachada',
  outro: 'Outro',
}

export const REQUIRED_ENROLLMENT_DOCS = [
  { key: 'rg_cpf_aluno', label: 'RG / CPF do Aluno' },
  { key: 'rg_cpf_responsaveis', label: 'RG / CPF dos Responsáveis' },
  { key: 'comprovante_residencia', label: 'Comprovante de Residência' },
  { key: 'carteira_vacinacao', label: 'Carteira de Vacinação Atualizada' },
  { key: 'declaracao_transferencia', label: 'Declaração de Transferência / Histórico' },
  { key: 'foto_3x4', label: 'Foto 3x4' },
] as const

export const ROLE_INFO: Record<
  UserRole,
  { label: string; badgeColor: string; description: string }
> = {
  admin: {
    label: 'Administrador',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
    description:
      'Acesso total. Gerencia equipe, vê todas as conversas do WhatsApp, automações, configurações e Base de Conhecimento.',
  },
  secretaria: {
    label: 'Secretaria',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
    description:
      'Pipeline completo (criação/edição/movimentação), matrículas, rematrícula, documentação, gestão de alunos e relatórios.',
  },
  financeiro: {
    label: 'Financeiro',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    description:
      'Leitura do pipeline e relatórios, acesso a planos e valores contratuais. Não acessa conversas do WhatsApp.',
  },
  coordenador: {
    label: 'Coordenador / Diretor',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
    description:
      'Dashboard completo, visão 360° de famílias, relatórios e supervisão de todas as conversas do WhatsApp (somente leitura no pipeline).',
  },
  member: {
    label: 'Consultor de Atendimento',
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-200',
    description: 'Atendimento comercial de leads e agendamento de visitas.',
  },
}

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
