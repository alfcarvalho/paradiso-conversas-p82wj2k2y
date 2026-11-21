import { useEffect, useRef, useState } from 'react'
import { Plus, X, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { useToast } from '@/hooks/use-toast'
import { PopoverTags } from './PopoverTags'
import type { TagCompleta } from '@/services/tagsAutomaticas'
import type { Tag } from '@/types/crm'

/**
 * Chips de tags do CABEÇALHO da janela da conversa (há espaço aqui, diferente
 * da lista lateral): até 5 chips — prioridade Família Matriculada, Anúncio
 * (Meta), Lead novo, depois turma/turno e demais — e o que não couber vira a
 * pílula "+N", que AO CLIQUE (não hover: funciona em touch) abre um popover
 * listando TODAS as tags da conversa como chips completos, com o selo de
 * automática (raio). Fecha ao clicar fora ou com Esc.
 *
 * GESTÃO MANUAL: o botão "+" abre o PopoverTags (busca/criar/adicionar/remover).
 * Chips MANUAIS ganham "×" para remover; automáticas têm só o selo de raio —
 * sem "×", sem clique. A linha 2 é própria: nada daqui empurra nome/telefone/
 * botões (linha 1).
 *
 * REMOÇÃO (× do chip e toggle no popover): MESMA VIA — removerTagDoDeal
 * carrega o deal, tira o id de deals.tags e grava via
 * pb.collection('deals').update. Nada aqui chama só "recarregar": a remoção é
 * real, gravada no deal.
 */

const PRIORIDADE = [
  'família matriculada',
  'anúncio (meta)',
  'lead novo',
  // turno
  'matutino',
  'vespertino',
  'integral',
]

function ordemPrioridade(nome: string): number {
  const i = PRIORIDADE.indexOf((nome || '').toLowerCase())
  // Tags de turma ("infantil 2-a (matutino)" etc.) vêm logo após o turno:
  // começam com número/letra e contêm "(matutino|vespertino)".
  if (i !== -1) return i
  if (/\((matutino|vespertino|integral)\)\s*$/.test((nome || '').toLowerCase())) {
    return PRIORIDADE.length
  }
  return PRIORIDADE.length + 1
}

interface ChipsCabecalhoProps {
  tags: TagCompleta[]
  /** Catálogo de tags do time (coleção tags) — alimentado ao PopoverTags. */
  tagsDoTime?: Tag[]
  /** Id do deal da conversa — gravação de deals.tags; sem deal, "+" fica oculto. */
  dealId?: string | null
  /** Recarrega as fontes de tags após criar/adicionar/remover. */
  onTagsAlteradas?: () => Promise<void> | void
}

export function ChipsCabecalho({
  tags,
  tagsDoTime = [],
  dealId = null,
  onTagsAlteradas,
}: ChipsCabecalhoProps) {
  const [aberto, setAberto] = useState(false)
  const [plusAberto, setPlusAberto] = useState(false)
  const { toast } = useToast()
  const ref = useRef<HTMLDivElement>(null)

  // Fecha popovers ao clicar fora (listener no document, só quando aberto).
  useEffect(() => {
    if (!aberto && !plusAberto) return
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setAberto(false)
        setPlusAberto(false)
      }
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false)
        setPlusAberto(false)
      }
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto, plusAberto])

  const ordenadas = [...tags].sort((a, b) => ordemPrioridade(a.nome) - ordemPrioridade(b.nome))
  const visiveis = ordenadas.slice(0, 5)
  const restantes = ordenadas.slice(5)

  /** Via ÚNICA de remoção (× e popover): recarrega o deal, tira o id, grava. */
  const removerTagDoDeal = async (nome: string) => {
    if (!dealId) return
    const chave = nome.toLowerCase()
    const noTime = tagsDoTime.find((t) => (t.name || '').toLowerCase() === chave)
    if (!noTime) {
      toast({
        title: 'Tag não removida',
        description: `"${nome}" é automática ou não existe mais no catálogo do time.`,
      })
      return
    }
    try {
      const deal = await pb.collection('deals').getOne(dealId)
      const atuais = [...(deal.tags || [])]
      const novos = [...new Set(atuais.filter((x) => x !== noTime.id))]
      if (novos.length === atuais.length) return // já removida — idempotente
      await pb.collection('deals').update(dealId, { tags: novos })
      await onTagsAlteradas?.()
      toast({ title: 'Tag removida', description: `"${nome}" saiu da conversa.` })
    } catch (err: unknown) {
      toast({
        title: 'Erro ao remover tag',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    }
  }

  // Sem tags e sem gestão manual: nada a mostrar (comportamento antigo).
  if (ordenadas.length === 0 && !dealId) return null

  return (
    <div ref={ref} className="relative mt-1.5 flex flex-wrap items-center gap-1">
      {visiveis.map((t) => (
        <ChipRemovivel
          key={t.nome}
          tag={t}
          onRemover={() => removerTagDoDeal(t.nome)}
          podeRemover={Boolean(dealId) && !t.automatica}
        />
      ))}
      {restantes.length > 0 && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={aberto}
            aria-label={`Ver todas as ${ordenadas.length} tags`}
            onClick={() => {
              setAberto((v) => !v)
              setPlusAberto(false)
            }}
            className="inline-flex items-center rounded-full border border-transparent bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 transition-colors hover:bg-slate-200"
          >
            +{restantes.length}
          </button>
          {aberto && (
            <div className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
              <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Todas as tags ({ordenadas.length})
              </div>
              <div className="flex flex-col gap-1.5">
                {ordenadas.map((t) => (
                  <ChipRemovivel
                    key={t.nome}
                    tag={t}
                    onRemover={() => removerTagDoDeal(t.nome)}
                    podeRemover={Boolean(dealId) && !t.automatica}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {dealId && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={plusAberto}
            aria-label="Adicionar tag à conversa"
            title="Adicionar tag"
            onClick={() => {
              setPlusAberto((v) => !v)
              setAberto(false)
            }}
            className="inline-flex items-center rounded-full border border-dashed border-slate-300 bg-white px-1.5 py-0.5 text-slate-500 transition-colors hover:border-teal-400 hover:text-teal-600"
          >
            <Plus className="h-3 w-3" />
          </button>
          {plusAberto && (
            <div className="absolute left-0 top-full z-30 mt-1">
              <PopoverTags
                tagsDaConversa={tags}
                tagsDoTime={tagsDoTime}
                dealId={dealId}
                onAlterado={onTagsAlteradas}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Chip do popover "+N" (leitura) — com "×" de remoção quando é MANUAL e há
 * deal. Automática: raio, sem "×", título explica onde gerenciar.
 */
export function ChipRemovivel({
  tag,
  onRemover,
  podeRemover,
}: {
  tag: TagCompleta
  onRemover?: () => Promise<void> | void
  podeRemover?: boolean
}) {
  const [removendo, setRemovendo] = useState(false)

  const remover = async () => {
    if (!podeRemover || removendo) return
    setRemovendo(true)
    try {
      await onRemover?.()
    } finally {
      setRemovendo(false)
    }
  }

  return (
    <span
      style={
        tag.cor
          ? { backgroundColor: `${tag.cor}1A`, color: tag.cor, borderColor: `${tag.cor}40` }
          : undefined
      }
      className={cn(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] font-medium',
        !tag.cor && 'border-slate-200 bg-slate-100 text-slate-600',
      )}
      title={
        tag.automatica
          ? `${tag.nome} — gerenciada automaticamente (regras em Configurações > Regras de tags)`
          : tag.nome
      }
    >
      {tag.automatica && <Zap className="h-2.5 w-2.5 shrink-0" aria-hidden />}
      <span className="truncate">{tag.nome}</span>
      {tag.tier ? <span className="font-semibold">· Tier {tag.tier}</span> : null}
      {podeRemover && !tag.automatica && (
        <button
          type="button"
          aria-label={`Remover tag ${tag.nome}`}
          className="ml-0.5 shrink-0 opacity-60 transition-opacity hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation()
            void remover()
          }}
        >
          {removendo ? '…' : <X className="h-2.5 w-2.5" />}
        </button>
      )}
    </span>
  )
}

/** Chip colorido completo com selo de automática (raio) quando for automática. */
export function ChipSelo({ tag, className }: { tag: TagCompleta; className?: string }) {
  return (
    <span
      style={
        tag.cor
          ? { backgroundColor: `${tag.cor}1A`, color: tag.cor, borderColor: `${tag.cor}40` }
          : undefined
      }
      className={cn(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] font-medium',
        !tag.cor && 'border-slate-200 bg-slate-100 text-slate-600',
        className,
      )}
      title={tag.nome}
    >
      {tag.automatica && <Zap className="h-2.5 w-2.5 shrink-0" aria-hidden />}
      <span className="truncate">{tag.nome}</span>
      {tag.tier ? <span className="font-semibold">· Tier {tag.tier}</span> : null}
    </span>
  )
}
