// Casamento conversa ↔ contato do CRM pelo telefone, em tempo de leitura.
//
// O banco de contatos do CRM (deals) tem nomes completos de vários contatos,
// mas o inbox mostrava só o display_name do WhatsApp (perfil, às vezes só um
// apelido). Aqui cada conversa é casada com o deal do mesmo telefone —
// comparando os ÚLTIMOS 8 dígitos (tolera +55, máscara e números sem o nono
// dígito). O nome da base passa a ser o título da conversa; o display_name
// segue como fallback. NADA é gravado no banco: é enriquecimento só de exibição.
//
// O hook devolve `pronto` = false enquanto a base não carregou: a lista espera
// por ele, para que o primeiro render já mostre o nome da base (sem flash).
// Devolve também a própria lista de deals: é ela que dá o agrupamento REAL por
// família (mesmo deal/telefone) e o badge do final do número — sem segundo fetch.

import { useEffect, useState } from 'react'
import { dealService } from '@/services/crm'
import type { Deal } from '@/types/crm'
import type { WhatsAppConversa } from './conversasUtils'

/** Chave de casamento: últimos 8 dígitos do telefone (ignora +55 e pontuação). */
export function chaveContato(telefone: string): string {
  const d = (telefone || '').replace(/\D/g, '')
  return d.length >= 8 ? d.slice(-8) : d
}

/**
 * Carrega os deals do time uma única vez e devolve um Map de
 * chave de 8 dígitos → nome completo do contato, além de `pronto`.
 *
 * Consolidado por telefone igual à tela de Contatos: o bot cria um deal
 * próprio ("Lead WhatsApp …") para cada número que escreve, mesmo quando a
 * pessoa já existe na base importada — fica o cadastro com nome real.
 */
export function useNomesContatos(teamId?: string): {
  nomes: Map<string, string>
  /** Deals do time (a mesma leitura que dá os nomes): alimenta o agrupamento
   * real por família e o badge do final do número, sem segundo fetch. */
  deals: Deal[]
  pronto: boolean
} {
  const [nomes, setNomes] = useState<Map<string, string>>(new Map())
  const [deals, setDeals] = useState<Deal[]>([])
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    let ativo = true
    if (!teamId) {
      setNomes(new Map())
      setDeals([])
      setPronto(true)
      return
    }
    setPronto(false)
    dealService
      .getDealsByTeam(teamId)
      .then((lista: Deal[]) => {
        if (!ativo) return
        setDeals(lista)
        const mapa = new Map<string, string>()
        for (let i = 0; i < lista.length; i++) {
          const d = lista[i]
          const chave = chaveContato(d.contact_phone || '')
          if (!chave) continue
          const nome = (d.contact_name || '').trim()
          if (!nome) continue
          const atual = mapa.get(chave)
          const atualGenerico = !atual || /^Lead WhatsApp/i.test(atual)
          if (!atual || atualGenerico) mapa.set(chave, nome)
        }
        setNomes(mapa)
      })
      .catch(() => {
        // Sem nomes, a tela mostra o display_name de sempre — nunca erro.
        if (ativo) {
          setNomes(new Map())
          setDeals([])
        }
      })
      .finally(() => {
        if (ativo) setPronto(true)
      })
    return () => {
      ativo = false
    }
  }, [teamId])

  return { nomes, deals, pronto }
}

/**
 * Enriquece as conversas com o nome completo do contato casado pelo telefone.
 * Conversas com nome editado manualmente (name_edited) não são sobrescritas.
 * Devolve NOVOS objetos (mesma ordem) — o estado original não é mutado.
 */
export function enriquecerComContatos(
  conversas: WhatsAppConversa[],
  nomes: Map<string, string>,
): WhatsAppConversa[] {
  if (nomes.size === 0) return conversas
  return conversas.map((c) => {
    const editado = (c as WhatsAppConversa & { name_edited?: boolean }).name_edited === true
    const chave = chaveContato(c.phone_number || '')
    const nome = chave && !editado ? nomes.get(chave) : undefined
    if (!nome || nome === (c.contato_nome || '')) return c
    return { ...c, contato_nome: nome }
  })
}
