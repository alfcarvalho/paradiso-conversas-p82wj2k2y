/**
 * useTagsPessoaConversa — tags da PESSOA para o cabeçalho da conversa.
 *
 * Modelo-pessoa (decisão permanente): tags pertencem a PESSOAS — registros
 * canônicos `contacts` e `students` — nunca a deals/conversas. Este hook
 * resolve o contato canônico da conversa pelo TELEFONE (chaveTelefone +
 * chavesCasam, mesmos critérios do useNomesContatos) e os alunos vinculados
 * (students.parents), e lê/escreve o campo `tags` desses registros.
 *
 * Escopo (coleção tags, campo scope: contact | student | both; vazio = both,
 * via escopoAplica):
 *  - contact/both → grava em contacts.tags do contato canônico;
 *  - student/both → grava em students.tags de CADA aluno vinculado (tags de
 *    turma caem no aluno). Sem aluno vinculado, tags de escopo student não
 *    são oferecidas.
 *
 * NADA é gravado em deals.tags aqui (gravação do cabeçalho em deals removida).
 * As chips atualizam na hora: o hook guarda os ids localmente e atualiza o
 * estado logo após gravar (sem exigir reabrir a conversa).
 *
 * Edição de tags é ADMIN-only — quem controla é o chamador (JanelaConversa,
 * via useAuth); o hook só executa quando chamado.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { useToast } from '@/hooks/use-toast'
import { escopoAplica } from '@/components/TagsPessoa'
import { alunosDoTime } from '@/components/tagsEscopo'
import { chaveTelefone, chavesCasam } from '@/lib/telefone'
import { ehTagAutomatica, type TagCompleta } from '@/services/tagsAutomaticas'

/** Tag do catálogo com os campos que este hook precisa (registro da coleção tags). */
export type TagComEscopo = {
  id: string
  name?: string
  color?: string
  scope?: string
  team?: string
}

export interface AlunoTags {
  id: string
  nome: string
  ids: string[]
}

/**
 * Dedup de várias fontes de tags por nome (case-insensitive). Quando o mesmo
 * nome existe como automática e manual, vence a AUTOMÁTICA (chip com selo,
 * sem "×" — quem gerencia é a regra, não a pessoa).
 */
export function dedupTagsPorNome(listas: TagCompleta[][]): TagCompleta[] {
  const mapa = new Map<string, TagCompleta>()
  for (const lista of listas) {
    for (const t of lista) {
      const chave = (t.nome || '').toLowerCase()
      const atual = mapa.get(chave)
      if (!atual || (!atual.automatica && t.automatica)) mapa.set(chave, t)
    }
  }
  return [...mapa.values()]
}

interface ContatoRegistro {
  id: string
  phones: unknown
  tags?: string[]
}

interface AlunoRegistro {
  id: string
  full_name?: string
  first_name?: string
  tags?: string[]
}

