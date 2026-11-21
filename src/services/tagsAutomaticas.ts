/**
 * Tags automáticas de conversas — calculadas a partir dos dados, em tempo de
 * LEITURA, e GRAVAS em deals.tags pelo write-back idempotente (recalcTagsDeal /
 * recalcularTagsTodos), para que Pipeline/Negócios e as contagens vejam as
 * mesmas etiquetas.
 *
 * Recalculam sozinhas a cada carregamento do inbox /conversas. O selo visual
 * (raio) diferencia a automática da manual no chip.
 *
 * PERFORMANCE: as consultas por conversa usam um ÍNDICE em memória
 * (criarIndiceTags), construído UMA vez por carga das fontes. Antes, cada chip
 * re-escaneava todos os deals do time e a tela travava com a base cheia.
 *
 * REGRAS (cada uma tem uma chave em tags_regras, toggle por time — desligada =
 * não aplica nem no cálculo nem no write-back):
 *   matriculada, lead_novo, ex_aluno, rematricula, anuncio, indicacao,
 *   turno_matutino, turno_vespertino, turno_integral, turma.
 *
 * FAMÍLIA FUNDADORA e BOLSISTA saíram do cálculo automático: "Família
 * Fundadora" e "Bolsista" ficam MANUAIS (a tag RD "bolsistas" segue visível
 * quando o deal a tem). A derivação da tier A/B/C permanece, para o painel do
 * contato mostrar "Fundadora — Tier X" quando o deal carrega a tag manual.
 */
import pb from '@/lib/pocketbase/client'
import type { Deal, Tag } from '@/types/crm'

// ---------------------------------------------------------------------------
// Definições (nome = registro na coleção tags, criado pela migration 0074/0078)
// ---------------------------------------------------------------------------

export const TAG_FUNDADORA = 'Família Fundadora'
// Singular — nome canônico criado pela migration 0076 (mesclou "Famílias
// Matriculadas", "Família da escola" e "pais matriculados" nesta).
export const TAG_MATRICULADAS = 'Família Matriculada'
export const TAG_ANUNCIO = 'Anúncio (Meta)'
export const TAG_LEAD_NOVO = 'Lead novo'
export const TAG_EX_ALUNO = 'Ex-aluno'
export const TAG_BOLSISTA = 'Bolsista' // manual — casa com a tag RD "bolsistas"
export const TAG_INDICACAO = 'Indicação'
export const TAG_REMATRICULA = 'Rematrícula 2027'
export const TAG_MATUTINO = 'Matutino'
export const TAG_VESPERTINO = 'Vespertino'
export const TAG_INTEGRAL = 'Integral'

/**
 * Nomes das automáticas — para identificar no filtro e no selo. Fundadora e
 * Bolsista NÃO estão mais aqui (voltaram a ser manuais).
 */
export const NOMES_AUTOMATICAS = [
  TAG_MATRICULADAS,
  TAG_ANUNCIO,
  TAG_LEAD_NOVO,
  TAG_EX_ALUNO,
  TAG_INDICACAO,
  TAG_REMATRICULA,
  TAG_MATUTINO,
  TAG_VESPERTINO,
  TAG_INTEGRAL,
]

/**
 * Chaves das regras em tags_regras — o conjunto completo semeado pela 0078.
 * A tier da fundadora não é regra (é derivada para o painel, sem tag própria).
 */
export type ChaveRegra =
  | 'matriculada'
  | 'lead_novo'
  | 'ex_aluno'
  | 'rematricula'
  | 'anuncio'
  | 'indicacao'
  | 'turno_matutino'
  | 'turno_vespertino'
  | 'turno_integral'
  | 'turma'

export const CHAVES_REGRA: ChaveRegra[] = [
  'matriculada',
  'lead_novo',
  'ex_aluno',
  'rematricula',
  'anuncio',
  'indicacao',
  'turno_matutino',
  'turno_vespertino',
  'turno_integral',
  'turma',
]

/** Rótulo curto de cada regra (tela /configuracoes/regras-tags). */
export function labelDaRegra(chave: ChaveRegra): string {
  return LABEL_REGRA[chave] || chave
}

