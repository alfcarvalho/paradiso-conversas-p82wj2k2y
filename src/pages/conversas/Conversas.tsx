import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { whatsappService } from '@/services/crm'
import { useToast } from '@/hooks/use-toast'
import {
  AbaConversas,
  WhatsAppConversa,
  chaveTelefone,
  ehArquivada,
  ordenarPorAtividade,
} from './conversasUtils'
import { ListaConversas } from './ListaConversas'
import { JanelaConversa } from './JanelaConversa'

/**
 * Inbox de WhatsApp (/conversas): lista à esquerda, janela da conversa à direita.
 * Conversas `closed` ficam na aba "Arquivadas". `?telefone=` pré-seleciona a conversa.
 */
export function Conversas() {
  const { team, user } = useAuth()
  const { toast } = useToast()
  const [searchParams] = useSearchParams()
  const [conversas, setConversas] = useState<WhatsAppConversa[]>([])
  const [carregando, setCarregando] = useState(true)
  const [aba, setAba] = useState<AbaConversas>('abertas')
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null)
  const telefoneAplicado = useRef<string | null>(null)

  const teamId = team?.id
  const telefoneUrl = searchParams.get('telefone') || ''

  const carregar = useCallback(async () => {
    if (!teamId) return
    try {
      // Limite alto: a lista precisa das conversas abertas e arquivadas do time.
      const lista = await whatsappService.getConversationsByTeam(teamId, 300)
      setConversas(ordenarPorAtividade(lista))
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível carregar as conversas.' })
    } finally {
      setCarregando(false)
    }
  }, [teamId, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  // Pré-seleção pelo ?telefone= — aplicada uma vez por telefone, para não
  // desfazer a escolha da secretaria quando a lista recarrega.
  useEffect(() => {
    const chave = chaveTelefone(telefoneUrl)
    if (!chave || conversas.length === 0) return
    if (telefoneAplicado.current === telefoneUrl) return
    const alvo = conversas.find((c) => chaveTelefone(c.phone_number) === chave)
    if (!alvo) return
    telefoneAplicado.current = telefoneUrl
    setAba(ehArquivada(alvo) ? 'arquivadas' : 'abertas')
    setSelecionadaId(alvo.id)
  }, [telefoneUrl, conversas])

  const abertas = conversas.filter((c) => !ehArquivada(c))
  const arquivadas = conversas.filter((c) => ehArquivada(c))
  const visiveis = aba === 'abertas' ? abertas : arquivadas
  const selecionada = conversas.find((c) => c.id === selecionadaId) ?? null

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Conversas</h1>
        <p className="text-sm text-slate-500">Atendimento às famílias pelo WhatsApp da escola.</p>
      </div>

      <div className="flex flex-col md:flex-row h-[calc(100vh-11rem)] min-h-[520px] rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="w-full md:w-96 md:shrink-0 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col min-h-0">
          <ListaConversas
            visiveis={visiveis}
            totalAbertas={abertas.length}
            totalArquivadas={arquivadas.length}
            aba={aba}
            onAba={setAba}
            selecionadaId={selecionadaId}
            onSelecionar={setSelecionadaId}
            carregando={carregando}
          />
        </div>
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <JanelaConversa
            conversa={selecionada}
            teamId={teamId}
            senderName={user?.name || ''}
            onEnviado={carregar}
          />
        </div>
      </div>
    </div>
  )
}
