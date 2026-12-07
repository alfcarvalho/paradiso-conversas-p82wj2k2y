/**
 * Fase 3B — `contacts` como ÚNICA base canônica de pessoas.
 *
 * Os fluxos de importação (birthdays, RD Station, planilhas, famílias
 * fundadoras) passam a GRAVAR/ATRELAR em `contacts` (origin = 'import',
 * source_refs marcando a origem) em vez de criar verdades paralelas.
 *
 * O casamento é SEMPRE pela chave de telefone canônica (chaveTelefone em
 * src/lib/telefone.ts — DDD + 8 dígitos, ignora o 9 do celular e prefixo
 * 55/zeros). NUNCA pelo número cru.
 */
import pb from '@/lib/pocketbase/client'
import { chaveTelefone } from '@/lib/telefone'
import { normalizeCrmText } from '@/services/crm'

export type OrigemImport = 'birthdays' | 'rd' | 'sheet' | 'founding_families'

export interface ContatoMirror {
  id: string
  canonical_name: string
  phones: string[]
  /** Ids de tag aplicados no registro canônico (opcional p/ compatibilidade). */
  tags?: string[]
  /** Origem declarada do contato (contacts.origin). Opcional: registros antigos sem valor. */
  origin?: string
  /** E-mail do registro canônico (contacts.email). Opcional: a maioria não tem. */
  email?: string
}

/** Contatos do time, já com as chaves de telefone calculadas. */
export async function carregarContatos(teamId: string): Promise<ContatoMirror[]> {
  const registros = await pb.collection('contacts').getFullList<{
    id: string
    canonical_name?: string
    name?: string
    phones?: unknown
    tags?: unknown
    team?: string
    deleted?: boolean
    origin?: string
    email?: string
  }>({
    filter: `team = '${teamId}' && deleted != true`,
  })
  const saida: ContatoMirror[] = []
  for (const r of registros) {
    const phones = Array.isArray(r.phones) ? (r.phones as unknown[]).map(String) : []
    saida.push({
      id: r.id,
      canonical_name: (r.canonical_name || r.name || '').trim(),
      phones,
      tags: Array.isArray(r.tags) ? (r.tags as unknown[]).map(String) : [],
      origin: (r.origin || '').trim() || undefined,
      email: (r.email || '').trim() || undefined,
    })
  }
  return saida
}

/**
 * Encontra o contato do responsável pela chave de telefone normalizada
 * (com fallback para contatos antigos gravados sem DDD — 8 dígitos).
 */
export function encontrarContato(
  contatos: ContatoMirror[],
  telefone: string | null | undefined,
): ContatoMirror | null {
  const k = chaveTelefone(telefone)
  if (!k) return null
  for (const c of contatos) {
    for (const tel of c.phones) {
      const kc = chaveTelefone(tel)
      if (kc === k) return c
      if (kc.length === 8 && k.length >= 8 && k.slice(-8) === kc) return c
    }
  }
  return null
}

/** Cria o contato em `contacts` (origin=import, source_refs com a origem). */
export async function criarContatoImport(
  teamId: string,
  dados: { name: string; phone?: string; email?: string; origem: OrigemImport; refId?: string },
): Promise<ContatoMirror | null> {
  const nome = (dados.name || '').trim()
  if (!nome) return null
  const ref = dados.refId || new Date().toISOString().split('T')[0]
  try {
    const criado = await pb.collection('contacts').create<{ id: string }>({
      team: teamId,
      canonical_name: nome,
      name: nome,
      phones: dados.phone ? [dados.phone] : [],
      email: dados.email || '',
      origin: 'import',
      source_refs: [`${dados.origem}:${ref}`],
    })
    return {
      id: criado.id,
      canonical_name: nome,
      phones: dados.phone ? [dados.phone] : [],
      origin: dados.origem === 'birthdays' ? 'manual' : 'import',
      email: dados.email || undefined,
    }
  } catch (err) {
    console.warn(`contacts: falha ao criar contato da origem ${dados.origem}:`, err)
    return null
  }
}

/**
 * Atrela o contato à origem: garante que `source_refs` contenha
 * `origem:ref` (sem duplicar) — nunca sobrescreve nome nem telefones
 * existentes (nome nunca rebaixa; união é só manual em /contatos/revisao).
 */
export async function atrelarContato(
  contatoId: string,
  origem: OrigemImport,
  refId?: string,
): Promise<void> {
  const ref = origem + ':' + (refId || new Date().toISOString().split('T')[0])
  try {
    const atual = await pb.collection('contacts').getOne<{
      source_refs?: unknown
    }>(contatoId)
    const refsAtuais = Array.isArray(atual.source_refs)
      ? (atual.source_refs as unknown[]).map(String)
      : []
    if (!refsAtuais.includes(ref)) {
      await pb.collection('contacts').update(contatoId, {
        source_refs: [...refsAtuais, ref],
      })
    }
  } catch (err) {
    console.warn(`contacts: falha ao atrelar origem ${ref} ao contato ${contatoId}:`, err)
  }
}

/**
 * Ponto de entrada para os fluxos de importação: casa o telefone na base
 * canônica; se não casar e houver telefone/nome, CRIA o contato
 * (origin=import). Devolve o contato (casado ou criado) ou null.
 */
export async function garantirContatoImport(
  teamId: string,
  contatos: ContatoMirror[],
  dados: { name: string; phone?: string; email?: string; origem: OrigemImport; refId?: string },
): Promise<ContatoMirror | null> {
  const nomeNorm = normalizeCrmText(dados.name)
  if (!nomeNorm && !chaveTelefone(dados.phone)) return null
  const casado = encontrarContato(contatos, dados.phone)
  if (casado) {
    await atrelarContato(casado.id, dados.origem, dados.refId)
    return casado
  }
  if (!dados.phone) return null
  const criado = await criarContatoImport(teamId, dados)
  if (criado) contatos.push(criado)
  return criado
}

/**
 * Rodada 07/12 — /contatos passa a montar a lista a partir de contacts (não
 * mais de deals). Esta função expõe a mesma coleção que `carregarContatos`
 * já lê, agora como fonte PRIMÁRIA da lista: mantém a busca/filtro por
 * telefone e a exclusão de excluídos. Somente leitura — não grava nada.
 */
export async function listarContatosParaLista(teamId: string): Promise<ContatoMirror[]> {
  return carregarContatos(teamId)
}
