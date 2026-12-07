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
/**
 * Contagem de "contatos com telefone" FEITA REGISTRO A REGISTRO, sem filtro de
 * servidor: o campo phones de contacts é json (0082_contacts_base_canonica.js)
 * e o filtro `phones != ""` devolveu valores implausíveis. Baixa a lista com
 * getFullList('contacts', { fields: 'id,phones' }) e conta na mão, aceitando os
 * três formatos possíveis do campo: array com ao menos um item não vazio,
 * string não vazia ou objeto com valores. Em erro devolve null — nunca lança.
 */
export async function contarContatosComTelefone(): Promise<{
  comTelefone: number | null
  total: number | null
  erro: string | null
}> {
  try {
    const registros = await pb.collection('contacts').getFullList({
      fields: 'id,phones',
    })
    let comTelefone = 0
    for (const reg of registros) {
      const v: unknown = reg.phones
      if (v === null || v === undefined) continue
      if (Array.isArray(v)) {
        if (v.some((item) => String(item ?? '').trim() !== '')) comTelefone++
      } else if (typeof v === 'string') {
        if (v.trim() !== '') comTelefone++
      } else if (typeof v === 'object') {
        const valores = Object.values(v as Record<string, unknown>)
        if (valores.some((item) => String(item ?? '').trim() !== '')) comTelefone++
      }
    }
    return { comTelefone, total: registros.length, erro: null }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { comTelefone: null, total: null, erro: msg.slice(0, 80) }
  }
}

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

// ============================================================================
// lerContagens — resposta única do hook tecnico_contagens.js
// (GET /backend/v1/tecnico/contagens, servidor, somente leitura). Mesmo
// mecanismo de backupService (src/services/backupService.ts:62): fetch contra
// pb.baseUrl com Authorization do authStore. Em erro de rede ou status != 200
// devolve ok=false com a mensagem recebida — nunca lança.
// ============================================================================

// Medida por escola (07/12): vive em colecoes[].medida — { noTimeAtivo,
// outroTime, semTime } — e NÃO mais em times[].contagens (chave removida do
// hook). Falha de medição deixa os três campos null, nunca zero.
export interface MedidaEscola {
  noTimeAtivo: number | null
  outroTime: number | null
  semTime: number | null
}

export interface ExtrasContatos {
  semTelefone: number | null
  comDeleted: number | null
}

/** Instrumentação da medição por escola (07/12): só a coleção contacts traz debug. */
export interface DebugContatos {
  campoTime: string | null
  lidos: number | null
  amostra: Array<{ tipo: string; valor: string }>
  /** Nomes de campo do 1º registro lido (07/12, tarde); [] quando não lido. */
  chaves: string[]
  /** Contagem direta pelo campo declarado CAMPO_TIME ('team'), via mesmo método de leitura. */
  direto: number | null
  /** true quando 'team' aparece nas chaves do 1º registro. */
  campoNoPayload: boolean | null
  /** Texto de diagnóstico quando campoNoPayload é true e direto é 0. */
  diagnostico: string
}

export interface ContagemTime {
  id: string
  nome: string
  criadoEm: string
}

export interface ContagemColecaoServidor {
  nome: string
  campoTime: string | null
  tipo: string | null
  total: number | null
  medida: MedidaEscola | null
  /** Mensagem de erro da medição desta coleção (07/12); null quando mediu. */
  medidaErro: string | null
  extras: ExtrasContatos | null
  /** Instrumentação bruta da medição (07/12); só contacts traz debug, demais null. */
  debug: DebugContatos | null
}

export interface HistoricoServidor {
  hoje: number | null
  janelaHoje: string | null
}

export interface ContagensServidor {
  ok: boolean
  erro: string | null
  lidoEm: string | null
  timeAtivo: ({ id: string; nome: string } & { motivo?: string }) | { motivo: string } | null
  times: ContagemTime[]
  colecoes: ContagemColecaoServidor[]
  usuariosSemTime: number | null
  historico: HistoricoServidor
}

export async function lerContagens(): Promise<ContagensServidor> {
  const vazia: ContagensServidor = {
    ok: false,
    erro: null,
    lidoEm: null,
    timeAtivo: null,
    times: [],
    colecoes: [],
    usuariosSemTime: null,
    historico: { hoje: null, janelaHoje: null },
  }
  try {
    const resp = await fetch(`${pb.baseUrl}/backend/v1/tecnico/contagens`, {
      headers: { Authorization: pb.authStore.token },
    })
    const corpo = (await resp.json().catch(() => null)) as Partial<ContagensServidor> | null
    if (!resp.ok) {
      const motivo =
        (corpo as { erro?: string; message?: string } | null)?.erro ||
        (corpo as { erro?: string; message?: string } | null)?.message ||
        `status ${resp.status}`
      return { ...vazia, erro: String(motivo).slice(0, 200) }
    }
    return {
      ok: true,
      erro: null,
      lidoEm: corpo?.lidoEm ?? null,
      timeAtivo: corpo?.timeAtivo ?? null,
      times: Array.isArray(corpo?.times) ? corpo.times : [],
      colecoes: Array.isArray(corpo?.colecoes)
        ? corpo.colecoes.map((c) => ({ medidaErro: null as string | null, debug: null, ...c }))
        : [],
      usuariosSemTime: typeof corpo?.usuariosSemTime === 'number' ? corpo.usuariosSemTime : null,
      historico: {
        hoje:
          corpo?.historico && typeof corpo.historico.hoje === 'number'
            ? corpo.historico.hoje
            : null,
        janelaHoje:
          corpo?.historico && typeof corpo.historico.janelaHoje === 'string'
            ? corpo.historico.janelaHoje
            : null,
      },
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { ...vazia, erro: msg.slice(0, 200) }
  }
}
