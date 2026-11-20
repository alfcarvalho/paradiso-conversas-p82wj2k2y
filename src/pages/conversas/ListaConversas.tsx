import React, { useMemo, useState } from 'react'
import { Loader2, MessageSquare, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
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

// ------------------- Agrupamento por família -------------------
// Não existe relação família↔contato no schema: o agrupamento usa o
// SOBRENOME do nome efetivo do contato (contact_name da base deals,
// casado no frontend por useNomesContatos). Heurística de leitura —
// nada é gravado, sem migration. Sobrenomes com 2+ conversas viram um
// grupo com cabeçalho; as demais ficam soltas (ordem de atividade).

/** Última palavra do nome completo, com ≥2 letras — o "sobrenome" da família. */
function sobrenomeDoNome(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  if (partes.length < 2) return ''
  const ult = partes[partes.length - 1]
  return ult.length >= 2 ? ult.toLowerCase() : ''
}

interface GrupoFamilia {
  /** Nome do sobrenome comum (ex.: "Silva") — vazio quando o item é solto. */
  familia: string
  conversas: WhatsAppConversa[]
}

function agruparPorFamilia(lista: WhatsAppConversa[]): GrupoFamilia[] {
  // 1ª passada: conta conversas por sobrenome.
  const contagem = new Map<string, WhatsAppConversa[]>()
  for (const c of lista) {
    const sobrenome = sobrenomeDoNome(nomeDaConversa(c))
    if (!sobrenome) continue
    const atual = contagem.get(sobrenome)
    if (atual) atual.push(c)
    else contagem.set(sobrenome, [c])
  }
  // 2ª passada: mantém a ordem de atividade — o grupo é emitido na posição
  // da sua primeira conversa; conversas sem grupo de 2+ ficam soltas.
  const resultado: GrupoFamilia[] = []
  const emitidos = new Set<string>()
  for (const c of lista) {
    const sobrenome = sobrenomeDoNome(nomeDaConversa(c))
    const grupo = sobrenome ? contagem.get(sobrenome) : undefined
    if (grupo && grupo.length >= 2) {
      if (!emitidos.has(sobrenome)) {
        emitidos.add(sobrenome)
        resultado.push({ familia: sobrenome, conversas: grupo })
      }
    } else {
      resultado.push({ familia: '', conversas: [c] })
    }
  }
  return resultado
}

/** Capitaliza o sobrenome para o cabeçalho (silva → Silva). */
function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ------------------- Prévia da última mensagem (mídia) -------------------
// O send-media grava last_message como "📎 <arquivo>"; reconhecemos também
// 📷/🎙️ caso outro fluxo use. Senão, mostra o texto puro.

interface PreviaUltima {
  icone: string | null
  texto: string
}

function previaUltima(c: WhatsAppConversa): PreviaUltima {
  const lm = (c.last_message || '').trim()
  if (/^📷\s*/.test(lm)) return { icone: '📷', texto: lm.replace(/^📷\s*/, '') || 'Imagem' }
  if (/^🎙\uFE0F?\s*/.test(lm))
    return { icone: '🎙️', texto: lm.replace(/^🎙\uFE0F?\s*/, '') || 'Áudio' }
  if (/^📎\s*/.test(lm)) return { icone: '📎', texto: lm.replace(/^📎\s*/, '') || 'Documento' }
  return { icone: null, texto: lm }
}

const CHAVE_TOGGLE = 'conversas_agrupar_familia'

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
  const [agruparFamilia, setAgruparFamilia] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CHAVE_TOGGLE) !== 'off'
    } catch {
      return true
    }
  })

  const alternarAgrupamento = (v: boolean) => {
    setAgruparFamilia(v)
    try {
      localStorage.setItem(CHAVE_TOGGLE, v ? 'on' : 'off')
    } catch {
      // localStorage indisponível: só o estado da sessão vale
    }
  }

  const grupos = useMemo(
    () => (agruparFamilia ? agruparPorFamilia(visiveis) : [{ familia: '', conversas: visiveis }]),
    [agruparFamilia, visiveis],
  )

  const abas: { valor: AbaConversas; rotulo: string; total: number }[] = [
    { valor: 'abertas', rotulo: 'Abertas', total: totalAbertas },
    { valor: 'arquivadas', rotulo: 'Arquivadas', total: totalArquivadas },
  ]

  const statusDisponiveis: { valor: string; rotulo: string }[] = [
    { valor: 'bot_active', rotulo: 'Aberta' },
    { valor: 'waiting_family', rotulo: 'Aguardando família' },
    { valor: 'human_takeover', rotulo: 'Human takeover' },
  ]

  const renderConversa = (c: WhatsAppConversa, indentada: boolean) => {
    const naoLida = temNaoLida(c)
    const selecionada = c.id === selecionadaId
    const previa = previaUltima(c)
    return (
      <li key={c.id}>
        <button
          type="button"
          onClick={() => onSelecionar(c.id)}
          className={cn(
            'w-full text-left px-4 py-3 border-b border-slate-100 transition-colors',
            indentada && 'pl-7',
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
              {previa.icone ? (
                <>
                  <span className="mr-1">{previa.icone}</span>
                  {previa.texto}
                </>
              ) : (
                previa.texto || 'Sem mensagens'
              )}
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
  }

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

      {/* Toggle de agrupamento por família (padrão ligado, persistido). */}
      <label className="flex cursor-pointer items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <Users className="h-3.5 w-3.5 text-slate-400" /> Agrupar por família
        </span>
        <Switch checked={agruparFamilia} onCheckedChange={alternarAgrupamento} />
      </label>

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
            {grupos.map((g, gi) => (
              <React.Fragment key={g.familia ? `${g.familia}-${gi}` : `solto-${gi}`}>
                {g.familia && (
                  <li className="border-b border-slate-100 bg-slate-50/80 px-4 py-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Família {capitalizar(g.familia)} · {g.conversas.length}
                    </span>
                  </li>
                )}
                {g.conversas.map((c) => renderConversa(c, !!g.familia))}
              </React.Fragment>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
