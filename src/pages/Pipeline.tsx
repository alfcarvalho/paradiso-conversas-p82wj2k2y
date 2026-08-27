import React, { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Plus,
  Filter,
  DollarSign,
  Calendar,
  AlertCircle,
  Clock,
  Sparkles,
  ArrowRight,
  TrendingUp,
  User,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  dealService,
  stageService,
  teamService,
  activityService,
  notificationService,
} from '@/services/crm'
import { useRealtime } from '@/hooks/use-realtime'
import { formatBRL, formatDateBR, getInitials } from '@/lib/formatters'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import { CreateDealModal } from '@/components/CreateDealModal'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type { Deal, PipelineStage, TeamMember } from '@/types/crm'

export const Pipeline: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [stages, setStages] = useState<PipelineStage[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // Selected deal for drawer (supports ?deal=id query param)
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)

  // Create modal
  const [createModalOpen, setCreateModalOpen] = useState(false)

  // Drag & drop state
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null)
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null)

  // Closed stage confirmation modal
  const [closedConfirmData, setClosedConfirmData] = useState<{
    deal: Deal
    targetStage: PipelineStage
  } | null>(null)
  const [confirmingClosed, setConfirmingClosed] = useState(false)

  // Load deep linked deal from query params
  useEffect(() => {
    const dealParam = searchParams.get('deal')
    if (dealParam) {
      setSelectedDealId(dealParam)
    }
  }, [searchParams])

  const loadPipelineData = async () => {
    if (!team) return
    try {
      const [fetchedStages, fetchedDeals, fetchedMembers] = await Promise.all([
        stageService.getStages(team.id),
        dealService.getDeals(team.id),
        teamService.getMembers(team.id),
      ])
      setStages(fetchedStages)
      setDeals(fetchedDeals)
      setMembers(fetchedMembers)
    } catch (err) {
      console.error('Error loading pipeline:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPipelineData()
  }, [team])

  // Realtime subscriptions
  useRealtime('deals', () => loadPipelineData(), !!team)
  useRealtime('pipeline_stages', () => loadPipelineData(), !!team)

  // Group deals by stage
  const dealsByStage = useMemo(() => {
    const grouped: Record<string, Deal[]> = {}
    stages.forEach((s) => {
      grouped[s.id] = []
    })
    deals.forEach((d) => {
      if (grouped[d.stage]) {
        grouped[d.stage].push(d)
      }
    })
    return grouped
  }, [stages, deals])

  // Check if a deal has an overdue follow up (based on last_activity_at vs stage.follow_up_after_days)
  const isDealOverdue = (deal: Deal, stage: PipelineStage) => {
    if (stage.is_closed || !stage.follow_up_after_days || !deal.last_activity_at) {
      return false
    }
    const lastDate = new Date(deal.last_activity_at).getTime()
    const now = new Date().getTime()
    const diffDays = (now - lastDate) / (1000 * 60 * 60 * 24)
    return diffDays > stage.follow_up_after_days
  }

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, dealId: string) => {
    setDraggedDealId(dealId)
    e.dataTransfer.setData('text/plain', dealId)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: React.DragEvent, stageId: string) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverStageId !== stageId) {
      setDragOverStageId(stageId)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDrop = async (e: React.DragEvent, targetStageId: string) => {
    e.preventDefault()
    setDragOverStageId(null)
    const dealId = draggedDealId || e.dataTransfer.getData('text/plain')
    if (!dealId) return

    const deal = deals.find((d) => d.id === dealId)
    const targetStage = stages.find((s) => s.id === targetStageId)
    if (!deal || !targetStage || deal.stage === targetStageId) return

    // If target stage is closed (Won or Lost), show confirmation modal
    if (targetStage.is_closed) {
      setClosedConfirmData({ deal, targetStage })
      return
    }

    // Direct update for open stages
    try {
      // Optimistic update
      setDeals((prev) => prev.map((d) => (d.id === deal.id ? { ...d, stage: targetStage.id } : d)))

      await dealService.updateDeal(deal.id, {
        stage: targetStage.id,
      })

      toast({
        title: 'Etapa atualizada!',
        description: `"${deal.title}" movido para ${targetStage.name}.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao mover',
        description: 'Não foi possível atualizar a etapa.',
      })
      loadPipelineData()
    } finally {
      setDraggedDealId(null)
    }
  }

  // Confirm closed won/lost
  const handleConfirmClosed = async () => {
    if (!closedConfirmData || !team) return
    const { deal, targetStage } = closedConfirmData
    const isWon =
      targetStage.name.toLowerCase().includes('ganho') ||
      targetStage.name.toLowerCase().includes('won')

    setConfirmingClosed(true)
    try {
      const nowIso = new Date().toISOString()

      await dealService.updateDeal(deal.id, {
        stage: targetStage.id,
        closed_at: nowIso,
      })

      // Create note activity
      await activityService.createActivity({
        deal: deal.id,
        type: 'note',
        title: isWon
          ? `🏆 Negócio marcado como Ganho por ${user?.name || 'Membro'}`
          : `Negócio marcado como Perdido por ${user?.name || 'Membro'}`,
        completed: true,
        completed_at: nowIso,
        created_by: user?.id,
      })

      // If won, broadcast notification to the team
      if (isWon) {
        await notificationService.broadcastWonDeal(team.id, deal.title, deal.value)
      }

      toast({
        title: isWon ? '🎉 Parabéns pelo Fechamento!' : 'Negócio finalizado',
        description: `"${deal.title}" foi marcado como ${targetStage.name}.`,
      })

      setClosedConfirmData(null)
      loadPipelineData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao fechar negócio',
        description: 'Tente novamente mais tarde.',
      })
    } finally {
      setConfirmingClosed(false)
      setDraggedDealId(null)
    }
  }

  const handleOpenDealDrawer = (dealId: string) => {
    setSelectedDealId(dealId)
    setSearchParams({ deal: dealId })
  }

  const handleCloseDealDrawer = () => {
    setSelectedDealId(null)
    setSearchParams({})
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Pipeline Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Pipeline Comercial</h2>
            <span className="px-2 py-0.5 text-xs font-bold bg-teal-50 text-teal-700 rounded-full border border-teal-200/60">
              {deals.length} oportunidades
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Arraste os cards entre as etapas para atualizar o funil de vendas em tempo real.
          </p>
        </div>

        <Button
          onClick={() => setCreateModalOpen(true)}
          className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-10 px-4 rounded-xl shadow-md shadow-teal-700/20 flex items-center gap-2 flex-shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Negócio</span>
        </Button>
      </div>

      {/* Kanban Board Horizontal Scroll Container */}
      <div className="overflow-x-auto pb-6 pt-1 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 scrollbar-thin">
        <div className="flex gap-4 min-w-max items-start">
          {stages.map((stage, idx) => {
            const stageDeals = dealsByStage[stage.id] || []
            const stageTotal = stageDeals.reduce((sum, d) => sum + (d.value || 0), 0)
            const isDropTarget = dragOverStageId === stage.id

            return (
              <div
                key={stage.id}
                onDragOver={(e) => handleDragOver(e, stage.id)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, stage.id)}
                className={`w-[290px] sm:w-[310px] rounded-2xl flex flex-col flex-shrink-0 transition-all duration-200 border ${
                  isDropTarget
                    ? 'ring-2 ring-teal-500 border-teal-400 bg-teal-50/20 scale-[1.01]'
                    : 'border-slate-200/70 bg-[#EEF1F6]'
                }`}
                style={{
                  animation: `fade-in-up 0.4s ease-out ${idx * 60}ms forwards`,
                }}
              >
                {/* Column Header */}
                <div className="p-3.5 border-b border-slate-200/60 flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0 shadow-xs"
                      style={{ backgroundColor: stage.color }}
                    />
                    <span className="font-bold text-xs text-slate-900 truncate">{stage.name}</span>
                    <span className="text-[11px] font-semibold text-slate-500 bg-white/80 px-1.5 py-0.2 rounded-md shadow-2xs">
                      {stageDeals.length}
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-slate-900 font-mono">
                    {formatBRL(stageTotal)}
                  </span>
                </div>

                {/* Cards Container */}
                <div className="p-2.5 space-y-2.5 min-h-[480px] max-h-[calc(100vh-280px)] overflow-y-auto">
                  {stageDeals.length === 0 ? (
                    <div className="h-32 border-2 border-dashed border-slate-300/60 rounded-xl flex items-center justify-center text-slate-400 text-xs font-medium">
                      Arraste negócios aqui
                    </div>
                  ) : (
                    stageDeals.map((deal) => {
                      const overdue = isDealOverdue(deal, stage)
                      const isDragging = draggedDealId === deal.id

                      return (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, deal.id)}
                          onClick={() => handleOpenDealDrawer(deal.id)}
                          className={`group p-3.5 rounded-xl bg-white border border-slate-200/80 shadow-2xs hover:shadow-md transition-all cursor-pointer relative select-none ${
                            overdue ? 'border-l-4 border-l-amber-500' : ''
                          } ${isDragging ? 'opacity-40 scale-95 shadow-none' : ''}`}
                        >
                          {/* Pulsing Dot for Overdue follow-up */}
                          {overdue && (
                            <div
                              title="Follow-up atrasado!"
                              className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-amber-100 animate-pulse-soft"
                            />
                          )}

                          {/* Title & Company */}
                          <div className="pr-4">
                            <h4 className="text-xs font-bold text-slate-900 group-hover:text-teal-700 transition-colors line-clamp-1">
                              {deal.title}
                            </h4>
                            <p className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                              {deal.company}
                            </p>
                          </div>

                          {/* Value */}
                          <div className="mt-2.5">
                            <span className="text-sm font-extrabold text-slate-900 font-mono tracking-tight">
                              {formatBRL(deal.value)}
                            </span>
                          </div>

                          {/* Card Footer: Owner & Close Date */}
                          <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                            <div className="flex items-center gap-1.5">
                              <div className="w-5 h-5 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold text-[9px] flex items-center justify-center flex-shrink-0">
                                {getInitials(deal.expand?.owner?.name)}
                              </div>
                              <span className="truncate max-w-[90px] font-medium text-slate-600">
                                {deal.expand?.owner?.name
                                  ? deal.expand.owner.name.split(' ')[0]
                                  : 'Livre'}
                              </span>
                            </div>

                            {deal.expected_close_date && (
                              <div className="flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                <span>{formatDateBR(deal.expected_close_date)}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Deal Detail Drawer */}
      <DealDetailDrawer
        dealId={selectedDealId}
        stages={stages}
        members={members}
        onClose={handleCloseDealDrawer}
        onDealUpdated={loadPipelineData}
      />

      {/* Create Deal Modal */}
      <CreateDealModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        stages={stages}
        members={members}
        onDealCreated={loadPipelineData}
      />

      {/* Closed Stage Confirmation Dialog */}
      <Dialog
        open={!!closedConfirmData}
        onOpenChange={(open) => !open && setClosedConfirmData(null)}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Confirmar Fechamento do Negócio
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Você está movendo a oportunidade{' '}
              <strong className="text-slate-900">"{closedConfirmData?.deal.title}"</strong> (
              {formatBRL(closedConfirmData?.deal.value || 0)}) para a etapa{' '}
              <strong className="text-slate-900">"{closedConfirmData?.targetStage.name}"</strong>.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-0 mt-4">
            <Button
              variant="outline"
              onClick={() => setClosedConfirmData(null)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmClosed}
              disabled={confirmingClosed}
              className={`text-xs h-9 text-white font-semibold ${
                closedConfirmData?.targetStage.name.toLowerCase().includes('ganho') ||
                closedConfirmData?.targetStage.name.toLowerCase().includes('won')
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {confirmingClosed
                ? 'Confirmando…'
                : `Confirmar como ${closedConfirmData?.targetStage.name}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Pipeline
