// ============================================================================
// SERVIÇO DO PAINEL TÉCNICO — contagem de coleções (Bloco 2) e filtros
// (Blocos 3 e 4)
// ============================================================================
// Serviço de LEITURA, sem estado e sem escrita. Não conhece a lista de
// coleções (ela vive em catalogoColecoes.ts) e nunca lança exceção para o
// componente: coleção sem acesso vem com total null e erro curto.
//
// A contagem usa uma listagem de 1 página com 1 item por coleção — o campo
// totalItems da resposta é o contador do próprio PocketBase, sem agregação
// nem paginação (docs/REGRAS.md §9).
//
// contarComFiltro (Bloco 4): mesma técnica, com filter na listagem; em erro
// devolve null (nunca lança). contarHistorico (Bloco 4, linhas de histórico)
// replica o MESMO filtro do hook r4_carga_contacts.js:210-220 — campo `data`
// do dia corrente (não existe "created" nessa coleção).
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

/**
 * Conta registros de uma coleção sob um filtro, via getList(1, 1, { filter }).
 * Em erro devolve null — nunca lança. Filtro vazio conta o total.
 */
export async function contarComFiltro(colecao: string, filtro: string): Promise<number | null> {
  try {
    const lista = await pb.collection(colecao).getList(1, 1, filtro ? { filter: filtro } : {})
    return lista.totalItems
  } catch (_) {
    return null
  }
}

/**
 * total = contarComFiltro('historico', '');
 * hoje  = contarComFiltro('historico', filtro de data do dia corrente no campo
 * `data` — o mesmo critério do hook R4, com os placeholders resolvidos para o
 * dia corrente (UTC) e o dia seguinte.
 */
export async function contarHistorico(): Promise<{
  total: number | null
  hoje: number | null
  filtroUsado: string
}> {
  const dia = new Date().toISOString().substring(0, 10)
  const amanha = new Date(Date.now() + 86_400_000).toISOString().substring(0, 10)
  const filtro = `data >= "${dia} 00:00:00.000Z" && data < "${amanha} 00:00:00.000Z"`
  const [total, hoje] = await Promise.all([
    contarComFiltro('historico', ''),
    contarComFiltro('historico', filtro),
  ])
  return { total, hoje, filtroUsado: filtro }
}
