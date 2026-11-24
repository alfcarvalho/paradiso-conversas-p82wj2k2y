import pb from '@/lib/pocketbase/client'
import {
  garantirContatoImport,
  carregarContatos,
  type ContatoMirror,
} from '@/services/contatosImport'
import { normalizarTexto } from '@/lib/texto'
import type {
  Team,
  TeamMember,
  PipelineStage,
  Deal,
  Activity,
  Notification,
  Invitation,
  User,
  Enrollment,
  FamilyInteraction,
  Occurrence,
  SchoolEvent,
  EventAttendance,
  SatisfactionSurvey,
  Referral,
  KnowledgeItem,
  KnowledgeBaseItemEntry,
  KnowledgeSection,
  WhatsAppConversation,
  AutomationConfig,
  AutomationLog,
  Student,
  SchoolGrade,
  Tag,
  Wallet,
  TemplateCategory,
  MessageTemplate,
  Segment,
  SegmentFilters,
  SegmentContact,
  Campaign,
  SchoolClass,
  AgentAuditLog,
  UserRole,
  FoundingFamily,
  BirthdayRecord,
} from '@/types/crm'

// Helper for file URLs
export function getPocketBaseFileUrl(
  collectionIdOrName: string,
  recordId: string,
  filename?: string,
): string {
  if (!filename) return ''
  return `${import.meta.env.VITE_POCKETBASE_URL}/api/files/${collectionIdOrName}/${recordId}/${filename}`
}

/**
 * Normaliza textos para comparação e chaves de deduplicação:
 * Remove acentuação via NFD, passa para minúsculas, remove espaços extras e trim.
 */
export function normalizeCrmText(text?: string | null): string {
  return normalizarTexto(text || '').replace(/\s+/g, ' ')
}

/**
 * Normaliza número de telefone para chave de deduplicação (apenas dígitos).
 */
export function normalizeCrmPhone(phone?: string | null): string {
  if (!phone) return ''
  return phone.replace(/\D/g, '')
}

/**
 * Executes a record creation in PocketBase with rate-limit throttling and exponential backoff on HTTP 429.
 * @param collectionName Name of the PocketBase collection
 * @param data Payload to create
 * @param delayMs Normal inter-request throttle delay (defaults to 180ms)
 * @param maxRetries Maximum number of retries on 429 Too Many Requests
 */
async function createRecordWithThrottleAndRetry<T = any>(
  collectionName: string,
  data: Record<string, any>,
  delayMs = 180,
  maxRetries = 3,
): Promise<T> {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  let attempt = 0
  while (true) {
    try {
      const record = await pb.collection(collectionName).create<T>(data)
      if (delayMs > 0) {
        await wait(delayMs)
      }
      return record
    } catch (err: any) {
      const status =
        err?.status || err?.response?.status || (err?.message?.includes('429') ? 429 : 0)
      if (status === 429 && attempt < maxRetries) {
        attempt++
        // Backoff: 800ms, 1600ms, 3200ms
        const backoffMs = 800 * Math.pow(2, attempt - 1)
        console.warn(
          `[${collectionName}] Rate limit (429) detectado. Aguardando ${backoffMs}ms antes da tentativa ${attempt}/${maxRetries}...`,
        )
        await wait(backoffMs)
        continue
      }
      throw err
    }
  }
}

/**
 * Atualiza um registro com retry em cota (HTTP 429).
 *
 * O 429 que apareceu em produção (14/11) vinha de PATCH /students: o PocketBase
 * limita requisições por cliente e a tela de alunos dispara várias escritas em
 * sequência (grade, turma, turno, status). Não havia retry NENHUM no caminho de
 * atualização — só na criação. Resultado: a partir da N-ésima gravação a
 * requisição morria com "Too Many Requests" e a alteração do usuário se perdia
 * sem que ele soubesse por quê.
 *
 * Aqui o retry respeita `Retry-After` quando o servidor manda, e usa espera
 * crescente quando não manda. Não mascara erro de verdade: se não for 429,
 * sobe na hora.
 */
async function updateRecordWithThrottleAndRetry<T = any>(
  collectionName: string,
  id: string,
  data: Record<string, any>,
  expand?: string,
  maxRetries = 4,
): Promise<T> {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  let attempt = 0
  while (true) {
    try {
      return await pb
        .collection(collectionName)
        .update<T>(id, data, expand ? { expand } : undefined)
    } catch (err: any) {
      const status =
        err?.status || err?.response?.status || (err?.message?.includes('429') ? 429 : 0)
      if (status !== 429 || attempt >= maxRetries) throw err

      attempt++
      // O PocketBase manda Retry-After em segundos quando sabe quanto esperar.
      const retryAfterHeader =
        err?.response?.headers?.get?.('Retry-After') || err?.response?.headers?.['retry-after']
      const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : 0
      const backoffMs = retryAfterMs > 0 ? retryAfterMs : 900 * Math.pow(2, attempt - 1)

      console.warn(
        `[${collectionName}] Limite de requisições (429). Aguardando ${backoffMs}ms — tentativa ${attempt}/${maxRetries}.`,
      )
      await wait(backoffMs)
    }
  }
}

// --- AUTH & USERS ---
export const authService = {
  getCurrentUser(): User | null {
    return pb.authStore.record as unknown as User | null
  },
  isAuthenticated(): boolean {
    return pb.authStore.isValid
  },
  logout() {
    pb.authStore.clear()
  },
  async login(email: string, pass: string) {
    return await pb.collection('users').authWithPassword(email, pass)
  },
  /**
   * Envia o e-mail "Esqueci minha senha". O PocketBase devolve sucesso mesmo
   * quando o e-mail não existe (para não revelar quem tem conta), então a tela
   * deve sempre dizer "se este e-mail estiver cadastrado, o link chegou".
   */
  async requestPasswordReset(email: string) {
    return await pb.collection('users').requestPasswordReset(email)
  },
  /** Grava a nova senha usando o token que veio no link do e-mail. */
  async confirmPasswordReset(token: string, password: string, passwordConfirm: string) {
    return await pb.collection('users').confirmPasswordReset(token, password, passwordConfirm)
  },

  /**
   * Nome e logo da escola SEM sessão.
   *
   * A tela de login roda antes de qualquer autenticação e não consegue ler a
   * coleção `teams` (a regra exige vínculo). Esta rota devolve apenas nome e
   * logo — material de divulgação, não dado de família.
   */
  async getIdentidadePublica() {
    return await pb.send<{ nome: string; logo: string }>('/backend/v1/public/escola', {
      method: 'GET',
    })
  },

  /**
   * Redefinição de senha de uma funcionária pela direção da escola.
   *
   * POR QUÊ: a conta existe, está verificada e tem vínculo, mas a pessoa não
   * sabe a senha — e o e-mail de "Esqueci minha senha" depende de ela abrir a
   * mensagem. Sem este caminho, uma funcionária travada só destravava mexendo
   * no banco.
   *
   * Quem decide é o SERVIDOR (hook /backend/v1/users/reset-password): ele
   * confere se quem chama é admin do mesmo time. A tela só esconde o botão de
   * quem não é admin; esconder botão não é permissão.
   */
  async resetUserPassword(userId: string, newPassword: string) {
    return await pb.send<{
      success: boolean
      user_id: string
      email: string
      message: string
    }>('/backend/v1/users/reset-password', {
      method: 'POST',
      body: { user_id: userId, new_password: newPassword },
    })
  },

  async register(email: string, pass: string, passConfirm: string, name: string) {
    await pb.collection('users').create({
      email,
      password: pass,
      passwordConfirm: passConfirm,
      name,
    })
    return await pb.collection('users').authWithPassword(email, pass)
  },
  async getUserMemberships(userId: string): Promise<TeamMember[]> {
    return await pb.collection('team_members').getFullList<TeamMember>({
      filter: `user = '${userId}' && status = 'active'`,
      expand: 'team,user',
      sort: '-created',
    })
  },
  async getUserById(id: string): Promise<User> {
    return await pb.collection('users').getOne<User>(id)
  },
}

// --- TEAMS & BRANDING ---
export const teamService = {
  async getTeam(teamId: string): Promise<Team> {
    return await pb.collection('teams').getOne<Team>(teamId)
  },
  async updateTeam(teamId: string, data: Partial<Team> | FormData): Promise<Team> {
    return await pb.collection('teams').update<Team>(teamId, data)
  },
  async createTeamWithDefaults(
    userId: string,
    name: string,
    description?: string,
  ): Promise<{ team: Team; membership: TeamMember }> {
    // Time + vínculo admin são criados pelo hook do backend: depois do
    // isolamento por escola (migração 0032), a criação direta é negada porque
    // o vínculo ainda não existe no momento do create.
    const res = await pb.send<{
      team: { id: string; name: string }
      membership: { id: string; role: string }
    }>('/backend/v1/teams/create', {
      method: 'POST',
      body: { name, description: description || '' },
    })

    const team = { ...res.team } as Team
    const membership = { ...res.membership } as unknown as TeamMember

    // 3. Create default school pipeline stages
    const defaultStages = [
      {
        name: 'Contato Inicial',
        position: 1,
        color: '#3B82F6',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Visita Agendada',
        position: 2,
        color: '#8B5CF6',
        is_closed: false,
        follow_up_after_days: 1,
      },
      {
        name: 'Visita Realizada',
        position: 3,
        color: '#6366F1',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Pós-Visita',
        position: 4,
        color: '#06B6D4',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Em Negociação',
        position: 5,
        color: '#F59E0B',
        is_closed: false,
        follow_up_after_days: 3,
      },
      {
        name: 'Contrato Fechado',
        position: 6,
        color: '#10B981',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Cadastro Enviado',
        position: 7,
        color: '#14B8A6',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Matrícula Concluída',
        position: 8,
        color: '#059669',
        is_closed: true,
        follow_up_after_days: null,
      },
      {
        name: 'Perdido',
        position: 9,
        color: '#EF4444',
        is_closed: true,
        follow_up_after_days: null,
      },
    ]

    for (const stage of defaultStages) {
      await pb.collection('pipeline_stages').create({
        team: team.id,
        name: stage.name,
        position: stage.position,
        color: stage.color,
        is_closed: stage.is_closed,
        follow_up_after_days: stage.follow_up_after_days || 0,
      })
    }

    return { team, membership }
  },
  async getMembers(teamId: string): Promise<TeamMember[]> {
    return await pb.collection('team_members').getFullList<TeamMember>({
      filter: `team = '${teamId}'`,
      expand: 'user',
      sort: 'created',
    })
  },
  async updateMemberRole(memberId: string, role: UserRole): Promise<TeamMember> {
    return await pb.collection('team_members').update<TeamMember>(memberId, { role })
  },
  async removeMember(memberId: string): Promise<boolean> {
    return await pb.collection('team_members').delete(memberId)
  },
}

