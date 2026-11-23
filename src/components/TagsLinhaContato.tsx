/**
 * TagsLinhaContato — chips de tags DIRETO NA LINHA da lista de /contatos.
 *
 * - Mostra as tags do registro canônico `contacts` (resolvidas no catálogo
 *   do time). Mesmo estado do painel: quem altera aqui altera lá (o pai
 *   compartilha `tagsOverride`).
 * - Admin: clicar num chip ou no "+" abre o popover de aplicar; × remove.
 * - Não-admin: só vê os chips, sem popover nem ×.
 * - Sem registro canônico (contato só existe via conversa): marcação sutil
 *   "sem base" com tooltip explicando o casamento de telefone.
 */
import React, { useMemo, useState } from 'react'
import { Loader2, Plus, Tag } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Chip, escopoAplica, type TagCatalogo } from '@/components/TagsPessoa'
import { idsPorEscopo, useTagsFilhos } from '@/components/tagsEscopo'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

interface TagsLinhaContatoProps {
  contatoId: string | null
  idsAtuais: string[]
  tagsDoTime: TagCatalogo[]
  podeEditar: boolean
  onAlterado?: (novosIds: string[]) => void
}

export const TagsLinhaContato: React.FC<TagsLinhaContatoProps> = ({
  contatoId,
  idsAtuais,
  tagsDoTime,
  podeEditar,
  onAlterado,
}) => {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Leitura por escopo: tags próprias (contact+both) + espelho das de escopo
  // student+both dos FILHOS vinculados. A ESCRITA continua sempre pelo
  // idsAtuais completo — filtrar aqui não apaga tag nenhuma do registro.
  const { idsFilhos } = useTagsFilhos(contatoId, tagsDoTime)
  const idsExibicao = useMemo(() => {
    const proprios = idsPorEscopo(idsAtuais, tagsDoTime, 'contact')
    return [...proprios, ...idsFilhos.filter((id) => !proprios.includes(id))]
  }, [idsAtuais, tagsDoTime, idsFilhos])

  const aplicadas = useMemo(
    () =>
      idsExibicao
        .map((id) => tagsDoTime.find((t) => t.id === id))
        .filter((t): t is TagCatalogo => Boolean(t?.name)),
    [idsExibicao, tagsDoTime],
  )

  const disponiveis = useMemo(() => {
    const idsAplicadas = new Set(idsAtuais)
    const q = busca.trim().toLowerCase()
    return tagsDoTime
      .filter((t) => escopoAplica(t.scope, 'contact'))
      .filter((t) => !idsAplicadas.has(t.id))
      .filter((t) => !q || t.name.toLowerCase().includes(q))
      .slice(0, 20)
  }, [tagsDoTime, idsAtuais, busca])

  if (!contatoId) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 italic cursor-help">
            <Tag className="h-3 w-3" />
            sem base
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-56 text-[11px]">
          Sem registro na base de contatos ainda. As tags aparecem após o casamento do telefone com
          a base.
        </TooltipContent>
      </Tooltip>
    )
  }

  const gravar = async (novosIds: string[]) => {
    if (!podeEditar || salvando) return
    const anterior = idsAtuais
    setSalvando(true)
    onAlterado?.(novosIds) // otimista
    try {
      await pb.collection('contacts').update(contatoId, { tags: novosIds })
    } catch {
      onAlterado?.(anterior) // rollback
    } finally {
      setSalvando(false)
      setBusca('')
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1 min-w-0">
      {aplicadas.map((t) => (
        <span
          key={t.id}
          onClick={podeEditar ? () => setAberto(true) : undefined}
          className={podeEditar ? 'cursor-pointer' : undefined}
        >
          <Chip
            tag={t}
            // O × só em tags do PRÓPRIO registro: chip espelhada (tag de filho
            // na linha do pai) é só leitura — remove-se na ficha do filho.
            onRemover={
              podeEditar && idsAtuais.includes(t.id)
                ? () => void gravar(idsAtuais.filter((id) => id !== t.id))
                : undefined
            }
          />
        </span>
      ))}

      {podeEditar && (
        <Popover open={aberto} onOpenChange={setAberto}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="Aplicar tag"
              className="h-5 w-5 rounded-full border border-dashed border-slate-300 text-slate-400 hover:border-teal-400 hover:text-teal-600 flex items-center justify-center shrink-0"
            >
              <Plus className="h-3 w-3" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2" align="start">
            <Input
              autoFocus
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar tag…"
              className="h-8 text-xs"
            />
            <div className="mt-1.5 max-h-48 overflow-y-auto">
              {disponiveis.length === 0 ? (
                <p className="px-1 py-2 text-[11px] text-slate-400 italic">
                  {busca ? 'Nenhuma tag encontrada' : 'Todas as tags deste escopo já aplicadas'}
                </p>
              ) : (
                disponiveis.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void gravar([...idsAtuais, t.id])}
                    className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs hover:bg-slate-100"
                  >
                    <Chip tag={t} />
                  </button>
                ))
              )}
            </div>
          </PopoverContent>
        </Popover>
      )}

      {salvando && <Loader2 className="h-3 w-3 animate-spin text-slate-400" />}
    </div>
  )
}
