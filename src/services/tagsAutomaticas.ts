/**
 * Tags automáticas de conversas — calculadas a partir dos dados, em tempo de
 * LEITURA (nada é gravado em deals.tags, que continua sendo das manuais do RD).
 *
 * Recalculam sozinhas a cada carregamento do inbox /conversas (decisão do
 * usuário: sem congelar, sem crons). O selo visual (raio) diferencia a
 * automática da manual no chip.
 *
 * PERFORMANCE: as consultas por conversa usam um ÍNDICE em memória
 * (criarIndiceTags), construído UMA vez por carga das fontes. Antes, cada chip
 * re-escaneava todos os deals do time e a tela travava com a base cheia.
 */
import pb from '@/lib/pocketbase/client'
import type { Deal, Tag } from '@/types/crm'

// ---------------------------------------------------------------------------
// Definições (nome = registro na coleção tags, criado pela migration 0074)
// ---------------------------------------------------------------------------

export const TAG_FUNDADORA = 'Família Fundadora'
// Singular — nome canônico criado pela migration 0076 (mesclou "Famílias
// Matriculadas", "Família da escola" e "pais matriculados" nesta).
export const TAG_MATRICULADAS = 'Família Matriculada'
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

/**
 * Nomes de tags antigas OCULTAS pela mesclagem (migration 0076) — nunca podem
 * voltar a aparecer como chip: nem como automática (nome trocado acima), nem
 * como manual lida de deals.tags (um deal pode ainda carregar o id antigo
 * histórico; a 0077 migrou, mas este filtro é a barreira final).
 */
const NOMES_TAGS_OCULTAS = new Set([
  'famílias matriculadas',
  'família da escola',
  'pais matriculados',
  'bolsistas',
])

/** Remove da lista nomes de tags ocultas/mescladas (case-insensitive). */
export function semTagsOcultas(nomes: string[]): string[] {
  return nomes.filter((n) => !NOMES_TAGS_OCULTAS.has((n || '').toLowerCase()))
}

export interface TagAutomatica {
  /** Nome canônico exibido (ex. "Família Fundadora"). */
  nome: string
  /** Cor da tag (hex) — vem do registro tags quando existe. */
  cor: string
  /** Tier da Família Fundadora (A/B/C) — só preenchido na fundadora. */
  tier?: 'A' | 'B' | 'C'
}

/** Aluno da coleção students — NÃO tem phone/contact_phone; os telefones do
 * responsável vêm em father_phone/mother_phone e o vínculo com a família em
 * students.deal (→ deals.id). */
export interface StudentFonte {
  deal: string
  full_name: string
  father_name: string
  mother_name: string
  father_phone: string
  mother_phone: string
  status: string
  team: string
}

