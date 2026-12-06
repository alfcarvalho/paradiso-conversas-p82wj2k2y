// ============================================================================
// SERVIÇO DO PAINEL TÉCNICO — contagem de coleções (Bloco 2)
// ============================================================================
// Serviço de LEITURA, sem estado e sem escrita. Não conhece a lista de
// coleções (ela vive em catalogoColecoes.ts) e nunca lança exceção para o
// componente: coleção sem acesso vem com total null e erro curto.
//
// A contagem usa uma listagem de 1 página com 1 item por coleção — o campo
// totalItems da resposta é o contador do próprio PocketBase, sem agregação
// nem paginação (docs/REGRAS.md §9).
// ============================================================================

import pb from '@/lib/pocketbase/client'

export interface ContagemColecao {
  nome: string
  total: number | null
  erro: string | null
}

/** Conta os registros de cada coleção informada, uma chamada getList(1, 1) por nome. */
export async function contarColecoes(nomes: string[]): Promise<ContagemColecao[]> {
  const resultados = await Promise.allSettled(
    nomes.map(async (nome) => {
      const lista = await pb.collection(nome).getList(1, 1)
      return { nome, total: lista.totalItems, erro: null } as ContagemColecao
    }),
  )
  return resultados.map((r, i) => {
    if (r.status === 'fulfilled') return r.value
    const motivo = r.reason as { status?: number; message?: string } | undefined
    const bruto = motivo?.message || (motivo?.status != null ? String(motivo.status) : 'sem acesso')
    return { nome: nomes[i], total: null, erro: bruto.slice(0, 80) }
  })
}
