// ============================================================================
// CARGA R4 — IMPORTADOR DE CONTACTS (aba COL_contacts do arquivo de carga)
// ============================================================================
// Fluxo em duas etapas, decidido com a escola:
//   1. ANALISAR  — o arquivo é lido no navegador, as linhas vão ao backend e
//      voltam como RELATÓRIO: quem casou, quem será criado, quem do banco fica
//      sem par e as divergências de domínio. NADA é escrito.
//   2. EXECUTAR  — com o resumo na tela, o usuário confirma e o mesmo payload
//      vai de novo ao backend com modo "executar", que atualiza/cria com
//      historico campo a campo (origem "importacao"), incluindo telefone em
//      contacts.phones (json array de dígitos completos, R4h).
//
// ROTA ÚNICA (R4b): o hook pocketbase/hooks/r4_carga_contacts.js registra UM
// endpoint, POST /backend/v1/r4/contacts/reconciliar, e decide analisar vs.
// executar pelo campo "modo" do corpo. As rotas /analisar e /executar NUNCA
// existiram no servidor (fonte do 404 "The requested resource wasn't found."
// visto na R4) — o frontend agora chama o caminho real, trocando só o modo.
//
// NENHUMA linha do arquivo vive neste serviço: o XLSX é lido aqui com SheetJS
// e convertido em JSON na hora do upload. O backend só entende a ESTRUTURA
// (nomes de coluna), nunca dados.
// ============================================================================

import pb from '@/lib/pocketbase/client'
import * as XLSX from 'xlsx'

export interface LinhaContacts {
  id_provisorio?: string
  nome?: string
  categorias?: string
  vinculo_familiar?: string
  sexo?: string
  cpf?: string
  telefone_1?: string
  telefone_2?: string
  email?: string
  email_2?: string
  email_principal?: string
  familia_fundadora?: string
  faixa_fundadora?: string
  nivel_cadastro?: string
  observacoes?: string
}

export interface Divergencia {
  id_provisorio: string
  nome: string
  campo: string
  valor_origem: string
  valores_vigentes: string
}

export interface ColisaoCarga {
  contato_id: string
  contato_nome: string
  linha_nova: string
  detalhe: string
}

export interface BloqueioCarga {
  tipo:
    | 'telefone_repetido_no_arquivo'
    | 'telefone_ja_existe_em_outro_contato'
    | 'telefone_casa_com_varios_banco'
  id_provisorio?: string
  nome?: string
  telefone?: string
  outra_linha?: string
  contato_banco?: string
  nome_contato_banco?: string
  nomes_conflitantes?: string[]
  classificacao?: string
  detalhe: string
}

/** Par de linhas do arquivo com o mesmo telefone — classificação R4e. */
export interface ParRepetido {
  chave: string
  linhas: { linha: string; nome: string }[]
  nomes: string[]
  classificacao: 'mesma_pessoa_duas_linhas' | 'duas_pessoas_mesmo_numero' | 'indeterminado'
}

/** Contagem de formatos de telefone encontrados no banco (telemetria R4e). */
export interface FormatosTelefoneBanco {
  so_digitos: number
  formatado: number
  vazio: number
}

export interface ParRegraNova {
  id_provisorio: string
  nome_arquivo: string
  contato_id: string
  nome_banco: string
  criterio: string
}

/** Par casado com telemetria de telefone (R4e) — normalizado dos dois lados. */
export interface ParCasado {
  linha: string
  contato_id: string
  nome_arquivo: string
  nome_banco: string
  casou_por: 'cpf' | 'telefone' | 'nome'
  telefone_arquivo: string
  telefone_banco: string
  telefone_banco_bruto: string
  formato_banco: string
}

export interface CasoEscola {
  id_provisorio: string
  nome: string
  contato_banco: string
  rotulo_banco: string
  /** R4o: 'a_criar' = caiu na criação — NÃO EXECUTAR (trava automática). */
  status: 'a_atualizar' | 'atualizado' | 'bloqueado' | 'a_criar'
  criterio?: string
  detalhe?: string
}

/** R4o: contagem separada de casamentos por critério (CPF / telefone / nome). */
export interface ParesPorCriterio {
  cpf: number
  telefone: number
  nome: number
}