export interface FontesTags {
  /** tags do time (registros da coleção tags). */
  tags: Tag[]
  /** deals do time (para origin, outcome, tags manuais do RD e casamento). */
  deals: Deal[]
  /** students do time (status de matrícula do aluno). */
  students: StudentFonte[]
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

/**
 * CRITÉRIO DE CASAMENTO DE TELEFONE (documentação do item "contatos não
 * identificados"): um telefone gera DUAS chaves — a normalização completa
 * (sem +55/máscara) e os ÚLTIMOS 8 DÍGITOS. A segunda é o fallback que casa
 * números gravados sem DDD (ex. "99928-8607") com conversas "+5561999288607",
 * e gravações com máscara/espaces. Dois telefones casam quando qualquer chave
 * de um iguala qualquer chave do outro.
 */
export function chavesTelefone(telefone: string): string[] {
  const chave = chaveTelefoneTag(telefone)
  if (!chave) return []
  return chave.length > 8 ? [chave, chave.slice(-8)] : [chave]
}

/** Dois telefones casam (chave completa OU últimos 8 dígitos). */
export function telefonesCasam(a: string, b: string): boolean {
  const ca = chavesTelefone(a)
  if (ca.length === 0) return false
  const cb = chavesTelefone(b)
  return ca.some((x) => cb.includes(x))
}

function nomeNormalizado(nome: string): string {
  return (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * CRITÉRIO DE CASAMENTO POR NOME (fallback quando o telefone não casa): os
 * nomes normalizados são IGUAIS, ou um contém o outro sendo o menor com ≥2
 * palavras e ≥8 caracteres (evita falso positivo de sobrenome solto, ex.
 * "Ferreira"). Ex.: "Jordana Ferreira" ≈ "Jordana Felício Ferreira".
 */
export function nomesCasam(a: string, b: string): boolean {
  const na = nomeNormalizado(a)
  const nb = nomeNormalizado(b)
  if (!na || !nb) return false
  if (na === nb) return true
  if (na.includes(nb) || nb.includes(na)) {
    const menor = na.length <= nb.length ? na : nb
    return menor.split(' ').length >= 2 && menor.length >= 8
  }
  return false
}

// ---------------------------------------------------------------------------
// Carga das fontes (tudo em paralelo, com tolerância a coleção vazia)
// ---------------------------------------------------------------------------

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
    // students: campos reais da coleção — deal (relação), nomes e telefones do
    // responsável, status. (A coleção não tem phone/contact_phone.)
    carregarColecao<{
      deal?: string
      full_name?: string
      father_name?: string
      mother_name?: string
      father_phone?: string
      mother_phone?: string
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
      deal: s.deal || '',
      full_name: s.full_name || '',
      father_name: s.father_name || '',
      mother_name: s.mother_name || '',
      father_phone: s.father_phone || '',
      mother_phone: s.mother_phone || '',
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
// Índice em memória (performance) — construído UMA vez por carga das fontes
// ---------------------------------------------------------------------------

export interface IndiceTags {
  fontes: FontesTags
  /** deal por id (conversa.deal → deal). */
  dealPorId: Map<string, Deal>
  /** deal por telefone (chave completa e últimos 8 dígitos → 1º deal). */
  dealPorTelefone: Map<string, Deal>
  /** alunos por deal (students.deal → deals.id). */
  alunosPorDeal: Map<string, StudentFonte[]>
  /** alunos com as chaves de telefone do pai/mãe pré-calculadas. */
  alunosPorTelefone: { chaves: string[]; aluno: StudentFonte }[]
  /** matrícula confirmada (enrollments) por chave de telefone. */
  confirmadas: Set<string>
  /** rematrícula não cancelada (enrollments) por chave de telefone. */
  rematriculas: Set<string>
  /** telefones indicados (referrals). */
  referidos: Set<string>
  /** famílias fundadoras com chaves pré-calculadas. */
  fundadoras: { tier: 'A' | 'B' | 'C'; chaves: string[] }[]
}

export function criarIndiceTags(fontes: FontesTags): IndiceTags {
  const dealPorId = new Map<string, Deal>()
  const dealPorTelefone = new Map<string, Deal>()
  const alunosPorDeal = new Map<string, StudentFonte[]>()
  const alunosPorTelefone: { chaves: string[]; aluno: StudentFonte }[] = []
  const confirmadas = new Set<string>()
  const rematriculas = new Set<string>()
  const referidos = new Set<string>()
  const fundadoras: { tier: 'A' | 'B' | 'C'; chaves: string[] }[] = []

  for (const d of fontes.deals) {
    if (d.id) dealPorId.set(d.id, d)
    for (const tel of [d.contact_phone, d.company]) {
      for (const chave of chavesTelefone(tel || '')) {
        if (!dealPorTelefone.has(chave)) dealPorTelefone.set(chave, d)
      }
    }
  }

  for (const s of fontes.students) {
    if (s.deal) {
      const lista = alunosPorDeal.get(s.deal)
      if (lista) lista.push(s)
      else alunosPorDeal.set(s.deal, [s])
    }
    const chaves = [
      ...new Set([...chavesTelefone(s.father_phone), ...chavesTelefone(s.mother_phone)]),
    ]
    if (chaves.length > 0) alunosPorTelefone.push({ chaves, aluno: s })
  }

  for (const e of fontes.enrollments) {
    for (const chave of chavesTelefone(e.contact_phone || '')) {
      if (e.status === 'confirmada') confirmadas.add(chave)
      if (e.enrollment_type === 'rematricula' && e.status !== 'cancelada') rematriculas.add(chave)
    }
  }

  for (const r of fontes.referrals) {
    for (const chave of chavesTelefone(r.referred_phone || '')) referidos.add(chave)
  }

  for (const f of fontes.fundadoras) {
    fundadoras.push({
      tier: f.tier,
      chaves: [...new Set(f.phones.flatMap((p) => chavesTelefone(p)))],
    })
  }

  return {
    fontes,
    dealPorId,
    dealPorTelefone,
    alunosPorDeal,
    alunosPorTelefone,
    confirmadas,
    rematriculas,
    referidos,
    fundadoras,
  }
}

// ---------------------------------------------------------------------------
// Cálculo por conversa (puro — usa o índice já construído)
// ---------------------------------------------------------------------------

const STATUS_ALUNO_ATIVO = ['ativo']
const STATUS_ALUNO_EX = ['transferido', 'concluiu', 'desistente']

function dealDaConversa(
  c: { deal?: string; phone_number: string },
  indice: IndiceTags,
): Deal | null {
  if (c.deal) {
    const peloId = indice.dealPorId.get(c.deal)
    if (peloId) return peloId
  }
  const chaves = chavesTelefone(c.phone_number)
  for (const chave of chaves) {
    const peloTelefone = indice.dealPorTelefone.get(chave)
    if (peloTelefone) return peloTelefone
  }
  return null
}

export function corDaTag(nome: string, tags: Tag[], fallback: string): string {
  const alvo = nome.toLowerCase()
  const achada = tags.find((t) => (t.name || '').toLowerCase() === alvo)
  return achada?.color || fallback
}

/**
 * Situação do aluno da família a partir da coleção students.
 *
 * CRITÉRIO DE CASAMENTO (documentado — o campo phone/contact_phone NÃO existe
 * em students):
 *  (a) students.deal apontando para o deal da conversa (relação direta);
 *  (b) father_phone/mother_phone casando com o telefone da conversa — chave
 *      completa normalizada OU últimos 8 dígitos (tolera +55, máscara, DDD
 *      ausente);
 *  (c) quando nenhum telefone casa, o nome do deal (contact_name, com fallback
 *      ao título) casando com father_name/mother_name/full_name do aluno
 *      (nomesCasam: iguais ou contidos, ≥2 palavras).
 *
 * A família é MATRICULADA quando qualquer aluno casado está com status ativo;
 * é EX-ALUNO quando nenhum está ativo mas algum é transferido/concluiu/
 * desistente.
 */
function situacaoAluno(
  deal: Deal | null,
  chavesConversa: string[],
  indice: IndiceTags,
): { matriculado: boolean; exAluno: boolean; rematricula2027: boolean } {
  const candidatos = new Map<string, StudentFonte>()

  // (a) relação direta students.deal → deal da conversa
  if (deal) {
    for (const s of indice.alunosPorDeal.get(deal.id) || []) candidatos.set(s.team + s.full_name, s)
  }

  // (b) telefone do responsável (pai/mãe) casando com o telefone da conversa
  if (chavesConversa.length > 0) {
    for (const { chaves, aluno } of indice.alunosPorTelefone) {
      if (chaves.some((k) => chavesConversa.includes(k)))
        candidatos.set(aluno.team + aluno.full_name, aluno)
    }
  }

  // (c) nome do deal ≈ nome do responsável no students (só se o telefone falhou)
  if (candidatos.size === 0 && deal) {
    const nomeDeal = deal.contact_name || deal.title || ''
    if (nomeDeal) {
      for (const s of indice.fontes.students) {
        if (
          nomesCasam(nomeDeal, s.father_name) ||
          nomesCasam(nomeDeal, s.mother_name) ||
          nomesCasam(nomeDeal, s.full_name)
        ) {
          candidatos.set(s.team + s.full_name, s)
        }
      }
    }
  }

  const status = [...candidatos.values()].map((s) => (s.status || '').toLowerCase())
  const matriculado = status.some((st) => STATUS_ALUNO_ATIVO.includes(st))
  const exAluno = !matriculado && status.some((st) => STATUS_ALUNO_EX.includes(st))

  const rematricula =
    chavesConversa.length > 0 && chavesConversa.some((k) => indice.rematriculas.has(k))

  return { matriculado, exAluno, rematricula2027: rematricula }
}

/** Tags do deal (manuais do RD, ids) → nomes — nunca as ocultas/mescladas. */
function nomesTagsDoDeal(deal: Deal | null, tags: Tag[]): string[] {
  if (!deal || !deal.tags || deal.tags.length === 0) return []
  const ids = new Set(deal.tags)
  return semTagsOcultas(tags.filter((t) => ids.has(t.id)).map((t) => t.name))
}

/**
 * Calcula as tags de UMA conversa a partir do índice. Ordem estável:
 * fundadora, matriculadas, lead novo, ex-aluno, rematrícula, anúncio,
 * indicação, bolsista (RD).
 */
export function calcularTagsConversa(
  c: { deal?: string; phone_number: string; ad_id?: string; ctwa_clid?: string },
  indice: IndiceTags,
): TagAutomatica[] {
  if (!c) return []
  const chavesConversa = chavesTelefone(c.phone_number || '')
  const deal = dealDaConversa(c, indice)
  const fontes = indice.fontes
  const saida: TagAutomatica[] = []

  // 1. Família Fundadora — telefone casa com founding_families (tier visível)
  const fundadora = indice.fundadoras.find((f) => chavesConversa.some((k) => f.chaves.includes(k)))
  if (fundadora) {
    saida.push({
      nome: TAG_FUNDADORA,
      cor: corDaTag(TAG_FUNDADORA, fontes.tags, '#8B5CF6'),
      tier: fundadora.tier,
    })
  }

  const situacao = situacaoAluno(deal, chavesConversa, indice)

  // Sinal gravado pela própria escola: deal arquivado com motivo "Família já
  // matriculada na escola" — a escola afirma que o aluno tem matrícula ativa
  // mesmo quando o casamento por telefone/nome falha.
  const motivoArquivo = (deal?.archived_reason || '').toLowerCase()
  const familiaDaEscolaNoDeal =
    !!deal?.archived &&
    (motivoArquivo.includes('matriculada na escola') || motivoArquivo.includes('família da escola'))

  const matriculadaEfetiva = situacao.matriculado || familiaDaEscolaNoDeal

  // Matrícula confirmada via enrollments (chave completa OU últimos 8 dígitos)
  const matriculadaConfirmada =
    chavesConversa.length > 0 && chavesConversa.some((k) => indice.confirmadas.has(k))

  // 2. Famílias Matriculadas — aluno ativo OU matrícula confirmada
  if (matriculadaEfetiva || matriculadaConfirmada) {
    saida.push({
      nome: TAG_MATRICULADAS,
      cor: corDaTag(TAG_MATRICULADAS, fontes.tags, '#22C55E'),
    })
  }

  // 3. Lead novo — deal em andamento; NUNCA quando matriculada/confirmada
  // (regra: família da escola jamais recebe "Lead novo")
  if (deal && deal.outcome === 'em_andamento' && !matriculadaEfetiva && !matriculadaConfirmada) {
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
    chavesConversa.length > 0 && chavesConversa.some((k) => indice.referidos.has(k))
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
  indice: IndiceTags,
): TagCompleta[] {
  // Conversa nula/sem registro (nenhuma pré-selecionada via ?telefone=):
  // devolve vazio em vez de crashar lendo c.phone_number.
  if (!c) return []
  const automaticas = calcularTagsConversa(c, indice)
  const nomesAutomaticos = new Set(automaticas.map((t) => t.nome.toLowerCase()))
  const deal = dealDaConversa(c, indice)
  const manuais: TagCompleta[] = nomesTagsDoDeal(deal, indice.fontes.tags)
    .filter((n) => !nomesAutomaticos.has(n.toLowerCase()))
    .map((n) => ({ nome: n, cor: corDaTag(n, indice.fontes.tags, '#64748B'), automatica: false }))
  return [...automaticas.map((t) => ({ ...t, automatica: true })), ...manuais]
}

/** true quando o nome é de etiqueta automática (controla o selo do chip). */
export function ehTagAutomatica(nome: string): boolean {
  return NOMES_AUTOMATICAS.some((n) => n.toLowerCase() === (nome || '').toLowerCase())
}
