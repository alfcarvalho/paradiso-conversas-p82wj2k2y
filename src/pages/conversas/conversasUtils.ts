// Tipos e funções puras do inbox de WhatsApp (/conversas).

export interface ConversaMensagem {
  sender?: string
  text: string
  timestamp?: string
  sender_name?: string
  direction?: string
  delivered?: boolean
  /** Status de entrega da bolha enviada: sent | delivered | read (padrão WhatsApp). */
  status?: string
  /**
   * Motivo da falha gravado pelo webhook quando a Meta devolve `statuses: failed`
   * (ex. "erro 131047 — Reengagement Message"): bolha com tique de erro.
   */
  falha?: string
  /** Id da mensagem na Meta, usado para casar os avisos de status. */
  wamid?: string
  /** Emoji da reação ancorada nesta bolha (última vence; repetir remove). */
  reaction?: string
  /** Mídia na bolha: image | audio | document (o texto vira legenda/etiqueta). */
  kind?: string
  /** MIME da mídia (ex.: image/jpeg, audio/ogg). */
  mime?: string
  /** Nome do arquivo para documento/áudio. */
  filename?: string
  /** URL absoluta (ou caminho /api/files/…) do binário salvo em whatsapp_media_files. */
  media_url?: string
  /** Id do registro de mídia na coleção whatsapp_media_files. */
  media_id?: string
}

export interface WhatsAppConversa {
  id: string
  phone_number: string
  phone_number_id?: string
  display_name?: string
  family_name?: string
  profile_name?: string
  status: string
  last_message?: string
  last_message_at?: string
  last_inbound_at?: string
  message_count?: number
  messages_history?: unknown
  /** Deal (negócio/família) vinculado a esta conversa. */
  deal?: string
  /** Anúncio Click-to-WhatsApp que iniciou a conversa (usado pela tag "Anúncio (Meta)"). */
  ad_id?: string
  ctwa_clid?: string
  /** Atendente responsável (id do usuário). */
  assigned_to?: string
  /**
   * Nome COMPLETO do contato do CRM, casado pelo telefone em tempo de leitura
   * (nomeDaConversa). Não vem do banco de conversas — é enriquecido na tela.
   */
  contato_nome?: string
}

export type AbaConversas = 'abertas' | 'arquivadas'

/** Últimos 5 dígitos do telefone no formato "…88607" — badge de conversas
 * gêmeas (mesma família com mais de um número). Máscara/+55 não mudam o valor. */
export function finalDoNumero(telefone: string): string {
  const d = (telefone || '').replace(/\D/g, '')
  return d.length >= 5 ? '…' + d.slice(-5) : d ? '…' + d : ''
}

/**
 * Nome genérico que não vale como identificação: só sobrenome/título de lead
 * ("Família Carvalho", "Lead WhatsApp…", "Contato +55…"). Usado para que o
 * profile_name REAL do WhatsApp ganhe de um display_name genérico.
 */
export function ehNomeGenerico(nome: string): boolean {
  const n = (nome || '').trim()
  if (!n) return true
  if (/^Contato \+/i.test(n)) return true
  if (/^Lead WhatsApp/i.test(n)) return true
  if (/^Família \S+$/.test(n)) return true // "Família Silva" = sobrenome só
  return false
}

/**
 * Nome mostrado no título. Ordem:
 *   1. contato_nome — nome canônico da base `contacts` (casado por telefone);
 *   2. profile_name — nome real do perfil do WhatsApp, quando o display_name é
 *      só sobrenome/título genérico ("Família X"): o perfil é mais específico;
 *   3. display_name / family_name — o que a conversa traz;
 *   4. profile_name (genérico ou não) e, por fim, o próprio número.
 * Só usados quando o contato não existe ou não tem nome — nunca escondem a
 * base canônica.
 */
export function nomeDaConversa(c: WhatsAppConversa): string {
  const contato = (c.contato_nome || '').trim()
  if (contato) return contato
  const display = (c.display_name || '').trim()
  const family = (c.family_name || '').trim()
  const perfil = (c.profile_name || '').trim()
  const displayReal = [display, family].find((n) => n && !ehNomeGenerico(n)) || ''
  if (displayReal) return displayReal
  if (perfil) return perfil
  return display || family || c.phone_number
}

export function ehArquivada(c: WhatsAppConversa): boolean {
  return c.status === 'closed'
}

