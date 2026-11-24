export interface WhatsAppMediaInput {
  kind: 'image' | 'audio' | 'document'
  media_id?: string
  mime_type?: string
  filename?: string
}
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
export type LeadOrigin =
  | 'site'
  | 'indicacao'
  | 'redes_sociais'
  | 'anuncio_meta'
  | 'evento'
  | 'outdoor'
  | 'outro'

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

  // Anúncio de origem (Click-to-WhatsApp). Preenchido quando a família chegou
  // por um anúncio da Meta; é o que permite medir qual anúncio traz matrícula.
  ad_id?: string
  ad_headline?: string
  ad_source_url?: string
  ctwa_clid?: string
  // Parâmetro `ref` do link do anúncio (wa.me/<numero>?ref=...)
  ad_ref?: string

  // Arquivamento: família que já é da escola não disputa espaço no funil de
  // captação. Nada é apagado — o negócio continua no banco, com histórico e
  // etiqueta, só deixa de aparecer no quadro.
  archived?: boolean
  archived_reason?: string
  archived_at?: string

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

  // Segmentação (espelha o RD Station Conversas)
  tags?: string[]
  wallet?: string

  // Resultado do funil (deals.outcome): em_andamento | ganho | perdido.
  // "ganho" = família matriculada — usada pelo casamento de tags automáticas.
  outcome?: 'em_andamento' | 'ganho' | 'perdido'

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

export type KnowledgeItemType = 'qa' | 'document' | 'page' | 'youtube' | 'audio'
export type KnowledgeExtractionStatus = 'extracted' | 'not_extracted' | 'pending' | 'failed'

export interface KnowledgeItem extends RecordModel {
  team: string
  section: KnowledgeSection
  title: string
  content?: string
  metadata?: any
  order?: number
}

export interface KnowledgeBaseItemEntry extends RecordModel {
  team: string
  knowledge_base: string
  item_type: KnowledgeItemType
  title?: string
  question?: string
  answer?: string
  url?: string
  file?: string
  content?: string
  extraction_status?: KnowledgeExtractionStatus
  metadata?: any
  order?: number
}

export type WhatsAppConvStatus = 'bot_active' | 'human_takeover' | 'closed' | 'waiting_family'

export interface WhatsAppMessage {
  sender: 'family' | 'bot' | 'human'
  text: string
  timestamp: string
  /** Nome de quem enviou de verdade (atendente humano), gravado no histórico. */
  sender_name?: string
  /** Bolha de mídia (imagem/áudio/documento) enviada pelo atendente. */
  kind?: 'image' | 'audio' | 'document'
  mime?: string
  filename?: string
  /** Registro na coleção whatsapp_media_files que guarda o binário do arquivo. */
  media_id?: string
  /** URL pública do arquivo persistido (rota /api/files do PocketBase). */
  media_url?: string
  direction?: 'in' | 'out'
  id?: string
  /** false quando o envio real pela Meta não aconteceu (WhatsApp Oficial sem token). */
  delivered?: boolean
  /** Motivo da recusa da Meta (ex.: erro 131047 — janela de 24h fechada). */
  falha?: string
  /** wamid devolvido pela Meta quando ela ACEITOU o envio. */
  wamid?: string
}

export interface WhatsAppConversation extends RecordModel {
  team: string
  deal?: string
  phone_number: string
  family_name?: string
  last_message?: string
  last_message_at?: string
  /** Quando a FAMÍLIA falou pela última vez (não o bot nem o atendente). */
  last_inbound_at?: string
  /** Nome REAL da pessoa (mãe/pai da base de contatos) ou editado pela equipe. */
  display_name?: string
  /** Nome do perfil do WhatsApp — PRESERVADO sempre, nunca sobrescrito. */
  profile_name?: string
  /** Id do registro da família na base de contatos (agrupa conversas da mesma família). */
  family_key?: string
  /** true quando a equipe editou o nome pelo CRM — o perfil do WhatsApp nunca sobrescreve. */
  name_edited?: boolean
  status: WhatsAppConvStatus
  assigned_sector?: 'secretaria' | 'financeiro' | 'coordenacao' | 'direcao'
  assigned_to?: string
  /** Anúncio Click-to-WhatsApp que iniciou a conversa, quando houver. */
  ad_id?: string
  ad_headline?: string
  ad_source_url?: string
  ctwa_clid?: string
  /** Parâmetro `ref` do link do anúncio (wa.me/<numero>?ref=...) */
  ad_ref?: string
  /** Quando o ÚNICO reengajamento automático foi enviado (4h sem resposta). */
  reengagement_sent_at?: string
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

export interface AgentExitSkill {
  key: string
  title: string
  description: string
  type: string
  enabled: boolean
}

/** Sugestão da revisão por IA de um documento da base de conhecimento. */
export interface AiReviewSuggestion {
  tipo: string
  titulo: string
  detalhe: string
}

export interface AiAgent extends RecordModel {
  team: string
  name: string
  purpose_instructions?: string
  fallback_message?: string
  knowledge_base_ids?: string[]
  skills_config?: string[]
  is_active: boolean
  is_default?: boolean
}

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
  updated_by_name?: string
}

