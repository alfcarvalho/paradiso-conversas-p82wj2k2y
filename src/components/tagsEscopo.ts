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
    if (!ids.length) {
      setIdsFilhos([])
      return
    }
    // O teamId vem do catálogo (carregarTagsDoTime sempre carrega o `team`).
    // Sem catálogo não há tags para espelhar — nada a carregar.
    const teamId = tagsDoTime.find((t) => t.team)?.team
    if (!teamId) {
      setIdsFilhos([])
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
