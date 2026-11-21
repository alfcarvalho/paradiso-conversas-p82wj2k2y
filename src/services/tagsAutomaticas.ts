/**
 * Tags automáticas de conversas — calculadas a partir dos dados, em tempo de
 * LEITURA (nada é gravado em deals.tags, que continua sendo das manuais do RD).
 *
 * Recalculam sozinhas a cada carregamento do inbox /conversas (decisão do
 * usuário: sem congelar, sem crons). O selo visual (raio) diferencia a
 * automática da manual no chip.
 */
import pb from '@/lib/pocketbase/client'
import type { Deal, Enrollment, Referral, Tag } from '@/types/crm'

// ---------------------------------------------------------------------------
// Definições (nome = registro na coleção tags, criado pela migration 0074)
// ---------------------------------------------------------------------------

export const TAG_FUNDADORA = 'Família Fundadora'
export const TAG_MATRICULADAS = 'Famílias Matriculadas'
export const TAG_ANUNCIO = 'Anúncio (Meta)'
export const TAG_LEAD_NOVO = 'Lead novo'
export const TAG_EX_ALUNO = 'Ex-aluno'
export const TAG_BOLSISTA = 'Bolsista' // exibida assim; casa com a tag RD "bolsistas"
export const TAG_INDICACAO = 'Indicação'
export const TAG_REMATRICULA = 'Rematrícula 2027'

/** Nomes das automáticas — para identificar no filtro e no selo. */
export const NOMES_AUTOMATICAS = [
  TAG_FUNDADORA,
  TAG_MATRICULADAS,
  TAG_ANUNCIO,
  TAG_LEAD_NOVO,
  TAG_EX_ALUNO,
  'Bolsista',
  TAG_INDICACAO,
  TAG_REMATRICULA,
]

export interface TagAutomatica {
  /** Nome canônico exibido (ex. "Família Fundadora"). */
  nome: string
  /** Cor da tag (hex) — vem do registro tags quando existe. */
  cor: string
  /** Tier da Família Fundadora (A/B/C) — só preenchido na fundadora. */
  tier?: 'A' | 'B' | 'C'
}

export interface FontesTags {
  /** tags do time (registros da coleção tags). */
  tags: Tag[]
  /** deals do time (para origin, outcome e tags manuais do RD). */
  deals: Deal[]
  /** students do time (status de matrícula do aluno). */
  students: { phone: string; status: string; team: string }[]
  /** enrollments do time (tipo/status). */
  enrollments: { contact_phone: string; enrollment_type: string; status: string }[]
  /** referrals do time (telefones indicados). */
  referrals: { referred_phone: string }[]
  /** founding_families do time (tier + telefones). */
  fundadoras: { tier: 'A' | 'B' | 'C'; phones: string[] }[]
}

/** Normaliza telefone: só dígitos, sem DDI 55, sem 0 à esquerda do DDD. */
export function chaveTelefoneTag(telefone: string): string {
  const d = (telefone || '').replace(/\D/g, '')
  // 55 + DDD(2) + número — remove DDI quando o restante tem DDD+numero
  if (d.startsWith('55') && d.length > 11) return d.slice(2)
  return d
}

// ---------------------------------------------------------------------------
// Carga das fontes (tudo em paralelo, com tolerância a coleção vazia)
// ---------------------------------------------------------------------------

const TELEFONE_COLECOES = ['students', 'enrollments', 'referrals', 'founding_families'] as const

async function carregarColecao<T = any>(nome: string, filtro: string): Promise<T[]> {
  try {
    return (await pb.collection(nome).getFullList({ filter: filtro })) as unknown as T[]
  } catch {
    return []
  }
}

/**
 * Carrega TODAS as fontes em paralelo. `teamId` filtrará por team quando o
 * campo existir; falha de regra/coleção não quebra a tela (retorna vazio).
 */
