// ============================================================================
// VERSÃO DO BUILD DO FRONTEND — lida em runtime (R5A, tarefa 1a)
// ============================================================================
// A versão passa a vir do package.json (pkg.version), embutida no bundle pelo
// Vite — não é mais constante digitada à mão a cada rodada. O prefixo textual
// 'R5B ' (antes do número) é mantido como já era.
// O card "Saúde da publicação" compara frontend × backend e evidencia
// dessincronia de publicação.
// ============================================================================

import pkg from '../../package.json'

export const VERSAO_FRONTEND = `R5B ${pkg.version}`
export const BUILD_FRONTEND = pkg.version
// DATA_PUBLICACAO_FRONTEND é manual: digitada neste arquivo, não vem do build.
export const DATA_PUBLICACAO_FRONTEND = '2026-12-06'
