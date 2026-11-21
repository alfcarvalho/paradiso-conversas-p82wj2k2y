/**
 * Popover de GERÊNCIA MANUAL DE TAGS da conversa (botão "+", linha 2 do
 * cabeçalho da JanelaConversa).
 *
 * O que faz:
 *  - busca com autocomplete nas tags do time (excluindo as ocultas/mescladas
 *    pela 0076 — barreira `semTagsOcultas`);
 *  - adiciona/remove a tag na conversa gravando em deals.tags (idempotente:
 *    união sem duplicar; tag automática nunca é gravada/removida aqui);
 *  - cria tag nova (nome + cor de uma paleta) quando a busca não acha nada —
 *    botão 'Criar "X"' no rodapé;
 *  - tags AUTOMÁTICAS: visíveis na lista com selo ⚡, mas NÃO selecionáveis —
 *    gerenciadas pelas regras (Configurações > Regras de tags).
 */
import { useMemo, useState } from 'react'
import { Check, Loader2, Plus, Search, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { useToast } from '@/hooks/use-toast'
import {
  corDaTag,
  ehTagAutomatica,
  semTagsOcultas,
  type TagCompleta,
} from '@/services/tagsAutomaticas'
import type { Tag } from '@/types/crm'

const PALETA = [
  '#0EA5E9', // azul
  '#0D9488', // teal
  '#22C55E', // verde
  '#EAB308', // amarelo
  '#F59E0B', // âmbar
  '#F97316', // laranja
  '#EF4444', // vermelho
  '#EC4899', // rosa
  '#8B5CF6', // violeta
  '#64748B', // cinza
]

interface PopoverTagsProps {
  /** Todas as tags da conversa (automáticas + manuais) — as atuais vêm daqui. */
  tagsDaConversa: TagCompleta[]
  /** Catálogo de tags do time (coleção tags) — base da busca/autocomplete. */
  tagsDoTime: Tag[]
  /** Id do deal da conversa (gravação de deals.tags) — null = só visualizar. */
  dealId: string | null
  /** Recarrega as fontes de tags (chamado após criar/adicionar/remover). */
  onAlterado?: () => Promise<void> | void
}

export function PopoverTags({ tagsDaConversa, tagsDoTime, dealId, onAlterado }: PopoverTagsProps) {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [corNova, setCorNova] = useState(PALETA[0])
  const [ocupado, setOcupado] = useState(false)

  /** Nomes já aplicados na conversa (lowercase). */
  const nomesAplicados = useMemo(
    () => new Set(tagsDaConversa.map((t) => t.nome.toLowerCase())),
    [tagsDaConversa],
  )

  /** Catálogo do time sem ocultas/mescladas e sem duplicar automática+manual. */
  const catalogo = useMemo(() => {
    const vistos = new Set<string>()
    const saida: { id: string; nome: string; cor: string; automatica: boolean }[] = []
    for (const t of semTagsOcultas(tagsDoTime.map((x) => x.name || ''))) {
      const nome = t
      const chave = nome.toLowerCase()
      if (vistos.has(chave)) continue
      vistos.add(chave)
      saida.push({
        id: tagsDoTime.find((x) => (x.name || '').toLowerCase() === chave)?.id || '',
        nome,
        cor: corDaTag(nome, tagsDoTime, '#64748B'),
        automatica: ehTagAutomatica(nome),
      })
    }
    // Automáticas calculadas que ainda não existem como registro no time
    // (ex.: "Vespertino" recém-migrada) também aparecem na lista — mas só como
    // informativas (não selecionáveis).
    for (const t of tagsDaConversa) {
      if (t.automatica && !vistos.has(t.nome.toLowerCase())) {
        vistos.add(t.nome.toLowerCase())
        saida.push({ id: '', nome: t.nome, cor: t.cor, automatica: true })
      }
    }
    return saida.sort((a, b) => {
      if (a.automatica !== b.automatica) return a.automatica ? -1 : 1
      return a.nome.localeCompare(b.nome, 'pt-BR')
    })
  }, [tagsDoTime, tagsDaConversa])

  /** Resultado da busca (case/diacrítico-insensível, prefixo ou conteúdo). */
  const resultados = useMemo(() => {
    const q = busca
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    if (!q) return catalogo
    return catalogo.filter((t) =>
      t.nome
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(q),
    )
  }, [busca, catalogo])

  const criavel =
    busca.trim().length >= 2 &&
    !resultados.some((t) => t.nome.toLowerCase() === busca.trim().toLowerCase())

  /** União idempotente de ids (ordem estável, sem duplicar). */
  const unir = (atuais: string[], id: string) => (atuais.includes(id) ? atuais : [...atuais, id])

  /** Remove id mantendo os demais (dedup defensivo). */
  const tirar = (atuais: string[], id: string) => [...new Set(atuais.filter((x) => x !== id))]

  const gravar = async (novosIds: string[]) => {
    if (!dealId) return
    setOcupado(true)
    try {
      await pb.collection('deals').update(dealId, { tags: novosIds })
      await onAlterado?.()
    } catch (err: unknown) {
      toast({
        title: 'Erro ao salvar tag',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
      throw err
    } finally {
      setOcupado(false)
    }
  }

  const resolverOuCriar = async (nome: string, cor: string): Promise<string | null> => {
    const chave = nome.trim().toLowerCase()
    const existente = tagsDoTime.find((t) => (t.name || '').toLowerCase() === chave)
    if (existente) return existente.id
    const quem = 'Popover de tags'
    const criada = await pb.collection('tags').create({
      team: (tagsDoTime[0] as unknown as { team?: string })?.team || '',
      name: nome.trim(),
      description: '',
      color: cor,
      created_by_name: quem,
      updated_by_name: quem,
      clients_count: 0,
    })
    return criada.id
  }

  const adicionar = async (nome: string, cor?: string) => {
    if (!dealId || ocupado) return
    try {
      const id = await resolverOuCriar(nome, cor || PALETA[0])
      if (!id) return
      const deal = await pb.collection('deals').getOne(dealId)
      await gravar(unir([...(deal.tags || [])], id))
      setBusca('')
      toast({ title: 'Tag adicionada', description: `"${nome}" aplicada à conversa.` })
    } catch {
      /* toast de erro já mostrado em gravar/resolverOuCriar */
    }
  }

  const criar = async () => {
    if (!dealId || !criavel || ocupado) return
    await adicionar(busca.trim(), corNova)
  }

  const remover = async (nome: string) => {
    if (!dealId || ocupado) return
    const tag = tagsDoTime.find((t) => (t.name || '').toLowerCase() === nome.toLowerCase())
    if (!tag) return // automática sem registro: nada a remover em deals.tags
    try {
      const deal = await pb.collection('deals').getOne(dealId)
      await gravar(tirar([...(deal.tags || [])], tag.id))
      toast({ title: 'Tag removida', description: `"${nome}" saiu da conversa.` })
    } catch {
      /* toast de erro já mostrado em gravar */
    }
  }

  const linhaDesabilitada = (t: { automatica: boolean; id: string }) =>
    t.automatica || !dealId || (t.id ? false : true)

  return (
    <div className="w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar ou criar tag…"
          autoFocus
          className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2 text-xs outline-none placeholder:text-slate-400 focus:border-teal-400 focus:bg-white"
        />
      </div>

      <div className="mt-2 max-h-56 overflow-y-auto">
        {resultados.length === 0 && !criavel && (
          <p className="px-1 py-3 text-center text-xs text-slate-400">Nenhuma tag encontrada.</p>
        )}
        <div className="flex flex-col gap-0.5">
          {resultados.map((t) => {
            const aplicada = nomesAplicados.has(t.nome.toLowerCase())
            const desabilitada = linhaDesabilitada(t)
            return (
              <button
                key={t.id || t.nome}
                type="button"
                disabled={desabilitada || ocupado}
                onClick={() => (aplicada ? remover(t.nome) : adicionar(t.nome))}
                title={
                  t.automatica
                    ? 'Gerenciada automaticamente — regras em Configurações > Regras de tags'
                    : aplicada
                      ? 'Clique para remover da conversa'
                      : 'Clique para adicionar à conversa'
                }
                className={cn(
                  'flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors',
                  desabilitada ? 'cursor-default' : 'hover:bg-slate-100',
                )}
              >
                <span
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: t.cor || '#64748B' }}
                />
                <span className="min-w-0 flex-1 truncate text-slate-700">{t.nome}</span>
                {t.automatica && (
                  <Zap className="h-3 w-3 shrink-0 text-amber-500" aria-label="Tag automática" />
                )}
                {aplicada && <Check className="h-3.5 w-3.5 shrink-0 text-teal-600" />}
              </button>
            )
          })}
        </div>
      </div>

      {criavel && (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <p className="px-1 pb-1.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Criar tag nova
          </p>
          <div className="flex flex-wrap gap-1 px-1 pb-2">
            {PALETA.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Cor ${hex}`}
                onClick={() => setCorNova(hex)}
                className={cn(
                  'h-4 w-4 rounded-full transition-transform',
                  corNova === hex && 'ring-2 ring-slate-400 ring-offset-1',
                )}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <button
            type="button"
            disabled={ocupado || !dealId}
            onClick={criar}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-2 py-1.5 text-xs font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
          >
            {ocupado ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Criar "{busca.trim()}"
          </button>
        </div>
      )}

      {!dealId && (
        <p className="mt-2 px-1 text-[10px] text-slate-400">
          Esta conversa não tem negócio vinculado — as tags automáticas não podem ser alteradas.
        </p>
      )}
    </div>
  )
}
