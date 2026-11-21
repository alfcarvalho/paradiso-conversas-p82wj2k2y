import { useEffect, useRef, useState } from 'react'
import { Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TagCompleta } from '@/services/tagsAutomaticas'

/**
 * Chips de tags do CABEÇALHO da janela da conversa (há espaço aqui, diferente
 * da lista lateral): até 5 chips — prioridade Família Matriculada, Anúncio
 * (Meta), Lead novo, depois turma/turno e demais — e o que não couber vira a
 * pílula "+N", que AO CLIQUE (não hover: funciona em touch) abre um popover
 * listando TODAS as tags da conversa como chips completos, com o selo de
 * automática (raio). Fecha ao clicar fora ou com Esc.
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

export function ChipsCabecalho({ tags }: { tags: TagCompleta[] }) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // Fecha ao clicar fora (listener no document, só quando aberto).
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false)
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])

  const ordenadas = [...tags].sort((a, b) => ordemPrioridade(a.nome) - ordemPrioridade(b.nome))
  const visiveis = ordenadas.slice(0, 5)
  const restantes = ordenadas.slice(5)

  if (ordenadas.length === 0) return null

  return (
    <div ref={ref} className="relative mt-1.5 flex flex-wrap items-center gap-1">
      {visiveis.map((t) => (
        <ChipSelo key={t.nome} tag={t} className="max-w-[11rem]" />
      ))}
      {restantes.length > 0 && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={aberto}
            aria-label={`Ver todas as ${ordenadas.length} tags`}
            onClick={() => setAberto((v) => !v)}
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
                  <ChipSelo key={t.nome} tag={t} className="max-w-full" />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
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
