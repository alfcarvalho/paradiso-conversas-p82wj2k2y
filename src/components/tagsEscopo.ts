/**
 * Leitura de tags por ESCOPO (regra do usuário):
 *  - escopo 'contact' (tag de pai: "Responsável financeiro", "Pai", "Mãe")
 *    NUNCA aparece na ficha do aluno;
 *  - escopo 'student' (turma/turno/regular) PODE aparecer na ficha dos pais
 *    (espelho das tags dos filhos via students.parents);
 *  - escopo 'both' aparece nos dois.
 *
 * Só leitura/exibição: a ESCRITA continua no registro certo (contacts.tags /
 * students.tags) via TagsPessoa — nada aqui grava.
 *
 * ⚠️ A consulta do espelho é ÚNICA por carga de tela: todos os students do
 * time numa chamada (`team =`), e o espelho de cada pai é resolvido em
 * memória. NUNCA uma query por linha — a rajada de N queries `parents ?=`
 * (uma por linha de /contatos) batia no rate limit (429 em massa) e, mesmo
 * quando passava, não casava: as tags dos filhos nunca apareciam (caso
 * Vanessa/Alfredo, 23/11/2026).
 */
import { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { escopoAplica } from '@/components/TagsPessoa'
import type { TagCatalogo, EscopoTag } from '@/components/TagsPessoa'
import type { TagCompleta } from '@/services/tagsAutomaticas'

/** Mínimo necessário de um student para o espelho (por contato). */
export interface AlunoEspelho {
  id: string
  nome: string
  parents: string[]
  tags: string[]
}

interface StudentMinimo {
  id: string
  full_name?: string
  first_name?: string
  tags?: unknown
  parents?: unknown
  team?: string
}

let cacheEspelho: { teamId: string; alunos: AlunoEspelho[]; em: number } | null = null
let carregandoEspelho: Promise<AlunoEspelho[]> | null = null

/** TTL do cache: evita espelho velho depois de editar tags do aluno em /alunos. */
const TTL_MS = 60_000

/** Força nova leitura dos students na próxima carga de tela. */
export function invalidarEspelhoFilhos(): void {
  cacheEspelho = null
  carregandoEspelho = null
}

/**
 * Todos os students do time (id + parents + tags) numa ÚNICA query, com cache
 * curto compartilhado entre as linhas/telas da mesma navegação.
 */
export async function alunosDoTime(teamId: string): Promise<AlunoEspelho[]> {
  if (cacheEspelho && cacheEspelho.teamId === teamId && Date.now() - cacheEspelho.em < TTL_MS) {
    return cacheEspelho.alunos
  }
  if (carregandoEspelho) return carregandoEspelho
  carregandoEspelho = pb
    .collection('students')
    .getFullList<StudentMinimo>({
      // `team =` é filtro simples (sempre casou); o vínculo pai↔filho é
      // resolvido em memória — `parents ?=` NÃO casa em leitura neste backend
      // (200 com lista vazia, provado 23/11/2026: o mesmo registro casava com
      // `~` e não com `?=`).
      filter: `team = "${teamId}"`,
      fields: 'id,full_name,first_name,tags,parents,team',
    })
    .then((alunos) => {
      const saida: AlunoEspelho[] = alunos.map((a) => ({
        id: a.id,
        nome: a.full_name || a.first_name || 'Aluno',
        parents: Array.isArray(a.parents) ? (a.parents as unknown[]).map(String) : [],
        tags: Array.isArray(a.tags) ? (a.tags as unknown[]).map(String) : [],
      }))
      cacheEspelho = { teamId, alunos: saida, em: Date.now() }
      carregandoEspelho = null
      return saida
    })
    .catch((err) => {
      carregandoEspelho = null
      throw err
    })
  return carregandoEspelho
}

/** Normaliza o(s) id(s) de contato do chamador (string, lista ou null). */
function normalizarIds(idsContatos: string | string[] | null | undefined): string[] {
  if (!idsContatos) return []
  if (Array.isArray(idsContatos)) return idsContatos.filter(Boolean)
  return [idsContatos]
}

/**
 * Ids de tag de escopo student+both dos filhos vinculados ao(s) contato(s) —
 * versão assíncrona (para hooks que já têm catálogo e contato). Comparte o
 * cache da query única.
 */
export async function idsTagsDosFilhos(
  idsContatos: string | string[] | null | undefined,
  tagsDoTime: TagCatalogo[],
): Promise<string[]> {
  const ids = normalizarIds(idsContatos)
  if (!ids.length) return []
  const teamId = tagsDoTime.find((t) => t.team)?.team
  if (!teamId) return []
  const alunos = await alunosDoTime(teamId)
  const idsSaida = new Set<string>()
  for (const a of alunos) {
    if (!a.parents.some((p) => ids.includes(p))) continue
    for (const id of a.tags) {
      const tag = tagsDoTime.find((t) => t.id === id)
      if (tag && escopoAplica(tag.scope, 'student')) idsSaida.add(id)
    }
  }
  return [...idsSaida]
}

/**
 * Tags de escopo student+both dos FILHOS vinculados ao(s) contato(s) — uma
 * query de students por tela, resolvido em memória por `parents`. Usado no
 * espelho visual da ficha/linha do pai (só leitura, sem remover chip).
 *
 * Aceita um id, uma lista de ids ou null (compatível com os 3 chamadores).
 */
export function useTagsFilhos(
  idsContatos: string | string[] | null | undefined,
  tagsDoTime: TagCatalogo[],
) {
  // Chave estável: evita re-efeito a cada render (a lista é recriada).
  const chave = useMemo(() => normalizarIds(idsContatos).join(','), [idsContatos])
  const [idsFilhos, setIdsFilhos] = useState<string[]>([])

  useEffect(() => {
    let ativo = true
    const ids = chave ? chave.split(',') : []
    // Limpa SEM trocar a referência quando já está vazio: setar um [] novo a
    // cada execução re-renderiza e, com dependência instável, vira loop.
    if (!ids.length) {
      setIdsFilhos((atual) => (atual.length === 0 ? atual : []))
      return
    }
    // O teamId vem do catálogo (carregarTagsDoTime sempre carrega o `team`).
    // Sem catálogo não há tags para espelhar — nada a carregar.
    const teamId = tagsDoTime.find((t) => t.team)?.team
    if (!teamId) {
      setIdsFilhos((atual) => (atual.length === 0 ? atual : []))
      return
    }
    alunosDoTime(teamId)
      .then((alunos) => {
        if (!ativo) return
        const ids = new Set<string>()
        for (const a of alunos) {
          if (!a.parents.some((p) => chave.split(',').includes(p))) continue
          for (const id of a.tags) {
            const tag = tagsDoTime.find((t) => t.id === id)
            // Só escopo student+both sobe para a ficha do pai; tags de pai
            // aplicadas por engano no filho nunca espelham.
            if (tag && escopoAplica(tag.scope, 'student')) ids.add(id)
          }
        }
        setIdsFilhos([...ids])
      })
      .catch(() => {
        if (ativo) setIdsFilhos([])
      })
    return () => {
      ativo = false
    }
  }, [chave, tagsDoTime])

  return { idsFilhos }
}

/**
 * Filtra ids de tag pelos que se aplicam ao escopo dado. Id sem correspondência
 * no catálogo (ou catálogo ainda carregando) é mantido — nunca esconde tag por
 * falta de informação.
 */
export function idsPorEscopo(
  ids: string[],
  tagsDoTime: TagCatalogo[],
  escopo: EscopoTag,
): string[] {
  if (!ids.length) return ids
  return ids.filter((id) => {
    const tag = tagsDoTime.find((t) => t.id === id)
    return !tag || escopoAplica(tag.scope, escopo)
  })
}

// ---------------------------------------------------------------------------
// Espelho ROTULADO por filho (opção B do usuário, pós-Run 9): as tags de
// escopo student dos filhos não se misturam às tags do contato — aparecem em
// seção própria "Tags dos alunos", agrupadas POR FILHO, tanto na ficha
// (FichaContato) quanto na conversa (lista/cabeçalho de /conversas).
// MESMA FONTE nos dois lados: a carga única e cacheada de students
// (alunosDoTime) com casamento em memória por `parents` — nunca query por
// linha (filtro relacional `parents ?=` não casa em leitura neste backend).
// ---------------------------------------------------------------------------

/** Grupo de tags de UM filho, pronto para exibição (seção "Tags dos alunos"). */
export interface TagAlunoExibicao {
  alunoId: string
  /** Primeiro nome do filho — rótulo do grupo (ex.: "Antônio:"). */
  nome: string
  tags: TagCompleta[]
}

/** Primeiro nome ("Antônio de Assis" → "Antônio") para o rótulo por filho. */
export function primeiroNome(nome: string): string {
  return (nome || '').trim().split(/\s+/)[0] || ''
}

/**
 * Grupos de tags POR FILHO de um conjunto de contatos: os students vêm da
 * carga única cacheada (alunosDoTime) e o vínculo é resolvido em memória por
 * `parents`. Filho SEM tag não gera grupo; tag de escopo contato aplicada por
 * engano no aluno não espelha; nome repetido no mesmo filho entra uma vez.
 */
export function gruposTagsDosFilhos(
  idsContatos: string[],
  alunos: AlunoEspelho[],
  tagsDoTime: TagCatalogo[],
): TagAlunoExibicao[] {
  if (!idsContatos.length) return []
  const saida: TagAlunoExibicao[] = []
  for (const a of alunos) {
    if (!a.parents.some((p) => idsContatos.includes(p))) continue
    const tags: TagCompleta[] = []
    const vistos = new Set<string>()
    for (const id of a.tags) {
      const tag = tagsDoTime.find((t) => t.id === id)
      const nome = tag?.name || ''
      if (!nome || vistos.has(nome.toLowerCase())) continue
      if (!escopoAplica(tag?.scope, 'student')) continue
      vistos.add(nome.toLowerCase())
      tags.push({ nome, cor: tag?.color || '#64748B', automatica: false })
    }
    if (tags.length > 0) saida.push({ alunoId: a.id, nome: primeiroNome(a.nome), tags })
  }
  return saida
}

/**
 * Versão reativa da carga única de students (MESMO cache compartilhado):
 * devolve os alunos do time prontos para o casamento em memória
 * (gruposTagsDosFilhos). Usado pela LISTA de /conversas — uma query por tela,
 * nunca por linha.
 */
export function useAlunosDoTime(teamId: string | undefined) {
  const [alunos, setAlunos] = useState<AlunoEspelho[]>([])
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    let ativo = true
    if (!teamId) {
      setAlunos([])
      setPronto(true)
      return
    }
    setPronto(false)
    alunosDoTime(teamId)
      .then((a) => {
        if (!ativo) return
        setAlunos(a)
        setPronto(true)
      })
      .catch(() => {
        if (!ativo) return
        setAlunos([])
        setPronto(true)
      })
    return () => {
      ativo = false
    }
  }, [teamId])

  return { alunos, pronto }
}

