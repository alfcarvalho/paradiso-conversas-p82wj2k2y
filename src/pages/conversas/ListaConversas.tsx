import React, { useMemo, useState } from 'react'
import { ChevronDown, Loader2, MessageSquare, Tags, Users, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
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
import { chaveContato } from './useNomesContatos'
import { ChipTag } from './ChipTag'
import { TagsAlunosSecao } from '@/components/TagsAlunosSecao'
import type { TagAlunoExibicao } from '@/components/tagsEscopo'
import type { TagCompleta } from '@/services/tagsAutomaticas'
import type { Deal } from '@/types/crm'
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
  /** Deals do time — dão a relação telefone ↔ família para o agrupamento real. */
  deals: Deal[]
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
}

// ------------------- Agrupamento por família -------------------
// Agrupamento REAL: duas conversas são da mesma família quando apontam para o
// MESMO deal (campo `deal`) ou quando seus telefones casam com o mesmo deal da
// base (contact_phone, últimos 8 dígitos — tolera +55, máscara e 8/9 dígitos).
// Fallback: heurística anterior de sobrenome, para números sem deal casado.
// Nada é gravado — casamento só de exibição.

/** Última palavra do nome completo, com ≥2 letras — o "sobrenome" da família. */
function sobrenomeDoNome(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  if (partes.length < 2) return ''
  const ult = partes[partes.length - 1]
  return ult.length >= 2 ? ult.toLowerCase() : ''
}

interface GrupoFamilia {
  /** Rótulo do grupo (ex.: "Silva"); vazio quando o item é solto. */
  familia: string
  /** true = grupo real por deal/telefone; false = grupo por sobrenome (fallback). */
  real: boolean
  conversas: WhatsAppConversa[]
}

function agruparPorFamilia(
  lista: WhatsAppConversa[],
  chaveDoDealPorTelefone: Map<string, string>,
  nomeDoDeal: Map<string, string>,
): GrupoFamilia[] {
  // 1ª passada: chave de família de cada conversa. Real (deal) vence sempre;
  // sem deal, chave provisória "sob:" que só vira grupo no fallback.
  const chaveDe = (c: WhatsAppConversa): string => {
    if (c.deal && nomeDoDeal.has(c.deal)) return 'deal:' + c.deal
    const chaveTel = chaveContato(c.phone_number || '')
    if (chaveTel && chaveDoDealPorTelefone.has(chaveTel))
      return 'deal:' + chaveDoDealPorTelefone.get(chaveTel)!
    const sob = sobrenomeDoNome(nomeDaConversa(c))
    return sob ? 'sob:' + sob : ''
  }

  const contagem = new Map<string, WhatsAppConversa[]>()
  for (const c of lista) {
    const chave = chaveDe(c)
    if (!chave) continue
    const atual = contagem.get(chave)
    if (atual) atual.push(c)
    else contagem.set(chave, [c])
  }

  // 2ª passada: mantém a ordem de atividade — o grupo é emitido na posição da
  // sua 1ª conversa; conversas em grupo de 1 ficam soltas.
  const resultado: GrupoFamilia[] = []
  const emitidos = new Set<string>()
  for (const c of lista) {
    const chave = chaveDe(c)
    const grupo = chave ? contagem.get(chave) : undefined
    if (grupo && grupo.length >= 2) {
      if (!emitidos.has(chave)) {
        emitidos.add(chave)
        if (chave.startsWith('deal:')) {
          const idDeal = chave.slice(5)
          resultado.push({
            familia: nomeDoDeal.get(idDeal) || nomeDaConversa(c),
            real: true,
            conversas: grupo,
          })
        } else {
          resultado.push({ familia: chave.slice(4), real: false, conversas: grupo })
        }
      }
    } else {
      resultado.push({ familia: '', real: false, conversas: [c] })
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
  deals,
  tagsDe,
  tagsDisponiveis,
  filtroTags,
  onFiltroTags,
  gruposAlunosDe,
  alunosProntos = false,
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

  // Mapas do agrupamento real: telefone (8 dígitos) → id do deal do MESMO
  // telefone, e id do deal → nome da família. Vêm da base de deals.
  const { chaveDoDealPorTelefone, nomeDoDeal } = useMemo(() => {
    const chaveDoDealPorTelefone = new Map<string, string>()
    const nomeDoDeal = new Map<string, string>()
    for (const d of deals) {
      if (d.id) nomeDoDeal.set(d.id, (d.contact_name || '').trim() || 'Família')
      const chave = chaveContato(d.contact_phone || '')
      if (chave && !chaveDoDealPorTelefone.has(chave)) chaveDoDealPorTelefone.set(chave, d.id)
    }
    return { chaveDoDealPorTelefone, nomeDoDeal }
  }, [deals])

  const grupos = useMemo(
    () =>
      agruparFamilia
        ? agruparPorFamilia(visiveis, chaveDoDealPorTelefone, nomeDoDeal)
        : [{ familia: '', real: false, conversas: visiveis }],
    [agruparFamilia, visiveis, chaveDoDealPorTelefone, nomeDoDeal],
  )

  // Conversas que dividem família/telefone com outra na lista atual: recebem
  // o badge com o final do número (lista e janela usam a mesma regra).
  const comBadge = useMemo(() => {
    const contagem = new Map<string, number>()
    for (const c of visiveis) {
      const chave = chaveContato(c.phone_number || '')
      if (!chave) continue
      contagem.set(chave, (contagem.get(chave) || 0) + 1)
    }
    return new Set(
      visiveis
        .filter((c) => {
          const chave = chaveContato(c.phone_number || '')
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

  const renderConversa = (c: WhatsAppConversa, indentada: boolean) => {
    const naoLida = temNaoLida(c)
    const selecionada = c.id === selecionadaId
    const previa = previaUltima(c)
    const badge = comBadge.has(c.id) ? finalDoNumero(c.phone_number) : ''
    const tags = tagsDe(c)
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
            <span className="flex shrink-0 items-center gap-1.5">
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
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-teal-500"
                aria-label="Não lida"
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
                      {g.real
                        ? `${g.familia} · ${g.conversas.length}`
                        : `Família ${capitalizar(g.familia)} · ${g.conversas.length}`}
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