export function useTagsPessoaConversa(
  teamId: string | undefined,
  telefone: string | undefined,
  tagsDoTime: TagComEscopo[],
) {
  const { toast } = useToast()
  const [contatoId, setContatoId] = useState<string | null>(null)
  const [idsContato, setIdsContato] = useState<string[]>([])
  const [alunos, setAlunos] = useState<AlunoTags[]>([])
  /** Tags criadas agora no popover — entram no catálogo local na hora. */
  const [criadas, setCriadas] = useState<TagComEscopo[]>([])
  const [pronto, setPronto] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let cancelado = false
    if (!teamId || !telefone) {
      setContatoId(null)
      setIdsContato([])
      setAlunos([])
      setPronto(true)
      return
    }
    setPronto(false)
    ;(async () => {
      try {
        // Casamento por telefone: últimos 8 dígitos (phones é json de strings —
        // a API não consulta dentro do array no filtro).
        const chave = chaveTelefone(telefone)
        const contatos = await pb.collection('contacts').getFullList<ContatoRegistro>({
          filter: `team = "${teamId}"`,
          batch: 500,
        })
        let achado: ContatoRegistro | null = null
        for (const c of contatos) {
          const phones = Array.isArray(c.phones) ? c.phones : []
          for (const tel of phones) {
            if (chavesCasam(String(tel), chave)) {
              achado = c
              break
            }
          }
          if (achado) break
        }
        if (cancelado) return
        setContatoId(achado?.id ?? null)
        setIdsContato(Array.isArray(achado?.tags) ? achado!.tags.map(String) : [])
        if (!achado) {
          setAlunos([])
          setPronto(true)
          return
        }
        // Alunos vinculados ao responsável via `parents` (lista de ids de
        // contatos, populada pelo hook familia_relacoes — `parent_contact` não
        // existe em students) — recebem tags de escopo student/both (turma,
        // turno). Query ÚNICA por time + resolução em memória: `parents ?=`
        // NÃO casa em leitura neste backend (200 com lista vazia, provado
        // 23/11/2026) — o filtro pelo contato é feito aqui no cliente.
        const todos = await alunosDoTime(teamId)
        if (cancelado) return
        setAlunos(
          todos
            .filter((s) => s.parents.includes(achado!.id))
            .map((s) => ({ id: s.id, nome: s.nome, ids: s.tags })),
        )
        setPronto(true)
      } catch {
        if (!cancelado) {
          setContatoId(null)
          setIdsContato([])
          setAlunos([])
          setPronto(true)
        }
      }
    })()
    return () => {
      cancelado = true
    }
  }, [teamId, telefone])

  const catalogo = useMemo<TagComEscopo[]>(() => [...tagsDoTime, ...criadas], [tagsDoTime, criadas])

  const tagPorId = useMemo(() => {
    const m = new Map<string, TagComEscopo>()
    for (const t of catalogo) m.set(t.id, t)
    return m
  }, [catalogo])

  /** Tags MANUAIS da pessoa (contato + alunos), como chips do cabeçalho. */
  const tagsPessoa = useMemo<TagCompleta[]>(() => {
    const vistos = new Set<string>()
    const saida: TagCompleta[] = []
    const empurrar = (id: string) => {
      const t = tagPorId.get(id)
      const nome = t?.name || ''
      if (!nome) return
      const chave = nome.toLowerCase()
      if (vistos.has(chave)) return
      vistos.add(chave)
      saida.push({ nome, cor: t?.color || '#64748B', automatica: ehTagAutomatica(nome) })
    }
    for (const id of idsContato) empurrar(id)
    for (const a of alunos) for (const id of a.ids) empurrar(id)
    return saida
  }, [idsContato, alunos, tagPorId])

  /**
   * Grava a tag nos registros certos pelo escopo. Sem duplicar id (união).
   * Atualiza o estado local na hora — a chip aparece imediatamente.
   */
  const gravarTag = useCallback(
    async (tag: TagComEscopo) => {
      const alvoContato = escopoAplica(tag.scope, 'contact')
      const alvoAlunos = alunos.length > 0 && escopoAplica(tag.scope, 'student')
      if (!alvoContato && !alvoAlunos) {
        toast({
          title: 'Tag não aplicada',
          description: `"${tag.name}" é de escopo aluno e esta conversa não tem aluno vinculado.`,
        })
        return
      }
      if (alvoContato && contatoId && !idsContato.includes(tag.id)) {
        const novos = [...idsContato, tag.id]
        await pb.collection('contacts').update(contatoId, { tags: novos })
        setIdsContato(novos)
      }
      if (alvoAlunos) {
        for (const a of alunos) {
          if (a.ids.includes(tag.id)) continue
          const novos = [...a.ids, tag.id]
          await pb.collection('students').update(a.id, { tags: novos })
          setAlunos((prev) => prev.map((x) => (x.id === a.id ? { ...x, ids: novos } : x)))
        }
      }
    },
    [alunos, contatoId, idsContato, toast],
  )

  const aplicar = useCallback(
    async (nome: string, tagForcada?: TagComEscopo) => {
      if (ocupado) return
      const tag =
        tagForcada ||
        catalogo.find((t) => (t.name || '').toLowerCase() === nome.trim().toLowerCase())
      if (!tag || !tag.id) return
      setOcupado(true)
      try {
        await gravarTag(tag)
      } catch (err: unknown) {
        toast({
          title: 'Erro ao salvar tag',
          description: getErrorMessage(err),
          variant: 'destructive',
        })
      } finally {
        setOcupado(false)
      }
    },
    [ocupado, catalogo, gravarTag, toast],
  )

  const remover = useCallback(
    async (nome: string) => {
      if (ocupado) return
      const tag = catalogo.find((t) => (t.name || '').toLowerCase() === nome.trim().toLowerCase())
      if (!tag || !tag.id) return
      setOcupado(true)
      try {
        // Remove de ONDE a tag estiver (contato e/ou alunos) — o cabeçalho
        // mostra uma chip única por nome; o "×" tira do registro-pessoa.
        if (contatoId && idsContato.includes(tag.id)) {
          const novos = idsContato.filter((x) => x !== tag.id)
          await pb.collection('contacts').update(contatoId, { tags: novos })
          setIdsContato(novos)
        }
        for (const a of alunos) {
          if (!a.ids.includes(tag.id)) continue
          const novos = a.ids.filter((x) => x !== tag.id)
          await pb.collection('students').update(a.id, { tags: novos })
          setAlunos((prev) => prev.map((x) => (x.id === a.id ? { ...x, ids: novos } : x)))
        }
      } catch (err: unknown) {
        toast({
          title: 'Erro ao remover tag',
          description: getErrorMessage(err),
          variant: 'destructive',
        })
      } finally {
        setOcupado(false)
      }
    },
    [ocupado, catalogo, contatoId, idsContato, alunos, toast],
  )

  /** Cria a tag no catálogo do time (scope 'both') e aplica em seguida. */
  const criar = useCallback(
    async (nome: string, cor: string) => {
      if (ocupado || !teamId) return
      const nomeLimpo = nome.trim()
      if (!nomeLimpo) return
      const existente = catalogo.find(
        (t) => (t.name || '').toLowerCase() === nomeLimpo.toLowerCase(),
      )
      if (existente) {
        await aplicar(nomeLimpo)
        return
      }
      setOcupado(true)
      let criada: TagComEscopo | null = null
      try {
        criada = await pb.collection('tags').create<TagComEscopo>({
          team: teamId,
          name: nomeLimpo,
          description: '',
          color: cor,
          scope: 'both',
          created_by_name: 'Popover de tags',
          updated_by_name: 'Popover de tags',
          clients_count: 0,
        })
        setCriadas((prev) => (prev.some((t) => t.id === criada!.id) ? prev : [...prev, criada!]))
      } catch (err: unknown) {
        toast({
          title: 'Erro ao criar tag',
          description: getErrorMessage(err),
          variant: 'destructive',
        })
      } finally {
        setOcupado(false)
      }
      if (criada) await gravarTag(criada)
    },
    [ocupado, teamId, catalogo, aplicar, gravarTag, toast],
  )

  return {
    pronto,
    contatoId,
    temAluno: alunos.length > 0,
    nomesAlunos: alunos.map((a) => a.nome),
    tagsPessoa,
    ocupado,
    aplicar,
    remover,
    criar,
  }
}
