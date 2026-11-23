/**
 * TagsPessoa — popover reutilizável de tags do time sobre um registro
 * (`contacts` ou `students`).
 *
 * - Catálogo: registros REAIS da coleção `tags` (campo scope: contact |
 *   student | both), nunca strings. Filtrado pelo escopo alvo.
 * - Escrita: campo `tags` (multi-relação p/ tags) do registro alvo.
 * - Permissão: aplicar/remover é admin-only; quem não é admin só vê.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Plus, X } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { TagScope } from '@/types/crm'

/** Forma mínima que o componente manuseia (Tag do CRM sem metadados PocketBase). */
export type TagCatalogo = {
  id: string
  name: string
  color?: string
  scope?: TagScope | string
  team?: string
}

export type EscopoTag = 'contact' | 'student'

/** Uma tag vale para um escopo quando o escopo dela casa OU está vazio
 * (tags antigas sem escopo — tratadas como 'both'). */
export const escopoAplica = (scopeTag: string | undefined | null, escopo: EscopoTag): boolean =>
  !scopeTag || scopeTag === escopo || scopeTag === 'both'

/**
 * Carrega o catálogo de tags do time (registros reais, com id/name/cor/scope).
 * Passar `escopo` filtra para o que se aplica a contact/student/both.
 */
export async function carregarTagsDoTime(
  teamId: string,
  escopo?: EscopoTag,
): Promise<TagCatalogo[]> {
  const registros = await pb.collection('tags').getFullList<{
    id: string
    name?: string
    nome?: string
    color?: string
    cor?: string
    scope?: string
    team?: string
  }>({
    filter: `team = '${teamId}'`,
    sort: 'name',
  })
  return registros
    .map(
      (r): TagCatalogo => ({
        id: r.id,
        name: r.name || r.nome || '',
        color: r.color || r.cor,
        scope: (r.scope || 'both') as TagCatalogo['scope'],
        team: r.team,
      }),
    )
    .filter((t) => t.name)
    .filter((t) => !escopo || escopoAplica(t.scope, escopo))
}

/** Cor da tag em CSS (hex direto ou classe utilitária do ChipTag existente). */
const corFundo = (tag: TagCatalogo): string => {
  const cor = (tag.color || '').trim()
  return cor.startsWith('#') || cor.startsWith('rgb') ? cor : ''
}

/** Chip colorido da tag (cor real da coleção tags) com remoção opcional. */
export const Chip: React.FC<{ tag: TagCatalogo; onRemover?: () => void }> = ({
  tag,
  onRemover,
}) => (
  <span
    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
    style={
      corFundo(tag)
        ? { backgroundColor: corFundo(tag), color: '#fff', borderColor: corFundo(tag) }
        : undefined
    }
  >
    {!corFundo(tag) && (
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: tag.color || 'currentColor' }}
      />
    )}
    {tag.name}
    {onRemover && (
      <button
        type="button"
        onClick={(e) => {
          // O × não pode acionar o clique do chip (ex.: abrir o popover
          // quando o chip é o gatilho do popover numa linha de tabela).
          e.stopPropagation()
          onRemover()
        }}
        className="ml-0.5 rounded-full p-0.5 hover:bg-black/15"
        title="Remover tag"
      >
        <X className="h-3 w-3" />
      </button>
    )}
  </span>
)

interface TagsPessoaProps {
  escopo: EscopoTag
  /** Coleção alvo: 'contacts' ou 'students'. */
  colecao: 'contacts' | 'students'
  registroId: string
  /** Ids de tag já aplicados no registro (campo `tags`). */
  idsAtuais: string[]
  /** Lista só de EXIBIÇÃO (opcional) — filtro por escopo na tela. A escrita
      continua SEMPRE pelo idsAtuais completo: filtrar aqui não apaga tags
      escondidas do registro (leitura por escopo nunca altera dados). */
  idsExibicao?: string[]
  /** Catálogo de tags do time (registros reais da coleção tags). */
  tagsDoTime: TagCatalogo[]
  /** Somente admin aplica/remove; não-admin apenas visualiza. */
  podeEditar: boolean
  /** Notifica o pai com o novo array de ids (para state local otimista). */
  onAlterado?: (novosIds: string[]) => void
}

interface TagDeFilho {
  aluno: string
  tags: TagCatalogo[]
}

