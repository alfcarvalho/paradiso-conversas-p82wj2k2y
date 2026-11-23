/**
 * Chips do cabeçalho da conversa (MODELO-PESSOA).
 *
 * Mostra automáticas (calculadas por conversa) + manuais (do registro canônico
 * da PESSOA — contact casado pelo telefone + alunos via parent_contact). O
 * botão "+" abre o popover que lê/gravA no modelo-pessoa (contacts.tags e
 * students.tags) — NADA aqui grava deals.tags.
 */
import { useEffect, useRef, useState } from 'react'
import { Plus, Tags } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Tag } from '@/types/crm'
import type { TagCompleta } from '@/services/tagsAutomaticas'
import { PopoverTags } from './PopoverTags'

interface ChipsCabecalhoProps {
  /** Automáticas (calculadas) + manuais (registro-pessoa), já dedup por nome. */
  tags: TagCompleta[]
  /** Catálogo real (coleção tags) — alimenta o popover de gestão. */
  tagsDoTime: Tag[]
  /** Tags só admin (regra do projeto). */
  podeEditar: boolean
  aplicar: (nome: string) => Promise<void>
  remover: (nome: string) => Promise<void>
  criar: (nome: string, cor: string) => Promise<void>
  /** Evita duplo clique durante o write em contacts/students. */
  ocupado: boolean
}

export const ChipsCabecalho: React.FC<ChipsCabecalhoProps> = ({
  tags,
  tagsDoTime,
  podeEditar,
  aplicar,
  remover,
  criar,
  ocupado,
}) => {
  const [popoverAberto, setPopoverAberto] = useState(false)
  const ancoraRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  // Fecha ao clicar fora e no Esc (padrão do inbox).
  useEffect(() => {
    if (!popoverAberto) return
    const fora = (e: MouseEvent) => {
      if (
        ancoraRef.current?.contains(e.target as Node) ||
        popoverRef.current?.contains(e.target as Node)
      )
        return
      setPopoverAberto(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverAberto(false)
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [popoverAberto])

  const visiveis = tags.slice(0, 5)
  const extras = tags.length - visiveis.length

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {visiveis.map((t) => (
        <span
          key={t.nome}
          title={t.automatica ? 'Tag automática' : 'Tag manual (da pessoa)'}
          className={cn(
            'inline-flex max-w-[11rem] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] font-medium',
            t.automatica ? 'ring-1 ring-inset' : '',
          )}
          style={{ backgroundColor: `${t.cor}1A`, color: t.cor }}
        >
          {t.automatica && <Tags className="h-3 w-3 shrink-0" />}
          <span className="truncate">{t.nome}</span>
        </span>
      ))}
      {extras > 0 && (
        <span
          title={tags
            .slice(5)
            .map((t) => t.nome)
            .join(', ')}
          className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
        >
          +{extras}
        </span>
      )}
      {podeEditar && (
        <div className="relative">
          <button
            ref={ancoraRef}
            type="button"
            title="Aplicar tag à pessoa"
            disabled={ocupado}
            onClick={() => setPopoverAberto((v) => !v)}
            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400 hover:border-teal-500 hover:text-teal-600 disabled:opacity-50"
          >
            <Plus className="h-3 w-3" />
          </button>
          {popoverAberto && (
            <div ref={popoverRef} className="absolute left-0 top-6 z-50">
              <PopoverTags
                tags={tags.map((t) => t.nome)}
                tagsDoTime={tagsDoTime}
                aplicar={aplicar}
                remover={remover}
                criar={criar}
                ocupado={ocupado}
                onFechar={() => setPopoverAberto(false)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
