import React from 'react'
import { cn } from '@/lib/utils'

export type ChipVariant =
  | 'teal'
  | 'cyan'
  | 'blue'
  | 'indigo'
  | 'violet'
  | 'purple'
  | 'amber'
  | 'emerald'
  | 'rose'
  | 'slate'

interface TagChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  label: string
  variant?: ChipVariant
  icon?: React.ReactNode
  size?: 'xs' | 'sm'
}

const variantStyles: Record<ChipVariant, string> = {
  teal: 'bg-teal-50 text-teal-800 border-[#c7ede6]',
  cyan: 'bg-cyan-50 text-cyan-800 border-[#bee8ef]',
  blue: 'bg-sky-50 text-sky-800 border-[#bae6fd]',
  indigo: 'bg-indigo-50 text-indigo-800 border-[#c7d2fe]',
  violet: 'bg-violet-50 text-violet-800 border-[#ddd6fe]',
  purple: 'bg-purple-50 text-purple-800 border-[#e9d5ff]',
  amber: 'bg-amber-50 text-amber-800 border-[#fde68a]',
  emerald: 'bg-emerald-50 text-emerald-800 border-[#a7f3d0]',
  rose: 'bg-rose-50 text-rose-800 border-[#fecdd3]',
  slate: 'bg-slate-100 text-slate-700 border-[#E5E9F0]',
}

export const TagChip: React.FC<TagChipProps> = ({
  label,
  variant = 'teal',
  icon,
  size = 'xs',
  className,
  ...props
}) => {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-medium rounded-full border transition-colors shrink-0 max-w-full truncate',
        size === 'xs' ? 'text-[10px] px-2 py-0.5 leading-tight' : 'text-[11px] px-2.5 py-0.5',
        variantStyles[variant] || variantStyles.teal,
        className,
      )}
      {...props}
    >
      {icon && <span className="shrink-0 -ml-0.5">{icon}</span>}
      <span className="truncate">{label}</span>
    </span>
  )
}
