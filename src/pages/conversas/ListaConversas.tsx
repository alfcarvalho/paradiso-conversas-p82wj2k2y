import React, { useMemo, useState } from 'react'
import { ChevronDown, Loader2, MessageSquare, Tags, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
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
  finalDoNumero,
  formatarHoraLista,
  nomeDaConversa,
  rotuloStatus,
  temNaoLida,
} from './conversasUtils'
import { ToolbarConversas } from './ToolbarConversas'
import { ChipTag } from './ChipTag'
import { TagsAlunosSecao } from '@/components/TagsAlunosSecao'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
import type { TagAlunoExibicao } from '@/components/tagsEscopo'
import type { TagCompleta } from '@/services/tagsAutomaticas'
import type { TeamMember } from '@/types/crm'

/** Item do dropdown de filtro: nome, cor, selo de automática e contador. */
export interface TagFiltro {
  nome: string
  cor: string
  automatica: boolean
  total: number
}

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
  /** Tags de UMA conversa (automáticas + manuais), calculadas no pai. */
  tagsDe: (
    c: Pick<WhatsAppConversa, 'deal' | 'phone_number' | 'ad_id' | 'ctwa_clid'>,
  ) => TagCompleta[]
  /** Tags disponíveis para o filtro (automáticas + manuais, com contagem). */
  tagsDisponiveis: TagFiltro[]
  /** Tags selecionadas no filtro (multi-seleção, OR) — vazio = sem filtro. */
  filtroTags: string[]
  onFiltroTags: (tags: string[]) => void
  /** Grupos "Tags dos alunos" por conversa, prontos do pai (carga única de
   * students) — o componente da seção NÃO faz query em modo controlado. */
  gruposAlunosDe: (c: WhatsAppConversa) => TagAlunoExibicao[]
  /** Carga de students terminou (false = spinner central, não por linha). */
  alunosProntos?: boolean
  /** Números de origem do time: principal e anúncios, IDs + telefones reais. */
  numerosOrigem: {
    principal: string
    familia: string
    display_principal: string
    display_anuncios: string
  }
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
  tagsDe,
  tagsDisponiveis,
  filtroTags,
  onFiltroTags,
  gruposAlunosDe,
  alunosProntos = false,
  numerosOrigem,
}: ListaConversasProps) {
  /** Origem da conversa pelo phone_number_id gravado nela (sem query). */
  const origemDe = (c: WhatsAppConversa): 'principal' | 'familia' | null => {
    if (!c.phone_number_id) return null
    if (c.phone_number_id === numerosOrigem.principal) return 'principal'
    if (c.phone_number_id === numerosOrigem.familia) return 'familia'
    return null
  }
  const comBadge = useMemo(() => {
    // Conversas que dividem o MESMO telefone com outra na lista atual recebem
    // o badge com o final do número (lista e janela usam a mesma regra).
    const contagem = new Map<string, number>()
    for (const c of visiveis) {
      const chave = (c.phone_number || '').replace(/\D/g, '').slice(-8)
      if (!chave) continue
      contagem.set(chave, (contagem.get(chave) || 0) + 1)
    }
    return new Set(
      visiveis
        .filter((c) => {
          const chave = (c.phone_number || '').replace(/\D/g, '').slice(-8)
          return !!chave && (contagem.get(chave) || 0) >= 2
        })
        .map((c) => c.id),
    )
  }, [visiveis])

  const abas: { valor: AbaConversas; rotulo: string; total: number }[] = [
    { valor: 'abertas', rotulo: 'Abertas', total: totalAbertas },
    { valor: 'arquivadas', rotulo: 'Arquivadas', total: totalArquivadas },
  ]

  const statusDisponiveis: { valor: string; rotulo: string }[] = [
    { valor: 'bot_active', rotulo: 'Aberta' },
    { valor: 'waiting_family', rotulo: 'Aguardando família' },
    { valor: 'closed', rotulo: 'Arquivada' },
  ]

  // Alternar uma tag no filtro multi-seleção.
  const alternarTagFiltro = (nome: string) => {
    onFiltroTags(
      filtroTags.includes(nome) ? filtroTags.filter((n) => n !== nome) : [...filtroTags, nome],
    )
  }

  /** Rótulo do número de origem com o telefone real, quando existe:
   * "Principal (61 99928-8607)" / "Anúncios (61 99928-8607)". Sem número
   * gravado (Graph ainda não consultou), o rótulo sai limpo — nunca
   * "undefined" nem parênteses vazios. */
  const rotuloOrigem = (o: 'principal' | 'familia'): string => {
    if (o === 'principal')
      return numerosOrigem.display_principal
        ? `Principal (${formatarTelefoneExibicao(numerosOrigem.display_principal)})`
        : 'Principal'
    return numerosOrigem.display_anuncios
      ? `Anúncios (${formatarTelefoneExibicao(numerosOrigem.display_anuncios)})`
      : 'Anúncios'
  }

  const renderConversa = (c: WhatsAppConversa) => {
    const naoLida = temNaoLida(c)
    const selecionada = c.id === selecionadaId
    const previa = previaUltima(c)
    const badge = comBadge.has(c.id) ? finalDoNumero(c.phone_number) : ''
    const origem = origemDe(c)
    const tags = tagsDe(c)
    return (
      <li key={c.id}>
        <button
          type="button"
          onClick={() => onSelecionar(c.id)}
          className={cn(
            // `relative` ancora a bolinha de não-lida na BORDA ESQUERDA da
            // linha (fora do bloco de texto) — não pode parecer a bolinha
            // de origem, que fica no canto direito junto da hora.
            'relative w-full text-left px-4 py-3 border-b border-slate-100 transition-colors',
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
            <span className="flex shrink-0 items-center gap-1.5">
              {origem && (
                <span
                  role="img"
                  title={
                    origem === 'principal'
                      ? `Número principal — ${rotuloOrigem('principal')}`
                      : `Número dos anúncios — ${rotuloOrigem('familia')}`
                  }
                  aria-label={
                    origem === 'principal'
                      ? `Número principal — ${rotuloOrigem('principal')}`
                      : `Número dos anúncios — ${rotuloOrigem('familia')}`
                  }
                  className={cn(
                    'h-2.5 w-2.5 shrink-0 rounded-full',
                    origem === 'principal' ? 'bg-teal-500' : 'bg-violet-500',
                  )}
                />
              )}
              {badge && (
                <span
                  title={`Número ${c.phone_number}`}
                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
                >
                  {badge}
                </span>
              )}
              <span className="text-xs text-slate-400">{formatarHoraLista(c.last_message_at)}</span>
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
                // Run 19 — BARRINHA de NÃO LIDA: vertical, fina, vermelha
                // suave, colada na borda esquerda da linha e SEM pulso (a
                // bolinha pulsante teal confundia com a bolinha de origem do
                // canto direito — "duas bolinhas iguais", 25/11). A bolinha de
                // ORIGEM permanece intocada no canto direito.
                className="absolute left-0 top-0 h-full w-[3px] bg-rose-400/80"
                aria-label="Mensagem não lida"
                role="img"
              />
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span
              className={cn(
                'inline-block rounded-full px-2.5 py-0.5 text-[10px] font-medium',
                c.status === 'closed'
                  ? 'bg-slate-200 text-slate-500'
                  : 'bg-slate-100 text-slate-600',
              )}
            >
              {rotuloStatus(c.status)}
            </span>
            {tags.slice(0, 3).map((t) => (
              <ChipTag key={t.nome} tag={t} comTier={false} />
            ))}
            {tags.length > 3 && (
              <span className="text-[10px] text-slate-400">+{tags.length - 3}</span>
            )}
          </div>
          {/* Paridade ficha ↔ conversa: MESMA seção "Tags dos alunos" da ficha,
              modo controlado (grupos prontos do pai — zero query por linha).
              Sem filhos com tag o componente não renderiza nada. */}
          {alunosProntos && gruposAlunosDe(c).length > 0 && (
            <TagsAlunosSecao gruposProntos={gruposAlunosDe(c)} variante="linha" className="mt-1" />
          )}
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

      {(numerosOrigem.principal || numerosOrigem.familia) && (
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-500" aria-hidden="true" />
            {rotuloOrigem('principal')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-violet-500" aria-hidden="true" />
            {rotuloOrigem('familia')}
          </span>
        </div>
      )}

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

      {/* Filtro por tag: multi-seleção, OR (qualquer uma das marcadas). */}
      <div className="border-b border-slate-200 bg-slate-50 px-2 pb-2">
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                'flex h-8 w-full items-center justify-between gap-1.5 rounded-md border px-2 text-xs transition-colors',
                filtroTags.length > 0
                  ? 'border-teal-300 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100',
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Tags className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {filtroTags.length === 0
                    ? 'Filtrar por tag'
                    : `${filtroTags.length} tag${filtroTags.length > 1 ? 's' : ''} selecionada${filtroTags.length > 1 ? 's' : ''}`}
                </span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-2">
            <div className="mb-1 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Tags (qualquer uma)
              </span>
              {filtroTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => onFiltroTags([])}
                  className="flex items-center gap-0.5 text-[11px] text-teal-700 hover:underline"
                >
                  <X className="h-3 w-3" /> limpar
                </button>
              )}
            </div>
            <div className="max-h-56 overflow-y-auto">
              {tagsDisponiveis.map((t) => {
                const marcada = filtroTags.includes(t.nome)
                return (
                  <label
                    key={t.nome}
                    className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-slate-50"
                  >
                    <Checkbox checked={marcada} onCheckedChange={() => alternarTagFiltro(t.nome)} />
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: t.cor }}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-700">
                      {t.nome}
                      {t.automatica && <span title="Tag automática"> ⚡</span>}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-400">{t.total}</span>
                  </label>
                )
              })}
              {tagsDisponiveis.length === 0 && (
                <p className="px-1 py-2 text-xs text-slate-400">Nenhuma tag disponível.</p>
              )}
            </div>
          </PopoverContent>
        </Popover>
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
          <ul>{visiveis.map((c) => renderConversa(c))}</ul>
        )}
      </div>
    </>
  )
}