/**
 * Versão reativa para a ficha: mesmos grupos de gruposTagsDosFilhos, lidos do
 * cache compartilhado (uma única query de students por time / 60s de TTL).
 */
export function useGruposTagsFilhos(
  idsContatos: string | string[] | null | undefined,
  tagsDoTime: TagCatalogo[],
) {
  // Chave estável: evita re-efeito a cada render (a lista é recriada).
  const chave = useMemo(() => normalizarIds(idsContatos).join(','), [idsContatos])
  const [grupos, setGrupos] = useState<TagAlunoExibicao[]>([])
  /** true enquanto a carga do cache de students corre (spinner do consumidor). */
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    let ativo = true
    const ids = chave ? chave.split(',') : []
    const teamId = tagsDoTime.find((t) => t.team)?.team
    if (!ids.length || !teamId) {
      // Sem trocar a referência quando já está vazio (evita loop de render).
      setGrupos((atual) => (atual.length === 0 ? atual : []))
      setCarregando(false)
      return
    }
    setCarregando(true)
    alunosDoTime(teamId)
      .then((alunos) => {
        if (!ativo) return
        setGrupos(gruposTagsDosFilhos(ids, alunos, tagsDoTime))
        setCarregando(false)
      })
      .catch(() => {
        if (!ativo) return
        setGrupos([])
        setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [chave, tagsDoTime])

  return { grupos, carregando }
}