export async function carregarFontesTags(teamId: string): Promise<FontesTags> {
  const filtroTeam = `team = "${teamId}"`
  const [tags, deals, students, enrollments, referrals, fundadoras] = await Promise.all([
    carregarColecao<Tag>('tags', filtroTeam),
    carregarColecao<Deal>('deals', filtroTeam),
    carregarColecao<{
      phone: string
      status: string
      team: string
    }>('students', filtroTeam),
    carregarColecao<{
      contact_phone: string
      enrollment_type: string
      status: string
    }>('enrollments', filtroTeam),
    carregarColecao<{ referred_phone: string }>('referrals', filtroTeam),
    carregarColecao<{
      tier: 'A' | 'B' | 'C'
      mother_phone: string
      father_phone: string
    }>('founding_families', filtroTeam),
  ])

  return {
    tags,
    deals,
    students: students.map((s) => ({
      phone: (s as any).phone ?? (s as any).contact_phone ?? '',
      status: s.status,
      team: s.team,
    })),
    enrollments: enrollments.map((e) => ({
      contact_phone: e.contact_phone,
      enrollment_type: e.enrollment_type,
      status: e.status,
    })),
    referrals: referrals.map((r) => ({ referred_phone: r.referred_phone })),
    fundadoras: fundadoras.map((f) => ({
      tier: f.tier,
      phones: [f.mother_phone, f.father_phone].filter(Boolean) as string[],
    })),
  }
}

// ---------------------------------------------------------------------------
// Cálculo por conversa (puro — usa as fontes já carregadas)
// ---------------------------------------------------------------------------

const STATUS_ALUNO_ATIVO = ['ativo']
const STATUS_ALUNO_EX = ['transferido', 'concluiu', 'desistente']

function dealDaConversa(c: { deal?: string; phone_number: string }, deals: Deal[]): Deal | null {
  if (c.deal) {
    const peloId = deals.find((d) => d.id === c.deal)
    if (peloId) return peloId
  }
  const chave = chaveTelefoneTag(c.phone_number)
  if (!chave) return null
  return (
    deals.find((d) => chaveTelefoneTag(d.contact_phone || '') === chave) ??
    deals.find((d) => chaveTelefoneTag(d.company || '') === chave) ??
    null
  )
}

export function corDaTag(nome: string, tags: Tag[], fallback: string): string {
  const alvo = nome.toLowerCase()
  const achada = tags.find((t) => (t.name || '').toLowerCase() === alvo)
  return achada?.color || fallback
}

/** Aluno da família (pelo telefone) — status do students, ou fallback enrollments. */
function situacaoAluno(
  chave: string,
  fontes: FontesTags,
): { matriculado: boolean; exAluno: boolean; rematricula2027: boolean; bolsistaRd: boolean } {
  const aluno = fontes.students.find((s) => chaveTelefoneTag(s.phone || '') === chave)
  const statusAluno = (aluno?.status || '').toLowerCase()
  const matriculado = STATUS_ALUNO_ATIVO.includes(statusAluno)

  const exAluno = STATUS_ALUNO_EX.includes(statusAluno)

  const rematricula = fontes.enrollments.some(
    (e) =>
      chaveTelefoneTag(e.contact_phone || '') === chave &&
      e.enrollment_type === 'rematricula' &&
      e.status !== 'cancelada',
  )

  // Bolsista: a tag RD manual existe no deal (coleção tags, nome "bolsistas")
  // — só o deal do time pode dizer. Aqui o chamador injeta via tagsDoDeal.
  return { matriculado, exAluno, rematricula2027: rematricula, bolsistaRd: false }
}

/** Tags do deal (manuais do RD, ids) → nomes. */
function nomesTagsDoDeal(deal: Deal | null, tags: Tag[]): string[] {
  if (!deal || !deal.tags || deal.tags.length === 0) return []
  const ids = new Set(deal.tags)
  return tags.filter((t) => ids.has(t.id)).map((t) => t.name)
}

/**
 * Calcula as tags de UMA conversa a partir das fontes. Ordem estável:
 * fundadora, matriculadas, lead novo, ex-aluno, rematrícula, anúncio,
 * indicação, bolsista (RD).
 */
