// ============================================================================
// SERVIÇO DE BACKUP (roda da tela de Configurações, só admin)
// ============================================================================
// POST /backend/v1/backup/criar — rota do hook backup_criar_r25.js, que exige
// login como membro do time com papel admin. O backend gera o nome do arquivo,
// cria o backup via rota nativa POST /api/backups (superuser, server-side) e
// devolve url_download (token HMAC assinado, 24h). Zero escrita em dados.
// ============================================================================

import pb from '@/lib/pocketbase/client'

export interface BackupResultado {
  arquivo: string
  tamanho_bytes: number
  expira_em: string
  url_download: string
}

export const tamanhoLegivel = (bytes: number): string => {
  if (!bytes) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const backupService = {
  gerar: async (): Promise<BackupResultado> => {
    const token = pb.authStore.token
    const baseUrl = pb.baseUrl

    const resp = await fetch(`${baseUrl}/backend/v1/backup/criar`, {
      method: 'POST',
      headers: {
        Authorization: token,
        'Content-Type': 'application/json',
      },
    })

    const corpo = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      throw new Error(corpo?.error || corpo?.message || 'Falha ao gerar backup')
    }
    return {
      arquivo: corpo.arquivo,
      tamanho_bytes: corpo.tamanho_bytes,
      expira_em: corpo.expira_em,
      url_download: corpo.url_download,
    } as BackupResultado
  },
}
