import React, { useState, useEffect } from 'react'
import {
  Plus,
  Filter,
  Search,
  Sparkles,
  Calendar,
  Baby,
  Phone,
  Mail,
  User,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { stageService, dealService, teamService, notificationService } from '@/services/crm'
import { formatDateBR, formatRelativeTimeBR } from '@/lib/formatters'
import { SCHOOL_GRADES } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import { CreateDealModal } from '@/components/CreateDealModal'
import { useToast } from '@/hooks/use-toast'
import type { PipelineStage, Deal, TeamMember } from '@/types/crm'

export const Pipeline: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [stages, setStages] = useState<PipelineStage[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [filterOwner, setFilterOwner] = useState<string>('all')
  const [filterGrade, setFilterGrade] = useState<string>('all')

  // Modals & Drawers
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)

  // Drag state
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null)
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stgs, dls, mmbrs] = await Promise.all([
        stageService.getStagesByTeam(team.id),
        dealService.getDealsByTeam(team.id),
        teamService.getMembers(team.id),
      ])
      setStages(stgs)
      setDeals(dls)
      setMembers(mmbrs)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível buscar as famílias do funil de captação.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, dealId: string) => {
    e.dataTransfer.setData('text/plain', dealId)
    setDraggedDealId(dealId)
  }

  const handleDragOver = (e: React.DragEvent, stageId: string) => {
    e.preventDefault()
    setDragOverStageId(stageId)
  }

  const handleDragLeave = () => {
    setDragOverStageId(null)
  }

  const handleDrop = async (e: React.DragEvent, targetStageId: string) => {
    e.preventDefault()
    setDragOverStageId(null)
    const dealId = e.dataTransfer.getData('text/plain') || draggedDealId
    if (!dealId) return

    const targetDeal = deals.find((d) => d.id === dealId)
    if (!targetDeal || targetDeal.stage === targetStageId) return

    // Optimistic update
    const prevDeals = [...deals]
    setDeals((prev) => prev.map((d) => (d.id === dealId ? { ...d, stage: targetStageId } : d)))

    try {
      const targetStage = stages.find((s) => s.id === targetStageId)
      const isCompleted =
        targetStage?.name.toLowerCase().includes('matrícula concluída') ||
        targetStage?.name.toLowerCase().includes('matricula concluida')

      await dealService.updateDealStage(dealId, targetStageId, targetStage?.is_closed ?? false)

      if (isCompleted && team) {
        await notificationService.broadcastWonDeal(team.id, targetDeal.title, targetDeal.child_name)
      }

      toast({
        title: 'Etapa atualizada!',
        description: `Família movida para "${targetStage?.name}".`,
      })
      loadData()
    } catch {
      setDeals(prevDeals)
      toast({
        variant: 'destructive',
        title: 'Erro ao mover',
        description: 'Não foi possível atualizar a etapa da família.',
      })
    } finally {
      setDraggedDealId(null)
    }
  }

  const isVisitTomorrow = (visitDateStr?: string) => {
    if (!visitDateStr) return false
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return visitDateStr.split('T')[0] === tomorrow.toISOString().split('T')[0]
  }

  // Filter deals: search by child_name, father_name, mother_name, contact_name, title
  const filteredDeals = deals.filter((deal) => {
    // Owner filter
    if (filterOwner !== 'all' && deal.owner !== filterOwner) return false

    // Grade filter
    if (filterGrade !== 'all' && deal.grade !== filterGrade) return false

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const matchTitle = deal.title?.toLowerCase().includes(q)
      const matchChild = deal.child_name?.toLowerCase().includes(q)
      const matchFather = deal.father_name?.toLowerCase().includes(q)
      const matchMother = deal.mother_name?.toLowerCase().includes(q)
      const matchContact = deal.contact_name?.toLowerCase().includes(q)
      const matchEmail = deal.contact_email?.toLowerCase().includes(q)
      const matchPhone = deal.contact_phone?.toLowerCase().includes(q)

      if (
        !matchTitle &&
        !matchChild &&
        !matchFather &&
        !matchMother &&
        !matchContact &&
        !matchEmail &&
        !matchPhone
      ) {
        return false
      }
    }

    return true
  })

  // Group deals by stage
  const dealsByStage = stages.reduce(
    (acc, stage) => {
      acc[stage.id] = filteredDeals.filter((d) => d.stage === stage.id)
      return acc
    },
    {} as Record<string, Deal[]>,
  )

  return (
    <div className="space-y-4 pb-12">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            Funil de Captação Escolar
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Acompanhamento visual de cada família interessada desde o primeiro contato até a
            matrícula
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar criança, pais, contato..."
              className="pl-8.5 h-9 text-xs w-56 bg-slate-50"
            />
          </div>

          {/* Grade Filter */}
          <Select value={filterGrade} onValueChange={setFilterGrade}>
            <SelectTrigger className="h-9 text-xs bg-slate-50 w-40">
              <SelectValue placeholder="Todas as Séries" />
            </SelectTrigger>
            <SelectContent className="max-h-56">
              <SelectItem value="all">Todas as Séries</SelectItem>
              {SCHOOL_GRADES.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Owner Filter */}
          <Select value={filterOwner} onValueChange={setFilterOwner}>
            <SelectTrigger className="h-9 text-xs bg-slate-50 w-44">
              <SelectValue placeholder="Todos os Atendentes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Atendentes</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.user} value={m.user}>
                  {m.expand?.user?.name || m.expand?.user?.email || 'Membro'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* New Deal Button */}
          <Button
            onClick={() => setCreateModalOpen(true)}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Família</span>
          </Button>
        </div>
      </div>

      {/* Kanban Board */}
      <div className="overflow-x-auto pb-4 pt-1">
        <div className="inline-flex gap-3.5 min-w-full items-start px-0.5">
          {stages.map((stage) => {
            const stageDeals = dealsByStage[stage.id] || []
            const isDragOver = dragOverStageId === stage.id

            return (
              <div
                key={stage.id}
                onDragOver={(e) => handleDragOver(e.target as any, stage.id)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, stage.id)}
                className={`w-72 shrink-0 flex flex-col rounded-2xl bg-slate-100/70 border transition-all duration-150 ${
                  isDragOver
                    ? 'border-teal-500 bg-teal-50/50 shadow-md ring-2 ring-teal-200'
                    : 'border-slate-200/80 shadow-2xs'
                }`}
              >
                {/* Stage Header */}
                <div className="p-3.5 border-b border-slate-200/80 bg-white/70 rounded-t-2xl">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full ring-2 ring-white shadow-2xs"
                        style={{ backgroundColor: stage.color }}
                      />
                      <span className="text-xs font-bold text-slate-800 truncate">
                        {stage.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">
                      {stageDeals.length}
                    </span>
                  </div>
                </div>

                {/* Deal Cards Column */}
                <div className="p-2.5 flex-1 space-y-2.5 min-h-[500px] max-h-[calc(100vh-280px)] overflow-y-auto">
                  {stageDeals.length === 0 ? (
                    <div className="h-32 flex items-center justify-center border-2 border-dashed border-slate-200/80 rounded-xl text-slate-400 text-[11px]">
                      Nenhuma família
                    </div>
                  ) : (
                    stageDeals.map((deal) => {
                      const isOverdue =
                        deal.visit_date &&
                        new Date(deal.visit_date) < new Date() &&
                        stage.name.toLowerCase().includes('visita agendada')

                      return (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, deal.id)}
                          onClick={() => setSelectedDealId(deal.id)}
                          className={`bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-teal-300 transition-all cursor-pointer space-y-2.5 group relative ${
                            draggedDealId === deal.id ? 'opacity-50 scale-95' : ''
                          }`}
                        >
                          {/* Top: Child Name & Grade Badge */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-xs font-bold text-slate-900 group-hover:text-teal-700 transition-colors truncate">
                                {deal.child_name || deal.title}
                              </h3>
                              {deal.child_name && deal.title !== deal.child_name && (
                                <p className="text-[11px] text-slate-400 truncate">{deal.title}</p>
                              )}
                            </div>
                            {deal.grade && (
                              <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 bg-teal-50 text-teal-700 border border-teal-200/60 rounded-md">
                                {deal.grade}
                              </span>
                            )}
                          </div>

                          {/* Shift badge & Contact */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {deal.shift && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-100 rounded text-slate-600 text-[10px] font-medium">
                                {deal.shift === 'matutino' ? (
                                  <Sun className="w-2.5 h-2.5 text-amber-500" />
                                ) : (
                                  <Moon className="w-2.5 h-2.5 text-indigo-500" />
                                )}
                                <span className="capitalize">{deal.shift}</span>
                              </span>
                            )}
                            {deal.contact_name && (
                              <span className="truncate max-w-[150px]">
                                Resp: {deal.contact_name}
                              </span>
                            )}
                          </div>

                          {/* Specific flow clues */}
                          {/* Pilar 1 & Indicação Badges */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {deal.origin === 'indicacao' && (
                              <span className="text-[9px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-1.5 py-0.5 rounded">
                                ★ Indicação
                              </span>
                            )}
                            {deal.visit_conductor && (
                              <span
                                className="text-[9px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded truncate max-w-[120px]"
                                title={`Condutor: ${deal.visit_conductor}`}
                              >
                                👤 {deal.visit_conductor.split(' ')[0]}
                              </span>
                            )}
                            {/* Alerta Lead Parado */}
                            {(() => {
                              const last = deal.last_activity_at
                                ? new Date(deal.last_activity_at)
                                : new Date(deal.created)
                              const diffDays = Math.floor(
                                (new Date().getTime() - last.getTime()) / (1000 * 3600 * 24),
                              )
                              if (diffDays >= 7 && !stage.is_closed) {
                                return (
                                  <span
                                    className="text-[9px] font-bold text-amber-700 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded flex items-center gap-0.5"
                                    title={`Sem atividade há ${diffDays} dias`}
                                  >
                                    ⚠️ {diffDays}d parado
                                  </span>
                                )
                              }
                              return null
                            })()}
                          </div>

                          {deal.visit_date && (
                            <div
                              className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg ${
                                isVisitTomorrow(deal.visit_date)
                                  ? 'bg-amber-50 text-amber-700 font-semibold border border-amber-200'
                                  : 'bg-violet-50 text-violet-700 border border-violet-100'
                              }`}
                            >
                              <Calendar className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                Visita: {formatDateBR(deal.visit_date)}
                              </span>
                            </div>
                          )}
                          {deal.post_visit_status && deal.post_visit_status !== 'pendente' && (
                            <div className="flex items-center gap-1 text-[10px] text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded border border-cyan-100">
                              <span className="font-semibold">Pós-visita:</span>
                              <span className="capitalize">{deal.post_visit_status}</span>
                            </div>
                          )}

                          {deal.negotiation_status && deal.negotiation_status !== 'pendente' && (
                            <div className="flex items-center gap-1 text-[10px] text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              <span className="font-semibold">Negociação:</span>
                              <span className="capitalize">
                                {deal.negotiation_status.replace('_', ' ')}
                              </span>
                            </div>
                          )}

                          {/* Footer: Owner & Activity */}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                            <span className="truncate max-w-[120px]">
                              {deal.expand?.owner?.name || 'Sem atendente'}
                            </span>
                            <span>{formatRelativeTimeBR(deal.updated)}</span>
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

      {/* Drawer and Modal */}
      {selectedDealId && (
        <DealDetailDrawer
          dealId={selectedDealId}
          stages={stages}
          members={members}
          onClose={() => setSelectedDealId(null)}
          onDealUpdated={loadData}
        />
      )}

      <CreateDealModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        stages={stages}
        members={members}
        onDealCreated={loadData}
      />
    </div>
  )
}

export default Pipeline
