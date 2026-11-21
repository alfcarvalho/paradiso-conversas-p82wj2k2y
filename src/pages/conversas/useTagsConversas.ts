/**
 * Carrega as fontes das tags automáticas e as calcula por conversa.
 * Recalcula em TODO carregamento do inbox (decisão do usuário: tags vivas,
 * sem congelar, sem crons) — mudou o deal, o chip muda no próximo load.
 *
 * As fontes passam por criarIndiceTags (índice em memória, UMA vez por carga):
 * cada consulta por conversa vira lookup de Map em vez de re-escanear os
 * milhares de deals do time — era isso que travava os botões da tela.
 *
 * `tagsDe` é sincrônico (fontes + índice já em memória): lista, janela e
 * painel do contato chamam com a conversa e recebem automáticas + manuais RD.
 *
 * `recalcularTags` executa o WRITE-BACK idempotente em deals.tags (usado pelo
 * botão "Atualizar conversas" e pela tela de regras): grava as automáticas e
 * remove as que deixaram de valer, para Pipeline/Negócios e contagens.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  carregarFontesTags,
  corDaTag,
  criarIndiceTags,
  ehTagAutomatica,
  NOMES_AUTOMATICAS,
  recalcularTagsTodos,
  semTagsOcultas,
  tagsDaConversa,
  type FontesTags,
  type IndiceTags,
  type TagCompleta,
} from '@/services/tagsAutomaticas'
import type { WhatsAppConversa } from '@/pages/conversas/conversasUtils'

const FONTES_VAZIAS: FontesTags = {
  tags: [],
  deals: [],
  students: [],
  enrollments: [],
  referrals: [],
  fundadoras: [],
}

const INDICE_VAZIO: IndiceTags = criarIndiceTags(FONTES_VAZIAS)

export function useTagsConversas(teamId: string, conversas: WhatsAppConversa[] = []) {
  const [fontes, setFontes] = useState<FontesTags>(FONTES_VAZIAS)
  const [carregando, setCarregando] = useState(true)

  const carregar = useCallback(async () => {
    if (!teamId) {
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      setFontes(await carregarFontesTags(teamId))
    } catch {
      setFontes(FONTES_VAZIAS)
    } finally {
      setCarregando(false)
    }
  }, [teamId])

  useEffect(() => {
    carregar()
  }, [carregar])

  /** Índice de casamento reconstruído só quando as fontes mudam (não por render). */
  const indice = useMemo<IndiceTags>(() => criarIndiceTags(fontes), [fontes])

  /** Tags completas (automáticas + manuais do RD) de UMA conversa. */
  const tagsDe = useCallback(
    (c: Pick<WhatsAppConversa, 'deal' | 'phone_number' | 'ad_id' | 'ctwa_clid'>): TagCompleta[] =>
      tagsDaConversa(c, indice),
    [indice],
  )

  /** Tags calculadas por id de conversa — base do filtro e dos contadores. */
  const tagsPorConversa = useMemo(() => {
    const mapa = new Map<string, TagCompleta[]>()
    for (const c of conversas) mapa.set(c.id, tagsDe(c))
    return mapa
  }, [conversas, tagsDe])

  /**
   * WRITE-BACK: grava as automáticas calculadas em deals.tags de todos os
   * deals (conversas + casamento por telefone/nome) e devolve quantos deals
   * foram atualizados. Recarrega as fontes ao final (as manuais podem mudar).
   */
  const recalcularTags = useCallback(async (): Promise<number> => {
    if (!teamId) return 0
    const f = fontes
    const i = indice
    if (f.deals.length === 0) {
      // Primeira carga pode ainda estar em curso: carrega antes de gravar.
      const frescas = await carregarFontesTags(teamId)
      const indiceFresco = criarIndiceTags(frescas)
      return recalcularTagsTodos(frescas, indiceFresco, conversas)
    }
    const atualizados = await recalcularTagsTodos(f, i, conversas)
    if (atualizados > 0) await carregar()
    return atualizados
  }, [teamId, fontes, indice, conversas, carregar])

  /**
   * Lista de tags DISPONÍVEIS para o filtro: as automáticas + as manuais do RD
   * que existem na coleção tags do time, com quantas conversas da lista têm
   * cada uma (para o contador do dropdown). Nenhum nome duplicado.
   */
  const tagsDisponiveis = useMemo(() => {
    const nomes = new Set<string>()
    // Tags ocultas (mescladas pela 0076) nunca entram no filtro.
    for (const nome of semTagsOcultas(fontes.tags.map((t) => t.name))) nomes.add(nome)
    for (const n of NOMES_AUTOMATICAS) nomes.add(n)
    const lista: { nome: string; cor: string; automatica: boolean; total: number }[] = []
    for (const nome of nomes) {
      let total = 0
      for (const tags of tagsPorConversa.values()) {
        if (tags.some((t) => t.nome === nome)) total++
      }
      lista.push({
        nome,
        cor: corDaTag(nome, fontes.tags, '#64748B'),
        automatica: ehTagAutomatica(nome),
        total,
      })
    }
    return lista.sort((a, b) => {
      if (a.automatica !== b.automatica) return a.automatica ? -1 : 1
      return a.nome.localeCompare(b.nome)
    })
  }, [fontes, tagsPorConversa])

  return {
    fontes,
    indice,
    carregando,
    pronto: !carregando,
    recarregar: carregar,
    recalcularTags,
    tagsDe,
    tagsPorConversa,
    tagsDisponiveis,
  }
}