// --- INVITATIONS ---
export const invitationService = {
  async getPendingByTeam(teamId: string): Promise<Invitation[]> {
    return await pb.collection('invitations').getFullList<Invitation>({
      filter: `team = '${teamId}' && status = 'pending'`,
      expand: 'invited_by',
      sort: '-created',
    })
  },
  async createInvitation(
    teamId: string,
    email: string,
    role: UserRole,
    invitedBy: string,
  ): Promise<Invitation> {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(20)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

    return await pb.collection('invitations').create<Invitation>({
      team: teamId,
      email: email.toLowerCase().trim(),
      role,
      token,
      status: 'pending',
      invited_by: invitedBy,
      expires_at: expiresAt,
    })
  },
  async getByToken(token: string): Promise<Invitation> {
    // Lido pelo hook: quem aceita um convite ainda não é membro da escola, e a
    // regra de acesso (migração 0032) exige vínculo ativo.
    const res = await pb.send<{
      id: string
      email: string
      role: UserRole
      status: string
      expires_at: string
      team_name: string
      invited_by_name: string
    }>('/backend/v1/invites/read', { method: 'POST', body: { token } })

    return {
      id: res.id,
      email: res.email,
      role: res.role,
      status: res.status,
      expires_at: res.expires_at,
      team: '',
      token,
      expand: {
        team: { id: '', name: res.team_name } as Team,
        invited_by: { id: '', name: res.invited_by_name } as User,
      },
    } as unknown as Invitation
  },
  async revokeInvitation(id: string): Promise<Invitation> {
    return await pb.collection('invitations').update<Invitation>(id, { status: 'revoked' })
  },
  async acceptInvitation(
    /** Token público do convite (o que vai na URL), NÃO o id do registro. */
    inviteToken: string,
    name: string,
    email: string,
    password: string,
  ): Promise<{ user: User; teamId: string }> {
    // Tudo pelo hook: quem aceita ainda não é membro, e as regras de acesso
    // (migração 0032) passaram a exigir vínculo ativo para ler convite e
    // criar/atualizar o próprio vínculo.
    const res = await pb.send<{
      success: boolean
      user_id: string
      team_id: string
      role: string
      token: string
      record: Record<string, unknown> | null
    }>('/backend/v1/invites/accept', {
      method: 'POST',
      body: { token: inviteToken, name, password },
    })

    if (!res.success) throw new Error('Não foi possível aceitar o convite.')

    // BUG CORRIGIDO: o login automático pós-cadastro vivia falhando.
    //
    // Antes o hook aceitava o convite mas podia devolver token vazio (ex: por
    // regra da coleção, o authWithPassword interno falhava em silêncio) — e o
    // cliente tentava um SEGUNDO authWithPassword via API, que também dava 400
    // "Failed to authenticate" (senha trimada no servidor, conta não verificada,
    // timing) e caía na mensagem "Sua conta foi criada, mas não conseguimos
    // entrar automaticamente…".
    //
    // Agora o HOOK emite o token de sessão de forma determinística, junto com o
    // registro completo do usuário, e aqui apenas salvamos essa sessão no
    // authStore (token + model), sem chamada de rede extra e sem chance de
    // dessincronia. O vínculo (membership) já foi aplicado no servidor ANTES do
    // token ser emitido, então o redirect para /painel encontra o time certo.
    if (!res.token) {
      throw new Error(
        'Sua conta foi criada, mas não conseguimos iniciar sua sessão. Vá para a tela de login e entre com o e-mail e a senha que você acabou de definir.',
      )
    }

    pb.authStore.save(res.token, (res.record || { id: res.user_id, email }) as never)

    // Confirma que a sessão é válida de fato (levanta se o token for ruim).
    await pb.collection('users').authRefresh()

    return { user: pb.authStore.record as unknown as User, teamId: res.team_id }
  },
}

// --- PIPELINE STAGES ---
export const stageService = {
  async getStages(teamId: string): Promise<PipelineStage[]> {
    return await pb.collection('pipeline_stages').getFullList<PipelineStage>({
      filter: `team = '${teamId}'`,
      sort: 'position',
    })
  },
  async getStagesByTeam(teamId: string): Promise<PipelineStage[]> {
    return await pb.collection('pipeline_stages').getFullList<PipelineStage>({
      filter: `team = '${teamId}'`,
      sort: 'position',
    })
  },
  async createStage(teamId: string, data: Partial<PipelineStage>): Promise<PipelineStage> {
    return await pb.collection('pipeline_stages').create<PipelineStage>({
      team: teamId,
      name: data.name || 'Nova Etapa',
      position: data.position || 99,
      color: data.color || '#3B82F6',
      is_closed: data.is_closed || false,
      follow_up_after_days: data.follow_up_after_days || 0,
    })
  },
  async updateStage(stageId: string, data: Partial<PipelineStage>): Promise<PipelineStage> {
    return await pb.collection('pipeline_stages').update<PipelineStage>(stageId, data)
  },
  async deleteStage(stageId: string): Promise<boolean> {
    return await pb.collection('pipeline_stages').delete(stageId)
  },
  async reorderStages(stages: { id: string; position: number }[]): Promise<void> {
    for (const s of stages) {
      await pb.collection('pipeline_stages').update(s.id, { position: s.position })
    }
  },
}

