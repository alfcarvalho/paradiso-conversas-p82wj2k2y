import React from 'react'

/**
 * Formata texto simples em marcadores oficiais do WhatsApp:
 * - **negrito** vira *negrito*
 * - Listas em marcadores markdown (- ou *) no início da linha viram bullets '• '
 * - Mantém quebras de linha limpas
 */
export function formatToWhatsAppMarkers(text: string): string {
  if (!text) return ''
  let out = text

  // Converter **negrito** markdown para *negrito* whatsapp
  out = out.replace(/\*\*(.*?)\*\*/g, '*$1*')

  // Converter sublinhado / itálico duplo __texto__ para _texto_
  out = out.replace(/__(.*?)__/g, '_$1_')

  // Converter marcadores de lista markdown (- item ou * item) no início de linha para bullet •
  out = out.replace(/^[ \t]*[-*][ \t]+/gm, '• ')

  // Remover excesso de quebras de linha (mais de 2 seguidas)
  out = out.replace(/\n{3,}/g, '\n\n').trim()

  return out
}

/**
 * Componente para renderizar visualmente mensagens com formatação rica:
 * - Suporta negrito (*texto* do WhatsApp ou **texto** de markdown)
 * - Suporta itálico (_texto_)
 * - Suporta bullets ("• item" ou "- item")
 * - Parágrafos estruturados
 * - Links clicáveis
 */
export interface FormattedMessageRendererProps {
  content: string
  className?: string
  bubbleType?: 'received' | 'sent' | 'neutral'
}

export const FormattedMessageRenderer: React.FC<FormattedMessageRendererProps> = ({
  content,
  className = '',
  bubbleType = 'neutral',
}) => {
  if (!content) return null

  // Dividir em parágrafos preservando quebras de linha duplas
  const paragraphs = content.split(/\n{2,}/)

  return (
    <div className={`space-y-2 text-inherit ${className}`}>
      {paragraphs.map((paragraph, pIdx) => {
        const lines = paragraph.split('\n')

        return (
          <div key={pIdx} className="space-y-1">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim()
              const isBullet =
                trimmed.startsWith('•') || trimmed.startsWith('- ') || trimmed.startsWith('* ')
              const cleanBulletLine = isBullet ? trimmed.replace(/^[•\-*]\s*/, '') : trimmed

              return (
                <div
                  key={lIdx}
                  className={`leading-relaxed ${isBullet ? 'flex items-start gap-2 pl-1' : ''}`}
                >
                  {isBullet && (
                    <span
                      className={`text-xs font-bold shrink-0 mt-0.5 select-none ${
                        bubbleType === 'sent' ? 'text-teal-700' : 'text-slate-500'
                      }`}
                    >
                      •
                    </span>
                  )}
                  <span className="flex-1">
                    {renderFormattedSpans(cleanBulletLine, bubbleType)}
                  </span>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

function renderFormattedSpans(
  text: string,
  bubbleType: 'received' | 'sent' | 'neutral',
): React.ReactNode {
  if (!text) return null

  // Regex para capturar:
  // 1) URLs http/https
  // 2) Negrito markdown **texto**
  // 3) Negrito WhatsApp *texto*
  // 4) Itálico _texto_
  const tokenRegex = /(https?:\/\/[^\s]+)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(_[^_\n]+_)/g

  const nodes: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }

    const token = match[0]

    if (match[1]) {
      // URL
      nodes.push(
        <a
          key={match.index}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-teal-600 hover:text-teal-800 underline font-medium break-all"
        >
          {token}
        </a>,
      )
    } else if (match[2]) {
      // Markdown bold **text**
      const inner = token.slice(2, -2)
      nodes.push(
        <strong key={match.index} className="font-bold text-slate-900">
          {inner}
        </strong>,
      )
    } else if (match[3]) {
      // WhatsApp bold *text*
      const inner = token.slice(1, -1)
      nodes.push(
        <strong key={match.index} className="font-bold text-slate-900">
          {inner}
        </strong>,
      )
    } else if (match[4]) {
      // WhatsApp italic _text_
      const inner = token.slice(1, -1)
      nodes.push(
        <em key={match.index} className="italic">
          {inner}
        </em>,
      )
    }

    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }

  return nodes.length > 0 ? nodes : text
}
