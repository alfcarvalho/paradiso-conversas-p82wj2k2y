import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Loader2, Paperclip, Send, Zap } from 'lucide-react'
import { whatsappOfficialService as whatsappService } from '@/services/crm'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import type { WhatsAppConversa } from './conversasUtils'
import type { WhatsAppTemplate } from '@/services/whatsappTemplates'
import { whatsappTemplateService } from '@/services/whatsappTemplates'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { TemplatesPopover } from './TemplatesPopover'
import { SeletorTemplates } from './SeletorTemplates'

const MSG_FORA_JANELA =
  'Não enviada: fora da janela de 24h — use um template ou aguarde resposta do contato'

const LIMITE_MIDIA_MB = 16
const LIMITE_MIDIA_BYTES = LIMITE_MIDIA_MB * 1024 * 1024

/** Tipos de mídia que o clipe aceita (image/doc/áudio — os que a Meta entrega). */
const ACCEPT_MIDIA =
  'image/jpeg,image/png,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,audio/ogg,audio/opus,audio/mpeg,audio/mp4,audio/aac,audio/amr,.ogg,.opus,.m4a,.mp3,.pdf,.docx,.xlsx,.jpg,.jpeg,.png,.webp'

interface ComposerEnvioProps {
  conversa: WhatsAppConversa
  teamId?: string
  senderName: string
  /** E-mail do operador: fallback do nome na assinatura (antes do @). */
  senderEmail?: string
  onEnviado: () => Promise<void> | void
}

/** Nome de exibição do operador: nome do usuário; se vazio, e-mail antes do @. */
function nomeDoOperador(nome: string, email?: string): string {
  const n = (nome || '').trim()
  if (n) return n
  return (email || '').trim().split('@')[0]
}

/** true se a resposta/erro indica que a Meta rejeitou por janela de 24h (131047). */
function ehErroJanela(texto: string, e?: unknown): boolean {
  if (texto.includes('131047') || texto.includes('WHAWSAPP_WINDOW_CLOSED')) return true
  if (e && typeof e === 'object' && 'code' in e) {
    const code = String((e as { code?: unknown }).code || '')
    if (code === 'WHATSAPP_WINDOW_CLOSED') return true
  }
  return false
}

/**
 * Composer do inbox: envia texto pelo endpoint oficial. Quando a Meta rejeita
 * (ex. 131047, fora da janela de 24h) mostra aviso claro em vez de parecer
 * que enviou.
 *
 * Módulo 3 (parte 2): clipe 📎 (mídia até 16 MB) e botão ⚡ de templates de
 * resposta rápida (popover + atalho "/" com sugestões, Enter seleciona).
 * A assinatura do operador no envio de TEXTO não mudou.
 */