// --- DEALS ---
export const dealService = {
  async importRdContacts(
    teamId: string,
    contacts: Array<{
      name?: string
      phone?: string
      email?: string
      address?: string
      city?: string
      state?: string
      zip?: string
      company?: string
      role?: string
      custom_fields?: Record<string, any>
    }>,
    stageId: string,
    onProgress?: (current: number, total: number) => void,
  ): Promise<{ imported: number; skipped: number; errors: number }> {
    let imported = 0
    let skipped = 0
    let errors = 0
    let processed = 0

    // Deduplication set: normalized phone digits of existing deals for this team
    const existingPhoneSet = new Set<string>()
    try {
      const existingDeals = await pb.collection('deals').getFullList<{ contact_phone?: string }>({
        filter: `team = '${teamId}'`,
        fields: 'contact_phone',
      })
      for (const d of existingDeals) {
        const digits = normalizeCrmPhone(d.contact_phone)
        if (digits) {
          // Normalize to last 8 or 9 digits or full digits for matching
          existingPhoneSet.add(digits)
          if (digits.length >= 10) {
            existingPhoneSet.add(digits.slice(-9))
            existingPhoneSet.add(digits.slice(-8))
          }
        }
      }
    } catch (err) {
      console.warn('Erro ao carregar negócios existentes para deduplicação RD:', err)
    }

    const now = new Date().toISOString()

    // Fase 3B: base canônica de contatos para casamento por chave de telefone.
    let contatosRd: ContatoMirror[] = []
    try {
      contatosRd = await carregarContatos(teamId)
    } catch (err) {
      console.warn('contacts: não foi possível carregar a base para casamento:', err)
    }

    // Helper to find value in custom_fields by matching normalized key
    const findCustomField = (
      customFields: Record<string, any> | undefined,
      targetKeys: string[],
    ): string => {
      if (!customFields || typeof customFields !== 'object') return ''
      const keys = Object.keys(customFields)
      for (const rawKey of keys) {
        // Strip leading @, strip accents, lower-case, remove underscores, dashes and spaces
        const normKey = rawKey
          .replace(/^@+/, '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')

        for (const t of targetKeys) {
          const normTarget = t
            .replace(/^@+/, '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')

          if (normKey === normTarget || normKey.includes(normTarget)) {
            const val = customFields[rawKey]
            if (val !== undefined && val !== null && String(val).trim()) {
              return String(val).trim()
            }
          }
        }
      }
      return ''
    }

    // Helper to normalize birthdate string to YYYY-MM-DD
    const normalizeDob = (val: string): string => {
      if (!val) return ''
      const trimmed = val.trim()
      // DD/MM/YYYY or DD-MM-YYYY
      const brMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
      if (brMatch) {
        const d = brMatch[1].padStart(2, '0')
        const m = brMatch[2].padStart(2, '0')
        const y = brMatch[3]
        return `${y}-${m}-${d}`
      }
      // ISO YYYY-MM-DD
      const isoMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
      if (isoMatch) {
        const y = isoMatch[1]
        const m = isoMatch[2].padStart(2, '0')
        const d = isoMatch[3].padStart(2, '0')
        return `${y}-${m}-${d}`
      }
      return ''
    }
    // Helper to normalize shift ('matutino' | 'vespertino')
    const normalizeShift = (val: string): 'matutino' | 'vespertino' | undefined => {
      if (!val) return undefined
      const norm = normalizeCrmText(val)
      if (norm.includes('vesp') || norm.includes('tarde')) return 'vespertino'
      if (norm.includes('matut') || norm.includes('manha') || norm.includes('manhã'))
        return 'matutino'
      return undefined
    }

    for (const c of contacts) {
      const rawPhone = c.phone || ''
      const digits = normalizeCrmPhone(rawPhone)

      const isDuplicate =
        Boolean(digits) &&
        (existingPhoneSet.has(digits) ||
          (digits.length >= 10 && existingPhoneSet.has(digits.slice(-9))) ||
          (digits.length >= 10 && existingPhoneSet.has(digits.slice(-8))))

      if (isDuplicate) {
        skipped++
        processed++
        onProgress?.(processed, contacts.length)
        continue
      }

      const cf = c.custom_fields || {}

      // Mapeamento de campos personalizados conforme requisitos:
      // 1. nome_crianca -> child_name
      const rawChildName = findCustomField(cf, [
        'nome_crianca',
        'nome_da_crianca',
        'crianca',
        'aluno',
        'nome_aluno',
        'nome_do_aluno',
        'child_name',
        'student_name',
      ])

      // 2. data_nascimento -> child_dob
      const rawDob = findCustomField(cf, [
        'data_nascimento',
        'data_de_nascimento',
        'nascimento',
        'nascimento_crianca',
        'nascimento_aluno',
        'dob',
        'child_dob',
        'birth_date',
        'birthday',
      ])
      const normalizedChildDob = normalizeDob(rawDob)

      // 3. serie -> grade
      const rawGrade = findCustomField(cf, [
        'serie',
        'série',
        'grade',
        'ano',
        'ano_escolar',
        'segmento',
        'turma',
      ])

      // 4. turno -> shift
      const rawShift = findCustomField(cf, ['turno', 'shift', 'periodo_turno', 'horario'])
      const normalizedShift = normalizeShift(rawShift)

      // 5. periodo_letivo -> período (guardar em nota/observação)
      const rawPeriodoLetivo = findCustomField(cf, [
        'periodo_letivo',
        'ano_letivo',
        'anoletivo',
        'periodo',
        'letivo',
        'school_year',
      ])

      // 6. tipo_atendimento -> origem/rematrícula (guardar em nota/observação, indicando "Matrícula nova" ou "Rematrícula")
      const rawTipoAtendimento = findCustomField(cf, [
        'tipo_atendimento',
        'tipo_de_atendimento',
        'tipo',
        'modalidade',
        'matricula_tipo',
        'rematricula',
        'rematrícula',
      ])
      let tipoAtendimentoLabel = ''
      if (rawTipoAtendimento) {
        const normTipo = normalizeCrmText(rawTipoAtendimento)
        if (normTipo.includes('rematricula') || normTipo.includes('rematrícula')) {
          tipoAtendimentoLabel = 'Rematrícula'
        } else if (normTipo.includes('matricula') || normTipo.includes('nova')) {
          tipoAtendimentoLabel = 'Matrícula nova'
        } else {
          tipoAtendimentoLabel = rawTipoAtendimento
        }
      }

      // Build deal record
      const contactName = (c.name || 'Contato RD Conversas').trim()
      const title = rawChildName
        ? `Família ${contactName} (${rawChildName})`
        : `Família ${contactName}`
      const fullAddressParts = [c.address, c.city, c.state, c.zip].filter(Boolean).join(', ')

      const extraNotesParts = [
        'Importado do RD Conversas',
        rawChildName ? `Aluno(a): ${rawChildName}` : '',
        rawDob ? `Nascimento: ${rawDob}` : '',
        rawGrade ? `Série informada: ${rawGrade}` : '',
        rawShift ? `Turno informado: ${rawShift}` : '',
        rawPeriodoLetivo ? `Período Letivo: ${rawPeriodoLetivo}` : '',
        tipoAtendimentoLabel ? `Tipo de Atendimento: ${tipoAtendimentoLabel}` : '',
        c.company ? `Empresa: ${c.company}` : '',
        c.role ? `Cargo: ${c.role}` : '',
        fullAddressParts ? `Endereço: ${fullAddressParts}` : '',
      ].filter(Boolean)

      const extraNotes = extraNotesParts.join(' | ')

      const dealPayload: Partial<Deal> = {
        team: teamId,
        title: title,
        contact_name: contactName,
        contact_phone: rawPhone,
        contact_email: c.email || '',
        company: c.company || '',
        stage: stageId,
        origin: 'outro',
        notes: extraNotes,
        last_activity_at: now,
      }

      if (rawChildName) {
        dealPayload.child_name = rawChildName
      }
      if (normalizedChildDob) {
        dealPayload.child_dob = normalizedChildDob
      }
      if (rawGrade) {
        dealPayload.grade = rawGrade
      }
      if (normalizedShift) {
        dealPayload.shift = normalizedShift
      }

      try {
        await createRecordWithThrottleAndRetry('deals', dealPayload, 180, 3)

        // Fase 3B: o contato RD vai para a base canônica de contatos
        // (origin=import, source_refs='rd:...') — o deal é histórico de
        // negociação, a PESSOA mora em contacts. Best-effort.
        if (contactName && rawPhone) {
          await garantirContatoImport(teamId, contatosRd, {
            name: contactName,
            phone: rawPhone,
            email: c.email || undefined,
            origem: 'rd',
            refId: contactName,
          })
        }

        if (digits) {
          existingPhoneSet.add(digits)
          if (digits.length >= 10) {
            existingPhoneSet.add(digits.slice(-9))
            existingPhoneSet.add(digits.slice(-8))
          }
        }
        imported++
      } catch (err) {
        console.error('Erro ao importar contato RD para deal:', err)
        errors++
      }

      processed++
      onProgress?.(processed, contacts.length)
    }

    return { imported, skipped, errors }
  },

  async getDeals(teamId: string): Promise<Deal[]> {
    return await pb.collection('deals').getFullList<Deal>({
      filter: `team = '${teamId}'`,
      expand: 'stage,owner,referred_by',
      sort: '-updated',
    })
  },
  async getDealsByTeam(teamId: string): Promise<Deal[]> {
    return await pb.collection('deals').getFullList<Deal>({
      filter: `team = '${teamId}'`,
      expand: 'stage,owner,referred_by',
      sort: '-updated',
    })
  },

  /**
   * Negócios de uma LISTA de conversas — o que a Central precisa de fato.
   *
   * POR QUÊ (18/11/2026): a Central carregava TODOS os negócios da escola
   * (3.4 mil, com `expand` de etapa e responsável) só para descobrir qual
   * negócio pertence a cada conversa da lista. Isso era a maior parte do tempo
   * de abertura da tela.
   *
   * Agora pede só os negócios linkados às conversas visíveis (pelo campo
   * `deal`) e, para as conversas sem vínculo, os que casam pelo telefone.
   * Devolve no mesmo formato, então nada na tela precisa mudar.
   */
  async getDealsForConversations(
    teamId: string,
    dealIds: string[],
    telefones: string[],
  ): Promise<Deal[]> {
    const ids = (dealIds || []).filter(Boolean)
    const tels = (telefones || [])
      .map((t) => (t || '').replace(/\D/g, ''))
      .filter((t) => t.length >= 8)
      .map((t) => t.slice(-8))

    const partes: string[] = []
    if (ids.length) {
      partes.push('(' + ids.map((i) => `id = '${i}'`).join(' || ') + ')')
    }
    // `~` no PocketBase é LIKE: casa o final do telefone sem precisar de OR
    // gigante. Limitamos para não estourar o tamanho da URL.
    for (const t of tels.slice(0, 40)) {
      partes.push(`contact_phone ~ '${t}'`)
    }
    if (!partes.length) return []

    try {
      return await pb.collection('deals').getFullList<Deal>({
        filter: `team = '${teamId}' && (${partes.join(' || ')})`,
        expand: 'stage,owner,referred_by',
      })
    } catch {
      // Filtro recusado (telefone com caractere estranho, por exemplo):
      // devolve vazio em vez de derrubar a Central.
      return []
    }
  },
  /**
   * Negócios para a LISTA de contatos (Run 8B): sem `expand` (a lista não usa
   * etapa/responsável) e com `fields` mínimos. A base tem 3.4 mil deals — o
   * fetch anterior (getDealsByTeam, com expand de 3 relações) custava 4
   * páginas e ~1s só de execução no servidor para alimentar título, nome,
   * telefone e origem da linha.
   */
  async getDealsListaContatos(teamId: string): Promise<Deal[]> {
    return await pb.collection('deals').getFullList<Deal>({
      filter: `team = '${teamId}'`,
      fields:
        'id,team,title,contact_name,contact_email,contact_phone,child_name,mother_name,father_name,origin,tags,wallet,updated',
      sort: '-updated',
    })
  },

  async getDeal(id: string): Promise<Deal> {
    return await pb.collection('deals').getOne<Deal>(id, {
      expand: 'stage,owner,team,referred_by',
    })
  },
  async createDeal(data: Partial<Deal>): Promise<Deal> {
    const now = new Date().toISOString()
    const deal = await pb.collection('deals').create<Deal>(
      {
        ...data,
        last_activity_at: now,
      },
      { expand: 'stage,owner,referred_by' },
    )

    if (data.referred_by && data.team) {
      try {
        await pb.collection('referrals').create({
          team: data.team,
          referrer_deal: data.referred_by,
          referred_deal: deal.id,
          referred_name: `${deal.child_name || deal.title} (${deal.title})`,
          referred_phone: deal.contact_phone || '',
          status: 'aguardando',
          referral_date: now,
          reward_notes: 'Indicação registrada no cadastro de captação',
          thanked: false,
        })
      } catch {
        /* intentionally ignored */
      }
    }

    return deal
  },
  async updateDeal(id: string, data: Partial<Deal>): Promise<Deal> {
    return await pb.collection('deals').update<Deal>(id, data, {
      expand: 'stage,owner,referred_by',
    })
  },
  async updateDealStage(id: string, stageId: string, isClosed: boolean): Promise<Deal> {
    const updateData: Partial<Deal> = {
      stage: stageId,
      last_activity_at: new Date().toISOString(),
    }
    if (isClosed) {
      updateData.closed_at = new Date().toISOString()
    }
    return await pb
      .collection('deals')
      .update<Deal>(id, updateData, { expand: 'stage,owner,referred_by' })
  },
  async deleteDeal(id: string): Promise<boolean> {
    return await pb.collection('deals').delete(id)
  },
}

// --- ACTIVITIES ---
export const activityService = {
  async getActivitiesByDeal(dealId: string): Promise<Activity[]> {
    return await pb.collection('activities').getFullList<Activity>({
      filter: `deal = '${dealId}'`,
      expand: 'created_by',
      sort: '-created',
    })
  },
  async getRecentActivities(teamId: string, limit = 15): Promise<Activity[]> {
    return await pb
      .collection('activities')
      .getList<Activity>(1, limit, {
        filter: `deal.team = '${teamId}'`,
        expand: 'deal,created_by',
        sort: '-created',
      })
      .then((res) => res.items)
  },
  async getUserPendingFollowups(userId: string): Promise<Activity[]> {
    return await pb.collection('activities').getFullList<Activity>({
      filter: `created_by = '${userId}' && completed = false && due_at != ''`,
      expand: 'deal,deal.stage',
      sort: 'due_at',
    })
  },
  async getPendingFollowups(teamId: string): Promise<Activity[]> {
    return await pb.collection('activities').getFullList<Activity>({
      filter: `deal.team = '${teamId}'`,
      expand: 'deal,deal.stage,created_by',
      sort: 'due_at',
    })
  },
  async createActivity(data: Partial<Activity>): Promise<Activity> {
    const act = await pb
      .collection('activities')
      .create<Activity>(data, { expand: 'created_by,deal' })
    if (data.deal) {
      await pb.collection('deals').update(data.deal, {
        last_activity_at: new Date().toISOString(),
      })
    }
    return act
  },
  async completeActivity(activityId: string): Promise<Activity> {
    const now = new Date().toISOString()
    return await pb.collection('activities').update<Activity>(activityId, {
      completed: true,
      completed_at: now,
    })
  },
  async deleteActivity(activityId: string): Promise<boolean> {
    return await pb.collection('activities').delete(activityId)
  },
}

