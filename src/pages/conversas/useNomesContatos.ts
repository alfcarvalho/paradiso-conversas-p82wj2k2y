// Casamento conversa ↔ contato pelo telefone, em tempo de leitura.
//
// A base canônica é a coleção `contacts` (1 registro por pessoa: nome canônico
// único, 1+ telefones). Aqui cada conversa é casada com o contato do mesmo
// telefone — comparando os ÚLTIMOS 8 dígitos (tolera +55, máscara e números sem
// o nono dígito). O nome canônico da base passa a ser o título da conversa; o
// display_name do WhatsApp segue como fallback. NADA é gravado no banco aqui:
// enriquecimento só de exibição.
//
// O hook devolve `pronto` = false enquanto a base não carregou: a lista espera
// por ele, para que o primeiro render já mostre o nome da base (sem flash do
// sobrenome/perfil do WhatsApp). Devolve também a lista de deals do time: é ela
// que dá o agrupamento REAL por família (mesmo deal/telefone) e o badge do
// final do número — sem segundo fetch.

import { useCallback, useEffect, useState } from 'react'
// client.ts exporta o PocketBase como DEFAULT (padrão dos serviços do projeto).
import pb from '@/lib/pocketbase/client'
import { dealService } from '@/services/crm'
import type { Deal } from '@/types/crm'
import type { WhatsAppConversa } from './conversasUtils'
import { chaveTelefone, ultimos8 } from '@/lib/telefone'

/**
 * Chave de casamento: DDD + 8 dígitos (regra única em src/lib/telefone.ts —
 * 9 opcional no celular, prefixo do país e zeros ignorados).
 */
export function chaveContato(telefone: string): string {
  return chaveTelefone(telefone)
}

/** Casa uma chave canônica com a do contato (contato antigo sem DDD = 8 dígitos). */
function casaChave(chaveConversa: string, chaveContatoBase: string): boolean {
  if (!chaveConversa || !chaveContatoBase) return false
  if (chaveConversa === chaveContatoBase) return true
  return chaveContatoBase.length === 8 && ultimos8(chaveConversa) === chaveContatoBase
}

/**
 * json do PocketBase chega de duas formas:
 * - no BACKEND (JSVM): bytes UTF-8 (array de NÚMEROS) → decodificar e parsear;
 * - no FRONTEND (SDK do navegador): já parseado (array de strings/objetos) →
 *   devolver direto. Tratar array de strings como bytes faz o TextDecoder
 *   lançar (ou corromper), o catch devolve null e o Map de nomes fica vazio —
 *   todo o inbox caía no fallback de nomes por causa disso.
 */
function lerJson<T>(valor: unknown): T | null {
  if (valor === null || valor === undefined) return null
  if (typeof valor === 'string') {
    try {
      return JSON.parse(valor) as T
    } catch {
      return null
    }
  }
  if (valor instanceof Uint8Array) {
    try {
      return JSON.parse(new TextDecoder('utf-8').decode(valor)) as T
    } catch {
      return null
    }
  }
  if (Array.isArray(valor)) {
    // array de números (não vazio) = bytes UTF-8 do backend; senão, já é o JSON
    const soBytes = valor.length > 0 && valor.every((n) => typeof n === 'number')
    if (!soBytes) return valor as T
    try {
      return JSON.parse(new TextDecoder('utf-8').decode(Uint8Array.from(valor as number[]))) as T
    } catch {
      return null
    }
  }
  return valor as T
}

interface ContatoRegistro {
  id: string
  team: string
  canonical_name: string
  phones: unknown
  tags?: unknown
}

/**
 * Id do registro canônico do contato — chave de telefone → contacts.id.
 * Alimenta a seção "Tags dos alunos" de /conversas (students.parents casam o
 * ID do contato, não o telefone): resolvido na MESMA carga de contatos, sem
 * request novo.
 */
export type MapaContatosPorChave = Map<string, string>

/** Nome canônico válido (não genérico de lead/conversa automática). */
function nomeUtil(nome: string): string {
  const n = (nome || '').trim()
  if (!n) return ''
  if (/^Contato \+/i.test(n)) return '' // criado pelo webhook sem perfil
  if (/^Lead WhatsApp/i.test(n)) return '' // título genérico de deal
  if (/^Família \S+$/.test(n)) return '' // "Família Silva" = sobrenome só
  return n
}

/**
 * Carrega os contatos canônicos do time UMA vez e devolve um Map de chave de 8
 * dígitos → nome canônico, além de `pronto` (false enquanto carrega — o inbox
 * espera por ele para não dar flash do nome de perfil do WhatsApp).
 *
 * Consolidado por telefone: a mesma pessoa com dois números resolve para o
 * MESMO contato (qualquer um dos telefones casa), e o nome da base prevalece
 * sobre o profile name do WhatsApp.
 */
