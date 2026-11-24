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
 * `recalcularTags` executa o WRITE-BACK idempotente na PESSOA (usado pelo
 * botão "Atualizar conversas" e pela tela de regras): grava as automáticas em
 * contacts.tags do contato canônico (casamento por telefone) e students.tags
 * dos alunos vinculados — NUNCA em deals.tags (bases canônicas apenas).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  carregarFontesTags,
  corDaTag,
  criarIndiceTags,
  ehTagAutomatica,
  NOMES_AUTOMATICAS,
  semTagsOcultas,
  tagsDaConversa,
  type FontesTags,
  type IndiceTags,
  type TagCompleta,
} from '@/services/tagsAutomaticas'
import { recalcularTagsPessoaTodos } from '@/services/tagsPessoaWrite'
import type { WhatsAppConversa } from '@/pages/conversas/conversasUtils'
import type { Deal } from '@/types/crm'

const FONTES_VAZIAS: FontesTags = {
  tags: [],
  deals: [],
  students: [],
  enrollments: [],
  referrals: [],
  fundadoras: [],
}

const INDICE_VAZIO: IndiceTags = criarIndiceTags(FONTES_VAZIAS)

export function useTagsConversas(
  teamId: string,
  conversas: WhatsAppConversa[] = [],
  /**
   * Deals JÁ carregados pelo pai (useNomesContatos em /conversas) — repassados
   * a carregarFontesTags para NÃO reler a coleção deals completa uma segunda
   * vez. `null` = a carga do pai ainda está em curso: o hook ESPERA (a recarga
   * roda sozinha quando o array chegar, pela mudança de referência), em vez de
   * disparar uma leitura duplicada de deals.
   */
  dealsPreCarregados?: Deal[] | null,
) {
  const [fontes, setFontes] = useState<FontesTags>(FONTES_VAZIAS)
  const [carregando, setCarregando] = useState(true)

  const carregar = useCallback(async () => {
    if (!teamId) {
      setCarregando(false)
      return
    }
    if (dealsPreCarregados === null) return
    setCarregando(true)
    try {
      setFontes(await carregarFontesTags(teamId, dealsPreCarregados ?? undefined))
    } catch {
      setFontes(FONTES_VAZIAS)
    } finally {
      setCarregando(false)
    }
  }, [teamId, dealsPreCarregados])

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
   * WRITE-BACK na PESSOA: grava as automáticas calculadas em contacts.tags do
   * contato canônico (casamento por telefone, tolerante a DDD) e students.tags
   * dos alunos vinculados via parent_contact. Devolve quantos registros foram
   * atualizados; idempotente (2ª execução = 0 gravações). Nenhuma gravação em
   * deals.tags.
   */
  const recalcularTags = useCallback(async (): Promise<number> => {
    if (!teamId) return 0
    const f = fontes
    const i = indice
    if (f.tags.length === 0) {
      // Primeira carga pode ainda estar em curso: carrega antes de gravar
      // (reusando os deals pré-carregados — mesma deduplicação da carga).
      const frescas = await carregarFontesTags(teamId, dealsPreCarregados ?? undefined)
      const indiceFresco = criarIndiceTags(frescas)
      return recalcularTagsPessoaTodos(teamId, indiceFresco, conversas)
    }
    return recalcularTagsPessoaTodos(teamId, i, conversas)
  }, [teamId, fontes, indice, conversas, dealsPreCarregados])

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
