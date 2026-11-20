import React from 'react'
import { Loader2, MessageSquare } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AbaConversas,
  WhatsAppConversa,
  formatarHoraLista,
  nomeDaConversa,
  rotuloStatus,
  temNaoLida,
} from './conversasUtils'
import { ToolbarConversas } from './ToolbarConversas'
import type { TeamMember } from '@/types/crm'

interface ListaConversasProps {
  visiveis: WhatsAppConversa[]
  totalAbertas: number
  totalArquivadas: number
  aba: AbaConversas
  onAba: (aba: AbaConversas) => void
  selecionadaId: string | null
  onSelecionar: (id: string) => void
  carregando: boolean
  /** Filtro por status (aberta/aguardando/human takeover) — 'todos' limpa. */
  filtroStatus: string
  onFiltroStatus: (valor: string) => void
  /** Filtro por atendente (assigned_to) — 'todos' limpa. */
  filtroAtendente: string
  onFiltroAtendente: (valor: string) => void
  /** Atendentes do time para popular o filtro. */
  membros: TeamMember[]
  /** Texto da busca — filtra em memória (nome + telefone). */
  busca: string
  onBusca: (valor: string) => void
  /** Refaz a leitura das conversas (e do histórico da aberta). */
  onAtualizar: () => Promise<void> | void
  /** Id da conversa criada em "+ Nova Conversa", para abrir na janela. */
  onCriada: (id: string) => void
}

/** Coluna esquerda do inbox: toolbar (busca/atualizar/nova), abas, filtros e lista. */
export function ListaConversas({
  visiveis,
  totalAbertas,
  totalArquivadas,
  aba,
  onAba,
  selecionadaId,
  onSelecionar,
  carregando,
  filtroStatus,
  onFiltroStatus,
  filtroAtendente,
  onFiltroAtendente,
  membros,
  busca,
  onBusca,
  onAtualizar,
  onCriada,
}: ListaConversasProps) {
  const abas: { valor: AbaConversas; rotulo: string; total: number }[] = [
    { valor: 'abertas', rotulo: 'Abertas', total: totalAbertas },
    { valor: 'arquivadas', rotulo: 'Arquivadas', total: totalArquivadas },
  ]

  const statusDisponiveis: { valor: string; rotulo: string }[] = [
    { valor: 'bot_active', rotulo: 'Aberta' },
    { valor: 'waiting_family', rotulo: 'Aguardando família' },
    { valor: 'human_takeover', rotulo: 'Human takeover' },
  ]

  return (
    <>
      <ToolbarConversas
        busca={busca}
        onBusca={onBusca}
        onAtualizar={onAtualizar}
        onCriada={onCriada}
      />

      <div className="flex border-b border-slate-200">
        {abas.map((a) => (
          <button
            key={a.valor}
            type="button"
            onClick={() => onAba(a.valor)}
            className={cn(
              'flex-1 px-3 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
              aba === a.valor
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            {a.rotulo} <span className="text-xs text-slate-400">({a.total})</span>
          </button>
        ))}
      </div>

      {/* Filtros: status + atendente responsável */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50 p-2">
        <Select value={filtroStatus} onValueChange={onFiltroStatus}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            {statusDisponiveis.map((s) => (
              <SelectItem key={s.valor} value={s.valor}>
                {s.rotulo}
              </SelectItem>
            ))}
            {aba === 'arquivadas' && <SelectItem value="closed">Arquivada</SelectItem>}
          </SelectContent>
        </Select>
        <Select value={filtroAtendente} onValueChange={onFiltroAtendente}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Atendente" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos atendentes</SelectItem>
            {membros.map((m) => (
              <SelectItem key={m.id} value={m.user}>
                {m.expand?.user?.name || 'Sem nome'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex-1 overflow-y-auto">
        {carregando ? (
          <div className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando conversas…
          </div>
        ) : visiveis.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-slate-500">
            <MessageSquare className="h-6 w-6 text-slate-300" />
            {aba === 'abertas' ? 'Nenhuma conversa aberta.' : 'Nenhuma conversa arquivada.'}
          </div>
        ) : (
          <ul>
            {visiveis.map((c) => {
              const naoLida = temNaoLida(c)
              const selecionada = c.id === selecionadaId
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onSelecionar(c.id)}
                    className={cn(
                      'w-full text-left px-4 py-3 border-b border-slate-100 transition-colors',
                      selecionada ? 'bg-teal-50' : 'hover:bg-slate-50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'truncate text-sm text-slate-900',
                          naoLida ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {nomeDaConversa(c)}
                      </span>
                      <span className="shrink-0 text-xs text-slate-400">
                        {formatarHoraLista(c.last_message_at)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-slate-500">
                        {c.last_message || 'Sem mensagens'}
                      </span>
                      {naoLida && (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full bg-teal-500"
                          aria-label="Não lida"
                        />
                      )}
                    </div>
                    <div className="mt-1">
                      <span
                        className={cn(
                          'inline-block rounded-full px-2 py-0.5 text-[10px] font-medium',
                          c.status === 'closed'
                            ? 'bg-slate-200 text-slate-500'
                            : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        {rotuloStatus(c.status)}
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
