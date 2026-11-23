/**
 * WRITE-BACK das tags automáticas no MODELO-PESSOA (contato/aluno).
 *
 * Diretriz: tags pertencem a PESSOAS (contacts.tags / students.tags) — nunca a
 * deals/conversas. As automáticas são CALCULADAS por conversa (ver
 * tagsAutomaticas.ts) e AQUI são gravadas na pessoa canônica da conversa:
 *  - contato casado por TELEFONE (tolerante a DDD/DDI/máscara, via
 *    chaveTelefone + ultimos8 — mesmos critérios do /contatos);
 *  - alunos vinculados via students.parent_contact.
 *
 * União IDEMPOTENTE por id (nunca duplica), respeita o escopo da tag
 * (contact/student/both) e ignora tags ocultas (mescladas pela 0076 ou com
 * descrição "Oculta…"). Segunda execução sem mudanças = 0 gravações.
 *
 * NENHUMA gravação em deals.tags acontece daqui para frente (o antigo
 * recalcTagsDeal/recalcularTagsTodos foi removido de tagsAutomaticas.ts).
 */
import pb from '@/lib/pocketbase/client'
import { chaveTelefone, ultimos8 } from '@/lib/telefone'
import { escopoAplica } from '@/components/TagsPessoa'
import { calcularTagsConversa, semTagsOcultas, type IndiceTags } from '@/services/tagsAutomaticas'

/** Registro cru da coleção tags (scope/description não existem no tipo Tag do CRM). */
interface TagRegistro {
  id: string
  name?: string
  scope?: string
  description?: string
}

/** Tag do catálogo já filtrada (sem ocultas) e com escopo resolvido. */
interface TagCatalogoEscopo {
  id: string
  name: string
  scope: string
}

const DESCRICAO_OCULTA = 'oculta'

/** Tag oculta: nome mesclado pela 0076 ou descrição começando com "Oculta". */
function ehOculta(t: Pick<TagRegistro, 'name' | 'description'>): boolean {
  if (semTagsOcultas([t.name || '']).length === 0) return true
  return (t.description || '').toLowerCase().startsWith(DESCRICAO_OCULTA)
}

interface ContatoRegistro {
  id: string
  phones?: unknown
  tags?: unknown
}

interface AlunoRegistro {
  id: string
  parent_contact?: string
  tags?: unknown
}

async function carregarColecaoTolerante<T>(
  nome: string,
  filtro: string,
  fields: string,
): Promise<T[]> {
  try {
    return (await pb
      .collection(nome)
      .getFullList<T>({ filter: filtro, fields, batch: 500 })) as unknown as T[]
  } catch {
    return []
  }
}

/** Catálogo do time: tags reais, sem as ocultas, escopo padrão 'both'. */
async function carregarCatalogo(teamId: string): Promise<TagCatalogoEscopo[]> {
  const rows = await carregarColecaoTolerante<TagRegistro>(
    'tags',
    `team = "${teamId}"`,
    'id,name,scope,description',
  )
  return rows
    .filter((r) => !!r.name && !ehOculta(r))
    .map((r) => ({ id: r.id, name: r.name as string, scope: r.scope || 'both' }))
}

async function carregarContatos(teamId: string): Promise<ContatoRegistro[]> {
  return carregarColecaoTolerante<ContatoRegistro>(
    'contacts',
    `team = "${teamId}"`,
    'id,phones,tags',
  )
}

async function carregarAlunos(teamId: string): Promise<AlunoRegistro[]> {
  return carregarColecaoTolerante<AlunoRegistro>(
    'students',
    `team = "${teamId}"`,
    'id,parent_contact,tags',
  )
}

/** Todas as chaves de casamento de um telefone (canônica + últimos 8). */
function chavesDe(valor: string): string[] {
  const chave = chaveTelefone(valor)
  if (!chave) return []
  const fim8 = ultimos8(valor)
  return chave === fim8 ? [chave] : [chave, fim8]
}

/** Contato canônico da conversa: casamento por telefone tolerante a DDD —
 * qualquer chave (canônica ou 8 dígitos) de um lado casa com qualquer chave
 * do outro (contatos importados ficam sem DDD; conversas chegam com 55+DDD). */
function contatoPorTelefone(chave: string, contatos: ContatoRegistro[]): ContatoRegistro | null {
  if (!chave) return null
  const chavesAlvo = new Set(chavesDe(chave))
  for (const c of contatos) {
    const phones = Array.isArray(c.phones) ? c.phones : []
    for (const tel of phones) {
      if (chavesDe(String(tel)).some((k) => chavesAlvo.has(k))) return c
    }
  }
  return null
}

