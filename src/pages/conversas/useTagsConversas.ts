/**
 * Carrega as fontes das tags automáticas e as calcula por conversa.
 * Recalcula em TODO carregamento do inbox (decisão do usuário: tags vivas,
 * sem congelar, sem crons) — mudou o deal, o chip muda no próximo load.
 *
 * `tagsDe` é sincrônico (as fontes já estão em memória): lista e detalhe
 * chamam com a conversa e recebem automáticas + manuais do RD.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  carregarFontesTags,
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

export function useTagsConversas(teamId: string) {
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

  return { fontes, carregando, pronto: !carregando, recarregar: carregar, tagsDe }
}
