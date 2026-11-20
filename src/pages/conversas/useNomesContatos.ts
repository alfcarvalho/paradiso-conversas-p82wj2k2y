// Casamento conversa ↔ contato do CRM pelo telefone, em tempo de leitura.
//
// O banco de contatos do CRM (deals) tem nomes completos de vários contatos,
// mas o inbox mostrava só o display_name do WhatsApp (perfil, às vezes só um
// apelido). Aqui cada conversa é casada com o deal do mesmo telefone —
// comparando os ÚLTIMOS 8 dígitos (mesmo padrão do backend e da 0066: o mesmo
// celular aparece nas bases com e sem o nono dígito e com/sem +55) — e o nome
// completo do contato passa a ser o título da conversa. O display_name segue
// como fallback. NADA é gravado no banco: é enriquecimento só de exibição.
//
// Usado pela lista (ListaConversas), pelo cabeçalho da janela (JanelaConversa)
// e pelo painel do contato (PainelContato) via hook useNomesContatos.

import { useEffect, useState } from 'react'
import { dealService } from '@/services/crm'
import type { Deal } from '@/types/crm'
import { chaveTelefone, WhatsAppConversa } from './conversasUtils'

/**
 * Carrega os deals do time uma única vez e devolve um Map de
 * chave de telefone (últimos 8 dígitos) → nome completo do contato.
 *
 * Consolidado por telefone igual à tela de Contatos: o bot cria um deal
 * próprio ("Lead WhatsApp …") para cada número que escreve, mesmo quando a
 * pessoa já existe na base importada — fica o cadastro com nome real.
 */
export function useNomesContatos(teamId?: string): Map<string, string> {
  const [nomes, setNomes] = useState<Map<string, string>>(new Map())

  useEffect(() => {
    let ativo = true
    if (!teamId) {
      setNomes(new Map())
      return
    }
    dealService
      .getDealsByTeam(teamId)
      .then((deals: Deal[]) => {
        if (!ativo) return
        const mapa = new Map<string, string>()
        for (let i = 0; i < deals.length; i++) {
          const d = deals[i]
          const chave = chaveTelefone(d.contact_phone || '')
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
        if (ativo) setNomes(new Map())
      })
    return () => {
      ativo = false
    }
  }, [teamId])

  return nomes
}

/**
 * Enriquece as conversas com o nome completo do contato casado pelo telefone.
 * Devolve NOVOS objetos (mesma ordem) — o estado original não é mutado.
 */
export function enriquecerComContatos(
  conversas: WhatsAppConversa[],
  nomes: Map<string, string>,
): WhatsAppConversa[] {
  if (nomes.size === 0) return conversas
  const saida: WhatsAppConversa[] = []
  for (let i = 0; i < conversas.length; i++) {
    const c = conversas[i]
    const chave = chaveTelefone(c.phone_number || '')
    const nome = chave ? nomes.get(chave) : undefined
    if (!nome || nome === (c.contato_nome || '')) {
      saida.push(c)
    } else {
      saida.push({ ...c, contato_nome: nome })
    }
  }
  return saida
}
