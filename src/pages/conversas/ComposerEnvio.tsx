import { useState } from 'react'
import { AlertTriangle, Loader2, Send } from 'lucide-react'
import { whatsappOfficialService as whatsappService } from '@/services/crm'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import type { WhatsAppConversa } from './conversasUtils'

const MSG_FORA_JANELA =
  'Não enviada: fora da janela de 24h — use um template ou aguarde resposta do contato'

interface ComposerEnvioProps {
  conversa: WhatsAppConversa
  teamId?: string
  senderName: string
  /** E-mail do operador: fallback do nome na assinatura (antes do @). */
  senderEmail?: string
  onEnviado: () => Promise<void> | void
}

/** Nome de exibição do operador: nome do usuário; se vazio, e-mail antes do @. */
function nomeDoOperador(nome: string, email?: string): string {
  const n = (nome || '').trim()
  if (n) return n
  return (email || '').trim().split('@')[0]
}

/** true se a resposta/erro indica que a Meta rejeitou por janela de 24h (131047). */
function ehErroJanela(texto: string, e?: unknown): boolean {
  if (texto.includes('131047') || texto.includes('WHAWSAPP_WINDOW_CLOSED')) return true
  if (e && typeof e === 'object' && 'code' in e) {
    const code = String((e as { code?: unknown }).code || '')
    if (code === 'WHATSAPP_WINDOW_CLOSED') return true
  }
  return false
}

/**
 * Composer do inbox: envia texto pelo endpoint oficial. Quando a Meta rejeita
 * (ex. 131047, fora da janela de 24h) mostra aviso claro em vez de parecer
 * que enviou.
 */
export function ComposerEnvio({
  conversa,
  teamId,
  senderName,
  senderEmail,
  onEnviado,
}: ComposerEnvioProps) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)

  const enviar = async () => {
    const mensagem = texto.trim()
    if (!mensagem || enviando) return
    setEnviando(true)
    setFalha(null)
    try {
      await whatsappService.sendMessage({
        phone: conversa.phone_number,
        message: mensagem,
        team_id: teamId || undefined,
        name: senderName || undefined,
        sender_name: nomeDoOperador(senderName, senderEmail) || undefined,
        // Manual humano pelo inbox: o backend prefixa a assinatura do
        // operador no texto entregue à Meta (a bolha interna fica limpa).
        assinatura: true,
      })
      setTexto('')
      await onEnviado()
    } catch (e) {
      const msg = getErrorMessage(e)
      setFalha(ehErroJanela(msg, e) ? MSG_FORA_JANELA : msg)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="shrink-0 border-t border-slate-200 bg-white p-3">
      {falha && (
        <div
          role="alert"
          className="mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{falha}</span>
        </div>
      )}
      <div className="flex items-end gap-2">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              enviar()
            }
          }}
          placeholder="Escreva a mensagem… (Enter envia, Shift+Enter quebra linha)"
          rows={2}
          className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
        />
        <button
          type="button"
          onClick={enviar}
          disabled={enviando || !texto.trim()}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-teal-600 px-3 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
        >
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Enviar
        </button>
      </div>
    </div>
  )
}