// --- NOTIFICATIONS ---
export const notificationService = {
  /**
   * Notificações do usuário para o sino do topo.
   *
   * POR QUÊ (18/11/2026): esta função usava `getFullList`, que pagina de 1000
   * em 1000 até acabar. O usuário tinha mais de 11 MIL notificações, então
   * CADA chamada fazia 11 requisições e baixava o histórico inteiro — e isso
   * se repetia a cada 30 segundos, em toda aba aberta.
   *
   * Era a causa da lentidão geral e da demora ao abrir o anexo: a fila de
   * requisições de notificação competia com o upload.
   *
   * O sino só precisa das mais recentes: as 30 últimas bastam para mostrar o
   * contador e a lista. O que ficou para trás continua no banco.
   */
  async getUserNotifications(userId: string, limite: number = 30): Promise<Notification[]> {
    if (limite > 0) {
      const r = await pb.collection('notifications').getList<Notification>(1, limite, {
        filter: `user = '${userId}'`,
        sort: '-created',
      })
      return r.items
    }
    return await pb.collection('notifications').getFullList<Notification>({
      filter: `user = '${userId}'`,
      sort: '-created',
    })
  },

  /** Só a CONTAGEM de não lidas — sem baixar registro nenhum. */
  async countUnread(userId: string): Promise<number> {
    try {
      const r = await pb.collection('notifications').getList(1, 1, {
        filter: `user = '${userId}' && read = false`,
        skipTotal: false,
      })
      return r.totalItems
    } catch {
      return 0
    }
  },
  async getNotifications(userId: string, limite: number = 30): Promise<Notification[]> {
    if (limite > 0) {
      const r = await pb.collection('notifications').getList<Notification>(1, limite, {
        filter: `user = '${userId}'`,
        sort: '-created',
      })
      return r.items
    }
    return await pb.collection('notifications').getFullList<Notification>({
      filter: `user = '${userId}'`,
      sort: '-created',
    })
  },
  async markAsRead(id: string): Promise<Notification> {
    return await pb.collection('notifications').update<Notification>(id, { read: true })
  },
  async markAllAsRead(userId: string): Promise<void> {
    const unread = await pb.collection('notifications').getFullList<Notification>({
      filter: `user = '${userId}' && read = false`,
    })
    for (const notif of unread) {
      await pb.collection('notifications').update(notif.id, { read: true })
    }
  },
  async broadcastWonDeal(
    teamId: string,
    familyTitle: string,
    childName?: string,
    referrerDealId?: string,
  ): Promise<void> {
    const members = await teamService.getMembers(teamId)
    for (const m of members) {
      if (m.user) {
        await pb
          .collection('notifications')
          .create({
            user: m.user,
            title: '🎓 Nova Matrícula Concluída!',
            message: `${familyTitle}${childName ? ` (${childName})` : ''} concluiu a matrícula com sucesso!`,
            link: '/pipeline',
            read: false,
          })
          .catch(() => {})
      }
    }

    if (referrerDealId) {
      try {
        const referrals = await pb.collection('referrals').getFullList<Referral>({
          filter: `referrer_deal = '${referrerDealId}'`,
        })
        for (const r of referrals) {
          await pb.collection('referrals').update(r.id, { status: 'matriculada' })
        }
      } catch {
        /* intentionally ignored */
      }
    }
  },
}

// --- PILAR 2: ENROLLMENTS (MATRÍCULA / REMATRÍCULA) ---
export const enrollmentService = {
  async getEnrollmentsByTeam(teamId: string): Promise<Enrollment[]> {
    return await pb.collection('enrollments').getFullList<Enrollment>({
      filter: `team = '${teamId}'`,
      expand: 'deal',
      sort: 'student_name',
    })
  },
  async getEnrollment(id: string): Promise<Enrollment> {
    return await pb.collection('enrollments').getOne<Enrollment>(id, { expand: 'deal' })
  },
  async createEnrollment(data: Partial<Enrollment>): Promise<Enrollment> {
    return await pb.collection('enrollments').create<Enrollment>(data, { expand: 'deal' })
  },
  async updateEnrollment(id: string, data: Partial<Enrollment>): Promise<Enrollment> {
    return await pb.collection('enrollments').update<Enrollment>(id, data, { expand: 'deal' })
  },
  async deleteEnrollment(id: string): Promise<boolean> {
    return await pb.collection('enrollments').delete(id)
  },
}

// --- PILAR 3: FIDELIZAÇÃO ---
export const loyaltyService = {
  async getInteractionsByTeam(teamId: string): Promise<FamilyInteraction[]> {
    return await pb.collection('interactions').getFullList<FamilyInteraction>({
      filter: `team = '${teamId}'`,
      expand: 'deal,responsible',
      sort: '-interaction_date,-created',
    })
  },
  async getInteractionsByDeal(dealId: string): Promise<FamilyInteraction[]> {
    return await pb.collection('interactions').getFullList<FamilyInteraction>({
      filter: `deal = '${dealId}'`,
      expand: 'responsible',
      sort: '-interaction_date,-created',
    })
  },
  async createInteraction(data: Partial<FamilyInteraction>): Promise<FamilyInteraction> {
    return await pb
      .collection('interactions')
      .create<FamilyInteraction>(data, { expand: 'deal,responsible' })
  },

  async getOccurrencesByTeam(teamId: string): Promise<Occurrence[]> {
    return await pb.collection('occurrences').getFullList<Occurrence>({
      filter: `team = '${teamId}'`,
      expand: 'deal,author',
      sort: '-date,-created',
    })
  },
  async getOccurrencesByDeal(dealId: string): Promise<Occurrence[]> {
    return await pb.collection('occurrences').getFullList<Occurrence>({
      filter: `deal = '${dealId}'`,
      expand: 'author',
      sort: '-date,-created',
    })
  },
  async createOccurrence(data: Partial<Occurrence>): Promise<Occurrence> {
    return await pb.collection('occurrences').create<Occurrence>(data, { expand: 'deal,author' })
  },

  async getEventsByTeam(teamId: string): Promise<SchoolEvent[]> {
    return await pb.collection('events').getFullList<SchoolEvent>({
      filter: `team = '${teamId}'`,
      sort: '-event_date',
    })
  },
  async createEvent(data: Partial<SchoolEvent>): Promise<SchoolEvent> {
    return await pb.collection('events').create<SchoolEvent>(data)
  },
  async getAttendanceByTeam(teamId: string): Promise<EventAttendance[]> {
    return await pb.collection('event_attendance').getFullList<EventAttendance>({
      filter: `team = '${teamId}'`,
      expand: 'event,deal',
      sort: '-created',
    })
  },
  async getAttendanceByDeal(dealId: string): Promise<EventAttendance[]> {
    return await pb.collection('event_attendance').getFullList<EventAttendance>({
      filter: `deal = '${dealId}'`,
      expand: 'event',
      sort: '-created',
    })
  },
  async recordAttendance(data: Partial<EventAttendance>): Promise<EventAttendance> {
    return await pb
      .collection('event_attendance')
      .create<EventAttendance>(data, { expand: 'event,deal' })
  },

  async getSurveysByTeam(teamId: string): Promise<SatisfactionSurvey[]> {
    return await pb.collection('satisfaction_surveys').getFullList<SatisfactionSurvey>({
      filter: `team = '${teamId}'`,
      expand: 'deal',
      sort: '-survey_date,-created',
    })
  },
  async getSurveysByDeal(dealId: string): Promise<SatisfactionSurvey[]> {
    return await pb.collection('satisfaction_surveys').getFullList<SatisfactionSurvey>({
      filter: `deal = '${dealId}'`,
      sort: '-survey_date,-created',
    })
  },
  async createSurvey(data: Partial<SatisfactionSurvey>): Promise<SatisfactionSurvey> {
    return await pb
      .collection('satisfaction_surveys')
      .create<SatisfactionSurvey>(data, { expand: 'deal' })
  },
  async updateSurvey(id: string, data: Partial<SatisfactionSurvey>): Promise<SatisfactionSurvey> {
    return await pb.collection('satisfaction_surveys').update<SatisfactionSurvey>(id, data)
  },

  async getReferralsByTeam(teamId: string): Promise<Referral[]> {
    return await pb.collection('referrals').getFullList<Referral>({
      filter: `team = '${teamId}'`,
      expand: 'referrer_deal,referred_deal',
      sort: '-referral_date,-created',
    })
  },
  async getReferralsByReferrer(referrerDealId: string): Promise<Referral[]> {
    return await pb.collection('referrals').getFullList<Referral>({
      filter: `referrer_deal = '${referrerDealId}'`,
      expand: 'referred_deal',
      sort: '-referral_date,-created',
    })
  },
  async createReferral(data: Partial<Referral>): Promise<Referral> {
    return await pb
      .collection('referrals')
      .create<Referral>(data, { expand: 'referrer_deal,referred_deal' })
  },
  async updateReferral(id: string, data: Partial<Referral>): Promise<Referral> {
    return await pb
      .collection('referrals')
      .update<Referral>(id, data, { expand: 'referrer_deal,referred_deal' })
  },
}

