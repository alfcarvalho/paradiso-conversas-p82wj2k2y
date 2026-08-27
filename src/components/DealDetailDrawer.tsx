import React, { useState, useEffect } from 'react'
import {
  X,
  Calendar,
  Baby,
  Users,
  Clock,
  PhoneCall,
  CheckCircle2,
  FileText,
  Trash2,
  Send,
  MessageSquare,
  FileCheck,
  Check,
  Sparkles,
  Info,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, activityService, notificationService } from '@/services/crm'
import { formatDateBR, formatRelativeTimeBR, getInitials } from '@/lib/formatters'
import { calculateGradeFromDob, SCHOOL_GRADES } from '@/types/crm'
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type {
  Deal,
  PipelineStage,
  Activity,
  TeamMember,
  SchoolShift,
  PostVisitStatus,
  NegotiationStatus,
} from '@/types/crm'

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

  // Seção 1: Criança
  const [childName, setChildName] = useState('')
  const [childDob, setChildDob] = useState('')
  const [grade, setGrade] = useState('')
  const [shift, setShift] = useState<SchoolShift>('matutino')

  // Seção 2: Responsáveis
  const [fatherName, setFatherName] = useState('')
  const [motherName, setMotherName] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')

  // Seção 3: Pipeline e Visita
  const [stageId, setStageId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [visitDate, setVisitDate] = useState('')
  const [notes, setNotes] = useState('')

  // Seção 4: Acompanhamento
  const [postVisitStatus, setPostVisitStatus] = useState<PostVisitStatus>('pendente')
  const [postVisitFeedback, setPostVisitFeedback] = useState('')
  const [postVisitSentAt, setPostVisitSentAt] = useState('')
  const [negotiationStatus, setNegotiationStatus] = useState<NegotiationStatus>('pendente')
  const [negotiationNotes, setNegotiationNotes] = useState('')
  const [registrationLinkSentAt, setRegistrationLinkSentAt] = useState('')
  const [registrationCompletedAt, setRegistrationCompletedAt] = useState('')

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

  const toInputDate = (isoStr?: string) => {
    if (!isoStr) return ''
    return isoStr.split('T')[0]
  }

  const toInputDateTime = (isoStr?: string) => {
    if (!isoStr) return ''
    const d = new Date(isoStr)
    // format YYYY-MM-DDTHH:mm in local time
    const pad = (n: number) => n.toString().padStart(2, '0')
    const year = d.getFullYear()
    const month = pad(d.getMonth() + 1)
    const day = pad(d.getDate())
    const hours = pad(d.getHours())
    const minutes = pad(d.getMinutes())
    return `${year}-${month}-${day}T${hours}:${minutes}`
  }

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

      // Popula campos
      setChildName(fetchedDeal.child_name || fetchedDeal.title || '')
      setChildDob(toInputDate(fetchedDeal.child_dob))
      setGrade(fetchedDeal.grade || '')
      setShift(fetchedDeal.shift || 'matutino')

      setFatherName(fetchedDeal.father_name || '')
      setMotherName(fetchedDeal.mother_name || '')
      setContactName(fetchedDeal.contact_name || '')
      setContactPhone(fetchedDeal.contact_phone || '')
      setContactEmail(fetchedDeal.contact_email || '')

      setStageId(fetchedDeal.stage)
      setOwnerId(fetchedDeal.owner || '')
      setVisitDate(toInputDateTime(fetchedDeal.visit_date))
      setNotes(fetchedDeal.notes || '')

      setPostVisitStatus(fetchedDeal.post_visit_status || 'pendente')
      setPostVisitFeedback(fetchedDeal.post_visit_feedback || '')
      setPostVisitSentAt(toInputDateTime(fetchedDeal.post_visit_sent_at))
      setNegotiationStatus(fetchedDeal.negotiation_status || 'pendente')
      setNegotiationNotes(fetchedDeal.negotiation_notes || '')
      setRegistrationLinkSentAt(toInputDateTime(fetchedDeal.registration_link_sent_at))
      setRegistrationCompletedAt(toInputDateTime(fetchedDeal.registration_completed_at))
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar detalhes',
        description: 'Não foi possível buscar as informações da família.',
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

  const handleDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setChildDob(val)
    if (val) {
      const calculated = calculateGradeFromDob(val)
      if (calculated) {
        setGrade(calculated)
      }
    }
  }

  const handleSaveDeal = async () => {
    if (!deal) return
    setSaving(true)
    try {
      const currentStage = stages.find((s) => s.id === stageId)
      const isCompleted =
        currentStage?.name.toLowerCase().includes('matrícula concluída') ||
        currentStage?.name.toLowerCase().includes('matricula concluida')

      const mainName = childName.trim() || contactName.trim() || deal.title
      const familyTitle = `Família ${contactName.trim().split(' ').slice(-1)[0] || mainName.split(' ')[0]} (${mainName})`

      const updateData: Partial<Deal> = {
        title: familyTitle,
        child_name: childName.trim() || undefined,
        child_dob: childDob ? new Date(childDob).toISOString() : undefined,
        grade: grade || undefined,
        shift: shift || 'matutino',
        father_name: fatherName.trim() || undefined,
        mother_name: motherName.trim() || undefined,
        contact_name: contactName.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        stage: stageId,
        owner: ownerId || undefined,
        visit_date: visitDate ? new Date(visitDate).toISOString() : undefined,
        notes: notes.trim() || undefined,
        post_visit_status: postVisitStatus,
        post_visit_feedback: postVisitFeedback.trim() || undefined,
        post_visit_sent_at: postVisitSentAt ? new Date(postVisitSentAt).toISOString() : undefined,
        negotiation_status: negotiationStatus,
        negotiation_notes: negotiationNotes.trim() || undefined,
        registration_link_sent_at: registrationLinkSentAt
          ? new Date(registrationLinkSentAt).toISOString()
          : undefined,
        registration_completed_at: registrationCompletedAt
          ? new Date(registrationCompletedAt).toISOString()
          : undefined,
        closed_at: currentStage?.is_closed ? deal.closed_at || new Date().toISOString() : undefined,
      }

      await dealService.updateDeal(deal.id, updateData)

      if (isCompleted && team) {
        await notificationService.broadcastWonDeal(team.id, familyTitle, childName)
      }

      toast({
        title: 'Família atualizada!',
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
        title: 'Família excluída',
        description: 'O registro foi removido do funil de captação.',
      })
      setDeleteModalOpen(false)
      onDealUpdated()
      onClose()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Não foi possível remover este registro.',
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
        return <MessageSquare className="w-3.5 h-3.5 text-violet-500" />
      case 'meeting':
        return <Calendar className="w-3.5 h-3.5 text-amber-500" />
      case 'follow-up':
        return <Clock className="w-3.5 h-3.5 text-teal-500" />
      default:
        return <FileText className="w-3.5 h-3.5 text-slate-500" />
    }
  }

  // Check stage to determine if Section 4 (Acompanhamento) is visible
  const currentStageObj = stages.find((s) => s.id === stageId)
  const stagePosition = currentStageObj?.position || 1
  // Section 4 is visible from step 4 (Pós-Visita) onward
  const showFollowupSection = stagePosition >= 4

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <div className="w-screen max-w-[560px] bg-white shadow-2xl flex flex-col justify-between animate-slide-in-right">
          {/* Header */}
          <div className="p-5 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/70">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 truncate">
                  {deal?.title || 'Detalhes da Família'}
                </h2>
                {deal?.grade && (
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-teal-100 text-teal-800 rounded-full">
                    {deal.grade}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {deal?.contact_name ? `Responsável: ${deal.contact_name}` : 'Captação escolar'}
              </p>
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
                {/* SEÇÃO 1: DADOS DA CRIANÇA */}
                <div className="space-y-3.5 bg-slate-50/60 p-4 rounded-xl border border-slate-200/80">
                  <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
                    <Baby className="w-4 h-4 text-teal-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Seção 1: Dados da Criança
                    </h3>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">Nome da Criança</Label>
                    <Input
                      value={childName}
                      onChange={(e) => setChildName(e.target.value)}
                      className="h-9 text-sm bg-white"
                      placeholder="Nome completo da criança"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Data de Nasc.</Label>
                      <Input
                        type="date"
                        value={childDob}
                        onChange={handleDobChange}
                        className="h-9 text-sm bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-slate-700">Série</Label>
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-[10px] text-teal-600 font-medium cursor-help flex items-center gap-0.5">
                                <Info className="w-3 h-3" /> Auto
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs text-xs">
                              Calculado automaticamente pela data de nascimento (corte 31/03).
                              Editável.
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                      <Select value={grade} onValueChange={setGrade}>
                        <SelectTrigger className="h-9 text-xs bg-white">
                          <SelectValue placeholder="Série" />
                        </SelectTrigger>
                        <SelectContent className="max-h-56">
                          {SCHOOL_GRADES.map((g) => (
                            <SelectItem key={g} value={g}>
                              {g}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                      <Select value={shift} onValueChange={(v: SchoolShift) => setShift(v)}>
                        <SelectTrigger className="h-9 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="matutino">Matutino</SelectItem>
                          <SelectItem value="vespertino">Vespertino</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* SEÇÃO 2: DADOS DOS RESPONSÁVEIS */}
                <div className="space-y-3.5 bg-slate-50/60 p-4 rounded-xl border border-slate-200/80">
                  <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
                    <Users className="w-4 h-4 text-teal-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Seção 2: Dados dos Responsáveis
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Nome do Pai</Label>
                      <Input
                        value={fatherName}
                        onChange={(e) => setFatherName(e.target.value)}
                        placeholder="Nome do pai"
                        className="h-9 text-sm bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Nome da Mãe</Label>
                      <Input
                        value={motherName}
                        onChange={(e) => setMotherName(e.target.value)}
                        placeholder="Nome da mãe"
                        className="h-9 text-sm bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Responsável Principal (para contato)
                    </Label>
                    <Input
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Ex: Mariana Silva"
                      className="h-9 text-sm bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Telefone</Label>
                      <Input
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="(11) 98765-4321"
                        className="h-9 text-sm bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">E-mail</Label>
                      <Input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="email@exemplo.com.br"
                        className="h-9 text-sm bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* SEÇÃO 3: PIPELINE E VISITA */}
                <div className="space-y-3.5 bg-slate-50/60 p-4 rounded-xl border border-slate-200/80">
                  <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
                    <Calendar className="w-4 h-4 text-teal-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Seção 3: Pipeline e Visita
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Etapa Atual</Label>
                      <Select value={stageId} onValueChange={setStageId}>
                        <SelectTrigger className="h-9 text-xs bg-white">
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

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Responsável pelo Atendimento
                      </Label>
                      <Select value={ownerId} onValueChange={setOwnerId}>
                        <SelectTrigger className="h-9 text-xs bg-white">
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
                      Data e Horário da Visita
                    </Label>
                    <Input
                      type="datetime-local"
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                      className="h-9 text-sm bg-white"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Observações Gerais
                    </Label>
                    <Textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={2}
                      placeholder="Contexto, observações da família, etc..."
                      className="text-xs resize-none bg-white"
                    />
                  </div>
                </div>

                {/* SEÇÃO 4: ACOMPANHAMENTO (Visível a partir de Pós-Visita) */}
                {showFollowupSection && (
                  <div className="space-y-3.5 bg-teal-50/40 p-4 rounded-xl border border-teal-200/80">
                    <div className="flex items-center justify-between pb-1 border-b border-teal-200">
                      <div className="flex items-center gap-2">
                        <FileCheck className="w-4 h-4 text-teal-700" />
                        <h3 className="text-xs font-bold uppercase tracking-wider text-teal-900">
                          Seção 4: Acompanhamento & Matrícula
                        </h3>
                      </div>
                      <span className="text-[10px] font-bold bg-teal-200/60 text-teal-900 px-2 py-0.5 rounded-full">
                        Funil Avançado
                      </span>
                    </div>

                    {/* Pós-visita */}
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold text-slate-700">
                            Status Pós-Visita
                          </Label>
                          <Select
                            value={postVisitStatus}
                            onValueChange={(v: PostVisitStatus) => setPostVisitStatus(v)}
                          >
                            <SelectTrigger className="h-9 text-xs bg-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="pendente">Pendente</SelectItem>
                              <SelectItem value="enviado">Enviado</SelectItem>
                              <SelectItem value="respondido">Respondido</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-semibold text-slate-700">
                            Pós-Visita Enviado em
                          </Label>
                          <Input
                            type="datetime-local"
                            value={postVisitSentAt}
                            onChange={(e) => setPostVisitSentAt(e.target.value)}
                            className="h-9 text-sm bg-white"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Feedback da Família
                        </Label>
                        <Textarea
                          value={postVisitFeedback}
                          onChange={(e) => setPostVisitFeedback(e.target.value)}
                          rows={2}
                          placeholder="Ex: Gostaram muito, querem negociar desconto para irmãos..."
                          className="text-xs resize-none bg-white"
                        />
                      </div>
                    </div>

                    {/* Negociação */}
                    <div className="space-y-2 pt-2 border-t border-teal-100">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold text-slate-700">
                            Status da Negociação
                          </Label>
                          <Select
                            value={negotiationStatus}
                            onValueChange={(v: NegotiationStatus) => setNegotiationStatus(v)}
                          >
                            <SelectTrigger className="h-9 text-xs bg-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="pendente">Pendente</SelectItem>
                              <SelectItem value="em_andamento">Em Andamento</SelectItem>
                              <SelectItem value="concluido">Concluído</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs font-semibold text-slate-700">
                            Link de Cadastro Enviado em
                          </Label>
                          <Input
                            type="datetime-local"
                            value={registrationLinkSentAt}
                            onChange={(e) => setRegistrationLinkSentAt(e.target.value)}
                            className="h-9 text-sm bg-white"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Notas da Negociação
                        </Label>
                        <Textarea
                          value={negotiationNotes}
                          onChange={(e) => setNegotiationNotes(e.target.value)}
                          rows={2}
                          placeholder="Condições discutidas com a direção, valores, bolsas..."
                          className="text-xs resize-none bg-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">
                          Cadastro Concluído em
                        </Label>
                        <Input
                          type="datetime-local"
                          value={registrationCompletedAt}
                          onChange={(e) => setRegistrationCompletedAt(e.target.value)}
                          className="h-9 text-sm bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Save Button */}
                <Button
                  onClick={handleSaveDeal}
                  disabled={saving}
                  className="w-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-10 rounded-xl shadow-xs"
                >
                  {saving ? 'Salvando…' : 'Salvar Alterações da Família'}
                </Button>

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
                          <SelectItem value="email">Mensagem / WhatsApp</SelectItem>
                          <SelectItem value="meeting">Visita presencial</SelectItem>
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
                      placeholder="Descreva o contato com a família..."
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
                    Histórico & Timeline de Atendimento
                  </h3>

                  {activities.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3">
                      Nenhuma atividade registrada ainda.
                    </p>
                  ) : (
                    <div className="relative pl-5 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-[2px] before:bg-slate-200">
                      {activities.map((act) => (
                        <div key={act.id} className="relative text-xs">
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
                <span>Excluir família</span>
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
              Excluir esta família?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              Esta ação removerá permanentemente o cadastro da família "{deal?.title}" e todo o
              histórico de interações.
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

export default DealDetailDrawer