export const TagsPessoa: React.FC<TagsPessoaProps> = ({
  escopo,
  colecao,
  registroId,
  idsAtuais,
  idsExibicao,
  tagsDoTime,
  podeEditar,
  onAlterado,
}) => {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [salvando, setSalvando] = useState(false)

  const aplicadas = useMemo(
    () =>
      (idsExibicao ?? idsAtuais)
        .map((id) => tagsDoTime.find((t) => t.id === id))
        .filter((t): t is TagCatalogo => Boolean(t?.name)),
    [idsExibicao, idsAtuais, tagsDoTime],
  )

  const disponiveis = useMemo(() => {
    const idsAplicadas = new Set(idsAtuais)
    const q = busca.trim().toLowerCase()
    return tagsDoTime
      .filter((t) => escopoAplica(t.scope, escopo))
      .filter((t) => !idsAplicadas.has(t.id))
      .filter((t) => !q || t.name.toLowerCase().includes(q))
      .slice(0, 20)
  }, [tagsDoTime, idsAtuais, busca, escopo])

  // Evita condizir com estado obsoleto depois que o pai substitui idsAtuais.
  const gravandoRef = useRef(false)

  useEffect(() => {
    gravandoRef.current = false
  }, [registroId])

  const gravar = async (novosIds: string[]) => {
    if (!podeEditar || salvando) return
    const anterior = idsAtuais
    setSalvando(true)
    gravandoRef.current = true
    onAlterado?.(novosIds) // otimista
    try {
      await pb.collection(colecao).update(registroId, { tags: novosIds })
    } catch {
      onAlterado?.(anterior) // rollback
    } finally {
      setSalvando(false)
      setBusca('')
    }
  }

  const aplicar = (tag: TagCatalogo) => gravar([...idsAtuais, tag.id])
  const remover = (tag: TagCatalogo) => gravar(idsAtuais.filter((id) => id !== tag.id))

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {aplicadas.length === 0 && (
          <span className="text-[11px] text-slate-400 italic">Nenhuma tag aplicada</span>
        )}
        {aplicadas.map((t) => (
          <Chip
            key={t.id}
            tag={t}
            // O × só em tags do PRÓPRIO registro: chip espelhado (tag de
            // filho na ficha do pai) é só leitura — remove-se na ficha dele.
            onRemover={podeEditar && idsAtuais.includes(t.id) ? () => void remover(t) : undefined}
          />
        ))}
        {salvando && <Loader2 className="h-3 w-3 animate-spin text-slate-400" />}
      </div>

      {podeEditar && (
        <Popover open={aberto} onOpenChange={setAberto}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] gap-1">
              <Plus className="h-3 w-3" />
              Aplicar tag
            </Button>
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
                    onClick={() => void aplicar(t)}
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
    </div>
  )
}

/** Hook: busca os students vinculados ao contato (pai via parent_contact). */
export function useTagsDaFamilia(contatoId: string | null, tagsDoTime: TagCatalogo[]) {
  const [filhos, setFilhos] = useState<TagDeFilho[]>([])
  const [tagsContato, setTagsContato] = useState<string[]>([])
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    let cancelado = false
    if (!contatoId) {
      setFilhos([])
      setTagsContato([])
      return
    }
    setCarregando(true)
    ;(async () => {
      try {
        // Filtro de relação DIRETO pelo id — para vazio usar `null`, nunca `!=''`
        // (dá 400 na API do PocketBase).
        const contato = await pb.collection('contacts').getOne<{ tags?: string[] }>(contatoId)
        const lista = await pb
          .collection('students')
          .getFullList<{ id: string; full_name?: string; first_name?: string; tags?: string[] }>({
            filter: `parent_contact = "${contatoId}"`,
            fields: 'id,full_name,first_name,tags',
          })
        if (!cancelado) {
          setTagsContato(contato.tags || [])
          setFilhos(
            lista.map((s) => ({
              aluno: s.full_name || s.first_name || 'Aluno',
              tags: (s.tags || [])
                .map((id) => tagsDoTime.find((t) => t.id === id))
                .filter((t): t is TagCatalogo => Boolean(t?.name)),
            })),
          )
        }
      } catch {
        if (!cancelado) {
          setTagsContato([])
          setFilhos([])
        }
      } finally {
        if (!cancelado) setCarregando(false)
      }
    })()
    return () => {
      cancelado = true
    }
  }, [contatoId, tagsDoTime])

  return { filhos, tagsContato, carregando }
}
