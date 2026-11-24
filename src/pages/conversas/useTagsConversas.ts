/**
 * useTagsConversas — FONTE CANÔNICA das tags em /conversas (Run 9).
 *
 * Regra do usuário (definitiva): tags são de PESSOAS (contacts/students);
 * conversas apenas EXIBEM as tags do contato da conversa — nunca fonte
 * própria. O espelho legado em memória (deals/students, tagsEscopo.ts) saiu
 * daqui: lista, cabeçalho e painel de /conversas leem contacts.tags, o MESMO
 * campo que /contatos mostra na ficha — as duas telas nunca mais divergem.
 *
 * - tagsDaConversa(c) → TagCatalogo[] do contato casado pelo telefone
 *   (mesmo mapa `tagsPorChave` do useNomesContatos — zero requests novos).
 * - aplicar/remover/criar gravam em contacts.tags (padrão tagsPessoaWrite:
 *   carregar registro → novo array → update) e recarregam o mapa do pai.
 * - Motor de tags automáticas CONTINUA DESLIGADO (nenhum cálculo aqui).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { carregarTagsDoTime } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import type { WhatsAppConversa } from './conversasUtils'
import { chaveTelefone, ultimos8 } from '@/lib/telefone'

interface Props {
  teamId?: string
  /** Mapa chave de telefone → contacts.tags (do useNomesContatos). */
  tagsPorChave: Map<string, string[]>
  /** Refaz a carga de contatos do pai (o mapa de tags vem dele). */
  recarregarContatos: () => void
  /** Admin edita (regra do projeto); não-admin só vê chips. */
  podeEditar?: boolean
}

export function useTagsConversas({
  teamId,
  tagsPorChave,
  recarregarContatos,
  podeEditar = false,
}: Props) {
  // Catálogo do time (id/name/cor/scope) — resolve os ids de contacts.tags.
  const [catalogo, setCatalogo] = useState<TagCatalogo[]>([])
  // Índice nome→tag para o popover aplicar por nome (mesma API de antes).
  const indice = useMemo(
    () => new Map(catalogo.map((t) => [t.name.trim().toLowerCase(), t])),
    [catalogo],
  )

  useEffect(() => {
    let ativo = true
    if (!teamId) {
      setCatalogo([])
      return
    }
    carregarTagsDoTime(teamId)
      .then((tags) => {
        if (ativo) setCatalogo(tags)
      })
      .catch(() => {
        if (ativo) setCatalogo([])
      })
    return () => {
      ativo = false
    }
  }, [teamId])

  /** Ids de tag + id do contato canônico do telefone da conversa. */
  const idsDoContato = useCallback(
    (telefone: string): { contatoId: string | null; ids: string[] } => {
      const chave = chaveTelefone(telefone || '')
      if (!chave) return { contatoId: null, ids: [] }
      const ids = tagsPorChave.get(chave) ?? tagsPorChave.get(ultimos8(chave)) ?? []
      return { contatoId: null, ids }
    },
    [tagsPorChave],
  )

  /** Tags do contato da conversa, resolvidas no catálogo — EXATAMENTE o
   * conjunto gravado em contacts.tags (fonte idêntica à de /contatos). */
  const tagsDaConversa = useCallback(
    (c: Pick<WhatsAppConversa, 'phone_number'>): TagCatalogo[] =>
      idsDoContato(c.phone_number || '')
        .ids.map((id) => catalogo.find((t) => t.id === id))
        .filter((t): t is TagCatalogo => Boolean(t?.name)),
    [idsDoContato, catalogo],
  )

  /** Busca o registro canônico do telefone no servidor (padrão da escrita:
   * carregar o registro fresco antes de gravar — tagsPessoaWrite). */
  const contatoDoTelefone = useCallback(
    async (telefone: string): Promise<{ id: string; tags: string[] } | null> => {
      const chave = chaveTelefone(telefone || '')
      if (!chave || !teamId) return null
      const registros = await pb.collection('contacts').getFullList<{
        id: string
        phones: unknown
        tags?: unknown
      }>({
        filter: `team = "${teamId}"`,
        batch: 500,
      })
      const achou = registros.find((c) => {
        const phones = Array.isArray(c.phones) ? (c.phones as unknown[]).map(String) : []
        return phones.some((tel) => chaveTelefone(tel) === chave)
      })
      return achou
        ? {
            id: achou.id,
            tags: Array.isArray(achou.tags) ? (achou.tags as unknown[]).map(String) : [],
          }
        : null
    },
    [teamId],
  )

  /** Aplica uma tag do catálogo em contacts.tags (gravação canônica). */
  const aplicar = useCallback(
    async (c: Pick<WhatsAppConversa, 'phone_number'>, nomeTag: string) => {
      if (!teamId || !podeEditar) return
      const alvo = await contatoDoTelefone(c.phone_number || '')
      if (!alvo) throw new Error('Contato canônico não encontrado para este telefone')
      const tag = indice.get(nomeTag.trim().toLowerCase())
      if (!tag) throw new Error('Tag não encontrada no catálogo')
      if (alvo.tags.includes(tag.id)) return
      await pb.collection('contacts').update(alvo.id, { tags: [...alvo.tags, tag.id] })
      recarregarContatos()
    },
    [teamId, podeEditar, contatoDoTelefone, indice, recarregarContatos],
  )

  /** Remove uma tag de contacts.tags (gravação canônica). */
  const remover = useCallback(
    async (c: Pick<WhatsAppConversa, 'phone_number'>, nomeTag: string) => {
      if (!teamId || !podeEditar) return
      const alvo = await contatoDoTelefone(c.phone_number || '')
      if (!alvo) throw new Error('Contato canônico não encontrado para este telefone')
      const tag = indice.get(nomeTag.trim().toLowerCase())
      if (!tag || !alvo.tags.includes(tag.id)) return
      await pb
        .collection('contacts')
        .update(alvo.id, { tags: alvo.tags.filter((id) => id !== tag.id) })
      recarregarContatos()
    },
    [teamId, podeEditar, contatoDoTelefone, indice, recarregarContatos],
  )

  /** Cria tag nova no catálogo do time (escopo contact) e aplica no contato. */
  const criar = useCallback(
    async (c: Pick<WhatsAppConversa, 'phone_number'>, nome: string, cor: string) => {
      if (!teamId || !podeEditar) return
      const nomeLimpo = nome.trim()
      if (!nomeLimpo) return
      await pb.collection('tags').create({
        team: teamId,
        name: nomeLimpo,
        color: cor,
        scope: 'contact',
      })
      await aplicar(c, nomeLimpo)
    },
    [teamId, podeEditar, aplicar],
  )

  /** Recarrega catálogo + mapa de contatos (após qualquer gravação). */
  const recarregar = useCallback(() => {
    recarregarContatos()
  }, [recarregarContatos])

  return {
    catalogo,
    tagsDaConversa,
    aplicar,
    remover,
    criar,
    podeEditar,
    recarregar,
  }
}