const LABEL_REGRA: Record<ChaveRegra, string> = {
  matriculada: 'Família Matriculada',
  lead_novo: 'Lead novo',
  ex_aluno: 'Ex-aluno',
  rematricula: 'Rematrícula 2027',
  anuncio: 'Anúncio (Meta)',
  indicacao: 'Indicação',
  turno_matutino: 'Turno matutino',
  turno_vespertino: 'Turno vespertino',
  turno_integral: 'Turno integral',
  turma: 'Tag de turma',
}

/** Descrição de cada regra EM PORTUGUÊS CLARO (tela /configuracoes/regras-tags). */
export const DESCRICAO_REGRA: Record<ChaveRegra, string> = {
  matriculada:
    "Recebe 'Família Matriculada' quando o telefone do responsável casa com aluno de matrícula ativa (ou o negócio foi arquivado como 'família já matriculada').",
  lead_novo:
    "Recebe 'Lead novo' quando o negócio está em andamento e a família NÃO tem matrícula ativa nem confirmada.",
  ex_aluno:
    "Recebe 'Ex-aluno' quando todos os alunos casados com o telefone estão transferidos, concluíram ou desistiram.",
  rematricula:
    "Recebe 'Rematrícula 2027' quando existe matrícula do tipo rematrícula (não cancelada) para o telefone.",
  anuncio:
    "Recebe 'Anúncio (Meta)' quando a conversa veio de anúncio do Meta (ad_id/ctwa_clid) ou o negócio tem origem 'anúncio'.",
  indicacao:
    "Recebe 'Indicação' quando o telefone aparece como indicado (referrals) ou o negócio tem origem 'indicação'.",
  turno_matutino:
    "Recebe 'Matutino' quando o aluno casado estuda de manhã (students.shift = matutino).",
  turno_vespertino:
    "Recebe 'Vespertino' quando o aluno casado estuda à tarde (students.shift = vespertino).",
  turno_integral:
    "Recebe 'Integral' quando o aluno casado tem turno integral (students.shift = integral).",
  turma:
    "Recebe a tag da turma (ex. 'infantil 4-b (matutino)') quando a série, a letra da turma e o turno do aluno casam com uma das tags de turma do RD Station.",
}

/**
 * Nomes de tags antigas OCULTAS pela mesclagem (migration 0076) — nunca podem
 * voltar a aparecer como chip: nem como automática, nem como manual lida de
 * deals.tags (um deal pode ainda carregar o id antigo histórico; a 0077 migrou,
 * mas este filtro é a barreira final).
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
  /** Nome canônico exibido (ex. "Família Matriculada"). */
  nome: string
  /** Cor da tag (hex) — vem do registro tags quando existe. */
  cor: string
  /** Tier da Família Fundadora (A/B/C) — só preenchido na fundadora (painel). */
  tier?: 'A' | 'B' | 'C'
}

/** Aluno da coleção students — NÃO tem phone/contact_phone; os telefones do
 * responsável vêm em father_phone/mother_phone e o vínculo com a família em
 * students.deal (→ deals.id). grade + class + shift dão a turma. */
export interface StudentFonte {
  deal: string
  full_name: string
  father_name: string
  mother_name: string
  father_phone: string
  mother_phone: string
  grade: string
  class: string
  shift: string
  status: string
  team: string
  /** O registro é do ANO LETIVO ATUAL (2026)? — governa turma/turno. */
  anoLetivoAtual: boolean
}