export function calcularTagsConversa(
  c: { deal?: string; phone_number: string; ad_id?: string; ctwa_clid?: string },
  fontes: FontesTags,
): TagAutomatica[] {
  const chave = chaveTelefoneTag(c.phone_number)
  const deal = dealDaConversa(c, fontes.deals)
  const saida: TagAutomatica[] = []
  const jaTem = (n: string) => saida.some((t) => t.nome === n)

  // 1. Família Fundadora — telefone casa com founding_families (tier visível)
  const fundadora = fontes.fundadoras.find((f) =>
    f.phones.some((p) => chaveTelefoneTag(p) === chave),
  )
  if (fundadora) {
    saida.push({
      nome: TAG_FUNDADORA,
      cor: corDaTag(TAG_FUNDADORA, fontes.tags, '#8B5CF6'),
      tier: fundadora.tier,
    })
  }

  const situacao = situacaoAluno(chave, fontes)

  // 2. Famílias Matriculadas — aluno ativo OU matrícula confirmada
  const matriculadaConfirmada = fontes.enrollments.some(
    (e) => chaveTelefoneTag(e.contact_phone || '') === chave && e.status === 'confirmada',
  )
  if (situacao.matriculado || matriculadaConfirmada) {
    saida.push({
      nome: TAG_MATRICULADAS,
      cor: corDaTag(TAG_MATRICULADAS, fontes.tags, '#22C55E'),
    })
  }

  // 3. Lead novo — deal em andamento SEM aluno matriculado
  if (deal && deal.outcome === 'em_andamento' && !situacao.matriculado && !matriculadaConfirmada) {
    saida.push({ nome: TAG_LEAD_NOVO, cor: corDaTag(TAG_LEAD_NOVO, fontes.tags, '#F97316') })
  }

  // 4. Ex-aluno — students.status = transferido/concluiu/desistente
  if (situacao.exAluno) {
    saida.push({ nome: TAG_EX_ALUNO, cor: corDaTag(TAG_EX_ALUNO, fontes.tags, '#64748B') })
  }

  // 5. Rematrícula 2027 — enrollment do tipo rematricula (não cancelada)
  if (situacao.rematricula2027) {
    saida.push({
      nome: TAG_REMATRICULA,
      cor: corDaTag(TAG_REMATRICULA, fontes.tags, '#EAB308'),
    })
  }

  // 6. Anúncio (Meta) — ad_id/ctwa_clid na conversa OU origin=anuncio_meta no deal
  if (
    (c.ad_id && c.ad_id.trim()) ||
    (c.ctwa_clid && c.ctwa_clid.trim()) ||
    (deal && deal.origin === 'anuncio_meta')
  ) {
    saida.push({ nome: TAG_ANUNCIO, cor: corDaTag(TAG_ANUNCIO, fontes.tags, '#2563EB') })
  }

  // 7. Indicação — origin=indicacao OU telefone presente em referrals
  const indicadaPorReferral =
    chave && fontes.referrals.some((r) => chaveTelefoneTag(r.referred_phone || '') === chave)
  if (indicadaPorReferral || (deal && deal.origin === 'indicacao')) {
    saida.push({ nome: TAG_INDICACAO, cor: corDaTag(TAG_INDICACAO, fontes.tags, '#EC4899') })
  }

  // 8. Bolsista — tag RD existente no deal (nome "bolsistas", case-insensitive)
  const manuaisDoDeal = nomesTagsDoDeal(deal, fontes.tags)
  if (manuaisDoDeal.some((n) => n.toLowerCase() === TAG_BOLSISTA)) {
    saida.push({ nome: 'Bolsista', cor: corDaTag('bolsistas', fontes.tags, '#14B8A6') })
  }

  // As manuais do RD (que não são automáticas) também aparecem — calculadas
  // pelo chamador junto com as automáticas (ver tagsDaConversa no hook).
  return saida
}

/**
 * Tags COMPLETAS de uma conversa: automáticas calculadas + manuais do RD do
 * deal (as automáticas primeiro; nome de manual que coincide com automática
 * não é repetido). Cada item traz `automatica` para o selo do chip.
 */
export interface TagCompleta extends TagAutomatica {
  automatica: boolean
}

export function tagsDaConversa(
  c: { deal?: string; phone_number: string; ad_id?: string; ctwa_clid?: string },
  fontes: FontesTags,
): TagCompleta[] {
  const automaticas = calcularTagsConversa(c, fontes)
  const nomesAutomaticos = new Set(automaticas.map((t) => t.nome.toLowerCase()))
  const deal = dealDaConversa(c, fontes.deals)
  const manuais: TagCompleta[] = nomesTagsDoDeal(deal, fontes.tags)
    .filter((n) => !nomesAutomaticos.has(n.toLowerCase()))
    .map((n) => ({ nome: n, cor: corDaTag(n, fontes.tags, '#64748B'), automatica: false }))
  return [...automaticas.map((t) => ({ ...t, automatica: true })), ...manuais]
}

/** true quando o nome é de etiqueta automática (controla o selo do chip). */
export function ehTagAutomatica(nome: string): boolean {
  return NOMES_AUTOMATICAS.some((n) => n.toLowerCase() === (nome || '').toLowerCase())
}
