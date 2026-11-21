/**
 * Carrega as fontes das tags automáticas e as calcula por conversa.
 * Recalcula em TODO carregamento do inbox (decisão do usuário: tags vivas,
 * sem congelar, sem crons) — mudou o deal, o chip muda no próximo load.
 *
 * `tagsDe` é sincrônico (as fontes já estão em memória): lista e detalhe
 * chamam com a conversa e recebem automáticas + manuais do RD.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  carregarFontesTags,
  corDaTag,
  ehTagAutomatica,
  NOMES_AUTOMATICAS,
  tagsDaConversa,
  type FontesTags,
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

  /** Tags completas (automáticas + manuais do RD) de UMA conversa. */
  const tagsDe = useCallback(
    (c: Pick<WhatsAppConversa, 'deal' | 'phone_number' | 'ad_id' | 'ctwa_clid'>): TagCompleta[] =>
      tagsDaConversa(c, fontes),
    [fontes],
  )

  /**
   * Lista de tags DISPONÍVEIS para o filtro: as automáticas + as manuais do RD
   * que existem na coleção tags do time, com quantas conversas da lista têm
   * cada uma (para o contador do dropdown). Nenhum nome duplicado.
   */
  const tagsDisponiveis = useMemo(() => {
    const nomes = new Set<string>()
    for (const t of fontes.tags) {
      if (t.name) nomes.add(t.name)
    }
    for (const n of NOMES_AUTOMATICAS) nomes.add(n)
    const lista: { nome: string; cor: string; automatica: boolean; total: number }[] = []
    for (const nome of nomes) {
      const automatica = ehTagAutomatica(nome)
      let total = 0
      for (const c of conversas) {
        if (tagsDe(c).some((t) => t.nome === nome)) total++
      }
      lista.push({
        nome,
        cor: corDaTag(nome, fontes.tags, '#64748B'),
        automatica,
        total,
      })
    }
    return lista.sort((a, b) => {
      if (a.automatica !== b.automatica) return a.automatica ? -1 : 1
      return a.nome.localeCompare(b.nome)
    })
  }, [fontes, conversas, tagsDe])

  return {
    fontes,
    carregando,
    pronto: !carregando,
    recarregar: carregar,
    tagsDe,
    tagsDisponiveis,
  }
}