export function ComposerEnvio({
  conversa,
  teamId,
  senderName,
  senderEmail,
  onEnviado,
}: ComposerEnvioProps) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [enviandoMidia, setEnviandoMidia] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([])
  const [templatesAberto, setTemplatesAberto] = useState(false)
  const inputMidiaRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Templates do time: carregados já na montagem (o atalho "/" precisa deles
  // ANTES de abrir o popover) e revalidados a cada abertura — CRUD no modal
  // reflete ao reabrir. Falha é silenciosa: o composer funciona sem templates.
  const carregarTemplates = async () => {
    if (!teamId) return
    setTemplates(await whatsappTemplateService.list(teamId))
  }
  useEffect(() => {
    carregarTemplates()
  }, [teamId])
  useEffect(() => {
    if (templatesAberto) carregarTemplates()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templatesAberto])

  const enviar = async () => {
    const mensagem = texto.trim()
    if (!mensagem || enviando) return
    setEnviando(true)
    setFalha(null)
    try {
      await whatsappService.sendMessage({
        phone: conversa.phone_number,
        message: mensagem,
        team_id: teamId || undefined,
        name: senderName || undefined,
        sender_name: nomeDoOperador(senderName, senderEmail) || undefined,
        // Manual humano pelo inbox: o backend prefixa a assinatura do
        // operador no texto entregue à Meta (a bolha interna fica limpa).
        assinatura: true,
      })
      setTexto('')
      await onEnviado()
    } catch (e) {
      const msg = getErrorMessage(e)
      setFalha(ehErroJanela(msg, e) ? MSG_FORA_JANELA : msg)
    } finally {
      setEnviando(false)
    }
  }

  /** Envia o arquivo pelo send-media (grava bolha com kind/mime/media_url). */
  const enviarMidia = async (file: File) => {
    if (file.size > LIMITE_MIDIA_BYTES) {
      setFalha(
        `Arquivo muito grande (${(file.size / 1024 / 1024).toFixed(1)} MB). O limite é ${LIMITE_MIDIA_MB} MB — comprima ou envie por link.`,
      )
      return
    }
    setEnviandoMidia(true)
    setFalha(null)
    try {
      const resp = await whatsappService.sendWhatsAppMedia(
        conversa.id,
        file,
        nomeDoOperador(senderName, senderEmail) || undefined,
      )
      if (resp?.warning) {
        // Servidor entregou a bolha no CRM mas não conseguiu entregar à Meta
        // (sem token, janela fechada etc.) — avisa sem esconder que gravou.
        setFalha(resp.warning)
      }
      await onEnviado()
    } catch (e) {
      setFalha(getErrorMessage(e))
    } finally {
      setEnviandoMidia(false)
    }
  }

  const aoEscolherArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Permite reescolher o MESMO arquivo depois de um erro.
    e.target.value = ''
    if (file) await enviarMidia(file)
  }

  // ---------------------- Atalho "/" com sugestões -----------------------
  const soBarrinha = texto.startsWith('/') && !texto.includes('\n')
  const termoAtalho = soBarrinha ? texto.slice(1).toLowerCase().trim() : ''
  const sugestoes = soBarrinha
    ? templates
        .filter((t) => {
          const at = (t.shortcut || '').toLowerCase()
          const ti = (t.title || '').toLowerCase()
          return (at && at.startsWith(termoAtalho)) || ti.includes(termoAtalho)
        })
        .slice(0, 5)
    : []
  const [indiceSugestao, setIndiceSugestao] = useState(0)
  useEffect(() => setIndiceSugestao(0), [termoAtalho])

  const aplicarTemplate = (t: WhatsAppTemplate) => {
    setTexto(t.body)
    textareaRef.current?.focus()
  }

  return (
    <div className="shrink-0 border-t border-slate-200 bg-white p-3">
      {falha && (
        <div
          role="alert"
          className="mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{falha}</span>
        </div>
      )}
      {sugestoes.length > 0 && (
        <div className="mb-2 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {sugestoes.map((t, i) => (
            <button
              key={t.id}
              type="button"
              onMouseEnter={() => setIndiceSugestao(i)}
              onClick={() => aplicarTemplate(t)}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm',
                i === indiceSugestao ? 'bg-teal-50' : 'bg-white',
              )}
            >
              <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span className="font-medium text-slate-900">
                {t.shortcut ? `/${t.shortcut}` : t.title}
              </span>
              <span className="truncate text-xs text-slate-500">{t.body}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        {/* Clipe de mídia */}
        <input
          ref={inputMidiaRef}
          type="file"
          accept={ACCEPT_MIDIA}
          className="hidden"
          onChange={aoEscolherArquivo}
        />
        <button
          type="button"
          title="Anexar imagem, documento ou áudio (máx. 16 MB)"
          disabled={enviandoMidia}
          onClick={() => inputMidiaRef.current?.click()}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-500 transition-colors hover:bg-slate-50 disabled:opacity-50"
        >
          {enviandoMidia ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Paperclip className="h-4 w-4" />
          )}
        </button>
        <textarea
          ref={textareaRef}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            // Atalho "/": setas navegam, Enter seleciona (não envia).
            if (sugestoes.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndiceSugestao((i) => (i + 1) % sugestoes.length)
                return
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndiceSugestao((i) => (i - 1 + sugestoes.length) % sugestoes.length)
                return
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                aplicarTemplate(sugestoes[indiceSugestao] ?? sugestoes[0])
                return
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                setTexto('')
                return
              }
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              enviar()
            }
          }}
          placeholder="Escreva a mensagem… (Enter envia, Shift+Enter quebra linha, / para templates)"
          rows={2}
          className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
        />
        {/* Templates de resposta rápida */}
        <Popover open={templatesAberto} onOpenChange={setTemplatesAberto}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="Templates de resposta rápida"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-amber-500 transition-colors hover:bg-amber-50"
            >
              <Zap className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <TemplatesPopover
              teamId={teamId || ''}
              templates={templates}
              onRecarregar={carregarTemplates}
              onSelecionar={(t) => {
                aplicarTemplate(t)
                setTemplatesAberto(false)
              }}
            />
          </PopoverContent>
        </Popover>
        <SeletorTemplates
          conversa={conversa}
          teamId={teamId}
          senderName={nomeDoOperador(senderName, senderEmail)}
          onEnviado={onEnviado}
        />
        <button
          type="button"
          onClick={enviar}
          disabled={enviando || !texto.trim()}
          className="flex h-9 items-center gap-1.5 rounded-lg bg-teal-600 px-3 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
        >
          {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Enviar
        </button>
      </div>
    </div>
  )
}