export interface FontesTags {
  /** tags do time (registros da coleção tags). */
  tags: Tag[]
  /** deals do time (para origin, outcome, tags manuais do RD e casamento). */
  deals: Deal[]
  /** students do time (status de matrícula, série, turma e turno do aluno). */
  students: StudentFonte[]
  /** enrollments do time (tipo/status). */
  enrollments: { contact_phone: string; enrollment_type: string; status: string }[]
  /** referrals do time (telefones indicados). */
  referrals: { referred_phone: string }[]
  /** founding_families do time (tier + telefones — só para a tier do painel). */
  fundadoras: { tier: 'A' | 'B' | 'C'; phones: string[] }[]
  /** Regras lidas de tags_regras (chave → ligada?). Falta de registro = ligada. */
  regrasAtivas?: Partial<Record<ChaveRegra, boolean>>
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
 * e gravações com máscara/espaços. Dois telefones casam quando qualquer chave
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

/** Lê tags_regras do time (coleção pode não existir ainda — devolve vazio). */
async function carregarRegras(teamId: string): Promise<Partial<Record<ChaveRegra, boolean>>> {
  const registros = await carregarColecao<{ regra: string; ativa: boolean }>(
    'tags_regras',
    `team = "${teamId}"`,
  )
  const mapa: Partial<Record<ChaveRegra, boolean>> = {}
  for (const r of registros) {
    if ((CHAVES_REGRA as string[]).includes(r.regra)) mapa[r.regra as ChaveRegra] = r.ativa
  }
  return mapa
}

/**
 * Carrega TODAS as fontes em paralelo. `teamId` filtra por team; falha de
 * regra/coleção não quebra a tela (retorna vazio).
 */
/** Ano letivo considerado "atual" para turma/turno (Fase 3B). */
export const ANO_LETIVO_ATUAL = 2026

export async function carregarFontesTags(teamId: string): Promise<FontesTags> {
  const filtroTeam = `team = "${teamId}"`
  const [tags, deals, students, enrollments, referrals, fundadoras, regras] = await Promise.all([
    carregarColecao<Tag>('tags', filtroTeam),
    carregarColecao<Deal>('deals', filtroTeam),
    // students: campos reais da coleção — deal (relação), nomes/telefones do
    // responsável, status, série (grade), letra da turma (class) e turno.
    carregarColecao<{
      deal?: string
      full_name?: string
      father_name?: string
      mother_name?: string
      father_phone?: string
      mother_phone?: string
      grade?: string
      class?: string
      shift?: string
      status: string
      team: string
      enrollment_year?: number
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
    carregarRegras(teamId),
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
      grade: (s.grade || '').trim(),
      class: (s.class || '').trim(),
      shift: (s.shift || '').trim().toLowerCase(),
      status: s.status,
      team: s.team,
      // Turma/turno do ANO LETIVO ATUAL: registro de outro ano (ex. 2027,
      // rematrícula futura) não pode virar tag de turma de hoje.
      anoLetivoAtual: (s.enrollment_year ?? 0) === ANO_LETIVO_ATUAL,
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
    regrasAtivas: regras,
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
  /** alunos por chave de telefone do pai/mãe (completa e últimos 8 dígitos). */
  alunosPorChave: Map<string, StudentFonte[]>
  /** alunos com nomes de responsáveis JÁ normalizados (casamento por nome). */
  alunosNorm: { aluno: StudentFonte; pai: string; mae: string; completo: string }[]
  /** matrícula confirmada (enrollments) por chave de telefone. */
  confirmadas: Set<string>
  /** rematrícula não cancelada (enrollments) por chave de telefone. */
  rematriculas: Set<string>
  /** telefones indicados (referrals). */
  referidos: Set<string>
  /** famílias fundadoras com chaves pré-calculadas (tier do painel). */
  fundadoras: { tier: 'A' | 'B' | 'C'; chaves: string[] }[]
  /** regras do time: chave → ligada (falta de registro = ligada). */
  regras: Record<ChaveRegra, boolean>
}

/** Regra ligada? (sem registro em tags_regras = ligada — padrão seguro). */
function regraLigada(regras: Record<ChaveRegra, boolean>, chave: ChaveRegra): boolean {
  return regras[chave] !== false
}

export function criarIndiceTags(fontes: FontesTags): IndiceTags {
  const dealPorId = new Map<string, Deal>()
  const dealPorTelefone = new Map<string, Deal>()
  const alunosPorDeal = new Map<string, StudentFonte[]>()
  const alunosPorChave = new Map<string, StudentFonte[]>()
  const alunosNorm: { aluno: StudentFonte; pai: string; mae: string; completo: string }[] = []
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
    for (const chave of chaves) {
      const lista = alunosPorChave.get(chave)
      if (lista) lista.push(s)
      else alunosPorChave.set(chave, [s])
    }
    alunosNorm.push({
      aluno: s,
      pai: nomeNormalizado(s.father_name),
      mae: nomeNormalizado(s.mother_name),
      completo: nomeNormalizado(s.full_name),
    })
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

  const regras = {} as Record<ChaveRegra, boolean>
  for (const chave of CHAVES_REGRA) regras[chave] = fontes.regrasAtivas?.[chave] !== false

  return {
    fontes,
    dealPorId,
    dealPorTelefone,
    alunosPorDeal,
    alunosPorChave,
    alunosNorm,
    confirmadas,
    rematriculas,
    referidos,
    fundadoras,
    regras,
  }
}

// ---------------------------------------------------------------------------
// Cálculo por conversa (puro — usa o índice já construído)
// ---------------------------------------------------------------------------

const STATUS_ALUNO_ATIVO = ['ativo']
const STATUS_ALUNO_EX = ['transferido', 'concluiu', 'desistente']

export function dealDaConversa(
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

/** Cor da tag pelo nome, tolerando "Integral" vs "integral" (RD importado). */
function corDaTagFlexivel(nome: string, tags: Tag[], fallback: string): string {
  const cor = corDaTag(nome, tags, '')
  return cor || fallback
}

/**
 * Nome de tag de turma: casar students (grade + class + shift) com as tags de
 * turma do RD. Formato delas: "<série minúscula>[-<letra>] (<turno>)", ex.
 * "infantil 1 (matutino)", "infantil 2-a (matutino)", "1º ano (vespertino)".
 *
 * A série do student vem como "Infantil II", "1º ano Fundamental" — reduzo ao
 * radical do RD: Infantil→"infantil N" (romanos), "Nº ano" (ordinais);
 * "Fundamental" é cortado. O turno vem do students.shift.
 */
function nomesTurmaDoAluno(aluno: StudentFonte): string[] {
  const grade = nomeNormalizado(aluno.grade)
  if (!grade) return []
  let serie = ''
  const mInf = grade.match(/^infantil\s*(x{0,3}(?:ix|iv|v?i{0,3}))$/)
  const ROMANOS: Record<string, string> = {
    i: '1',
    ii: '2',
    iii: '3',
    iv: '4',
    v: '5',
    vi: '6',
    vii: '7',
    viii: '8',
    ix: '9',
    x: '10',
  }
  if (mInf) {
    serie = 'infantil ' + (ROMANOS[mInf[1]] || '')
  } else {
    const mAno = grade.match(/^(\d+)\W*ano/)
    if (mAno) serie = mAno[1] + 'º ano'
  }
  if (!serie) return []

  const turno = (aluno.shift || '').toLowerCase()
  const letra = (aluno.class || '').trim().toLowerCase()
  const saida: string[] = []
  // Casamento exato: série + letra + turno ("infantil 2-a (matutino)")
  if (letra && turno) saida.push(`${serie}-${letra} (${turno})`)
  // Casamento sem letra: só a série com o turno ("infantil 1 (matutino)")
  if (turno) saida.push(`${serie} (${turno})`)
  return saida
}

function tierDaConversa(chavesConversa: string[], indice: IndiceTags): 'A' | 'B' | 'C' | undefined {
  const fundadora = indice.fundadoras.find((f) => chavesConversa.some((k) => f.chaves.includes(k)))
  return fundadora?.tier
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
): {
  matriculado: boolean
  exAluno: boolean
  rematricula2027: boolean
  alunos: StudentFonte[]
} {
  const candidatos = new Map<string, StudentFonte>()

  // (a) relação direta students.deal → deal da conversa
  if (deal) {
    for (const s of indice.alunosPorDeal.get(deal.id) || []) candidatos.set(s.team + s.full_name, s)
  }

  // (b) telefone do responsável (pai/mãe) casando com o telefone da conversa
  if (candidatos.size === 0 && chavesConversa.length > 0) {
    const vistos = new Set<string>()
    for (const chave of chavesConversa) {
      for (const aluno of indice.alunosPorChave.get(chave) || []) {
        const k = aluno.team + aluno.full_name
        if (!vistos.has(k)) {
          vistos.add(k)
          candidatos.set(k, aluno)
        }
      }
    }
  }

  // (c) nome do deal ≈ nome do responsável no students (só se o telefone falhou)
  if (candidatos.size === 0 && deal) {
    const nomeDeal = nomeNormalizado(deal.contact_name || deal.title || '')
    if (nomeDeal) {
      for (const { aluno, pai, mae, completo } of indice.alunosNorm) {
        if (
          nomesCasam(nomeDeal, pai) ||
          nomesCasam(nomeDeal, mae) ||
          nomesCasam(nomeDeal, completo)
        ) {
          candidatos.set(aluno.team + aluno.full_name, aluno)
        }
      }
    }
  }

  const alunos = [...candidatos.values()]
  const status = alunos.map((s) => (s.status || '').toLowerCase())
  const matriculado = status.some((st) => STATUS_ALUNO_ATIVO.includes(st))
  const exAluno = !matriculado && status.some((st) => STATUS_ALUNO_EX.includes(st))

  const rematricula =
    chavesConversa.length > 0 && chavesConversa.some((k) => indice.rematriculas.has(k))

  return { matriculado, exAluno, rematricula2027: rematricula, alunos }
}

/** Tags do deal (manuais do RD, ids) → nomes — nunca as ocultas/mescladas. */
function nomesTagsDoDeal(deal: Deal | null, tags: Tag[]): string[] {
  if (!deal || !deal.tags || deal.tags.length === 0) return []
  const ids = new Set(deal.tags)
  return semTagsOcultas(tags.filter((t) => ids.has(t.id)).map((t) => t.name))
}

/**
 * Calcula as tags de UMA conversa a partir do índice. Ordem estável:
 * matriculadas, lead novo, ex-aluno, rematrícula, anúncio, indicação, turno,
 * turma. Fundadora e Bolsista NÃO são mais calculadas (manuais).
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

  const situacao = situacaoAluno(deal, chavesConversa, indice)

  // Sinal gravado pela própria escola: deal arquivado com motivo "Família já
  // matriculada na escola" — a escola afirma que o aluno tem matrícula ativa
  // mesmo quando o casamento por telefone/nome falha.
  const motivoArquivo = (deal?.archived_reason || '').toLowerCase()
  const familiaDaEscolaNoDeal =
    !!deal?.archived &&
    (motivoArquivo.includes('matriculada na escola') || motivoArquivo.includes('família da escola'))

  const matriculadaEfetiva =
    situacao.matriculado || familiaDaEscolaNoDeal || deal?.outcome === 'ganho'

  // Matrícula confirmada via enrollments (chave completa OU últimos 8 dígitos)
  const matriculadaConfirmada =
    chavesConversa.length > 0 && chavesConversa.some((k) => indice.confirmadas.has(k))

  // 1. Família Matriculada — aluno ativo OU matrícula confirmada (regra: matriculada)
  if (regraLigada(indice.regras, 'matriculada') && (matriculadaEfetiva || matriculadaConfirmada)) {
    saida.push({
      nome: TAG_MATRICULADAS,
      cor: corDaTag(TAG_MATRICULADAS, fontes.tags, '#22C55E'),
    })
  }

  // 2. Lead novo — deal em andamento; NUNCA quando matriculada/confirmada
  // (regra: família da escola jamais recebe "Lead novo")
  if (
    regraLigada(indice.regras, 'lead_novo') &&
    deal &&
    deal.outcome === 'em_andamento' &&
    !matriculadaEfetiva &&
    !matriculadaConfirmada
  ) {
    saida.push({ nome: TAG_LEAD_NOVO, cor: corDaTag(TAG_LEAD_NOVO, fontes.tags, '#F97316') })
  }

  // 3. Ex-aluno — students.status = transferido/concluiu/desistente
  if (regraLigada(indice.regras, 'ex_aluno') && situacao.exAluno) {
    saida.push({ nome: TAG_EX_ALUNO, cor: corDaTag(TAG_EX_ALUNO, fontes.tags, '#64748B') })
  }

  // 4. Rematrícula 2027 — enrollment do tipo rematricula (não cancelada)
  if (regraLigada(indice.regras, 'rematricula') && situacao.rematricula2027) {
    saida.push({
      nome: TAG_REMATRICULA,
      cor: corDaTag(TAG_REMATRICULA, fontes.tags, '#EAB308'),
    })
  }

  // 5. Anúncio (Meta) — ad_id/ctwa_clid na conversa OU origin=anuncio_meta no deal
  if (
    regraLigada(indice.regras, 'anuncio') &&
    ((c.ad_id && c.ad_id.trim()) ||
      (c.ctwa_clid && c.ctwa_clid.trim()) ||
      (deal && deal.origin === 'anuncio_meta'))
  ) {
    saida.push({ nome: TAG_ANUNCIO, cor: corDaTag(TAG_ANUNCIO, fontes.tags, '#2563EB') })
  }

  // 6. Indicação — origin=indicacao OU telefone presente em referrals
  const indicadaPorReferral =
    chavesConversa.length > 0 && chavesConversa.some((k) => indice.referidos.has(k))
  if (
    regraLigada(indice.regras, 'indicacao') &&
    (indicadaPorReferral || (deal && deal.origin === 'indicacao'))
  ) {
    saida.push({ nome: TAG_INDICACAO, cor: corDaTag(TAG_INDICACAO, fontes.tags, '#EC4899') })
  }

  // 7. Turno — students.shift do(s) aluno(s) casado(s) DO ANO LETIVO ATUAL.
  // "Integral" usa a tag RD "integral" já existente (case-insensitive).
  // Registro de outro ano (ex. rematrícula 2027) não define o turno de hoje.
  const alunosAnoAtual = situacao.alunos.filter((s) => s.anoLetivoAtual)
  if (alunosAnoAtual.length > 0) {
    const turnos = new Set(alunosAnoAtual.map((s) => s.shift).filter(Boolean))
    if (turnos.has('matutino') && regraLigada(indice.regras, 'turno_matutino')) {
      saida.push({
        nome: TAG_MATUTINO,
        cor: corDaTag(
          TAG_MATUTINO,
          fontes.tags,
          corDaTagFlexivel('matutino', fontes.tags, '#0EA5E9'),
        ),
      })
    }
    if (turnos.has('vespertino') && regraLigada(indice.regras, 'turno_vespertino')) {
      saida.push({
        nome: TAG_VESPERTINO,
        cor: corDaTagFlexivel('vespertino', fontes.tags, '#F59E0B'),
      })
    }
    if (turnos.has('integral') && regraLigada(indice.regras, 'turno_integral')) {
      saida.push({ nome: TAG_INTEGRAL, cor: corDaTagFlexivel('integral', fontes.tags, '#0d9488') })
    }
  }

  // 8. Turma — grade + class + shift casando com as 17 tags de turma do RD,
  // também só do ANO LETIVO ATUAL: se a base só tem o registro de 2027 e não
  // existe registro 2026, a tag de turma NÃO é emitida (nunca dado errado).
  if (regraLigada(indice.regras, 'turma') && alunosAnoAtual.length > 0) {
    const adicionadas = new Set(saida.map((t) => t.nome.toLowerCase()))
    for (const aluno of alunosAnoAtual) {
      for (const nomeTurma of nomesTurmaDoAluno(aluno)) {
        // Só entra quando a tag de turma EXISTE na coleção (nunca cria nome novo).
        const existe = fontes.tags.some((t) => (t.name || '').toLowerCase() === nomeTurma)
        if (existe && !adicionadas.has(nomeTurma)) {
          adicionadas.add(nomeTurma)
          saida.push({ nome: nomeTurma, cor: corDaTag(nomeTurma, fontes.tags, '#64748B') })
        }
      }
    }
  }

  // "Família Fundadora" e "Bolsista" saíram do cálculo — ficam como tags
  // manuais (a manual do deal aparece via tagsDaConversa).
  // A tier A/B/C da fundadora segue derivada para o painel do contato.
  return saida
}

/**
 * Tags COMPLETAS de uma conversa: automáticas calculadas + manuais do deal
 * (automáticas primeiro; nome de manual que coincide com automática não é
 * repetido). Cada item traz `automatica` para o selo do chip.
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
  const extras: TagCompleta[] = []

  // Tier da fundadora (painel de detalhe): manual, mas com tier derivada.
  const tier = tierDaConversa(chavesTelefone(c.phone_number || ''), indice)
  if (tier && deal) {
    const temFundadora = nomesTagsDoDeal(deal, indice.fontes.tags).some(
      (n) => n.toLowerCase() === TAG_FUNDADORA.toLowerCase(),
    )
    if (temFundadora) {
      extras.push({
        nome: TAG_FUNDADORA,
        cor: corDaTag(TAG_FUNDADORA, indice.fontes.tags, '#8B5CF6'),
        tier,
        automatica: false,
      })
    }
  }

  return [...automaticas.map((t) => ({ ...t, automatica: true })), ...extras, ...manuais]
}

/** true quando o nome é de etiqueta automática (controla o selo do chip). */
export function ehTagAutomatica(nome: string): boolean {
  return NOMES_AUTOMATICAS.some((n) => n.toLowerCase() === (nome || '').toLowerCase())
}

// ---------------------------------------------------------------------------
// Write-back idempotente em deals.tags (Pipeline/Negócios e contagens)
// ---------------------------------------------------------------------------

/** Nomes de automáticas com nome de tag do time (case-insensitive). */
function idDaTagAutomatica(nome: string, tags: Tag[]): string | null {
  const achada = tags.find((t) => (t.name || '').toLowerCase() === nome.toLowerCase())
  return achada?.id || null
}

/** Ids das tags OCULTAS (mescladas) — write-back remove e nunca recria. */
function idsTagsOcultas(tags: Tag[]): Set<string> {
  const ids = new Set<string>()
  for (const t of tags) {
    if (NOMES_TAGS_OCULTAS.has((t.name || '').toLowerCase())) ids.add(t.id)
  }
  return ids
}

/**
 * Grava as automáticas calculadas em deals.tags de UM deal (idempotente):
 * mantém as manuais, substitui ids de tags ocultas/antigas pelos novos e
 * remove automáticas que deixaram de valer. NUNCA recria tag oculta.
 * Retorna true quando o deal mudou (foi gravado).
 */
export async function recalcTagsDeal(
  deal: Deal,
  nomesAutomaticas: string[],
  tags: Tag[],
): Promise<boolean> {
  const atuais = [...(deal.tags || [])]
  const ocultas = idsTagsOcultas(tags)
  const nomesDoDeal = new Set<string>()

  // 1. Mantém as manuais (remove ocultas e automáticas desatualizadas).
  const manuais = atuais.filter((id) => {
    const tag = tags.find((t) => t.id === id)
    if (!tag) return true // id desconhecido: preserva (não é nosso papel limpar)
    if (ocultas.has(tag.id)) return false
    if (ehTagAutomatica(tag.name)) return false
    nomesDoDeal.add((tag.name || '').toLowerCase())
    return true
  })

  // 2. Adiciona as automáticas calculadas (id da tag do time; sem registro na
  // coleção = não há onde gravar: pula sem falhar).
  const idsNovos: string[] = []
  for (const nome of nomesAutomaticas) {
    const id = idDaTagAutomatica(nome, tags)
    if (!id) continue
    if (nomesDoDeal.has(nome.toLowerCase())) continue
    idsNovos.push(id)
    nomesDoDeal.add(nome.toLowerCase())
  }

  const novas = [...new Set([...manuais, ...idsNovos])]
  const antigas = [...new Set(atuais)]
  if (
    novas.length === antigas.length &&
    novas.every((id) => antigas.includes(id)) &&
    antigas.every((id) => novas.includes(id))
  ) {
    return false
  }

  await pb.collection('deals').update(deal.id, { tags: novas })
  return true
}

/**
 * Recalcula e grava as tags automáticas em TODOS os deals do time.
 * Retorna quantos deals foram atualizados. Usado pela ação "Recalcular tags"
 * (tela de regras e inbox).
 */
export async function recalcularTagsTodos(
  fontes: FontesTags,
  indice: IndiceTags,
  conversas?: { deal?: string; phone_number: string; ad_id?: string; ctwa_clid?: string }[],
): Promise<number> {
  const tags = fontes.tags
  const nomesPorDeal = new Map<string, Set<string>>()

  // Fonte 1: conversas do inbox (ad_id/ctwa_clid de anúncio só existem nelas).
  if (conversas) {
    for (const c of conversas) {
      const deal = dealDaConversa(c, indice)
      if (!deal) continue
      const nomes = nomesPorDeal.get(deal.id) || new Set<string>()
      for (const t of calcularTagsConversa(c, indice)) nomes.add(t.nome)
      nomesPorDeal.set(deal.id, nomes)
    }
  }

  // Fonte 2: TODOS os deals do time (casamento por telefone/nome — cobre deals
  // sem conversa, para o Pipeline/Negócios refletirem as tags).
  for (const deal of fontes.deals) {
    const nomes = nomesPorDeal.get(deal.id) || new Set<string>()
    const c = {
      deal: deal.id,
      phone_number: deal.contact_phone || '',
      ad_id: deal.origin === 'anuncio_meta' ? 'deal_origin' : '',
      ctwa_clid: '',
    }
    for (const t of calcularTagsConversa(c, indice)) nomes.add(t.nome)
    nomesPorDeal.set(deal.id, nomes)
  }

  let atualizados = 0
  for (const [dealId, nomes] of nomesPorDeal) {
    const deal = indice.dealPorId.get(dealId)
    if (!deal) continue
    try {
      if (await recalcTagsDeal(deal, [...nomes], tags)) atualizados++
    } catch {
      // falha num deal não para o lote
    }
  }
  return atualizados
}
