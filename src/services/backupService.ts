// ============================================================================
// SERVIÇO DE BACKUP (roda da tela de Configurações, só admin) — V4 (R42/D43)
// ============================================================================
// Rotas do hook backup_lista_r26.js, que exigem login como membro do time com
// papel admin (validado de novo no servidor):
//   GET  /backend/v1/backup/lista        → lista real dos zips do servidor
//   GET  /backend/v1/backup/baixar/{nome} → stream do zip (nome validado contra
//                                          a mesma lista de /api/backups)
//   GET  /backend/v1/backup/verificar    → R42: verificação somente-leitura de
//                                          arquivos ilegíveis na pasta de dados
// Roteira de criação: hook backup_criar_r25.js
//   POST /backend/v1/backup/criar       → R42: roda a VERIFICAÇÃO antes de
//                                          acionar a compactação; se houver
//                                          arquivo ilegível devolve 409 com a
//                                          lista nomeada (arquivos_ilegiveis)
// Zero escrita em dados: a verificação e a lista só leem; a criação escreve
// apenas o zip de backup (rota nativa do PocketBase).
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

/** Arquivo ilegível na pasta de dados — R42 (D43). */
export interface BackupArquivoIlegivel {
  caminho: string
  tamanho: number
  erro: string
}

export interface BackupVerificacao {
  ok: boolean
  verificadoEm: string
  totalArquivos: number
  totalProblemas: number
  problemas: BackupArquivoIlegivel[]
  falhaVerificacao?: string | null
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

  // R42 (D43): verificação SOMENTE LEITURA da pasta de dados — informa quais
  // arquivos não abrem (caminho relativo, tamanho e erro exato). Não apaga,
  // não move, não altera permissão.
  verificar: async (): Promise<BackupVerificacao> => {
    const resp = await fetch(`${pb.baseUrl}/backend/v1/backup/verificar`, {
      headers: authHeaders(),
    })
    const corpo = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      throw new Error(
        corpo?.error || corpo?.message || 'Não foi possível verificar a pasta de dados',
      )
    }
    return {
      ok: !!corpo?.ok,
      verificadoEm: String(corpo?.verificadoEm || ''),
      totalArquivos: Number(corpo?.totalArquivos || 0),
      totalProblemas: Number(corpo?.totalProblemas || 0),
      problemas: (corpo?.problemas || []) as BackupArquivoIlegivel[],
      falhaVerificacao: corpo?.falhaVerificacao ?? null,
    }
  },

  // R42 (D43): agora propaga o corpo de erro do servidor — inclusive a lista
  // nomeada de arquivos ilegíveis (arquivos_ilegiveis) quando a verificação
  // recusa a criação (409).
  gerar: async (): Promise<BackupResultado> => {
    const resp = await fetch(`${pb.baseUrl}/backend/v1/backup/criar`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    })
    const corpo = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      const erro = new Error(corpo?.error || corpo?.message || 'Falha ao gerar backup') as Error & {
        arquivosIlegiveis?: BackupArquivoIlegivel[]
      }
      if (Array.isArray(corpo?.arquivos_ilegiveis) && corpo.arquivos_ilegiveis.length > 0) {
        erro.arquivosIlegiveis = corpo.arquivos_ilegiveis as BackupArquivoIlegivel[]
      }
      throw erro
    }
    return {
      arquivo: corpo.arquivo,
      tamanho_bytes: corpo.tamanho_bytes,
      expira_em: corpo.expira_em,
      url_download: corpo.url_download,
    } as BackupResultado
  },
}
