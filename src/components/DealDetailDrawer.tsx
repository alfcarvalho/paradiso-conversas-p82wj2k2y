import React, { useState, useEffect } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Baby,
  Users,
  Calendar,
  Phone,
  Mail,
  Send,
  MessageCircle,
  FileCheck2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Trash2,
  Share2,
  Sparkles,
  UserCheck,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  dealService,
  activityService,
  loyaltyService,
  whatsappOfficialService,
} from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import {
  calculateGradeFromDob,
  SCHOOL_GRADES,
  LEAD_ORIGIN_LABELS,
  type Deal,
  type PipelineStage,
  type Activity,
  type SchoolShift,
  type PostVisitStatus,
  type NegotiationStatus,
  type LeadOrigin,
} from '@/types/crm'
import { useToast } from '@/hooks/use-toast'

interface DealDetailDrawerProps {
  dealId: string | null
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onClose?: () => void
  stages: PipelineStage[]
  members?: any[]
  onDealUpdated: (updatedDeal?: Deal) => void | Promise<void>
  onDealDeleted?: (dealId: string) => void
}

export const DealDetailDrawer: React.FC<DealDetailDrawerProps> = ({
  dealId,
  open: controlledOpen,
  onOpenChange,
  onClose,
  stages,
  onDealUpdated,
  onDealDeleted,
}) => {
  const isOpen = controlledOpen !== undefined ? controlledOpen : Boolean(dealId)
  const handleOpenChange = (v: boolean) => {
    if (!v && onClose) onClose()
    if (onOpenChange) onOpenChange(v)
  }
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [deal, setDeal] = useState<Deal | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [allDeals, setAllDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Edit fields
  const [title, setTitle] = useState('')
  const [childName, setChildName] = useState('')
  const [childDob, setChildDob] = useState('')
  const [grade, setGrade] = useState('')
  const [shift, setShift] = useState<SchoolShift>('matutino')
  const [fatherName, setFatherName] = useState('')
  const [motherName, setMotherName] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [stageId, setStageId] = useState('')

  // Pilar 1 & Fidelização fields
  const [origin, setOrigin] = useState<LeadOrigin>('site')
  const [referredBy, setReferredBy] = useState<string>('')
  const [visitConductor, setVisitConductor] = useState('')
  const [visitNotes, setVisitNotes] = useState('')
  const [visitDate, setVisitDate] = useState('')

  // Fluxo de matrícula
  const [postVisitStatus, setPostVisitStatus] = useState<PostVisitStatus>('pendente')
  const [postVisitFeedback, setPostVisitFeedback] = useState('')
  const [negotiationStatus, setNegotiationStatus] = useState<NegotiationStatus>('pendente')
  const [negotiationNotes, setNegotiationNotes] = useState('')
  const [sendingRdMessage, setSendingRdMessage] = useState(false)

  // Activity creation
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newActivityType, setNewActivityType] = useState<
    'call' | 'email' | 'meeting' | 'follow-up' | 'note'
  >('follow-up')
  const [newActivityDate, setNewActivityDate] = useState('')

  useEffect(() => {
    if (isOpen && dealId) {
      setLoading(true)
      Promise.all([
        dealService.getDeal(dealId),
        activityService.getActivitiesByDeal(dealId),
        team ? dealService.getDealsByTeam(team.id) : Promise.resolve([]),
      ])
        .then(([d, acts, dls]) => {
          setDeal(d)
          setActivities(acts)
          setAllDeals(dls)

          setTitle(d.title || '')
          setChildName(d.child_name || '')
          setChildDob(d.child_dob ? d.child_dob.split('T')[0] : '')
          setGrade(d.grade || '')
          setShift(d.shift || 'matutino')
          setFatherName(d.father_name || '')
          setMotherName(d.mother_name || '')
          setContactName(d.contact_name || '')
          setContactPhone(d.contact_phone || '')
          setContactEmail(d.contact_email || '')
          setNotes(d.notes || '')
          setStageId(d.stage || '')

          setOrigin(d.origin || 'site')
          setReferredBy(d.referred_by || '')
          setVisitConductor(d.visit_conductor || '')
          setVisitNotes(d.visit_notes || '')
          setVisitDate(d.visit_date ? d.visit_date.split('T')[0] : '')

          setPostVisitStatus(d.post_visit_status || 'pendente')
          setPostVisitFeedback(d.post_visit_feedback || '')
          setNegotiationStatus(d.negotiation_status || 'pendente')
          setNegotiationNotes(d.negotiation_notes || '')
        })
        .catch(() => {
          toast({
            variant: 'destructive',
            title: 'Erro ao carregar detalhes',
            description: 'Não foi possível carregar as informações da família.',
          })
        })
        .finally(() => setLoading(false))
    }
  }, [dealId, team])

  const handleSaveGeneral = async () => {
    if (!deal) return
    setSaving(true)
    try {
      const updated = await dealService.updateDeal(deal.id, {
        title: title.trim() || deal.title,
        child_name: childName.trim() || undefined,
        child_dob: childDob ? new Date(childDob).toISOString() : undefined,
        grade: grade || undefined,
        shift,
        father_name: fatherName.trim() || undefined,
        mother_name: motherName.trim() || undefined,
        contact_name: contactName.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        origin: origin || undefined,
        referred_by: referredBy || undefined,
        visit_conductor: visitConductor.trim() || undefined,
        visit_notes: visitNotes.trim() || undefined,
        visit_date: visitDate ? new Date(visitDate).toISOString() : undefined,
        notes: notes.trim() || undefined,
      })

      setDeal(updated)
      onDealUpdated(updated)
      toast({
        title: 'Dados salvos!',
        description: 'As alterações da família foram atualizadas com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Tente novamente mais tarde.',
      })
    } finally {
      setSaving(false)
    }
  }

  // Quick Action: Marcar visita realizada e perguntar follow-up
  const handleMarkVisitCompleted = async () => {
    if (!deal || !team) return
    const nowIso = new Date().toISOString()
    try {
      // Find stage "Visita Realizada" or "Pós-Visita"
      const posVisitStage = stages.find(
        (s) =>
          s.name.toLowerCase().includes('pós-visita') ||
          s.name.toLowerCase().includes('pos-visita'),
      )
      const visitRealizadaStage = stages.find((s) =>
        s.name.toLowerCase().includes('visita realizada'),
      )
      const targetStage = posVisitStage || visitRealizadaStage

      const updatePayload: Partial<Deal> = {
        visit_date: nowIso,
        post_visit_status: 'pendente',
      }
      if (targetStage) {
        updatePayload.stage = targetStage.id
        setStageId(targetStage.id)
      }

      const updated = await dealService.updateDeal(deal.id, updatePayload)
      setDeal(updated)
      onDealUpdated(updated)

      // Criar follow-up automático de pós-visita
      await activityService.createActivity({
        deal: deal.id,
        type: 'follow-up',
        title: 'Follow-up de Pós-Visita: Coletar feedback e impressões dos pais',
        due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        completed: false,
        created_by: user?.id,
      })

      // Refresh activities
      const acts = await activityService.getActivitiesByDeal(deal.id)
      setActivities(acts)

      toast({
        title: 'Visita confirmada!',
        description:
          'Visita registrada como realizada e follow-up de pós-visita agendado automaticamente.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao marcar visita',
        description: 'Não foi possível atualizar o status da visita.',
      })
    }
  }

  // Add activity / task
  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deal || !newActivityTitle.trim()) return

    try {
      const created = await activityService.createActivity({
        deal: deal.id,
        title: newActivityTitle.trim(),
        type: newActivityType,
        due_at: newActivityDate ? new Date(newActivityDate).toISOString() : undefined,
        completed: false,
        created_by: user?.id,
      })

      setActivities((prev) => [created, ...prev])
      setNewActivityTitle('')
      setNewActivityDate('')
      toast({
        title: 'Tarefa adicionada!',
        description: 'Atividade agendada com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao adicionar tarefa',
        description: 'Tente novamente.',
      })
    }
  }

  // Toggle complete activity
  const handleToggleActivity = async (act: Activity) => {
    try {
      if (!act.completed) {
        const completed = await activityService.completeActivity(act.id)
        setActivities((prev) => prev.map((a) => (a.id === act.id ? completed : a)))
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // Send WhatsApp message via Meta Cloud API with wa.me fallback
  const handleSendWhatsApp = async (forceWaMe = false) => {
    if (!contactPhone) return
    const cleanPhone = contactPhone.replace(/\D/g, '')
    const parent = motherName || fatherName || contactName || 'Família'
    const student = childName ? `do(a) ${childName}` : ''
    const rawMsg = `Olá, ${parent}! Tudo bem? Aqui é da equipe da escola. Estamos à disposição para tirar qualquer dúvida sobre a matrícula e a proposta pedagógica ${student}. Como podemos ajudar?`

    if (forceWaMe) {
      const msg = encodeURIComponent(rawMsg)
      window.open(`https://wa.me/55${cleanPhone}?text=${msg}`, '_blank')
      return
    }

    setSendingRdMessage(true)
    try {
      await whatsappOfficialService.sendMessage({
        phone: cleanPhone,
        name: parent,
        message: rawMsg,
      })

      toast({
        title: 'Mensagem enviada pelo WhatsApp Oficial! 💬',
        description: `Mensagem entregue com sucesso para ${parent}.`,
      })
    } catch (err: any) {
      console.warn('Erro ao enviar via WhatsApp Oficial:', err)
      const errorMsg =
        err?.code === 'WHATSAPP_WINDOW_CLOSED'
          ? 'Janela de 24 horas fechada para este contato no WhatsApp.'
          : err?.code === 'META_CREDENTIALS_NOT_CONFIGURED'
            ? 'WhatsApp Oficial ainda não configurado (credenciais pendentes em Configurações).'
            : err?.message || 'Falha ao conectar com WhatsApp Oficial.'

      toast({
        variant: 'destructive',
        title: 'WhatsApp Oficial: abrindo WhatsApp direto',
        description: `${errorMsg} Abrindo contingência via wa.me...`,
      })

      const msg = encodeURIComponent(rawMsg)
      window.open(`https://wa.me/55${cleanPhone}?text=${msg}`, '_blank')
    } finally {
      setSendingRdMessage(false)
    }
  }

  // Delete deal
  const handleDeleteDeal = async () => {
    if (!deal || !confirm('Tem certeza que deseja remover esta família do CRM?')) return
    try {
      await dealService.deleteDeal(deal.id)
      toast({
        title: 'Família excluída',
        description: 'O registro foi removido com sucesso.',
      })
      if (onDealDeleted) onDealDeleted(deal.id)
      handleOpenChange(false)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Não foi possível remover o registro.',
      })
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={handleOpenChange}>
      <SheetContent className="sm:max-w-xl w-full p-0 overflow-y-auto bg-slate-50 border-l border-slate-200">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Carregando detalhes...</div>
        ) : !deal ? (
          <div className="p-10 text-center text-xs text-slate-400">Família não encontrada.</div>
        ) : (
          <div className="flex flex-col h-full">
            {/* Header */}
            <SheetHeader className="p-5 bg-white border-b border-slate-200">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <SheetTitle className="text-lg font-bold text-slate-900 text-left">
                    {deal.title}
                  </SheetTitle>
                  <p className="text-xs text-slate-500 text-left">
                    Aluno: <strong>{deal.child_name || 'Não informado'}</strong> • Série:{' '}
                    <strong>{deal.grade || 'Não informada'}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {contactPhone && (
                    <Button
                      size="sm"
                      onClick={() => handleSendWhatsApp(false)}
                      disabled={sendingRdMessage}
                      className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 shadow-2xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{sendingRdMessage ? 'Enviando...' : 'WhatsApp Oficial'}</span>
                    </Button>
                  )}
                </div>
              </div>
            </SheetHeader>

            {/* Content Body */}
            <div className="p-5 space-y-6 flex-1">
              {/* Quick Actions Bar & AI Suggestion */}
              <div className="space-y-3">
                <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleMarkVisitCompleted}
                      className="h-8 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border-teal-200 flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                      <span>Confirmar Visita Realizada</span>
                    </Button>
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleDeleteDeal}
                    className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>

                {/* AI Proactive Suggestion for Deal */}
                <div className="p-3 bg-gradient-to-r from-teal-500/10 via-emerald-500/10 to-teal-500/5 rounded-2xl border border-teal-200/70 flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 text-xs">
                    <span className="font-bold text-teal-900 block">
                      Sugestão Inteligente do Agente Nexo:
                    </span>
                    <p className="text-slate-600 text-[11px] mt-0.5">
                      {deal.visit_date
                        ? 'Que tal enviar uma mensagem de pós-visita? Famílias que recebem acolhimento nas primeiras 48h têm taxa de conversão 40% superior.'
                        : 'A família está sem visita agendada. Sugira 2 opções de horários no WhatsApp para conhecerem o espaço Maker!'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Seção 1: Dados do Aluno & Responsáveis */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-4">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Baby className="w-4 h-4 text-teal-600" />
                  <span>Informações do Aluno & Família</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Nome da Criança</Label>
                    <Input
                      value={childName}
                      onChange={(e) => setChildName(e.target.value)}
                      className="h-8.5 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Série Letiva</Label>
                    <Select value={grade} onValueChange={setGrade}>
                      <SelectTrigger className="h-8.5 text-xs">
                        <SelectValue placeholder="Selecione a série" />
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
                    <Label className="text-xs text-slate-600">Data de Nascimento</Label>
                    <Input
                      type="date"
                      value={childDob}
                      onChange={(e) => setChildDob(e.target.value)}
                      className="h-8.5 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Turno</Label>
                    <Select value={shift} onValueChange={(v: SchoolShift) => setShift(v)}>
                      <SelectTrigger className="h-8.5 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="matutino">Matutino</SelectItem>
                        <SelectItem value="vespertino">Vespertino</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Nome da Mãe</Label>
                    <Input
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      className="h-8.5 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Nome do Pai</Label>
                    <Input
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="h-8.5 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Telefone</Label>
                    <Input
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="h-8.5 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">E-mail</Label>
                    <Input
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="h-8.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Seção 2: Pilar 1 - Visita, Origem & Indicação */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-4">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-teal-600" />
                  <span>Visita Pedagógica & Origem do Lead</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Origem do Lead</Label>
                    <Select value={origin} onValueChange={(v: LeadOrigin) => setOrigin(v)}>
                      <SelectTrigger className="h-8.5 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(LEAD_ORIGIN_LABELS).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-indigo-700 flex items-center gap-1">
                      <Share2 className="w-3.5 h-3.5" /> Indicado por
                    </Label>
                    <Select value={referredBy} onValueChange={setReferredBy}>
                      <SelectTrigger className="h-8.5 text-xs bg-indigo-50/50 border-indigo-200">
                        <SelectValue placeholder="Nenhuma indicação" />
                      </SelectTrigger>
                      <SelectContent className="max-h-56">
                        <SelectItem value="none">Nenhuma indicação</SelectItem>
                        {allDeals
                          .filter((d) => d.id !== deal.id)
                          .map((d) => (
                            <SelectItem key={d.id} value={d.id}>
                              {d.title}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Data da Visita</Label>
                    <Input
                      type="date"
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                      className="h-8.5 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Condutor da Visita</Label>
                    <Input
                      value={visitConductor}
                      onChange={(e) => setVisitConductor(e.target.value)}
                      placeholder="Ex: Profa. Ana Paula"
                      className="h-8.5 text-xs"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs text-slate-600">
                      Observações da Visita & Destaques da Educação Personalizada
                    </Label>
                    <Textarea
                      value={visitNotes}
                      onChange={(e) => setVisitNotes(e.target.value)}
                      placeholder="Pontos de maior interesse, acolhimento, virtudes enfatizadas..."
                      className="text-xs min-h-[70px]"
                    />
                  </div>
                </div>

                <Button
                  onClick={handleSaveGeneral}
                  disabled={saving}
                  className="w-full h-8.5 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl"
                >
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </Button>
              </div>

              {/* Seção 3: Atividades & Tarefas */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-teal-600" />
                    <span>Tarefas & Follow-ups ({activities.length})</span>
                  </h3>
                </div>

                <form onSubmit={handleAddActivity} className="space-y-2.5 pt-1">
                  <Input
                    value={newActivityTitle}
                    onChange={(e) => setNewActivityTitle(e.target.value)}
                    placeholder="Adicionar lembrete ou tarefa..."
                    className="h-8.5 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <Input
                      type="date"
                      value={newActivityDate}
                      onChange={(e) => setNewActivityDate(e.target.value)}
                      className="h-8 text-xs font-mono w-40"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      className="h-8 text-xs bg-slate-900 text-white hover:bg-slate-800 ml-auto"
                    >
                      Adicionar
                    </Button>
                  </div>
                </form>

                <div className="space-y-2 max-h-48 overflow-y-auto pt-2">
                  {activities.map((act) => (
                    <div
                      key={act.id}
                      onClick={() => handleToggleActivity(act)}
                      className={`p-2.5 rounded-xl border flex items-center justify-between text-xs cursor-pointer transition-all ${
                        act.completed
                          ? 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                          : 'bg-white border-slate-200 hover:border-teal-300'
                      }`}
                    >
                      <span className="truncate">{act.title}</span>
                      {act.due_at && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-2">
                          {formatDateBR(act.due_at)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