export interface RelatorioCarga {
  success: boolean
  modo: 'analisar' | 'executar'
  total_linhas: number
  total_contatos_banco?: number
  atualizados: number
  criados: number
  sem_par: number
  divergencias: Divergencia[]
  /** R4o: criações, com linha (CON), nome e motivo do casamento falhar. */
  criados_lista: {
    id_provisorio?: string
    linha?: string
    nome?: string
    nome_arquivo?: string
    telefone_arquivo?: string
    motivos?: string
  }[]
  sem_par_lista: {
    id: string
    nome: string
    nome_exibicao?: string
    telefone?: string
    criado_em: string
  }[]
  colisoes?: ColisaoCarga[]
  bloqueios?: BloqueioCarga[]
  regra_nova?: ParRegraNova[]
  casos_escola?: CasoEscola[]
  pares?: ParCasado[]
  resumo?: Record<string, unknown>
  pares_repetidos?: ParRepetido[]
  formatos_telefone_banco?: FormatosTelefoneBanco
  pares_por_criterio?: ParesPorCriterio
  /** R4o: leitura de phones que falhou no parse (nunca vira chave ASCII). */
  phones_parse_falhas?: number | string[]
  /** R4o: casos CON100/CON231/CON256 em criação/bloqueio — execução travada. */
  casos_escola_trava?: boolean
  casos_escola_trava_motivos?: string[]
  vazios_pos_limpeza?: number
  /** R4Q: tempo de gravação do lote em ms (resposta do modo executar). */
  tempo_lote_ms?: number
  aviso?: string
  bloqueante?: boolean
  sem_par_nomes: string[]
  erros: string[]
  error?: string
}

/** Lê o XLSX no navegador e devolve as linhas da aba COL_contacts como JSON. */
export async function lerXlsxContacts(file: File): Promise<LinhaContacts[]> {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const nomeAba = wb.SheetNames.find((n) => n.trim().toUpperCase() === 'COL_CONTACTS')
  if (!nomeAba) {
    throw new Error(
      `Aba "COL_contacts" não encontrada no arquivo. Abas presentes: ${wb.SheetNames.join(', ')}`,
    )
  }
  const ws = wb.Sheets[nomeAba]
  const linhas = XLSX.utils.sheet_to_json<LinhaContacts>(ws, { defval: '', raw: false })
  if (!linhas.length) {
    throw new Error('A aba COL_contacts está vazia.')
  }
  return linhas
}

/** R4Q — estado do hook, lido em tempo de execução (painel do card). */
export interface EstadoR4 {
  success: boolean
  versao_hook: string
  build_hash: string
  total_contatos: number
  criados_hoje: number
  criados_importacao_hoje: number
  historico_hoje: number
  historico_importacao_hoje: number
  data_servidor: string
  prova_phones?: {
    id: string
    nome: string
    bruto: string
    digitos: string
  } | null
  erro?: string
}

const corpo = (
  linhas: LinhaContacts[],
  modo: 'analisar' | 'executar',
  lote?: number,
  tamanhoLote?: number,
) => ({
  linhas,
  modo,
  usuario: pb.authStore.record?.name || pb.authStore.record?.email || '',
  ...(lote ? { lote, tamanho_lote: tamanhoLote } : {}),
})

export const cargaContactsService = {
  /** Etapa 1 — só o relatório, nada é escrito. */
  analisar: (linhas: LinhaContacts[]): Promise<RelatorioCarga> =>
    pb.send('/backend/v1/r4/contacts/reconciliar', {
      method: 'POST',
      body: corpo(linhas, 'analisar'),
    }),

  /** Etapa 2 — executa a carga com o MESMO payload da análise. */
  executar: (linhas: LinhaContacts[]): Promise<RelatorioCarga> =>
    pb.send('/backend/v1/r4/contacts/reconciliar', {
      method: 'POST',
      body: corpo(linhas, 'executar'),
    }),

  /**
   * R4Q — estado do hook (versão em execução, totais, historico de hoje).
   * R5A — método GET: o hook registra a rota como GET e o POST devolvia
   * 404 "The requested resource wasn't found" (sintoma do print da escola).
   */
  estado: (): Promise<EstadoR4> => pb.send('/backend/v1/r4/contacts/estado', { method: 'GET' }),

  /**
   * R4Q — executa UM lote da carga. Cada requisição grava a janela
   * [lote] do arquivo (tamanhoLote linhas); o card chama lote por lote,
   * mostra o progresso e retoma do lote que falhou. Idempotente: rodar o
   * mesmo lote duas vezes não duplica contato nem registro de historico.
   */
  executarLote: (
    linhas: LinhaContacts[],
    lote: number,
    tamanhoLote: number,
  ): Promise<RelatorioCarga> =>
    pb.send('/backend/v1/r4/contacts/reconciliar', {
      method: 'POST',
      body: { ...corpo(linhas, 'executar'), lote, tamanho_lote: tamanhoLote },
    }),
}

/** Exclusão de backup com trava dos 5 mais recentes (o servidor recusa). */
export const excluirBackup = async (
  arquivo: string,
): Promise<{ success: boolean; posicao?: number; protegido?: boolean }> => {
  const resp = await fetch(`${pb.baseUrl}/backend/v1/backup/excluir`, {
    method: 'POST',
    headers: {
      Authorization: pb.authStore.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      arquivo,
      usuario: pb.authStore.record?.name || pb.authStore.record?.email || '',
    }),
  })
  const json = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    throw new Error(json?.error || json?.message || 'Falha ao excluir o backup')
  }
  return json
}
