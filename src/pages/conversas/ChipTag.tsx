import { Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { TagCompleta } from '@/services/tagsAutomaticas'

interface ChipTagProps {
  tag: TagCompleta
  /** Mostra o tier da Família Fundadora (ex.: "Fundadora — Tier B"). */
  comTier?: boolean
  className?: string
}

function corSuave(hex?: string): { bg: string; border: string; texto: string } {
  // Cor da tag com fundo suave: mistura com branco (85/15) via color-mix —
  // se a cor vier vazia/inválida, cai no cinza do tema.
  const cor = (hex || '').trim()
  if (!/^#[0-9a-fA-F]{6}$/.test(cor)) {
    return { bg: 'bg-slate-100', border: 'border-transparent', texto: 'text-slate-600' }
  }
  return {
    bg: `bg-[color-mix(in_srgb,${cor}_15%,white)]`,
    border: 'border-transparent',
    texto: 'text-[color]',
  }
}

/** Chip de tag no inbox: cor da tag, fundo suave e selo ⚡ nas automáticas. */
export function ChipTag({ tag, comTier = false, className }: ChipTagProps) {
  const rotulo =
    comTier && tag.tier && tag.nome === 'Família Fundadora'
      ? `Fundadora — Tier ${tag.tier}`
      : tag.nome
  const suave = corSuave(tag.cor)
  const estiloInline =
    tag.cor && /^#[0-9a-fA-F]{6}$/.test(tag.cor)
      ? { backgroundColor: `color-mix(in srgb, ${tag.cor} 15%, white)`, color: tag.cor }
      : undefined
  return (
    <span
      title={tag.automatica ? 'Tag automática — recalculada dos dados' : 'Tag manual (RD Station)'}
      className={cn(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] font-medium',
        !estiloInline && suave.bg,
        !estiloInline && suave.texto,
        className,
      )}
      style={estiloInline}
    >
      {tag.automatica && <Zap className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />}
      <span className="truncate">{rotulo}</span>
    </span>
  )
}