// --- KNOWLEDGE BASE ---
export const knowledgeService = {
  async getByTeam(teamId: string): Promise<KnowledgeItem[]> {
    return await pb.collection('knowledge_base').getFullList<KnowledgeItem>({
      filter: `team = '${teamId}'`,
      sort: 'order,created',
    })
  },
  async createItem(data: Partial<KnowledgeItem>): Promise<KnowledgeItem> {
    return await pb.collection('knowledge_base').create<KnowledgeItem>(data)
  },
  async updateItem(id: string, data: Partial<KnowledgeItem>): Promise<KnowledgeItem> {
    return await pb.collection('knowledge_base').update<KnowledgeItem>(id, data)
  },
  async deleteItem(id: string): Promise<boolean> {
    return await pb.collection('knowledge_base').delete(id)
  },

  // Multi-content items per Knowledge Base (RD Conversas style)
  async getBaseItems(knowledgeBaseId: string): Promise<KnowledgeBaseItemEntry[]> {
    return await pb.collection('knowledge_base_items').getFullList<KnowledgeBaseItemEntry>({
      filter: `knowledge_base = '${knowledgeBaseId}'`,
      sort: 'order,created',
    })
  },
  async createBaseItem(
    data: FormData | Partial<KnowledgeBaseItemEntry>,
  ): Promise<KnowledgeBaseItemEntry> {
    return await pb.collection('knowledge_base_items').create<KnowledgeBaseItemEntry>(data as any)
  },
  async updateBaseItem(
    id: string,
    data: FormData | Partial<KnowledgeBaseItemEntry>,
  ): Promise<KnowledgeBaseItemEntry> {
    return await pb
      .collection('knowledge_base_items')
      .update<KnowledgeBaseItemEntry>(id, data as any)
  },
  async deleteBaseItem(id: string): Promise<boolean> {
    return await pb.collection('knowledge_base_items').delete(id)
  },

  // Fetch external webpage content via server-side hook
  async fetchPageContent(url: string): Promise<{
    success: boolean
    url: string
    title: string
    content: string
    error?: string
  }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/knowledge/fetch-page`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify({ url }),
      },
    )
    const payload = await res.json()
    if (!res.ok) {
      return {
        success: false,
        url,
        title: url,
        content: '',
        error: payload?.error || 'Erro ao consultar a página',
      }
    }
    return payload
  },

  /**
   * Revisão por IA de um documento da base (hook whatsapp_ai_review.js).
   * Usa o MESMO provedor/motor que o agente usa ($ai.chat). Devolve só
   * sugestões — quem aplica é o operador. Erro do provedor = exceção com
   * mensagem amigável.
   */
  async revisarComIA(data: {
    texto: string
    titulo?: string
  }): Promise<{ sugestoes: import('@/types/crm').AiReviewSuggestion[] }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/ai-review`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(data),
      },
    )
    const payload = await res.json()
    if (!res.ok) throw new Error(payload?.error || 'A revisão por IA falhou. Tente novamente.')
    return payload
  },

  async extractDocument(file: File, teamId?: string): Promise<{ text: string; fileName: string }> {
    // Client-side extraction via documentExtractor service
    const { extractTextFromFile } = await import('@/services/documentExtractor')
    const text = await extractTextFromFile(file)
    return {
      text,
      fileName: file.name,
    }
  },
  async classifyDocument(data: {
    team_id: string
    file_name: string
    text_content: string
  }): Promise<{
    file_name: string
    sections: Array<{
      section: KnowledgeSection
      section_label: string
      original_excerpt: string
      extracted_content: string
    }>
  }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/knowledge/classify-document`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(data),
      },
    )
    const payload = await res.json()
    if (!res.ok) throw new Error(payload?.error || 'Erro ao classificar documento com IA')
    return payload
  },
}

// --- WHATSAPP CONVERSATIONS ---
export const whatsappService = {
  /**
   * Conversas da escola.
   *
   * `limite` existe por causa da lentidão relatada em 18/11: a Central pedia
   * TODAS as conversas (com `expand: deal`) antes de pintar a primeira linha.
   * Com a base crescendo, isso vira vários segundos de tela cinza a cada
   * abertura.
   *
   * Agora a tela pede as 200 mais recentes — que é o que a secretaria
   * realmente olha — e busca o resto só quando ela procura por alguém. O valor
   * 0 mantém o comportamento antigo (tudo), para quem precisar.
   */
  async getConversationsByTeam(
    teamId: string,
    limite: number = 200,
  ): Promise<WhatsAppConversation[]> {
    const opcoes = {
      filter: `team = '${teamId}'`,
      expand: 'deal',
      sort: '-last_message_at,-updated',
    }
    if (limite > 0) {
      return await pb
        .collection('whatsapp_conversations')
        .getList<WhatsAppConversation>(1, limite, opcoes)
        .then((r) => r.items)
    }
    return await pb.collection('whatsapp_conversations').getFullList<WhatsAppConversation>(opcoes)
  },

  /**
   * Busca conversa por telefone/nome no servidor. SEM ACENTO (regra geral):
   * "Antônio" ≡ "Antonio" — o PocketBase não normaliza acento no LIKE (~),
   * então o nome é buscado por varredura em memória (mesma regra da busca da
   * tela, src/lib/texto.ts); telefone e última mensagem continuam no servidor.
   */
  async buscarConversas(teamId: string, termo: string): Promise<WhatsAppConversation[]> {
    const t = (termo || '').replace(/'/g, '').trim()
    if (!t) return []
    const digitos = t.replace(/\D/g, '')
    const soTelefone = digitos.length >= 3
    const filtro = `team = '${teamId}'` + (soTelefone ? ` && phone_number ~ '${digitos}'` : '')
    const r = await pb
      .collection('whatsapp_conversations')
      .getList<WhatsAppConversation>(1, soTelefone ? 50 : 500, {
        filter: filtro,
        expand: 'deal',
        sort: '-last_message_at',
      })
    if (soTelefone) return r.items
    const q = normalizarTexto(t)
    return r.items.filter(
      (c) =>
        q &&
        (normalizarTexto(c.family_name || '').includes(q) ||
          normalizarTexto(c.last_message || '').includes(q)),
    )
  },
  async getConversation(id: string): Promise<WhatsAppConversation> {
    return await pb.collection('whatsapp_conversations').getOne<WhatsAppConversation>(id, {
      expand: 'deal',
    })
  },
  async updateConversation(
    id: string,
    data: Partial<WhatsAppConversation>,
  ): Promise<WhatsAppConversation> {
    return await pb.collection('whatsapp_conversations').update<WhatsAppConversation>(id, data)
  },
  /**
   * Cria a conversa no CRM direto do frontend ("+ Nova Conversa"), SEM falar
   * com a Meta — nenhum envio acontece aqui. Se o número já tem conversa
   * (mesmos últimos 9 dígitos no time), a existente é devolvida em vez de
   * duplicar. `phone_number_id` fica vazio: quem preenche é o send-message,
   * na hora em que o operador escrever de verdade.
   */
  async criarConversa(data: {
    team_id: string
    telefone: string
    nome?: string
  }): Promise<WhatsAppConversation> {
    const existentes = await pb
      .collection('whatsapp_conversations')
      .getFullList<WhatsAppConversation>({
        filter: `team = '${data.team_id}'`,
        limit: 500,
      })
    // Chave de comparação: últimos 9 dígitos — mesmo padrão do backend e do
    // casamento de contatos do inbox (conversasUtils.chaveTelefone, que não é
    // importado aqui para evitar dependência circular com a camada de UI).
    const chave = normalizeCrmPhone(data.telefone).slice(-9)
    const existente = existentes.find((c) => normalizeCrmPhone(c.phone_number).slice(-9) === chave)
    if (existente) return existente

    const nome = (data.nome || '').trim()
    return await pb.collection('whatsapp_conversations').create<WhatsAppConversation>({
      team: data.team_id,
      phone_number: `+55${data.telefone}`,
      display_name: nome || `Contato +55${data.telefone}`,
      family_name: nome || `Contato +55${data.telefone}`,
      name_edited: nome ? true : false,
      status: 'bot_active',
    })
  },
  async simulateIncoming(data: {
    team_id: string
    phone_number: string
    family_name?: string
    message: string
    conversation_id?: string | null
    /** Envia a resposta do agente pela API oficial da Meta (teste real). */
    simulate_send?: boolean
  }) {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/simulate-incoming`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(data),
      },
    )
    const payload = await res.json()
    if (!res.ok) throw new Error(payload?.error || 'Erro ao processar mensagem do WhatsApp')
    return payload
  },
}

