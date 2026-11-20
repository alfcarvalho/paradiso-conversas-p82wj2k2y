import React, { useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { whatsappOfficialService } from '@/services/crm'
import { WhatsAppConversa, mensagemDeErro } from './conversasUtils'

interface ComposerEnvioProps {
  conversa: WhatsAppConversa
  teamId?: string
  senderName: string
  onEnviado: () => Promise<void> | void
}

/**
 * Envio de texto pela conversa aberta. Usa o endpoint já existente
 * (/backend/v1/whatsapp/send-message). Pede confirmação antes de disparar.
 */
export function ComposerEnvio({ conversa, teamId, senderName, onEnviado }: ComposerEnvioProps) {
  const { toast } = useToast()
  const [texto, setTexto] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)

  const textoLimpo = texto.trim()

  async function enviar() {
    if (!textoLimpo) return
    setEnviando(true)
    try {
      await whatsappOfficialService.sendMessage({
        phone: conversa.phone_number,
        message: textoLimpo,
        team_id: teamId,
        sender: 'human',
        sender_name: senderName || undefined,
      })
      setTexto('')
      setConfirmando(false)
      toast({ title: 'Mensagem enviada' })
      await onEnviado()
    } catch (err) {
      toast({ variant: 'destructive', title: mensagemDeErro(err) })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="border-t border-slate-200 bg-white p-3 space-y-2">
      {confirmando ? (
        <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 space-y-2">
          <p className="text-sm text-slate-700">
            Enviar esta mensagem para <strong>{conversa.phone_number}</strong>?
          </p>
          <p className="whitespace-pre-wrap break-words rounded bg-white p-2 text-sm text-slate-800">
            {textoLimpo}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmando(false)}
              disabled={enviando}
            >
              Cancelar
            </Button>
            <Button size="sm" onClick={enviar} disabled={enviando}>
              {enviando ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-1 h-4 w-4" />
              )}
              Confirmar envio
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escreva uma mensagem…"
            rows={2}
            className="min-h-[44px] resize-none"
          />
          <Button onClick={() => setConfirmando(true)} disabled={!textoLimpo}>
            <Send className="mr-1 h-4 w-4" />
            Enviar
          </Button>
        </div>
      )}
    </div>
  )
}
