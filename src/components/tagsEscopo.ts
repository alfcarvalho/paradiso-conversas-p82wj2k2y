/**
 * Leitura de tags por ESCOPO (regra do usuário):
 *  - escopo 'contact' (tag de pai: "Responsável financeiro", "Pai", "Mãe")
 *    NUNCA aparece na ficha do aluno;
 *  - escopo 'student' (turma/turno/regular) PODE aparecer na ficha dos pais
 *    (espelho das tags dos filhos vinculados via students.parents);
 *  - escopo 'both' aparece nos dois.
 *
 * Só leitura/exibição: a ESCRITA continua no registro certo (contacts.tags /
 * students.tags) via TagsPessoa — nada aqui grava.
 */
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { escopoAplica } from '@/components/TagsPessoa'
import type { TagCatalogo, EscopoTag } from '@/components/TagsPessoa'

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

/**
 * Tags de escopo student+both dos FILHOS vinculados ao contato (students
 * vinculados por `parents` — campo já populado pelo hook familia_relacoes).
 * Usado no espelho visual da ficha do pai (só leitura, sem remover chip).
 */
export function useTagsFilhos(contatoId: string | null, tagsDoTime: TagCatalogo[]) {
  const [idsFilhos, setIdsFilhos] = useState<string[]>([])
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    let ativo = true
    if (!contatoId) {
      setIdsFilhos([])
      return
    }
    setCarregando(true)
    pb.collection('students')
      .getFullList<{ id: string; tags?: string[] }>({
        filter: `parents ?= "${contatoId}"`,
        fields: 'id,tags',
      })
      .then((filhos) => {
        if (!ativo) return
        const ids = new Set<string>()
        for (const f of filhos) {
          for (const id of f.tags || []) {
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
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [contatoId, tagsDoTime])

  return { idsFilhos, carregando }
}