// --- AUTOMATIONS CONFIG & LOGS ---
export const automationsService = {
  async getConfigsByTeam(teamId: string): Promise<AutomationConfig[]> {
    return await pb.collection('automations_config').getFullList<AutomationConfig>({
      filter: `team = '${teamId}'`,
      sort: 'created',
    })
  },
  async updateConfig(id: string, data: Partial<AutomationConfig>): Promise<AutomationConfig> {
    return await pb.collection('automations_config').update<AutomationConfig>(id, data)
  },
  async getLogsByTeam(teamId: string, limit = 50): Promise<AutomationLog[]> {
    return await pb.collection('automations_log').getFullList<AutomationLog>({
      filter: `team = '${teamId}'`,
      expand: 'deal',
      sort: '-sent_at,-created',
      limit,
    })
  },
  async testTrigger(data: {
    team_id: string
    trigger_key: string
    deal_id?: string | null
    recipient_name: string
    recipient_contact: string
    channel: 'whatsapp' | 'email'
  }) {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/automations/test-trigger`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(data),
      },
    )
    const payload = await res.json()
    if (!res.ok) throw new Error(payload?.error || 'Erro ao testar automação')
    return payload
  },
  async getAgentExitSkills(teamId: string): Promise<import('@/types/crm').AgentExitSkill[]> {
    const defaultSkills: import('@/types/crm').AgentExitSkill[] = [
      {
        key: 'no_context',
        title: 'Sair do agente ao faltar contexto',
        description:
          'Quando o assistente não encontra uma resposta ou está fora do escopo da base de conhecimento.',
        type: 'SAÍDA DO AGENTE',
        enabled: true,
      },
      {
        key: 'human_request',
        title: 'Sair do agente ao receber solicitação para falar com um humano',
        description:
          'Solicita para falar com um atendente, consultor ou vendedor, usando termos como "atendimento humano".',
        type: 'SAÍDA DO AGENTE',
        enabled: true,
      },
      {
        key: 'negative_sentiment',
        title: 'Sair do agente ao detectar sentimentos negativos',
        description:
          'Demonstra frustração extrema, usa palavras ofensivas, culpa o assistente ou faz ameaças.',
        type: 'SAÍDA DO AGENTE',
        enabled: true,
      },
      {
        key: 'conversation_end',
        title: 'Sair do agente ao encerrar a conversa',
        description:
          "Demonstra agradecer, se despedir ou encerrar a conversa usando termos como 'sair' ou 'finalizar'.",
        type: 'SAÍDA DO AGENTE',
        enabled: true,
      },
      {
        key: 'system_error',
        title: 'Sair do agente ao acontecer um erro',
        description: 'Quando houver instabilidades e problemas no processamento da IA.',
        type: 'SAÍDA DO AGENTE',
        enabled: true,
      },
    ]

    try {
      const records = await pb
        .collection('knowledge_base')
        .getFullList<import('@/types/crm').KnowledgeItem>({
          filter: `team = '${teamId}' && section = 'handoff_rules'`,
          sort: '-created',
        })

      if (records.length > 0 && records[0].metadata) {
        const meta =
          typeof records[0].metadata === 'string'
            ? JSON.parse(records[0].metadata)
            : records[0].metadata
        if (meta && Array.isArray(meta.skills) && meta.skills.length > 0) {
          return meta.skills
        }
      }
    } catch (err) {
      console.warn('Erro ao carregar habilidades de saída do agente:', err)
    }

    return defaultSkills
  },
  async saveAgentExitSkills(
    teamId: string,
    skills: import('@/types/crm').AgentExitSkill[],
  ): Promise<import('@/types/crm').AgentExitSkill[]> {
    const records = await pb
      .collection('knowledge_base')
      .getFullList<import('@/types/crm').KnowledgeItem>({
        filter: `team = '${teamId}' && section = 'handoff_rules'`,
        sort: '-created',
      })

    if (records.length > 0) {
      const existing = records[0]
      let currentMeta: any = {}
      if (existing.metadata) {
        currentMeta =
          typeof existing.metadata === 'string' ? JSON.parse(existing.metadata) : existing.metadata
      }
      currentMeta.skills = skills

      await pb.collection('knowledge_base').update(existing.id, {
        metadata: JSON.stringify(currentMeta),
      })
    } else {
      await pb.collection('knowledge_base').create({
        team: teamId,
        section: 'handoff_rules',
        title: 'Habilidades e Regras de Handoff',
        content:
          'Critérios e regras de saída do agente para transferência automática ao atendimento humano.',
        order: 7,
        metadata: JSON.stringify({ skills }),
      })
    }

    return skills
  },
}

// --- MÓDULO: AGENTES DE IA (Estilo RD Conversas "Agentes e Habilidades") ---
export const aiAgentService = {
  async getByTeam(teamId: string): Promise<import('@/types/crm').AiAgent[]> {
    return await pb.collection('ai_agents').getFullList<import('@/types/crm').AiAgent>({
      filter: `team = '${teamId}'`,
      sort: '-is_default,-created',
    })
  },
  async getById(id: string): Promise<import('@/types/crm').AiAgent> {
    return await pb.collection('ai_agents').getOne<import('@/types/crm').AiAgent>(id)
  },
  async create(
    data: Partial<import('@/types/crm').AiAgent>,
  ): Promise<import('@/types/crm').AiAgent> {
    return await pb.collection('ai_agents').create<import('@/types/crm').AiAgent>(data)
  },
  async update(
    id: string,
    data: Partial<import('@/types/crm').AiAgent>,
  ): Promise<import('@/types/crm').AiAgent> {
    return await pb.collection('ai_agents').update<import('@/types/crm').AiAgent>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('ai_agents').delete(id)
  },
  async setDefault(id: string, teamId: string): Promise<void> {
    // Unset current default
    const existing = await pb.collection('ai_agents').getFullList({
      filter: `team = '${teamId}' && is_default = true`,
    })
    for (const ag of existing) {
      if (ag.id !== id) {
        await pb.collection('ai_agents').update(ag.id, { is_default: false })
      }
    }
    await pb.collection('ai_agents').update(id, { is_default: true, is_active: true })
  },
}

// --- RD STATION CONVERSAS INTEGRATION ---
export interface RdConversasSendPayload {
  phone: string
  message?: string
  name?: string
  template_id?: string
  template_variables?: string[]
  sent_by?: 'bot' | 'operator'
}

export interface RdConversasSendResponse {
  success: boolean
  provider?: string
  contact_id?: string
  code?: string
  error?: string
  details?: string
  data?: any
}

export interface RdConversasStatusResponse {
  configured: boolean
  connected: boolean
  message: string
  tested_at?: string
  provider?: string
  error?: string
  details?: string
}

export const rdConversasService = {
  async getStatus(): Promise<RdConversasStatusResponse> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/rd-conversas/status`,
      {
        method: 'GET',
        headers: {
          Authorization: pb.authStore.token,
        },
      },
    )
    return await res.json()
  },

  async getContacts(): Promise<{
    total: number
    count: number
    contacts: import('@/types/crm').RdContact[]
  }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/rd-conversas/contacts`,
      {
        method: 'GET',
        headers: {
          Authorization: pb.authStore.token,
        },
      },
    )
    const data = await res.json()
    if (!res.ok || data.success === false) {
      const errorMsg = data?.error || 'Falha ao buscar contatos do RD Station Conversas'
      const err = new Error(errorMsg) as Error & {
        code?: string
        details?: string
        statusCode?: number
      }
      err.code = data?.code
      err.details = data?.details
      err.statusCode = res.status
      throw err
    }
    return data
  },

  async sendMessage(payload: RdConversasSendPayload): Promise<RdConversasSendResponse> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/rd-conversas/send-message`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(payload),
      },
    )
    const data = await res.json()
    if (!res.ok || data.success === false) {
      const errorMsg = data?.error || 'Falha ao enviar mensagem via RD Station Conversas'
      const err = new Error(errorMsg) as Error & {
        code?: string
        details?: string
        statusCode?: number
        data?: any
      }
      err.code = data?.code
      err.details = data?.details
      err.statusCode = res.status
      err.data = data
      throw err
    }
    return data
  },
}

// --- WHATSAPP OFICIAL (META CLOUD API) ---
/**
 * NOVA CONVERSA — a ESCOLA inicia o contato com a família.
 *
 * Substitui o uso de `whatsappService.simulateIncoming` no botão "Iniciar Nova
 * Conversa". O simulateIncoming finge que a FAMÍLIA escreveu: o texto entra
 * como mensagem recebida, o bot responde e a conversa cai na caixa da escola.
 * Não é envio — é simulação de recebimento. Estas funções enviam de verdade,
 * da escola para a família, pelo número de família.
 */
export const novaConversaService = {
  /** Quem receberia, sem enviar nada. Serve para a prévia do modal. */
  async contatosElegiveis(payload: {
    team_id: string
    carteiras?: string[]
    serie?: string
    turno?: string
    busca?: string
    telefone?: string
  }): Promise<{ success: boolean; total: number; amostra: any[]; tem_mais: boolean }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/contatos-elegiveis`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(payload),
      },
    )
    const data = await res.json()
    if (!res.ok) throw new Error(data?.error || 'Erro ao contar os contatos')
    return data
  },

  /** Envia de verdade: da escola para a família. */
  async enviar(payload: {
    team_id: string
    mensagem?: string
    carteiras?: string[]
    serie?: string
    turno?: string
    busca?: string
    telefone?: string
    /** ID do registro em message_templates: nome e idioma vêm do banco. */
    template_id?: string
    /** Valores de {{1}}, {{2}}… Aceita {nome} e {primeiro_nome} por contato. */
    template_values?: string[]
    /** Envia só para este número, ignorando a seleção. */
    teste_phone?: string
    confirmar?: boolean
    limite?: number
  }): Promise<{
    success: boolean
    total: number
    enviados: number
    falhas: number
    fora_da_janela?: number
    requer_confirmacao?: boolean
    limite?: number
    message: string
    resultados: Array<{ nome: string; telefone: string; ok: boolean; motivo: string }>
  }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/nova-conversa`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(payload),
      },
    )
    const data = await res.json()
    if (!res.ok || data.success === false) {
      throw new Error(data?.error || 'Erro ao enviar a nova conversa')
    }
    return data
  },
}

