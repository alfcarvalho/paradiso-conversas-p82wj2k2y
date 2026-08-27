import React, { useState, useEffect } from 'react'
import {
  X,
  Calendar,
  DollarSign,
  User,
  Building,
  Phone,
  Mail,
  Trash2,
  Send,
  Clock,
  PhoneCall,
  CheckCircle2,
  FileText,
  AlertCircle,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, activityService, notificationService } from '@/services/crm'
import { formatBRL, formatDateBR, formatRelativeTimeBR, getInitials } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type { Deal, PipelineStage, Activity, TeamMember } from '@/types/crm'

interface DealDetailDrawerProps {
  dealId: string | null
  stages: PipelineStage[]
  members: TeamMember[]
  onClose: () => void
  onDealUpdated: () => void
}

export const DealDetailDrawer: React.FC<DealDetailDrawerProps> = ({
  dealId,
  stages,
  members,
  onClose,
  onDealUpdated,
}) => {
  const { user, role, team } = useAuth()
  const { toast } = useToast()

  const [deal, setDeal] = useState<Deal | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)

  // Edit deal fields
  const [title, setTitle] = useState('')
  const [company, setCompany] = useState('')
  const [value, setValue] = useState<number>(0)
  const [stageId, setStageId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [closeDate, setCloseDate] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // Delete modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Activity composer
  const [activityType, setActivityType] = useState<
    'call' | 'email' | 'meeting' | 'follow-up' | 'note'
  >('note')
  const [activityTitle, setActivityTitle] = useState('')
  const [activityDueDate, setActivityDueDate] = useState('')
  const [addingActivity, setAddingActivity] = useState(false)

  // Load deal & activities
  const loadDealData = async (id: string) => {
    setLoading(true)
    try {
      const [fetchedDeal, fetchedActivities] = await Promise.all([
        dealService.getDeal(id),
        activityService.getActivitiesByDeal(id),
      ])
      setDeal(fetchedDeal)
      setActivities(fetchedActivities)

      setTitle(fetchedDeal.title)
      setCompany(fetchedDeal.company)
      setValue(fetchedDeal.value || 0)
      setStageId(fetchedDeal.stage)
      setOwnerId(fetchedDeal.owner || '')
      setCloseDate(
        fetchedDeal.expected_close_date ? fetchedDeal.expected_close_date.split('T')[0] : '',
      )
      setNotes(fetchedDeal.notes || '')
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar detalhes',
        description: 'Não foi possível buscar as informações do negócio.',
      })
      onClose()
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (dealId) {
      loadDealData(dealId)
    } else {
      setDeal(null)
    }
  }, [dealId])

  if (!dealId) return null

  const handleSaveDeal = async () => {
    if (!deal) return
    setSaving(true)
    try {
      const currentStage = stages.find((s) => s.id === stageId)
      const isWon =
        currentStage?.is_closed &&
        (currentStage.name.toLowerCase().includes('ganho') ||
          currentStage.name.toLowerCase().includes('won'))

      const updateData: Partial<Deal> = {
        title,
        company,
        value: Number(value) || 0,
        stage: stageId,
        owner: ownerId || undefined,
        expected_close_date: closeDate ? new Date(closeDate).toISOString() : undefined,
        notes,
        closed_at: currentStage?.is_closed ? new Date().toISOString() : undefined,
      }

      await dealService.updateDeal(deal.id, updateData)

      if (isWon && team) {
        await notificationService.broadcastWonDeal(team.id, title, Number(value) || 0)
      }

      toast({
        title: 'Negócio atualizado!',
        description: 'As alterações foram salvas com sucesso.',
      })
      onDealUpdated()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Verifique os dados e tente novamente.',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteDeal = async () => {
    if (!deal) return
    setDeleting(true)
    try {
      await dealService.deleteDeal(deal.id)
      toast({
        title: 'Negócio excluído',
        description: 'A oportunidade foi removida do pipeline.',
      })
      setDeleteModalOpen(false)
      onDealUpdated()
      onClose()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Não foi possível remover este negócio.',
      })
    } finally {
      setDeleting(false)
    }
  }

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deal || !activityTitle.trim()) return

    setAddingActivity(true)
    try {
      await activityService.createActivity({
        deal: deal.id,
        type: activityType,
        title: activityTitle.trim(),
        due_at:
          (activityType === 'follow-up' || activityType === 'meeting') && activityDueDate
            ? new Date(activityDueDate).toISOString()
            : undefined,
        completed: activityType === 'note',
        completed_at: activityType === 'note' ? new Date().toISOString() : undefined,
        created_by: user?.id,
      })

      setActivityTitle('')
      setActivityDueDate('')
      toast({
        title: 'Atividade registrada!',
        description: 'A linha do tempo foi atualizada.',
      })

      // Reload activities & update deal
      const updatedActs = await activityService.getActivitiesByDeal(deal.id)
      setActivities(updatedActs)
      onDealUpdated()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar',
        description: 'Não foi possível adicionar a atividade.',
      })
    } finally {
      setAddingActivity(false)
    }
  }

  const canDelete = role === 'admin' || (deal && deal.owner === user?.id)

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'call':
        return <PhoneCall className="w-3.5 h-3.5 text-blue-500" />
      case 'email':
        return <Mail className="w-3.5 h-3.5 text-violet-500" />
      case 'meeting':
        return <Calendar className="w-3.5 h-3.5 text-amber-500" />
      case 'follow-up':
        return <Clock className="w-3.5 h-3.5 text-teal-500" />
      default:
        return <FileText className="w-3.5 h-3.5 text-slate-500" />
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-[480px] bg-white shadow-2xl flex flex-col justify-between animate-slide-in-right">
          {/* Header */}
          <div className="p-5 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/50">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {deal?.title || 'Detalhes do Negócio'}
              </h2>
              <p className="text-xs text-slate-500 truncate">{deal?.company || ''}</p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-400">Carregando detalhes…</div>
            ) : (
              <>
                {/* Form Fields */}
                <div className="space-y-4">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Título da oportunidade
                    </Label>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Empresa</Label>
                      <Input
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        className="h-9 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Valor (R$)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={value}
                        onChange={(e) => setValue(Number(e.target.value))}
                        className="h-9 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {/* Stage Selector */}
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Etapa do Funil</Label>
                      <Select value={stageId} onValueChange={setStageId}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Selecione a etapa" />
                        </SelectTrigger>
                        <SelectContent>
                          {stages.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              <div className="flex items-center gap-2">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: s.color }}
                                />
                                <span>{s.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Owner Selector */}
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Responsável</Label>
                      <Select value={ownerId} onValueChange={setOwnerId}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Selecione um membro" />
                        </SelectTrigger>
                        <SelectContent>
                          {members.map((m) => (
                            <SelectItem key={m.user} value={m.user}>
                              {m.expand?.user?.name || m.expand?.user?.email || 'Membro'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Fechamento Previsto
                    </Label>
                    <Input
                      type="date"
                      value={closeDate}
                      onChange={(e) => setCloseDate(e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Notas e Observações
                    </Label>
                    <Textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                      placeholder="Histórico, necessidades do cliente, detalhes do projeto..."
                      className="text-xs resize-none"
                    />
                  </div>

                  <Button
                    onClick={handleSaveDeal}
                    disabled={saving}
                    className="w-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-9 rounded-lg shadow-xs"
                  >
                    {saving ? 'Salvando…' : 'Salvar Alterações'}
                  </Button>
                </div>

                {/* Activity Composer */}
                <div className="pt-5 border-t border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                    Nova Atividade / Interação
                  </h3>

                  <form
                    onSubmit={handleAddActivity}
                    className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <Select
                        value={activityType}
                        onValueChange={(val: any) => setActivityType(val)}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="note">Nota interna</SelectItem>
                          <SelectItem value="call">Ligação telefônica</SelectItem>
                          <SelectItem value="email">E-mail</SelectItem>
                          <SelectItem value="meeting">Reunião</SelectItem>
                          <SelectItem value="follow-up">Follow-up</SelectItem>
                        </SelectContent>
                      </Select>

                      {(activityType === 'follow-up' || activityType === 'meeting') && (
                        <Input
                          type="datetime-local"
                          value={activityDueDate}
                          onChange={(e) => setActivityDueDate(e.target.value)}
                          className="h-8 text-xs bg-white"
                          required
                        />
                      )}
                    </div>

                    <Input
                      type="text"
                      value={activityTitle}
                      onChange={(e) => setActivityTitle(e.target.value)}
                      placeholder="Descreva a atividade ou nota..."
                      className="h-8 text-xs bg-white"
                      required
                    />

                    <Button
                      type="submit"
                      disabled={addingActivity}
                      className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold h-8 rounded-lg flex items-center justify-center gap-1.5"
                    >
                      <Send className="w-3 h-3" />
                      <span>{addingActivity ? 'Adicionando…' : 'Adicionar Atividade'}</span>
                    </Button>
                  </form>
                </div>

                {/* Timeline */}
                <div className="pt-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Histórico & Timeline
                  </h3>

                  {activities.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3">
                      Nenhuma atividade registrada ainda.
                    </p>
                  ) : (
                    <div className="relative pl-5 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-200">
                      {activities.map((act) => (
                        <div key={act.id} className="relative text-xs">
                          {/* Dot */}
                          <div className="absolute -left-5 top-0.5 w-4 h-4 rounded-full bg-white border-2 border-teal-500 flex items-center justify-center">
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
                          </div>

                          <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                                {getActivityIcon(act.type)}
                                <span className="capitalize">{act.type}</span>
                              </div>
                              <span className="text-[10px] text-slate-400">
                                {formatRelativeTimeBR(act.created)}
                              </span>
                            </div>

                            <p className="text-slate-700 text-xs leading-relaxed">{act.title}</p>

                            <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100">
                              <span>Por {act.expand?.created_by?.name || 'Membro'}</span>
                              {act.completed && (
                                <span className="text-emerald-600 font-medium flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Concluído
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer with Danger Delete Button */}
          {canDelete && (
            <div className="p-4 border-t border-slate-200/80 bg-slate-50 flex items-center justify-between">
              <Button
                variant="ghost"
                onClick={() => setDeleteModalOpen(true)}
                className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 text-xs font-semibold h-8 px-2 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir negócio</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Excluir este negócio?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              Esta ação removerá permanentemente a oportunidade "{deal?.title}" e todo o histórico
              de atividades vinculado.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 mt-3">
            <Button
              variant="outline"
              onClick={() => setDeleteModalOpen(false)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleDeleteDeal}
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 font-semibold"
            >
              {deleting ? 'Excluindo…' : 'Sim, excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