export function useNomesContatos(teamId?: string): {
  nomes: Map<string, string>
  /** Deals do time (carregados em paralelo): alimenta o agrupamento real por
   * família e o badge do final do número, sem segundo fetch sequencial. */
  deals: Deal[]
  /** FONTE CANÔNICA DE TAGS: chave de telefone → contacts.tags (ids) do
   * contato canônico. Mesma carga de contatos — nenhum request novo. É o
   * mapa que /conversas usa para exibir as tags da PESSOA (mesmo conjunto
   * que /contatos mostra na ficha). */
  tagsPorChave: Map<string, string[]>
  /** Chave de telefone → contacts.id (registro canônico): a seção "Tags dos
   * alunos" de /conversas casa students.parents com ESTE id — mesma carga,
   * nenhum request novo. */
  contatoIdPorChave: MapaContatosPorChave
  pronto: boolean
  /** Refaz a leitura de contatos+deals (após edição de tags no inbox). */
  recarregar: () => void
} {
  const [nomes, setNomes] = useState<Map<string, string>>(new Map())
  const [deals, setDeals] = useState<Deal[]>([])
  const [tagsPorChave, setTagsPorChave] = useState<Map<string, string[]>>(new Map())
  const [contatoIdPorChave, setContatoIdPorChave] = useState<MapaContatosPorChave>(new Map())
  const [pronto, setPronto] = useState(false)
  /** Mudar esta chave refaz a carga (recarregar expõe o gatilho). */
  const [recarga, setRecarga] = useState(0)

  useEffect(() => {
    let ativo = true
    if (!teamId) {
      setNomes(new Map())
      setDeals([])
      setTagsPorChave(new Map())
      setContatoIdPorChave(new Map())
      setPronto(true)
      return
    }
    setPronto(false)

    // As duas leituras em PARALELO: o gate de render espera só a mais lenta
    // (antes: deals primeiro, contatos depois → o nome da base chegava tarde
    // e o inbox piscava o sobrenome do perfil do WhatsApp a cada F5).
    const promessaDeals = dealService.getDealsByTeam(teamId).catch(() => [] as Deal[])

    // SEM LIMITE DE 500: a base passou de 500 contatos e a última página
    // simplesmente não aparecia — contatos reais caíam no fallback (sobrenome,
    // emoji, branco). Pagina até esgotar (batches de 500, getFullList). O sort
    // por `created` foi REMOVIDO: registros antigos ficaram sem data na 0084 e
    // a ordenação não é necessária para o casamento (Map por chave de telefone).
    const promessaContatos = pb
      .collection('contacts')
      .getFullList<ContatoRegistro>({
        filter: `team = "${teamId}"`,
        batch: 500,
        // sem sort: o casamento é por chave, não por ordem
      })
      .then((itens) => {
        const mapa = new Map<string, string>()
        const mapaTags = new Map<string, string[]>()
        const mapaIds = new Map<string, string>()
        let telefonesLidos = 0
        for (const c of itens) {
          const nome = nomeUtil(c.canonical_name || '')
          const phones = lerJson<string[]>(c.phones) || []
          const tags = Array.isArray(c.tags) ? (c.tags as unknown[]).map(String) : []
          for (const tel of phones) {
            telefonesLidos++
            const chave = chaveContato(tel)
            if (!chave) continue
            if (nome && !mapa.has(chave)) mapa.set(chave, nome)
            // Mesma regra do nomes: 1ª vitória — contato canônico do telefone.
            if (!mapaTags.has(chave)) mapaTags.set(chave, tags)
            if (!mapaIds.has(chave)) mapaIds.set(chave, c.id)
          }
        }
        // Guarda de sanidade: Map vazio COM registros na base nunca é normal —
        // sinaliza (não falha em silêncio de novo).
        if (mapa.size === 0 && itens.length > 0) {
          console.warn(
            `[useNomesContatos] ${itens.length} contatos carregados mas 0 telefones casaram ` +
              `(telefonesLidos=${telefonesLidos}). Verificar formato de contacts.phones:`,
            itens.slice(0, 3).map((c) => ({ id: c.id, phones: c.phones })),
          )
        }
        return { nomes: mapa, tags: mapaTags, ids: mapaIds }
      })
      .catch((erro) => {
        console.warn('[useNomesContatos] falha ao carregar contacts:', erro)
        return {
          nomes: new Map<string, string>(),
          tags: new Map<string, string[]>(),
          ids: new Map<string, string>(),
        }
      })

    Promise.all([promessaDeals, promessaContatos]).then(([listaDeals, mapas]) => {
      if (!ativo) return
      setDeals(listaDeals)
      setNomes(mapas.nomes)
      setTagsPorChave(mapas.tags)
      setContatoIdPorChave(mapas.ids)
      setPronto(true)
    })

    return () => {
      ativo = false
    }
  }, [teamId, recarga])

  /** Refaz a carga de contatos+deals (gravações de tags do inbox chamam isto). */
  const recarregar = useCallback(() => setRecarga((v) => v + 1), [])

  return { nomes, deals, tagsPorChave, contatoIdPorChave, pronto, recarregar }
}

/**
 * Enriquece as conversas com o nome canônico do contato casado pelo telefone.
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
    // contatos antigos sem DDD ficam com 8 dígitos: tenta a chave curta também
    const nome = chave && !editado ? (nomes.get(chave) ?? nomes.get(ultimos8(chave))) : undefined
    if (!nome || nome === (c.contato_nome || '')) return c
    return { ...c, contato_nome: nome }
  })
}
