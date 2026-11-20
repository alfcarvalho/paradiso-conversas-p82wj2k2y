import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, MessageSquare, User } from 'lucide-react'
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
import { PainelContato } from './PainelContato'
import { TiqueStatus } from './TiqueStatus'

interface JanelaConversaProps {
  conversa: WhatsAppConversa | null
  teamId?: string
  senderName: string
  senderEmail?: string
  onEnviado: () => Promise<void> | void
}

/** Coluna direita do inbox: cabeçalho (clicável abre o painel), histórico em
 * bolhas e composer de envio. */
export function JanelaConversa({
  conversa,
  teamId,
  senderName,
  senderEmail,
  onEnviado,
}: JanelaConversaProps) {
  const fimRef = useRef<HTMLDivElement>(null)
  const [painelAberto, setPainelAberto] = useState(false)
  const mensagens = useMemo(
    () => (conversa ? lerHistorico(conversa.messages_history) : []),
    [conversa],
  )

  // Troca de conversa: o painel do contato fecha (é outro contato).
  useEffect(() => {
    setPainelAberto(false)
  }, [conversa?.id])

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
        <button
          type="button"
          onClick={() => setPainelAberto((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-expanded={painelAberto}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-600">
            <User className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-900">
              {nomeDaConversa(conversa)}
            </span>
            <span className="block truncate text-xs text-slate-500">{conversa.phone_number}</span>
          </span>
          {painelAberto ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          )}
        </button>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
          {rotuloStatus(conversa.status)}
        </span>
        {/* Painel do contato (Módulo 2): expande ao clicar no nome */}
      </div>

      {painelAberto && (
        <div className="max-h-64 shrink-0 overflow-y-auto border-b border-slate-200 bg-slate-50">
          <PainelContato conversa={conversa} />
        </div>
      )}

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
                <div className="relative max-w-[75%]">
                  <div
                    className={cn(
                      'rounded-2xl px-3 py-2 text-sm shadow-sm whitespace-pre-wrap break-words',
                      recebida
                        ? 'rounded-bl-sm bg-slate-800 text-white'
                        : 'rounded-br-sm bg-teal-600 text-white',
                    )}
                  >
                    <div>{m.text}</div>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px]">
                      <span className="opacity-70">
                        {formatarHoraBolha(m.timestamp)}
                        {!recebida && m.sender_name ? ` · ${m.sender_name}` : ''}
                      </span>
                      {!recebida && <TiqueStatus status={m.status} />}
                    </div>
                  </div>
                  {/* Pílula de reação (padrão WhatsApp): emoji ancorado na
                      bolha que foi reagida, sobreposta ao canto. Vem do campo
                      `reaction` gravado pelo webhook junto da mensagem-alvo. */}
                  {m.reaction ? (
                    <span
                      title="Reação"
                      className={cn(
                        'absolute -bottom-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-100 px-1 text-[11px] leading-none shadow ring-1 ring-teal-200',
                        recebida ? '-right-1' : '-left-1',
                      )}
                    >
                      {m.reaction}
                    </span>
                  ) : null}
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
        senderEmail={senderEmail}
        onEnviado={onEnviado}
      />
    </>
  )
}
