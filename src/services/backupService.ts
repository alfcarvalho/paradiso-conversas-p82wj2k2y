// ============================================================================
// SERVIÇO DE BACKUP (roda da tela de Configurações, só admin) — V3, sem HMAC
// ============================================================================
// Rotas do hook backup_lista_r26.js, que exigem login como membro do time com
// papel admin (validado de novo no servidor):
//   GET  /backend/v1/backup/lista        → lista real dos zips do servidor
//   GET  /backend/v1/backup/baixar/{nome} → stream do zip (nome validado contra
//                                          a mesma lista de /api/backups)
// Zero escrita em dados: apenas leitura do diretório de backups do servidor.
// ============================================================================

import pb from '@/lib/pocketbase/client'

export interface BackupArquivo {
  arquivo: string
  tamanho_bytes: number
  modificado?: string
}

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

const dataLegivel = (iso?: string): string => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export const dataLegivelBackup = dataLegivel

// fallback: deriva data/hora do nome nativo pb_backup_YYYYMMDDHHMMSS.zip
export const dataDoNomeBackup = (nome: string): string => {
  const m = nome.match(/pb_backup_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\.zip$/)
  if (!m) return '—'
  const [, a, me, di, h, mi, s] = m
  return dataLegivel(new Date(`${a}-${me}-${di}T${h}:${mi}:${s}Z`).toISOString())
}

const authHeaders = (): Record<string, string> => ({
  Authorization: pb.authStore.token,
})

export const backupService = {
  lista: async (): Promise<BackupArquivo[]> => {
    const resp = await fetch(`${pb.baseUrl}/backend/v1/backup/lista`, {
      headers: authHeaders(),
    })
    const corpo = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      throw new Error(
        corpo?.error || corpo?.message || 'Não foi possível carregar a lista de backups',
      )
    }
    return (corpo?.backups || []) as BackupArquivo[]
  },

  baixar: async (arquivo: string): Promise<void> => {
    const resp = await fetch(
      `${pb.baseUrl}/backend/v1/backup/baixar/${encodeURIComponent(arquivo)}`,
      { headers: authHeaders() },
    )
    if (!resp.ok) {
      const corpo = await resp.json().catch(() => ({}))
      throw new Error(corpo?.error || corpo?.message || 'Não foi possível baixar o backup')
    }
    const blob = await resp.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = arquivo
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  },

  // LEGADO (rota backup_criar_r25.js, ainda ativa mas sem ênfase na tela): gera
  // um backup novo e devolvia um link com token HMAC de 24h — esse link é o que
  // quebrava entre deploys (o segredo não persiste). O download da lista usa a
  // rota nova, sem token.
  gerar: async (): Promise<BackupResultado> => {
    const resp = await fetch(`${pb.baseUrl}/backend/v1/backup/criar`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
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
