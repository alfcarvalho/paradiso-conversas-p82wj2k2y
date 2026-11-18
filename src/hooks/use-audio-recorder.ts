import { useCallback, useEffect, useRef, useState } from 'react'

// Gravação de áudio no composer do inbox (MediaRecorder).
//
// Escolha de formato: o WhatsApp Cloud API espera OGG/Opus para áudio de voz.
// O Chrome (desktop e Android) grava direto em OGG se `audio/ogg;codecs=opus`
// for aceito; se não, grava no formato padrão do navegador (webm/opus) — o
// arquivo sai como webm e o hook do servidor o envia com `voice=true` e mime
// de fallback. Safari (iOS) só oferece MP4/AAC.
const escolherMime = (): string => {
  if (typeof MediaRecorder === 'undefined') return ''
  const preferidos = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4']
  for (let i = 0; i < preferidos.length; i++) {
    if (MediaRecorder.isTypeSupported(preferidos[i])) return preferidos[i]
  }
  return ''
}

// Extensão coerente com o mime gravado (usada no nome do arquivo enviado).
const extensaoDoMime = (mime: string): string => {
  if (mime.indexOf('ogg') !== -1) return 'ogg'
  if (mime.indexOf('webm') !== -1) return 'webm'
  if (mime.indexOf('mp4') !== -1 || mime.indexOf('aac') !== -1) return 'm4a'
  return 'ogg'
}

export interface UseAudioRecorderState {
  /** true entre startRecording e stop */
  recording: boolean
  /** segundo(s) gravados, para o contador do composer */
  segundos: number
  /** erro legível em pt-BR (permissão negada, navegador sem suporte, …) */
  erro: string | null
  /** preview pronto para confirmar/enviar */
  preview: { blob: Blob; url: string; mime: string; filename: string } | null
  startRecording: () => Promise<void>
  stopRecording: () => void
  /** descarta o preview e libera a URL dele */
  discard: () => void
  /** limpa o erro */
  clearError: () => void
}

export const useAudioRecorder = (): UseAudioRecorderState => {
  const [recording, setRecording] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [preview, setPreview] = useState<UseAudioRecorderState['preview']>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)

  const liberarStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop()
        } catch {
          /* intentionally ignored */
        }
      })
      streamRef.current = null
    }
  }, [])

  useEffect(
    () => () => {
      // desmontagem: para gravação e libera a URL do preview
      if (timerRef.current) window.clearInterval(timerRef.current)
      try {
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
      } catch {
        /* intentionally ignored */
      }
      liberarStream()
      setPreview((p) => {
        if (p) URL.revokeObjectURL(p.url)
        return null
      })
    },
    [liberarStream],
  )

  const startRecording = useCallback(async () => {
    if (erro) setErro(null)
    if (preview) {
      URL.revokeObjectURL(preview.url)
      setPreview(null)
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErro('Seu navegador não suporta gravação de áudio. Use o computador com Chrome ou Edge.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mime = escolherMime()
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream)
      recorderRef.current = recorder
      chunksRef.current = []
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data)
      }
      recorder.onstop = () => {
        const tipo = recorder.mimeType || mime || 'audio/ogg'
        const blob = new Blob(chunksRef.current, { type: tipo })
        setPreview({
          blob,
          url: URL.createObjectURL(blob),
          mime: tipo,
          filename: `audio-${Date.now()}.${extensaoDoMime(tipo)}`,
        })
        chunksRef.current = []
        setRecording(false)
        if (timerRef.current) window.clearInterval(timerRef.current)
        timerRef.current = null
        liberarStream()
      }
      recorder.start()
      setRecording(true)
      setSegundos(0)
      timerRef.current = window.setInterval(() => setSegundos((s) => s + 1), 1000)
    } catch (err: any) {
      liberarStream()
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        setErro(
          'Permissão do microfone negada. Libere o acesso ao microfone nas permissões do navegador e tente novamente.',
        )
      } else if (err && err.name === 'NotFoundError') {
        setErro('Nenhum microfone encontrado neste dispositivo.')
      } else {
        setErro('Não foi possível iniciar a gravação. Tente novamente.')
      }
    }
  }, [erro, preview, liberarStream])

  const stopRecording = useCallback(() => {
    try {
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop()
      }
    } catch (errStop) {
      console.warn('Erro ao parar gravação:', errStop)
      setRecording(false)
      liberarStream()
      if (timerRef.current) window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [liberarStream])

  const discard = useCallback(() => {
    setPreview((p) => {
      if (p) URL.revokeObjectURL(p.url)
      return null
    })
    setSegundos(0)
  }, [])

  const clearError = useCallback(() => setErro(null), [])

  return { recording, segundos, erro, preview, startRecording, stopRecording, discard, clearError }
}