export function rotuloStatus(status: string): string {
  if (status === 'waiting_family') return 'Aguardando família'
  if (status === 'closed') return 'Arquivada'
  return 'Aberta'
}

/** Indicador de não lida: a última atividade da conversa foi uma mensagem da família. */
export function temNaoLida(c: WhatsAppConversa): boolean {
  if (!c.last_inbound_at || !c.last_message_at) return false
  return toDate(c.last_inbound_at) >= toDate(c.last_message_at) - 1000
}

/** Mensagem recebida (da família) fica à esquerda; enviada fica à direita. */
export function ehRecebida(m: ConversaMensagem): boolean {
  if (m.direction === 'in') return true
  if (m.direction === 'out') return false
  return m.sender === 'family'
}

/**
 * Nota de sistema (só-interna): transferência, encerramento etc. Nunca é
 * bolha — renderiza como linha centrada discreta no feed.
 */
export function ehNotaSistema(m: ConversaMensagem): boolean {
  return m.sender === 'system'
}

/**
 * Devolve uma NOVA lista de mensagens com a nota de sistema acrescentada no
 * fim (o estado original não é mutado). Gravação pelo frontend, via
 * whatsappService.updateConversation({ messages_history }).
 */
export function adicionarNotaSistema(raw: unknown, texto: string): ConversaMensagem[] {
  return [
    ...lerHistorico(raw),
    { sender: 'system', text: texto, timestamp: new Date().toISOString() },
  ]
}

/** Mais recente primeiro (last_message_at). Conversas sem data vão para o fim. */
export function ordenarPorAtividade(lista: WhatsAppConversa[]): WhatsAppConversa[] {
  return [...lista].sort((a, b) => {
    const ta = a.last_message_at ? toDate(a.last_message_at) : 0
    const tb = b.last_message_at ? toDate(b.last_message_at) : 0
    return tb - ta
  })
}

/** Últimos 9 dígitos do telefone: chave de comparação usada pelo backend. */
export function chaveTelefone(telefone: string): string {
  const d = telefone.replace(/\D/g, '')
  return d.length > 9 ? d.slice(-9) : d
}

function toDate(iso: string): number {
  return new Date(iso.replace(' ', 'T')).getTime()
}

/** Lista: hora se for hoje, "Ontem" se foi ontem, senão dd/mm. */
export function formatarHoraLista(iso?: string): string {
  if (!iso) return ''
  const d = new Date(toDate(iso))
  if (isNaN(d.getTime())) return ''
  const hoje = new Date()
  const ontem = new Date()
  ontem.setDate(hoje.getDate() - 1)
  if (d.toDateString() === hoje.toDateString())
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (d.toDateString() === ontem.toDateString()) return 'Ontem'
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

export function formatarHoraBolha(iso?: string): string {
  if (!iso) return ''
  const d = new Date(toDate(iso))
  if (isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function mensagemDeErro(
  err: unknown,
  padrao = 'Não foi possível enviar a mensagem.',
): string {
  const data = (err as { data?: { error?: string } } | null)?.data
  if (data && typeof data.error === 'string' && data.error) return data.error
  return padrao
}

function ehMensagem(v: unknown): v is ConversaMensagem {
  return !!v && typeof v === 'object' && typeof (v as { text?: unknown }).text === 'string'
}

/**
 * Lê messages_history em qualquer forma que chegue:
 * - array de objetos (formato correto, o SDK já entrega assim);
 * - string JSON;
 * - array de BYTES (números) do UTF-8 — decodificado com TextDecoder antes do parse.
 * Nunca usar JSON.parse(JSON.stringify(raw)): com bytes isso vira array de números.
 */
export function lerHistorico(raw: unknown): ConversaMensagem[] {
  let valor: unknown = raw
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    if (typeof valor === 'string') {
      try {
        valor = JSON.parse(valor)
      } catch {
        return []
      }
      continue
    }
    if (Array.isArray(valor)) {
      const soBytes = valor.length > 0 && valor.every((n) => typeof n === 'number')
      if (soBytes) {
        try {
          const texto = new TextDecoder('utf-8').decode(Uint8Array.from(valor as number[]))
          valor = JSON.parse(texto)
        } catch {
          return []
        }
        continue
      }
      return valor.filter(ehMensagem).filter((m) => m.text.trim() !== '' || !!m.kind)
    }
    return []
  }
  return []
}
