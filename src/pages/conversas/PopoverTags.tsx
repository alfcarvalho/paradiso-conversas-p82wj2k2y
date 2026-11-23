/**
 * Popover "Aplicar tag" do cabeçalho da conversa (MODELO-PESSOA).
 *
 * Grava em contacts.tags (escopo contact/both) e students.tags (quando a
 * conversa tem aluno via parent_contact e o escopo é student/both — tags de
 * turma caem no aluno). NADA aqui grava deals.tags: tags pertencem a PESSOAS.
 *
 * As gravações são do hook useTagsPessoaConversa — o popover só chama
 * aplicar/remover/criar e o estado local do hook atualiza a chip na hora.
 */
import { useMemo, useState } from 'react'
import { Check, Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Tag } from '@/types/crm'
import { NOMES_AUTOMATICAS, corDaTag, semTagsOcultas } from '@/services/tagsAutomaticas'

const CORES = ['#0F766E', '#B45309', '#4338CA', '#BE123C', '#0369A1', '#6D28D9', '#15803D']

interface PopoverTagsProps {
  /** Nomes de tags JÁ aplicados na pessoa (chips do cabeçalho). */
  tags: string[]
  /** Catálogo real (coleção tags) do time. */
  tagsDoTime: Tag[]
  aplicar: (nome: string) => Promise<void>
  remover: (nome: string) => Promise<void>
  criar: (nome: string, cor: string) => Promise<void>
  /** Evita duplo clique durante o write (estado do hook). */
  ocupado: boolean
  onFechar: () => void
}

export const PopoverTags: React.FC<PopoverTagsProps> = ({
  tags,
  tagsDoTime,
  aplicar,
  remover,
  criar,
  ocupado,
  onFechar,
}) => {
  const [novoNome, setNovoNome] = useState('')
  const [novaCor, setNovaCor] = useState(CORES[0])

  const catalogo = useMemo(() => {
    const nomes = new Set<string>(
      semTagsOcultas((tagsDoTime as unknown as { name?: string }[]).map((t) => t.name || '')),
    )
    return [...nomes]
  }, [tagsDoTime])

  const aplicadas = useMemo(() => new Set(tags.map((t) => t.toLowerCase())), [tags])

  const aplicaveis = catalogo.filter((nome) => !aplicadas.has(nome.toLowerCase()))
  // Automáticas também podem ser fixadas manualmente (decisão 0.0.469).
  const automaticas = useMemo(() => {
    const nomes = new Set<string>()
    for (const n of NOMES_AUTOMATICAS) {
      if (!aplicadas.has(n.toLowerCase())) nomes.add(n)
    }
    return [...nomes]
  }, [aplicadas])

  return (
    <div
      className="w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Tags da pessoa
        </p>
        <button
          type="button"
          title="Fechar"
          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          onClick={onFechar}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="max-h-56 space-y-1 overflow-y-auto">
        {aplicaveis.length === 0 && automaticas.length === 0 && (
          <p className="py-2 text-center text-xs text-slate-400">Todas as tags já aplicadas.</p>
        )}
        {aplicaveis.map((nome) => (
          <div
            key={nome}
            className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: corDaTag(nome, tagsDoTime, '#64748B') }}
              />
              <span className="truncate text-sm text-slate-700">{nome}</span>
            </span>
            <button
              type="button"
              title="Aplicar tag"
              disabled={ocupado}
              className="ml-2 rounded p-1 text-slate-400 hover:bg-teal-50 hover:text-teal-600 disabled:opacity-40"
              onClick={() => void aplicar(nome)}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {automaticas.length > 0 && (
          <p className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Automáticas
          </p>
        )}
        {automaticas.map((nome) => (
          <div
            key={nome}
            className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: corDaTag(nome, tagsDoTime, '#64748B') }}
              />
              <span className="truncate text-sm text-slate-700">{nome}</span>
            </span>
            <button
              type="button"
              title="Aplicar tag"
              disabled={ocupado}
              className="ml-2 rounded p-1 text-slate-400 hover:bg-teal-50 hover:text-teal-600 disabled:opacity-40"
              onClick={() => void aplicar(nome)}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-3 border-t border-slate-100 pt-3">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Criar nova tag
        </p>
        <div className="flex items-center gap-1.5">
          <input
            value={novoNome}
            onChange={(e) => setNovoNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && novoNome.trim()) {
                void criar(novoNome.trim(), novaCor)
                setNovoNome('')
              }
            }}
            placeholder="Nome da tag"
            className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm outline-none focus:border-teal-500"
          />
          <div className="flex shrink-0 items-center gap-1">
            {CORES.map((c) => (
              <button
                key={c}
                type="button"
                title={`Cor ${c}`}
                onClick={() => setNovaCor(c)}
                className={cn(
                  'h-4 w-4 rounded-full ring-offset-1',
                  novaCor === c ? 'ring-2 ring-slate-400' : '',
                )}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          className="mt-2 h-8 w-full bg-teal-600 text-white hover:bg-teal-700"
          disabled={ocupado || !novoNome.trim()}
          onClick={() => {
            void criar(novoNome.trim(), novaCor)
            setNovoNome('')
          }}
        >
          {ocupado ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="mr-1 h-3.5 w-3.5" />
          )}
          Criar e aplicar
        </Button>
      </div>
    </div>
  )
}
