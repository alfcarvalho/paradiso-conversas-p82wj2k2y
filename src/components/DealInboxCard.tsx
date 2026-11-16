import React from 'react'
import { Sun, Moon, Calendar, MessageSquare, AlertCircle, Megaphone } from 'lucide-react'
import { getInitials, formatRelativeTimeBR, formatDateBR } from '@/lib/formatters'
import { TagChip } from '@/components/TagChip'
import type { Deal } from '@/types/crm'
import { cn } from '@/lib/utils'

interface DealInboxCardProps {
  deal: Deal
  onClick?: () => void
  onDragStart?: (e: React.DragEvent) => void
  isDragging?: boolean
  className?: string
  lastPreview?: string
  enrollmentType?: 'nova_matricula' | 'rematricula'
  stageClosed?: boolean
}

export const DealInboxCard: React.FC<DealInboxCardProps> = ({
  deal,
  onClick,
  onDragStart,
  isDragging,
  className,
  lastPreview,
  enrollmentType,
  stageClosed,
}) => {
  const familyName = deal.title || deal.child_name || 'Família'
  const initials = getInitials(deal.child_name || deal.title || 'Família')

  // Derive preview text: specific prop -> visit_notes -> notes -> default
  const previewText =
    lastPreview ||
    deal.visit_notes ||
    deal.notes ||
    (deal.contact_name
      ? `Contato: ${deal.contact_name}${deal.contact_phone ? ` • ${deal.contact_phone}` : ''}`
      : 'Nenhuma anotação recente')

  // Relative time
  const timeDisplay = formatRelativeTimeBR(deal.last_activity_at || deal.updated || deal.created)

  // Inactivity calculation
  const lastTime = deal.last_activity_at
    ? new Date(deal.last_activity_at).getTime()
    : new Date(deal.created).getTime()
  const daysInactive = Math.floor((Date.now() - lastTime) / (1000 * 3600 * 24))
  const isStale = daysInactive >= 7 && !stageClosed

  // Determine enrollment label
  const isRematricula =
    enrollmentType === 'rematricula' ||
    deal.title.toLowerCase().includes('rematr') ||
    deal.notes?.toLowerCase().includes('rematrícula')

  return (
    <div
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart}
      onClick={onClick}
      className={cn(
        'group relative bg-white rounded-xl border border-[#E5E9F0] p-3 text-left transition-all duration-150 cursor-pointer select-none',
        'hover:border-teal-400 hover:shadow-xs active:bg-slate-50/50',
        isDragging && 'opacity-40 scale-[0.98] border-teal-500 shadow-sm',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        {/* RD-style teal gradient rounded avatar */}
        <div className="relative shrink-0">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center font-bold text-xs tracking-wider shadow-2xs">
            {initials}
          </div>
          {deal.contact_phone && (
            <span
              className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center text-[8px] text-white"
              title="WhatsApp disponível"
            >
              ✓
            </span>
          )}
        </div>

        {/* Central info */}
        <div className="flex-1 min-w-0">
          {/* Top row: Name & relative time */}
          <div className="flex items-center justify-between gap-1.5 leading-tight">
            <h4 className="text-[13px] font-semibold text-slate-900 group-hover:text-teal-700 truncate">
              {familyName}
            </h4>
            <span className="text-[10px] text-slate-400 shrink-0 font-normal">{timeDisplay}</span>
          </div>

          {/* Child name / Student name if distinct */}
          {deal.child_name && deal.child_name !== deal.title && (
            <p className="text-[11px] text-teal-800 font-medium truncate mt-0.5">
              Aluno(a): {deal.child_name}
            </p>
          )}

          {/* Last message / note preview in clean gray */}
          <p className="text-[11px] text-slate-500 line-clamp-1 truncate mt-0.5 font-normal">
            {previewText}
          </p>

          {/* RD-style soft chips row: Grade, Shift, Enrollment Type */}
          <div className="flex items-center gap-1.5 flex-wrap mt-2">
            {/* Grade Chip */}
            {deal.grade && <TagChip label={deal.grade} variant="teal" size="xs" />}

            {/* Shift Chip */}
            {deal.shift && (
              <TagChip
                label={deal.shift === 'matutino' ? 'Matutino' : 'Vespertino'}
                variant={deal.shift === 'matutino' ? 'amber' : 'indigo'}
                icon={
                  deal.shift === 'matutino' ? (
                    <Sun className="w-2.5 h-2.5 text-amber-600" />
                  ) : (
                    <Moon className="w-2.5 h-2.5 text-indigo-600" />
                  )
                }
                size="xs"
              />
            )}

            {/* Type: Nova Matrícula vs Rematrícula */}
            <TagChip
              label={isRematricula ? 'Rematrícula' : 'Nova Matrícula'}
              variant={isRematricula ? 'purple' : 'cyan'}
              size="xs"
            />

            {/* Visit date if scheduled */}
            {deal.visit_date && (
              <TagChip
                label={`Visita: ${formatDateBR(deal.visit_date)}`}
                variant="violet"
                icon={<Calendar className="w-2.5 h-2.5 text-violet-600" />}
                size="xs"
              />
            )}

            {/* Ad attribution (Click-to-WhatsApp) */}
            {deal.ad_headline && (
              <TagChip
                label={`Anúncio: ${deal.ad_headline}`}
                variant="rose"
                icon={<Megaphone className="w-2.5 h-2.5 text-rose-600" />}
                size="xs"
              />
            )}

            {/* Inactivity warning */}
            {isStale && (
              <TagChip
                label={`${daysInactive}d parado`}
                variant="rose"
                icon={<AlertCircle className="w-2.5 h-2.5 text-rose-600" />}
                size="xs"
              />
            )}
          </div>

          {/* Subtle footer */}
          <div className="mt-2 pt-1.5 border-t border-[#E5E9F0] flex items-center justify-between text-[10px] text-slate-400">
            <span className="truncate max-w-[130px]">
              {deal.expand?.owner?.name || 'Sem atendente'}
            </span>
            {deal.contact_phone && (
              <span className="font-mono text-slate-400 truncate max-w-[100px]">
                {deal.contact_phone}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
