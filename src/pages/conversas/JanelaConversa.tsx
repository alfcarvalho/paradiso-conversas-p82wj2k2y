import React, { useEffect, useMemo, useRef } from 'react'
import { MessageSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  WhatsAppConversa,
  ehRecebida,
  formatarHoraBolha,
  lerHistorico,
  nomeDaConversa,
  rotuloStatus,
} from './conversasUtils'
import { ComposerEnvio } from './ComposerEnvio'

interface JanelaConversaProps {
  conversa: WhatsAppConversa | null
  teamId?: string
  senderName: string
  onEnviado: () => Promise<void> | void
}

/** Coluna direita do inbox: cabeçalho, histórico em bolhas e composer de envio. */
export function JanelaConversa({ conversa, teamId, senderName, onEnviado }: JanelaConversaProps) {
  const fimRef = useRef<HTMLDivElement>(null)
  const mensagens = useMemo(
    () => (conversa ? lerHistorico(conversa.messages_history) : []),
    [conversa],
  )

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: 'end' })
  }, [conversa?.id, mensagens.length])

  if (!conversa) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-sm text-slate-500">
        <MessageSquare className="h-8 w-8 text-slate-300" />
        Selecione uma conversa para ver o histórico.
      </div>
    )
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-900">
            {nomeDaConversa(conversa)}
          </div>
          <div className="truncate text-xs text-slate-500">{conversa.phone_number}</div>
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {rotuloStatus(conversa.status)}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto bg-slate-100 px-4 py-4 space-y-2">
        {mensagens.length === 0 ? (
          <p className="text-center text-sm text-slate-500">
            Esta conversa ainda não tem mensagens.
          </p>
        ) : (
          mensagens.map((m, i) => {
            const recebida = ehRecebida(m)
            return (
              <div
                key={`${m.timestamp || ''}-${i}`}
                className={cn('flex', recebida ? 'justify-start' : 'justify-end')}
              >
                <div
                  className={cn(
                    'max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm whitespace-pre-wrap break-words',
                    recebida
                      ? 'rounded-bl-sm bg-slate-800 text-white'
                      : 'rounded-br-sm bg-teal-600 text-white',
                  )}
                >
                  <div>{m.text}</div>
                  <div className="mt-1 text-right text-[10px] opacity-70">
                    {formatarHoraBolha(m.timestamp)}
                    {!recebida && m.sender_name ? ` · ${m.sender_name}` : ''}
                  </div>
                </div>
              </div>
            )
          })
        )}
        <div ref={fimRef} />
      </div>

      <ComposerEnvio
        conversa={conversa}
        teamId={teamId}
        senderName={senderName}
        onEnviado={onEnviado}
      />
    </>
  )
}