export const whatsappOfficialService = {
  async getStatus(teamId?: string): Promise<import('@/types/crm').WhatsAppOfficialStatus> {
    const query = teamId ? `?team_id=${encodeURIComponent(teamId)}` : ''
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/status${query}`,
      {
        method: 'GET',
        headers: {
          Authorization: pb.authStore.token,
        },
      },
    )
    return await res.json()
  },

  async saveSettings(
    payload: import('@/types/crm').WhatsAppSaveSettingsPayload,
  ): Promise<{ success: boolean; message: string; settings_id?: string }> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/save-settings`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(payload),
      },
    )
    const data = await res.json()
    if (!res.ok || data.success === false) {
      throw new Error(data?.error || 'Erro ao salvar configurações do WhatsApp Oficial')
    }
    return data
  },

  async sendMessage(
    payload: import('@/types/crm').WhatsAppSendMessagePayload,
  ): Promise<import('@/types/crm').WhatsAppSendMessageResponse> {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/send-message`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(payload),
      },
    )
    const data = await res.json()
    if (!res.ok || data.success === false) {
      const errorMsg = data?.error || 'Falha ao enviar mensagem via WhatsApp Oficial da Meta'
      const err = new Error(errorMsg) as Error & {
        code?: string
        details?: any
        statusCode?: number
        data?: any
      }
      err.code = data?.code
      err.details = data?.details
      err.statusCode = res.status
      err.data = data
      throw err
    }
    return data
  },

  /**
   * Envia mídia (imagem/áudio/PDF/doc) numa conversa existente.
   * Lê o arquivo como base64 e chama /whatsapp/send-media.
   * SEM token da Meta configurado: o backend grava a bolha localmente e
   * responde 200 com warning (não dá erro).
   */
  async sendWhatsAppMedia(
    conversationId: string,
    file: File,
    senderName?: string,
  ): Promise<{ ok?: boolean; delivered?: boolean; warning?: string; media_id?: string }> {
    const dataBase64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const result = String(reader.result || '')
        // FileReader.readAsDataURL devolve "data:<mime>;base64,<payload>"
        const idx = result.indexOf(',')
        resolve(idx >= 0 ? result.slice(idx + 1) : result)
      }
      reader.onerror = () => reject(new Error('Não foi possível ler o arquivo'))
      reader.readAsDataURL(file)
    })
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/send-media`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify({
          conversationId,
          filename: file.name || 'arquivo',
          mimeType: file.type || 'application/octet-stream',
          dataBase64,
          senderName: senderName || undefined,
        }),
      },
    )
    const data = await res.json()
    if (!res.ok || data.success === false) {
      throw new Error(data?.error || 'Falha ao enviar mídia via WhatsApp')
    }
    return data
  },

  /**
   * Simula MÍDIA recebida da família (imagem/áudio/documento): grava a bolha
   * com kind/mime/media_url no histórico via /whatsapp/simulate-incoming.
   * SEM binário (data_base64 ausente) a bolha nasce com media_url vazio —
   * a tela mostra "indisponível para tocar". NUNCA erro 500.
   */
  async simulateIncomingMedia(data: {
    team_id: string
    phone_number: string
    family_name?: string
    conversation_id?: string | null
    kind: 'image' | 'audio' | 'document'
    mime?: string
    filename?: string
    data_base64?: string
  }) {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/simulate-incoming`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(data),
      },
    )
    const payload = await res.json()
    if (!res.ok) throw new Error(payload?.error || 'Erro ao registrar mídia recebida')
    return payload
  },
}

// --- AGENT INTERNO ---
export const agentService = {
  async chat(data: {
    message: string
    team_id: string
    history?: Array<{ role: 'user' | 'assistant'; content: string }>
  }) {
    const res = await fetch(
      `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/agent/internal-chat`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: pb.authStore.token,
        },
        body: JSON.stringify(data),
      },
    )
    const payload = await res.json()
    if (!res.ok) throw new Error(payload?.error || 'Erro ao falar com o Assistente Vínculo')
    return payload as { reply: string; timestamp: string }
  },
}

// --- MÓDULO 9: GESTÃO DE ALUNOS ---
export const studentService = {
  async getStudentsByTeam(teamId: string): Promise<Student[]> {
    return await pb.collection('students').getFullList<Student>({
      filter: `team = '${teamId}'`,
      expand: 'deal',
      sort: 'full_name',
    })
  },
  async getStudent(id: string): Promise<Student> {
    return await pb.collection('students').getOne<Student>(id, { expand: 'deal' })
  },
  async createStudent(data: Partial<Student>): Promise<Student> {
    return await pb.collection('students').create<Student>(data, { expand: 'deal' })
  },
  async updateStudent(id: string, data: Partial<Student>): Promise<Student> {
    return await updateRecordWithThrottleAndRetry<Student>('students', id, data, 'deal')
  },
  async deleteStudent(id: string): Promise<boolean> {
    return await pb.collection('students').delete(id)
  },
  async countByTeam(teamId: string): Promise<number> {
    const res = await pb.collection('students').getList(1, 1, {
      filter: `team = '${teamId}'`,
    })
    return res.totalItems
  },
  async deleteAllByTeam(teamId: string): Promise<{ deleted: number }> {
    const records = await pb.collection('students').getFullList<{ id: string }>({
      filter: `team = '${teamId}'`,
      fields: 'id',
    })
    let deleted = 0
    for (const record of records) {
      try {
        await pb.collection('students').delete(record.id)
        deleted++
      } catch (err) {
        console.error(`Erro ao excluir aluno ${record.id}:`, err)
      }
    }
    return { deleted }
  },
  async importBatch(
    teamId: string,
    studentsList: Partial<Student>[],
    onProgress?: (processed: number, total: number) => void,
  ): Promise<{ success: number; skipped: number; errors: number }> {
    let success = 0
    let skipped = 0
    let errors = 0
    let processed = 0

    // Consultar registros já existentes do time para deduplicação em memória (apenas 1 request)
    const existingSet = new Set<string>()
    try {
      const existing = await pb.collection('students').getFullList<{ full_name?: string }>({
        filter: `team = '${teamId}'`,
        fields: 'full_name',
      })
      for (const item of existing) {
        const normName = normalizeCrmText(item.full_name)
        if (normName) {
          existingSet.add(`${normName}::${teamId}`)
        }
      }
    } catch (err) {
      console.warn('Não foi possível carregar estudantes existentes para deduplicação:', err)
    }

    // Fase 3B: o responsável (pai/mãe com telefone) vai para a base canônica
    // de contatos — origin=import, source_refs='sheet:...' — nunca vira
    // verdade paralela. O casamento é sempre pela chave de telefone.
    let contatos: ContatoMirror[] = []
    try {
      contatos = await carregarContatos(teamId)
    } catch (err) {
      console.warn('contacts: não foi possível carregar a base para casamento:', err)
    }

    for (const item of studentsList) {
      const normName = normalizeCrmText(item.full_name)
      const dedupKey = `${normName}::${teamId}`

      if (normName && existingSet.has(dedupKey)) {
        // Registro duplicado pulado
        skipped++
        processed++
        onProgress?.(processed, studentsList.length)
        continue
      }

      try {
        await createRecordWithThrottleAndRetry(
          'students',
          {
            ...item,
            team: teamId,
          },
          180,
          3,
        )
        if (normName) {
          existingSet.add(dedupKey)
        }
        success++

        // Espelha o responsável em contacts (best-effort — nunca quebra a
        // importação; o merge/união continua manual em /contatos/revisao).
        const nomeResp = (item.mother_name || item.father_name || '').trim()
        const telResp = item.mother_phone || item.father_phone || ''
        if (nomeResp && telResp) {
          await garantirContatoImport(teamId, contatos, {
            name: nomeResp,
            phone: telResp,
            email: item.family_email || undefined,
            origem: 'sheet',
            refId: item.full_name || undefined,
          })
        }
      } catch (err) {
        console.error('Error importing single student:', err)
        errors++
      }
      processed++
      onProgress?.(processed, studentsList.length)
    }
    return { success, skipped, errors }
  },
}

// --- MÓDULO 10: SÉRIES E TURMAS ---
export const schoolStructureService = {
  async getGradesByTeam(teamId: string): Promise<SchoolGrade[]> {
    return await pb.collection('school_grades').getFullList<SchoolGrade>({
      filter: `team = '${teamId}'`,
      sort: 'order',
    })
  },
  async createGrade(data: Partial<SchoolGrade>): Promise<SchoolGrade> {
    return await pb.collection('school_grades').create<SchoolGrade>(data)
  },
  async updateGrade(id: string, data: Partial<SchoolGrade>): Promise<SchoolGrade> {
    return await pb.collection('school_grades').update<SchoolGrade>(id, data)
  },
  async deleteGrade(id: string, teamId: string): Promise<boolean> {
    const gradeRec = await pb.collection('school_grades').getOne<SchoolGrade>(id)
    // Check if any student is assigned to this grade
    const studentCount = await pb.collection('students').getList(1, 1, {
      filter: `team = '${teamId}' && grade = '${gradeRec.name}'`,
    })
    if (studentCount.totalItems > 0) {
      throw new Error(
        `Esta série tem ${studentCount.totalItems} aluno(s) vinculado(s). Realoque-os antes de excluir.`,
      )
    }
    return await pb.collection('school_grades').delete(id)
  },
  async reorderGrades(grades: { id: string; order: number }[]): Promise<void> {
    // Reordenar dispara um update por série, em sequência. Sem retry, arrastar
    // uma série no meio de uma lista longa estourava a cota do PocketBase no
    // meio do caminho e a ordem ficava pela metade.
    for (const g of grades) {
      await updateRecordWithThrottleAndRetry('school_grades', g.id, { order: g.order })
    }
  },

  // Classes / Turmas
  async getClassesByTeam(teamId: string): Promise<SchoolClass[]> {
    return await pb.collection('school_classes').getFullList<SchoolClass>({
      filter: `team = '${teamId}'`,
      expand: 'grade',
      sort: 'name',
    })
  },
  async createClass(data: Partial<SchoolClass>): Promise<SchoolClass> {
    return await pb.collection('school_classes').create<SchoolClass>(data, { expand: 'grade' })
  },
  async updateClass(id: string, data: Partial<SchoolClass>): Promise<SchoolClass> {
    return await pb.collection('school_classes').update<SchoolClass>(id, data, { expand: 'grade' })
  },
  async deleteClass(id: string): Promise<boolean> {
    return await pb.collection('school_classes').delete(id)
  },
}

// --- FAMÍLIAS FUNDADORAS ---
export const foundingFamiliesService = {
  async getByTeam(teamId: string): Promise<FoundingFamily[]> {
    return await pb.collection('founding_families').getFullList<FoundingFamily>({
      filter: `team = '${teamId}'`,
      sort: 'tier,-created',
    })
  },
  async getById(id: string): Promise<FoundingFamily> {
    return await pb.collection('founding_families').getOne<FoundingFamily>(id)
  },
  async create(data: Partial<FoundingFamily>): Promise<FoundingFamily> {
    return await pb.collection('founding_families').create<FoundingFamily>(data)
  },
  async update(id: string, data: Partial<FoundingFamily>): Promise<FoundingFamily> {
    return await pb.collection('founding_families').update<FoundingFamily>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('founding_families').delete(id)
  },
  async countByTeam(teamId: string): Promise<number> {
    const res = await pb.collection('founding_families').getList(1, 1, {
      filter: `team = '${teamId}'`,
    })
    return res.totalItems
  },
  async deleteAllByTeam(teamId: string): Promise<{ deleted: number }> {
    const records = await pb.collection('founding_families').getFullList<{ id: string }>({
      filter: `team = '${teamId}'`,
      fields: 'id',
    })
    let deleted = 0
    for (const record of records) {
      try {
        await pb.collection('founding_families').delete(record.id)
        deleted++
      } catch (err) {
        console.error(`Erro ao excluir família fundadora ${record.id}:`, err)
      }
    }
    return { deleted }
  },
  async importBatch(
    teamId: string,
    familiesList: Partial<FoundingFamily>[],
    onProgress?: (processed: number, total: number) => void,
  ): Promise<{ success: number; skipped: number; errors: number }> {
    let success = 0
    let skipped = 0
    let errors = 0
    let processed = 0

    // Fase 3B: base canônica de contatos para casamento por chave de telefone.
    let contatos: ContatoMirror[] = []
    try {
      contatos = await carregarContatos(teamId)
    } catch (err) {
      console.warn('contacts: não foi possível carregar a base para casamento:', err)
    }

    // Deduplicação: mother_name + mother_phone normalizados; se não houver mãe, usar father_name + father_phone
    const existingSet = new Set<string>()
    try {
      const existing = await pb.collection('founding_families').getFullList<{
        mother_name?: string
        mother_phone?: string
        father_name?: string
        father_phone?: string
      }>({
        filter: `team = '${teamId}'`,
        fields: 'mother_name,mother_phone,father_name,father_phone',
      })
      for (const item of existing) {
        const mName = normalizeCrmText(item.mother_name)
        const mPhone = normalizeCrmPhone(item.mother_phone)
        const fName = normalizeCrmText(item.father_name)
        const fPhone = normalizeCrmPhone(item.father_phone)

        let key = ''
        if (mName || mPhone) {
          key = `m:${mName}::${mPhone}::${teamId}`
        } else if (fName || fPhone) {
          key = `f:${fName}::${fPhone}::${teamId}`
        }
        if (key) {
          existingSet.add(key)
        }
      }
    } catch (err) {
      console.warn('Não foi possível carregar famílias existentes para deduplicação:', err)
    }

    for (const item of familiesList) {
      const mName = normalizeCrmText(item.mother_name)
      const mPhone = normalizeCrmPhone(item.mother_phone)
      const fName = normalizeCrmText(item.father_name)
      const fPhone = normalizeCrmPhone(item.father_phone)

      let dedupKey = ''
      if (mName || mPhone) {
        dedupKey = `m:${mName}::${mPhone}::${teamId}`
      } else if (fName || fPhone) {
        dedupKey = `f:${fName}::${fPhone}::${teamId}`
      }

      if (dedupKey && existingSet.has(dedupKey)) {
        skipped++
        processed++
        onProgress?.(processed, familiesList.length)
        continue
      }

      try {
        await createRecordWithThrottleAndRetry(
          'founding_families',
          {
            ...item,
            team: teamId,
          },
          180,
          3,
        )
        if (dedupKey) {
          existingSet.add(dedupKey)
        }
        success++

        // Fase 3B: responsável espelhado na base canônica de contatos
        // (origin=import, source_refs='founding_families:...') — best-effort.
        const nomeResp = (item.mother_name || item.father_name || '').trim()
        const telResp = item.mother_phone || item.father_phone || ''
        if (nomeResp && telResp) {
          await garantirContatoImport(teamId, contatos, {
            name: nomeResp,
            phone: telResp,
            origem: 'founding_families',
            refId: nomeResp,
          })
        }
      } catch (err) {
        console.error('Error importing founding family:', err)
        errors++
      }
      processed++
      onProgress?.(processed, familiesList.length)
    }
    return { success, skipped, errors }
  },
}

// --- ANIVERSÁRIOS ---
export const birthdaysService = {
  async getByTeam(teamId: string): Promise<BirthdayRecord[]> {
    return await pb.collection('birthdays').getFullList<BirthdayRecord>({
      filter: `team = '${teamId}'`,
      sort: 'date_of_birth,person_name',
    })
  },
  async getById(id: string): Promise<BirthdayRecord> {
    return await pb.collection('birthdays').getOne<BirthdayRecord>(id)
  },
  async create(data: Partial<BirthdayRecord>): Promise<BirthdayRecord> {
    return await pb.collection('birthdays').create<BirthdayRecord>(data)
  },
  async update(id: string, data: Partial<BirthdayRecord>): Promise<BirthdayRecord> {
    return await pb.collection('birthdays').update<BirthdayRecord>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('birthdays').delete(id)
  },
  async countByTeam(teamId: string): Promise<number> {
    const res = await pb.collection('birthdays').getList(1, 1, {
      filter: `team = '${teamId}'`,
    })
    return res.totalItems
  },
  async deleteAllByTeam(teamId: string): Promise<{ deleted: number }> {
    const records = await pb.collection('birthdays').getFullList<{ id: string }>({
      filter: `team = '${teamId}'`,
      fields: 'id',
    })
    let deleted = 0
    for (const record of records) {
      try {
        await pb.collection('birthdays').delete(record.id)
        deleted++
      } catch (err) {
        console.error(`Erro ao excluir aniversariante ${record.id}:`, err)
      }
    }
    return { deleted }
  },
  async importBatch(
    teamId: string,
    birthdaysList: Partial<BirthdayRecord>[],
    onProgress?: (processed: number, total: number) => void,
  ): Promise<{ success: number; skipped: number; errors: number }> {
    let success = 0
    let skipped = 0
    let errors = 0
    let processed = 0

    // Fase 3B: base canônica de contatos para casamento por chave de telefone.
    let contatos: ContatoMirror[] = []
    try {
      contatos = await carregarContatos(teamId)
    } catch (err) {
      console.warn('contacts: não foi possível carregar a base para casamento:', err)
    }

    // Deduplicação: person_name + date_of_birth + team
    const existingSet = new Set<string>()
    try {
      const existing = await pb.collection('birthdays').getFullList<{
        person_name?: string
        date_of_birth?: string
      }>({
        filter: `team = '${teamId}'`,
        fields: 'person_name,date_of_birth',
      })
      for (const item of existing) {
        const normName = normalizeCrmText(item.person_name)
        const dob = (item.date_of_birth || '').split('T')[0]
        if (normName) {
          existingSet.add(`${normName}::${dob}::${teamId}`)
        }
      }
    } catch (err) {
      console.warn('Não foi possível carregar aniversariantes existentes para deduplicação:', err)
    }

    for (const item of birthdaysList) {
      const normName = normalizeCrmText(item.person_name)
      const dob = (item.date_of_birth || '').split('T')[0]
      const dedupKey = `${normName}::${dob}::${teamId}`

      if (normName && existingSet.has(dedupKey)) {
        skipped++
        processed++
        onProgress?.(processed, birthdaysList.length)
        continue
      }

      try {
        await createRecordWithThrottleAndRetry(
          'birthdays',
          {
            ...item,
            team: teamId,
          },
          180,
          3,
        )
        if (normName) {
          existingSet.add(dedupKey)
        }
        success++

        // Fase 3B: o RESPONSÁVEL (quem recebe a comunicação) vai para a base
        // canônica de contatos (origin=import, source_refs='birthdays:...') —
        // a criança NUNCA é contato. Best-effort, nunca quebra a importação.
        const nomeResp = (item.parent_name || '').trim()
        const telResp = item.contact_phone || ''
        if (nomeResp && telResp) {
          await garantirContatoImport(teamId, contatos, {
            name: nomeResp,
            phone: telResp,
            origem: 'birthdays',
            refId: normName || undefined,
          })
        }
      } catch (err) {
        console.error('Error importing birthday record:', err)
        errors++
      }
      processed++
      onProgress?.(processed, birthdaysList.length)
    }
    return { success, skipped, errors }
  },
}

// --- ETIQUETAS ---
export const tagsService = {
  async getByTeam(teamId: string): Promise<Tag[]> {
    return await pb.collection('tags').getFullList<Tag>({
      filter: `team = '${teamId}'`,
      sort: 'name',
    })
  },
  async create(data: Partial<Tag>): Promise<Tag> {
    return await pb.collection('tags').create<Tag>(data)
  },
  async update(id: string, data: Partial<Tag>): Promise<Tag> {
    return await pb.collection('tags').update<Tag>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('tags').delete(id)
  },
  /** Recalcula clients_count de cada etiqueta a partir dos contatos reais. */
  async recount(teamId: string): Promise<Record<string, number>> {
    const res = await pb.send<{ counts: Record<string, number> }>('/backend/v1/contacts/recount', {
      method: 'POST',
      body: { team_id: teamId },
    })
    return res.counts || {}
  },
}

// --- CARTEIRAS ---
export const walletsService = {
  async getByTeam(teamId: string): Promise<Wallet[]> {
    return await pb.collection('wallets').getFullList<Wallet>({
      filter: `team = '${teamId}'`,
      sort: 'code,name',
    })
  },
  async create(data: Partial<Wallet>): Promise<Wallet> {
    return await pb.collection('wallets').create<Wallet>(data)
  },
  async update(id: string, data: Partial<Wallet>): Promise<Wallet> {
    return await pb.collection('wallets').update<Wallet>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('wallets').delete(id)
  },
}

// --- TEMPLATES DE MENSAGEM ---
export const templatesService = {
  async getCategories(teamId: string): Promise<TemplateCategory[]> {
    return await pb.collection('template_categories').getFullList<TemplateCategory>({
      filter: `team = '${teamId}'`,
      sort: 'name',
    })
  },
  async createCategory(data: Partial<TemplateCategory>): Promise<TemplateCategory> {
    return await pb.collection('template_categories').create<TemplateCategory>(data)
  },
  async deleteCategory(id: string): Promise<boolean> {
    return await pb.collection('template_categories').delete(id)
  },
  async getByTeam(teamId: string): Promise<MessageTemplate[]> {
    return await pb.collection('message_templates').getFullList<MessageTemplate>({
      filter: `team = '${teamId}'`,
      sort: '-created',
      expand: 'category',
    })
  },
  async create(data: Partial<MessageTemplate>): Promise<MessageTemplate> {
    return await pb.collection('message_templates').create<MessageTemplate>(data)
  },
  async update(id: string, data: Partial<MessageTemplate>): Promise<MessageTemplate> {
    return await pb.collection('message_templates').update<MessageTemplate>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('message_templates').delete(id)
  },
  /** Envia o template para um número de teste. */
  async testSend(
    teamId: string,
    templateId: string,
    phone: string,
    variableValues: string[],
  ): Promise<{ success: boolean; error?: string }> {
    return await pb.send('/backend/v1/campaigns/test', {
      method: 'POST',
      body: { team_id: teamId, template_id: templateId, phone, variable_values: variableValues },
    })
  },
}

// --- SEGMENTAÇÕES ---
export const segmentsService = {
  async getByTeam(teamId: string): Promise<Segment[]> {
    return await pb.collection('segments').getFullList<Segment>({
      filter: `team = '${teamId}'`,
      sort: '-created',
    })
  },
  async create(data: Partial<Segment>): Promise<Segment> {
    return await pb.collection('segments').create<Segment>(data)
  },
  async update(id: string, data: Partial<Segment>): Promise<Segment> {
    return await pb.collection('segments').update<Segment>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('segments').delete(id)
  },
  /** Resolve os filtros em contatos reais. */
  async resolve(
    teamId: string,
    filters: SegmentFilters,
    segmentId?: string,
    preview = false,
  ): Promise<{ count: number; sample: SegmentContact[] }> {
    return await pb.send('/backend/v1/segments/resolve', {
      method: 'POST',
      body: { team_id: teamId, filters, segment_id: segmentId, preview },
    })
  },
}

// --- CAMPANHAS ---
export const campaignsService = {
  async getByTeam(teamId: string): Promise<Campaign[]> {
    return await pb.collection('campaigns').getFullList<Campaign>({
      filter: `team = '${teamId}'`,
      sort: '-created',
      expand: 'template,segment',
    })
  },
  async create(data: Partial<Campaign>): Promise<Campaign> {
    return await pb.collection('campaigns').create<Campaign>(data)
  },
  async update(id: string, data: Partial<Campaign>): Promise<Campaign> {
    return await pb.collection('campaigns').update<Campaign>(id, data)
  },
  async delete(id: string): Promise<boolean> {
    return await pb.collection('campaigns').delete(id)
  },
  /** Simula o disparo: monta os destinatários e diz quantos seriam atingidos. */
  async dryRun(
    teamId: string,
    campaignId: string,
  ): Promise<{ total_recipients: number; message: string }> {
    return await pb.send('/backend/v1/campaigns/start', {
      method: 'POST',
      body: { team_id: teamId, campaign_id: campaignId, dry_run: true },
    })
  },
  /** Dispara de verdade. */
  async start(
    teamId: string,
    campaignId: string,
  ): Promise<{ total_recipients: number; sent: number; failed: number }> {
    return await pb.send('/backend/v1/campaigns/start', {
      method: 'POST',
      body: { team_id: teamId, campaign_id: campaignId },
    })
  },
  async countRecipients(campaignId: string): Promise<number> {
    const res = await pb
      .collection('campaign_recipients')
      .getList(1, 1, { filter: `campaign = '${campaignId}'` })
    return res.totalItems
  },
}

// --- LGPD AUDIT LOG SERVICE ---
export const auditService = {
  async getLogsByTeam(teamId: string, limit = 50): Promise<AgentAuditLog[]> {
    return await pb.collection('agent_audit_log').getFullList<AgentAuditLog>({
      filter: `team = '${teamId}'`,
      sort: '-created',
      limit,
    })
  },
}
