import React from 'react'

/**
 * Marca do Vínculo.
 *
 * Dois traços que se curvam um para o outro e se encontram embaixo, formando um
 * "v": um lado é a escola (verde), o outro é a família (âmbar). A marca é o
 * encontro entre os dois — que é o que o produto faz.
 *
 * Desenhada em SVG (não em imagem) para ficar nítida em qualquer tamanho, de
 * favicon a cabeçalho, e para poder trocar de cor conforme o fundo.
 */

interface VinculoMarkProps {
  /** Tamanho em pixels do lado do quadrado. */
  size?: number
  /** 'colorido' (padrão), 'branco' para fundo escuro, 'mono' para uma cor só. */
  variant?: 'colorido' | 'branco' | 'mono'
  className?: string
}

export const VinculoMark: React.FC<VinculoMarkProps> = ({
  size = 40,
  variant = 'colorido',
  className = '',
}) => {
  const verde = variant === 'branco' ? '#FFFFFF' : variant === 'mono' ? 'currentColor' : '#0F766E'
  const ambar = variant === 'branco' ? '#FFFFFF' : variant === 'mono' ? 'currentColor' : '#D97706'

  // Se for branco ou mono, o segundo traço fica mais claro para não virar um
  // borrão só: usa opacidade em vez de cor.
  const opacidadeAmbar = variant === 'branco' ? 0.65 : 1

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 48"
      width={size}
      height={(size * 48) / 64}
      className={className}
      role="img"
      aria-label="Paradiso"
    >
      <path
        d="M15 9 C15 20, 19 27, 32 34"
        fill="none"
        stroke={verde}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M49 9 C49 20, 45 27, 32 34"
        fill="none"
        stroke={ambar}
        strokeWidth="7"
        strokeLinecap="round"
        opacity={opacidadeAmbar}
      />
    </svg>
  )
}

/** Marca + nome, para cabeçalhos e telas de entrada. */
export const VinculoLogo: React.FC<{
  size?: number
  variant?: 'colorido' | 'branco' | 'mono'
  subtitle?: string
  className?: string
}> = ({ size = 40, variant = 'colorido', subtitle, className = '' }) => {
  const corTexto = variant === 'branco' ? 'text-white' : 'text-slate-900'
  const corSub = variant === 'branco' ? 'text-teal-300' : 'text-teal-700'

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div
        className={`rounded-xl flex items-center justify-center shrink-0 ${
          variant === 'branco' ? 'bg-white/10' : 'bg-white border border-slate-200'
        }`}
        style={{ padding: size * 0.18 }}
      >
        <VinculoMark size={size * 0.72} variant={variant} />
      </div>
      <div className="min-w-0">
        <span
          className={`font-extrabold tracking-tight block leading-none ${corTexto}`}
          style={{ fontSize: size * 0.55 }}
        >
          Paradiso
        </span>
        {subtitle && (
          <span
            className={`block font-semibold tracking-wider uppercase ${corSub}`}
            style={{ fontSize: size * 0.2 }}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  )
}

export default VinculoMark
