// Bolha de MÍDIA do inbox (imagem com miniatura, documento como chip com
// nome, áudio com player nativo). Serve para envio e recebimento — o
// histórico guarda kind/mime/filename/media_url nas duas direções.
import { FileAudio, FileText, FileWarning } from 'lucide-react'
import { getPocketBaseFileUrl } from '@/services/crm'
import type { ConversaMensagem } from './conversasUtils'

/** URL absoluta da mídia (o histórico pode trazer caminho relativo). */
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
  const url = urlMidia(msg)

  if (!url) {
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
  return ''
}
