// ============================================================================
// R20 · D16 — MÍDIA DE /conversas: bolha de imagem/áudio/documento com token.
// ============================================================================
// O histórico guarda kind/mime/filename/media_url nas duas direções (envio e
// recebimento). A URL do binário sai de urlMidia, que monta o caminho
// /api/files/whatsapp_media_files/...; a leitura da coleção exige usuário
// autenticado (migration 0163), então a URL leva o token de arquivo
// (pb.files.getToken()) como query param ?token= — <img>, <audio> e <a
// download> não mandam header Authorization.
//
// Como a obtenção do token é assíncrona, o componente resolve com useEffect:
// enquanto não há URL final, a mídia fica vazia (imagem sem src não estoura
// erro; o chip do documento e o player de áudio só perdem o src até o token
// chegar — na prática um único pedido em cache por sessão).
// ============================================================================
import { useEffect, useState } from 'react'
import { FileAudio, FileText, FileWarning } from 'lucide-react'
import { getPocketBaseFileUrl } from '@/services/crm'
import { urlComTokenArquivo } from '@/services/tokenArquivo'
import type { ConversaMensagem } from './conversasUtils'

/** URL absoluta da mídia SEM token (o histórico pode trazer caminho relativo). */
export function urlMidia(m: ConversaMensagem): string {
  const url = (m.media_url || '').trim()
  if (!url) return ''
  if (url.startsWith('http')) return url
  // Caminho relativo "api/files/<colecao>/<registro>/<arquivo>"
  return getPocketBaseFileUrl('whatsapp_media_files', '', url.replace(/^\/+/, '')).replace(
    '/api/files/whatsapp_media_files//',
    '/',
  )
}

interface BolhaMidiaProps {
  msg: ConversaMensagem
  /** Texto legenda junto à mídia (quando houver). */
  legenda?: string
}

/** Conteúdo visual da mídia dentro da bolha. */
export function BolhaMidia({ msg }: BolhaMidiaProps) {
  const [url, setUrl] = useState('')

  useEffect(() => {
    let vivo = true
    const base = urlMidia(msg)
    if (!base) {
      setUrl('')
      return
    }
    urlComTokenArquivo(base)
      .then((final) => {
        if (vivo) setUrl(final)
      })
      .catch(() => {
        if (vivo) setUrl(base)
      })
    return () => {
      vivo = false
    }
  }, [msg])

  if (!url) {
    // RUN 21 — TIPO NÃO TEXTUAL SEM ARQUIVO (figurinha, localização, contato,
    // vídeo, reação, unsupported): não é mídia que faltou — é um tipo que a
    // Meta manda sem binário baixável. Mostra etiqueta com o rótulo em
    // português gravado no texto da bolha, nunca "Mídia indisponível".
    const rotulosSemArquivo: Record<string, string> = {
      sticker: 'Figurinha',
      location: 'Localização',
      contacts: 'Contato',
      video: 'Vídeo',
      reaction: 'Reação',
      order: 'Pedido',
      unsupported: 'Mensagem não suportada',
    }
    const rotulo = rotulosSemArquivo[msg.kind || '']
    if (rotulo) {
      return (
        <div className="flex items-center gap-2 rounded-lg bg-black/10 px-2 py-1.5 text-xs">
          <FileWarning className="h-4 w-4 shrink-0" />
          <span>{rotulo}</span>
        </div>
      )
    }
    // Com arquivo mas token ainda não resolvido (na prática um instante).
    if (urlMidia(msg)) {
      return null
    }
    return (
      <div className="flex items-center gap-2 rounded-lg bg-black/10 px-2 py-1.5 text-xs">
        <FileWarning className="h-4 w-4 shrink-0" />
        <span className="italic">Mídia indisponível</span>
      </div>
    )
  }

  if (msg.kind === 'image') {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block">
        <img
          src={url}
          alt={msg.filename || 'Imagem'}
          className="max-h-56 w-auto max-w-full rounded-lg object-contain"
          loading="lazy"
        />
      </a>
    )
  }

  if (msg.kind === 'audio') {
    return (
      <div className="flex items-center gap-2">
        <FileAudio className="h-4 w-4 shrink-0" />
        {/* O navegador resolve o formato (ogg/opus, webm, mp4) pelo conteúdo. */}
        <audio controls src={url} className="h-8 w-44 max-w-full" preload="metadata" />
      </div>
    )
  }

  // Documento (pdf/docx/xlsx…) e qualquer outro tipo: chip com nome.
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2 rounded-lg bg-black/10 px-2 py-1.5 text-xs underline-offset-2 hover:underline"
      download
    >
      <FileText className="h-4 w-4 shrink-0" />
      <span className="truncate font-medium">{msg.filename || 'Documento'}</span>
    </a>
  )
}

/** Prévia da lista: rótulo curto do tipo de mídia (usado em last_message). */
export function rotuloMidiaLista(kind?: string): string {
  if (kind === 'image') return '📷 Imagem'
  if (kind === 'audio') return '🎙️ Áudio'
  if (kind === 'document') return '📎 Documento'
  if (kind === 'sticker') return 'Figurinha'
  if (kind === 'location') return 'Localização'
  if (kind === 'contacts') return 'Contato'
  if (kind === 'video') return 'Vídeo'
  if (kind === 'reaction') return 'Reação'
  if (kind === 'unsupported') return 'Mensagem não suportada'
  return ''
}