export interface AutomationLog extends RecordModel {
  team: string
  deal?: string
  trigger_key: string
  recipient_name?: string
  recipient_contact?: string
  channel: 'whatsapp' | 'email'
  status: 'enviado' | 'falhou' | 'pendente' | 'simulado'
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
  grade_override?: boolean
  grade_override_reason?: string
  /** Tags do time aplicadas ao aluno (multi-relação p/ tags). */
  tags?: string[]
  /** Pais/responsáveis do aluno (multi-relação p/ contacts) — Run A. */
  parents?: string[]
  /** Anos com matrícula conhecida ("2026", "2027", "2028") — Run 7. */
  matriculas?: string[]
  expand?: {
    deal?: Deal
    team?: Team
    parents?: Contact[]
  }
}

/** Registro canônico de contato (base única de pessoas — Run A). */
export interface Contact extends RecordModel {
  team: string
  canonical_name?: string
  name?: string
  phones?: string[]
  email?: string
  /** Cônjuge (relação p/ contacts, maxSelect 1) — bidirecional via hook. */
  spouse?: string
  /** Filhos do contato (multi-relação p/ students) — bidirecional via hook. */
  children?: string[]
  /** Tags do time aplicadas ao contato. */
  tags?: string[]
  expand?: {
    spouse?: Contact
    children?: Student[]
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
  entry_age?: number // Ex: Infantil 3 = 3
  cutoff_date?: string // Padrão "03-31" (MM-DD)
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

// --- FAMÍLIAS FUNDADORAS ---
export type FoundingFamilyTier = 'A' | 'B' | 'C'

export interface FoundingFamily extends RecordModel {
  team: string
  tier: FoundingFamilyTier
  mother_name?: string
  mother_phone?: string
  father_name?: string
  father_phone?: string
  notes?: string
  expand?: {
    team?: Team
  }
}

export const FOUNDING_FAMILY_DISCOUNTS: Record<
  FoundingFamilyTier,
  { discountPercent: number; label: string; badgeColor: string }
> = {
  A: {
    discountPercent: 15,
    label: 'Tier A — 15% Desconto',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  B: {
    discountPercent: 10,
    label: 'Tier B — 10% Desconto',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  C: {
    discountPercent: 5,
    label: 'Tier C — 5% Desconto',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
  },
}

// --- ANIVERSÁRIOS ---
/** Escopo de aplicação da tag: contatos, alunos ou ambos (Run 2 do refactor). */
export type TagScope = 'contact' | 'student' | 'both'

export interface Tag extends RecordModel {
  team: string
  name: string
  description?: string
  color?: string
  /** Onde a tag pode ser aplicada (migration 0093; vazio = legada = both). */
  scope?: TagScope
  created_by_name?: string
  updated_by_name?: string
  clients_count?: number
  expand?: {
    team?: Team
  }
}

export interface WalletBusinessDay {
  enabled: boolean
  open: string
  close: string
  all_day: boolean
}

export interface Wallet extends RecordModel {
  team: string
  name: string
  responsible?: string
  employees?: string
  code?: string
  business_hours?: Record<string, WalletBusinessDay>
  waiting_queue?: number
  clients_count?: number
  expand?: {
    team?: Team
  }
}

// ---------------------------------------------------------------------------
// Templates, Segmentações e Campanhas
// ---------------------------------------------------------------------------
export type TemplateStatus = 'approved' | 'pending' | 'rejected' | 'draft' | 'paused'
export type TemplateChannel = 'whatsapp' | 'rd_station' | 'gupshup' | 'dialogflow' | 'messenger'
export type MetaCategory = 'MARKETING' | 'UTILITY' | 'AUTHENTICATION'

export interface TemplateCategory extends RecordModel {
  team: string
  name: string
  created_by_name?: string
}

export interface TemplateVariable {
  index: number
  label: string
  example?: string
}

export interface MessageTemplate extends RecordModel {
  team: string
  category?: string
  name: string
  channel?: TemplateChannel
  status?: TemplateStatus
  meta_category?: MetaCategory
  language?: string
  meta_template_name?: string
  meta_template_id?: string
  header_type?: 'none' | 'text' | 'image' | 'video' | 'document'
  header_text?: string
  header_media_url?: string
  body?: string
  footer?: string
  buttons?: { type: string; text: string; url?: string; phone?: string }[]
  variables?: TemplateVariable[]
  synced_at?: string
  created_by_name?: string
  expand?: {
    category?: TemplateCategory
  }
}

export interface SegmentFilters {
  tags?: string[]
  exclude_tags?: string[]
  wallets?: string[]
  states?: string[]
  cities?: string[]
  created_from?: string
  created_to?: string
  grade?: string
  only_opt_in?: boolean
}

export interface Segment extends RecordModel {
  team: string
  name: string
  filters?: SegmentFilters
  contacts_count?: number
  legal_basis?: string
  created_by_name?: string
  last_resolved_at?: string
}

export type CampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'paused' | 'failed'

export interface Campaign extends RecordModel {
  team: string
  name: string
  template?: string
  segment?: string
  status?: CampaignStatus
  scheduled_at?: string
  started_at?: string
  finished_at?: string
  total_recipients?: number
  sent_count?: number
  delivered_count?: number
  read_count?: number
  failed_count?: number
  variable_values?: { values?: string[] }
  notes?: string
  created_by_name?: string
  expand?: {
    template?: MessageTemplate
    segment?: Segment
  }
}

export interface SegmentContact {
  id: string
  name: string
  phone: string
  wallet?: string
  tags?: string[]
}

export interface BirthdayRecord extends RecordModel {
  team: string
  person_name: string
  date_of_birth: string
  parent_name?: string
  contact_phone?: string
  grade?: string
  notes?: string
  expand?: {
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
  anuncio_meta: 'Anúncio Meta (Click-to-WhatsApp)',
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

export interface RdContact {
  id: string
  name: string
  phone: string
  email: string
  address: string
  city: string
  state: string
  zip: string
  company: string
  role: string
  custom_fields?: Record<string, any>
  created_at?: string
  updated_at?: string
}

export interface RdContactsResponse {
  success: boolean
  total: number
  count: number
  contacts: RdContact[]
  error?: string
  details?: string
}

export interface WhatsAppOfficialStatus {
  configured: boolean
  connected: boolean
  status_code: 'ONLINE' | 'CONFIGURED' | 'PENDING' | 'AUTH_ERROR' | 'NETWORK_ERROR' | 'ERROR'
  status_label: string
  message: string
  phone_number_id?: string
  display_phone_number?: string
  verified_name?: string
  tested_at?: string
  provider?: string
  webhook_url?: string
  verify_token?: string
  has_token?: boolean
  has_phone_number_id?: boolean
  has_app_secret?: boolean
  source?: 'environment' | 'database'
  settings_id?: string | null
  meta_details?: {
    id?: string
    display_phone_number?: string
    verified_name?: string
    quality_rating?: string
  }
}

export interface WhatsAppSendMessagePayload {
  phone: string
  message: string
  team_id?: string
  name?: string
  /** Bot ou humano (default: human). */
  sender?: 'bot' | 'human'
  /** Nome de quem enviou de verdade — aparece no inbox (nada de nome fixo). */
  sender_name?: string
  /**
   * Assinatura do operador (SÓ envio manual pelo inbox): o backend prefixa
   * `*Escola Paradiso - {nome}:*` no texto entregue à Meta. Demais chamadores
   * (bot, cron) não mandam a flag.
   */
  assinatura?: boolean
}

export interface WhatsAppSendMessageResponse {
  success: boolean
  provider?: string
  phone_number_id?: string
  recipient?: string
  data?: any
  code?: string
  error?: string
  details?: any
}

export interface WhatsAppSaveSettingsPayload {
  team_id: string
  access_token: string
  phone_number_id: string
  verify_token?: string
  business_account_id?: string
  app_secret?: string
}

export const ROLE_INFO: Record<
  UserRole,
  { label: string; badgeColor: string; description: string }
> = {
  admin: {
    label: 'Direção',
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
    description:
      'Acesso a tudo: Conversas, CRM e Funil, Marketing e Direção (relatórios, equipe e configurações).',
  },
  secretaria: {
    label: 'Secretaria',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
    description:
      'Conversas, CRM e Funil (completo) e Marketing. Não vê configurações nem gestão de equipe.',
  },
  financeiro: {
    label: 'Financeiro',
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    description:
      'Direção (relatórios e financeiro) e CRM e Funil em leitura. Não acessa as conversas do WhatsApp.',
  },
  coordenador: {
    label: 'Coordenação',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
    description:
      'Conversas (supervisão de todas), CRM e Funil, Marketing e Direção (relatórios). Não altera configurações.',
  },
  member: {
    label: 'Atendente',
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-200',
    description:
      'Apenas Conversas: atende as famílias no WhatsApp, vê os retornos pendentes e usa as mensagens prontas.',
  },
}

/**
 * Auto-calculate age of a child on a specific cutoff date for a target school year.
 * Cutoff string format: "MM-DD" (default "03-31")
 * Exemplo prático: Pedro nasceu em 15/03/2020. Em 31/03/2023 ele tinha 3 anos -> entra no Infantil 3 (entry_age=3).
 * Se nasceu em 02/04/2020, em 31/03/2023 ele ainda tinha 2 anos -> fica no Infantil 2.
 */
export function calculateAgeOnCutoff(
  dobString: string,
  cutoffDateStr = '03-31',
  targetYear = new Date().getFullYear(),
): number | null {
  if (!dobString) return null

  const parts = dobString.split('T')[0].split('-')
  if (parts.length < 3) return null

  const birthYear = parseInt(parts[0], 10)
  const birthMonth = parseInt(parts[1], 10) // 1..12
  const birthDay = parseInt(parts[2], 10)

  if (isNaN(birthYear) || isNaN(birthMonth) || isNaN(birthDay)) return null

  const [cutMonthStr, cutDayStr] = (cutoffDateStr || '03-31').split('-')
  const cutMonth = parseInt(cutMonthStr, 10) || 3
  const cutDay = parseInt(cutDayStr, 10) || 31

  let ageOnCutoff = targetYear - birthYear
  if (birthMonth > cutMonth || (birthMonth === cutMonth && birthDay > cutDay)) {
    ageOnCutoff -= 1
  }

  return ageOnCutoff
}

/**
 * Auto-calculate or suggest school grade based on birthdate, configured grades or standard rule.
 * Can take custom configured grades from school_grades collection.
 */
export function calculateGradeFromDob(
  dobString: string,
  targetYear = new Date().getFullYear(),
  customGrades?: SchoolGrade[],
): string {
  if (!dobString) return ''

  if (customGrades && customGrades.length > 0) {
    const sorted = [...customGrades].sort((a, b) => a.order - b.order)
    // Find grade that matches entry_age and cutoff_date
    for (const g of sorted) {
      if (typeof g.entry_age === 'number') {
        const cutoff = g.cutoff_date || '03-31'
        const age = calculateAgeOnCutoff(dobString, cutoff, targetYear)
        if (age !== null && age === g.entry_age) {
          return g.name
        }
      }
    }

    // If exact entry_age not matched, find closest grade by entry_age or fallback
    const firstWithAge = sorted.find((g) => typeof g.entry_age === 'number')
    if (firstWithAge) {
      const generalAge = calculateAgeOnCutoff(
        dobString,
        firstWithAge.cutoff_date || '03-31',
        targetYear,
      )
      if (generalAge !== null) {
        // If younger than first grade
        const matchingYounger = sorted
          .slice()
          .reverse()
          .find((g) => typeof g.entry_age === 'number' && generalAge >= g.entry_age)
        if (matchingYounger) return matchingYounger.name
        const smallestAgeGrade = sorted.find((g) => typeof g.entry_age === 'number')
        if (smallestAgeGrade) return smallestAgeGrade.name
      }
    }
  }

  // Fallback default March 31 calculation
  const ageOnCutoff = calculateAgeOnCutoff(dobString, '03-31', targetYear)
  if (ageOnCutoff === null) return ''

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

/**
 * Validate student grade vs birthdate against custom grade definitions.
 * Returns warning message if divergent or null if valid.
 */
export function validateStudentGradeDob(
  dobString: string,
  gradeName: string,
  targetYear = new Date().getFullYear(),
  customGrades?: SchoolGrade[],
): { isValid: boolean; suggestedGrade?: string; message?: string } {
  if (!dobString || !gradeName) return { isValid: true }

  const suggested = calculateGradeFromDob(dobString, targetYear, customGrades)
  if (!suggested) return { isValid: true }

  // Check if target grade matches
  const isMatch = suggested.trim().toLowerCase() === gradeName.trim().toLowerCase()
  if (!isMatch) {
    const targetGradeObj = customGrades?.find(
      (g) => g.name.toLowerCase() === gradeName.toLowerCase(),
    )
    const cutoff = targetGradeObj?.cutoff_date || '03-31'
    const cutoffLabel = cutoff === '03-31' ? '31/03' : cutoff.split('-').reverse().join('/')
    const age = calculateAgeOnCutoff(dobString, cutoff, targetYear)

    return {
      isValid: false,
      suggestedGrade: suggested,
      message: `Pela data de corte (${cutoffLabel}), o aluno tem ${age ?? '?'} ano(s) e deveria estar no "${suggested}", mas foi informado "${gradeName}".`,
    }
  }

  return { isValid: true, suggestedGrade: suggested }
}
