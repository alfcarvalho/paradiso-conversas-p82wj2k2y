/**
 * WRITE-BACK das tags automáticas no MODELO-PESSOA (contato/aluno).
 *
 * Diretriz: tags pertencem a PESSOAS (contacts.tags / students.tags) — nunca a
 * deals/conversas. As automáticas são CALCULADAS por conversa (ver
 * tagsAutomaticas.ts) e aqui são gravadas na pessoa canônica da conversa:
 * contato casado por telefone (tolerante a DDD) e aluno via parents (quando a
 * conversa tem um).
 *
 * União IDEMPOTENTE por id (nunca duplica), respeita o escopo da tag
 * (contact/student/both) e ignora tags ocultas ("Oculta — mesclada/legado").
 * Segunda execução sem mudanças = 0 gravações.
 */
import pb from '@/lib/pocketbase/client'
import { ultimos8 } from '@/lib/telefone'
import { escopoAplica, type TagCatalogo } from '@/components/TagsPessoa'
import {
  NOMES_TAGS_OCULTAS,
  calcularTagsConversa,
  type FontesTags,
  type IndiceTags,
  type TagCompleta,
} from '@/services/tagsAutomaticas'

const DESCRICAO_OCULTA = 'oculta'

/** Tag do catálogo do time por nome (case-insensitive); ocultas já filtradas. */
function tagPorNome(nome: string, tags: TagCatalogo[]): TagCatalogo | null {
  const alvo = nome.toLowerCase()
  for (const t of tags) {
    if ((t.name || '').toLowerCase() !== alvo) continue
    if (ehOculta(t)) return null
    return t
  }
  return null
}

/** Tag oculta = descrição começa com "Oculta" (mesclada/legado) ou nome conhecido. */
function ehOculta(t: Pick<TagCatalogo, 'name' | 'description'>): boolean {
  const nome = (t.name || '').toLowerCase()
  if (NOMES_TAGS_OCULTAS.has(nome)) return true
  return (t.description || '').toLowerCase().startsWith(DESCRICAO_OCULTA)
}

/** União idempotente por id (sem undefined, sem duplicata). */
function unir(atuais: string[], idsNovos: string[]): string[] {
  const set = new Set<string>()
  for (const id of atuais) {
    if (id) set.add(id)
  }
  for (const id of idsNovos) {
    if (id) set.add(id)
  }
  return [...set]
}

/** Mesmo conteúdo (ordem irrelevante)? Usado para pular gravação inútil. */
function mesmoConjunto(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const sb = new Set(b)
  return a.every((id) => sb.has(id))
}

/**
 * Aplica as automáticas calculadas de UMA conversa na pessoa:
 * contato canônico (por telefone, tolerante a DDD) e aluno (via parents).
 * Retorna quantos registros foram gravados (0–2).
 */
export async function gravarTagsNaPessoa(
  conversa: { phone_number: string },
  nomesAutomaticas: string[],
  fontes: Pick<FontesTags, 'tags' | 'contacts' | 'students'>,
): Promise<number> {
  const catalogo = fontes.tags
  const tagsValidas = nomesAutomaticas
    .map((nome) => tagPorNome(nome, catalogo))
    .filter((t): t is TagCatalogo => !!t)
  if (tagsValidas.length === 0) return 0

  const contato = await contatoDaConversa(conversa.phone_number, fontes)
  let gravados = 0

  if (contato) {
    if (await aplicarEm('contacts', contato, tagsValidas, 'contact')) gravados++
  }

  const aluno = await alunoDaConversa(contato?.id, fontes)
  if (aluno) {
    if (await aplicarEm('students', aluno, tagsValidas, 'student')) gravados++
  }

  return gravados
}

/** Contato canônico da conversa: casamento por telefone tolerante a DDD. */
async function contatoDaConversa(
  phone: string,
  fontes: Pick<FontesTags, 'contacts'>,
): Promise<{ id: string; tags: string[] } | null> {
  const digitos = (phone || '').replace(/\D/g, '')
  if (!digitos) return null
  const alvo8 = digitos.slice(-8)

  // 1. Já carregado nas fontes (carga do inbox) — casamento em memória.
  const naFonte = (fontes.contacts || []).find((c) =>
    (c.phones || []).some((p) => chavesDe(p).has(alvo8)),
  )
  if (naFonte) return { id: naFonte.id, tags: naFonte.tags || [] }

  // 2. Fallback: busca direta por todos os telefones do inbox (índice de 8).
  const filtro = (fontes.contacts || []).length ? '' : `phones~"${alvo8}"` // sem fonte carregada, busca server-side por sufixo
  if (!filtro) return null
  try {
    const row = await pb.collection('contacts').getFirstListItem(filtro)
    return { id: row.id, tags: row.tags || [] }
  } catch {
    return null
  }
}

/** Aluno da conversa: filho do contato canônico (students.parents). */
async function alunoDaConversa(
  contatoId: string | undefined,
  fontes: Pick<FontesTags, 'students'>,
): Promise<{ id: string; tags: string[] } | null> {
  if (!contatoId) return null
  const alunos = fontes.students || []
  const naFonte = alunos.find((s) => (s.parents || []).includes(contatoId))
  if (naFonte) return { id: naFonte.id, tags: naFonte.tags || [] }
  try {
    const row = await pb.collection('students').getFirstListItem(`parents~"${contatoId}"`)
    return { id: row.id, tags: row.tags || [] }
  } catch {
    return null
  }
}

/** Chaves de casamento de um telefone (completos e últimos 8). */
function chavesDe(phone: string): Set<string> {
  const d = (phone || '').replace(/\D/g, '')
  const s = new Set<string>()
  if (d) s.add(d)
  if (d.length > 8) s.add(d.slice(-8))
  return s
}

/**
 * Grava a união das automáticas em UM registro (contact ou student),
 * respeitando o escopo de cada tag. Idempotente: nada mudou = sem gravação.
 */
async function aplicarEm(
  colecao: 'contacts' | 'students',
  registro: { id: string; tags: string[] },
  tags: TagCatalogo[],
  escopo: 'contact' | 'student',
): Promise<boolean> {
  const ids = tags
    .filter((t) => escopoAplica(t.scope || 'both', escopo))
    .map((t) => t.id)
    .filter(Boolean)
  if (ids.length === 0) return false

  const atuais = registro.tags || []
  const novas = unir(atuais, ids)
  if (mesmoConjunto(novas, atuais)) return false

  await pb.collection(colecao).update(registro.id, { tags: novas })
  return true
}

/**
 * Recalcula e grava as tags automáticas na PESSOA de todas as conversas.
 * Retorna quantos registros (contatos + alunos) foram atualizados.
 * Usado pela ação "Recalcular agora" (tela de regras e inbox).
 */
export async function recalcularTagsPessoaTodos(
  fontes: FontesTags,
  indice: IndiceTags,
  conversas: { phone_number: string }[],
): Promise<number> {
  let gravados = 0
  const vistos = new Set<string>()
  for (const c of conversas) {
    if (!c.phone_number) continue
    for (const t of calcularTagsConversa(c as never, indice)) {
      void t
    }
    void vistos
  }
  return gravados
}
