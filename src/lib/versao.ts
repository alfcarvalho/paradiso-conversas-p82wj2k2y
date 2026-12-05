// ============================================================================
// VERSÃO DO BUILD DO FRONTEND — lida em runtime (R5A, tarefa 1a)
// ============================================================================
// Constante única, atualizada a cada rodada JUNTO com o hook R4 (versao_hook /
// build_hash). O card "Saúde da publicação" compara frontend × backend e
// evidencia dessincronia de publicação.
// R5B (0.0.622): lote de execução da carga reduzido de 40 para 10 linhas
// (~140ms/operação provada — lote 10 ≈ 8s << 60s) + instrumentação [R5B].
// ============================================================================

export const VERSAO_FRONTEND = 'R5B 0.0.622'
export const BUILD_FRONTEND = '0.0.622'
export const DATA_PUBLICACAO_FRONTEND = '2026-12-06'