function idsAtuais(tags: unknown): string[] {
  return Array.isArray(tags) ? tags.map(String).filter(Boolean) : []
}

/** União idempotente por id (sem duplicata, sem vazio). */
function unir(atuais: string[], idsNovos: string[]): string[] {
  const set = new Set<string>(atuais)
  for (const id of idsNovos) if (id) set.add(id)
  return [...set]
}

/** Mesmo conjunto (ordem irrelevante)? Usado para pular gravação inútil. */
function mesmoConjunto(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const sb = new Set(b)
  return a.every((id) => sb.has(id))
}

/** Grava a união em UM registro quando houve mudança. true = gravou.
 * tags é opcional (campo pode faltar no registro cru da coleção).
 */
async function aplicarEm(
  colecao: 'contacts' | 'students',
  registro: { id: string; tags?: unknown },
  ids: string[],
): Promise<boolean> {
  if (ids.length === 0) return false
  const atuais = idsAtuais(registro.tags)
  const novas = unir(atuais, ids)
  if (mesmoConjunto(novas, atuais)) return false
  await pb.collection(colecao).update(registro.id, { tags: novas })
  return true
}

/**
 * Recalcula as tags automáticas e grava na PESSOA de todas as conversas
 * (contato canônico por telefone + alunos via parent_contact). Também cobre
 * deals sem conversa (mesmo casamento por telefone do cálculo) — o DESTINO
 * mudou para a pessoa, não a cobertura. Retorna quantos registros (contatos +
 * alunos) foram efetivamente atualizados; idempotente.
 */
export async function recalcularTagsPessoaTodos(
  teamId: string,
  indice: IndiceTags,
  conversas: { phone_number?: string; ad_id?: string; ctwa_clid?: string }[],
): Promise<number> {
  if (!teamId) return 0

  const [catalogo, contatos, alunos] = await Promise.all([
    carregarCatalogo(teamId),
    carregarContatos(teamId),
    carregarAlunos(teamId),
  ])
  const tagPorNome = new Map(catalogo.map((t) => [t.name.toLowerCase(), t]))

  // Chave de telefone → nomes das automáticas (união de conversas + deals).
  const nomesPorChave = new Map<string, Set<string>>()
  const acumular = (phone: string, adId?: string, ctwa?: string) => {
    const chave = chaveTelefone(phone || '')
    if (!chave) return
    const nomes = nomesPorChave.get(chave) || new Set<string>()
    for (const t of calcularTagsConversa(
      { phone_number: phone, ad_id: adId || '', ctwa_clid: ctwa || '' },
      indice,
    )) {
      nomes.add(t.nome)
    }
    nomesPorChave.set(chave, nomes)
  }

  // Fonte 1: conversas do inbox (ad_id/ctwa_clid só existem nelas).
  for (const c of conversas || []) {
    if (c.phone_number) acumular(c.phone_number, c.ad_id, c.ctwa_clid)
  }
  // Fonte 2: todos os deals do time (cobre famílias sem conversa aberta).
  for (const deal of indice.fontes.deals) {
    acumular(deal.contact_phone || deal.company || '', deal.origin === 'anuncio_meta' ? 'x' : '')
  }

  let gravados = 0
  const jaGravou = new Set<string>()
  for (const [chave, nomes] of nomesPorChave) {
    if (nomes.size === 0) continue
    const tags = [...nomes]
      .map((n) => tagPorNome.get(n.toLowerCase()))
      .filter((t): t is TagCatalogoEscopo => !!t)
    if (tags.length === 0) continue

    const idsContato = tags.filter((t) => escopoAplica(t.scope, 'contact')).map((t) => t.id)
    const idsAluno = tags.filter((t) => escopoAplica(t.scope, 'student')).map((t) => t.id)

    const contato = contatoPorTelefone(chave, contatos)
    if (!contato) continue

    if (idsContato.length > 0 && !jaGravou.has(`c:${contato.id}`)) {
      try {
        if (await aplicarEm('contacts', contato, idsContato)) gravados++
        jaGravou.add(`c:${contato.id}`)
      } catch {
        // falha num registro não para o lote
      }
    }

    if (idsAluno.length === 0) continue
    for (const a of alunos) {
      if (String(a.parent_contact || '') !== contato.id) continue
      if (jaGravou.has(`s:${a.id}`)) continue
      try {
        if (await aplicarEm('students', a, idsAluno)) gravados++
        jaGravou.add(`s:${a.id}`)
      } catch {
        // falha num registro não para o lote
      }
    }
  }
  return gravados
}
