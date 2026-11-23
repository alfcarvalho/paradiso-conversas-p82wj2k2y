import React, { useState, useEffect, useRef } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
  Check,
  Plus,
  Sun,
  Moon,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  dealService,
  activityService,
  whatsappService,
  whatsappOfficialService,
} from '@/services/crm'
import { formatDateBR, getInitials, formatRelativeTimeBR } from '@/lib/formatters'
import { GradePicker } from '@/components/GradePicker'
import {
  LEAD_ORIGIN_LABELS,
  type Deal,
  type PipelineStage,
  type Activity,
  type SchoolShift,
  type PostVisitStatus,
  type NegotiationStatus,
  type LeadOrigin,
  type WhatsAppConversation,
  type WhatsAppMessage,
} from '@/types/crm'
import { TagChip } from '@/components/TagChip'
import { Megaphone } from 'lucide-react'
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

  const [activeTab, setActiveTab] = useState<'perfil' | 'atividades' | 'mensagens'>('perfil')

  const [deal, setDeal] = useState<Deal | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [allDeals, setAllDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // WhatsApp conversation state for this deal
  const [conversation, setConversation] = useState<WhatsAppConversation | null>(null)
  const [chatMessages, setChatMessages] = useState<WhatsAppMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [sendingMsg, setSendingMsg] = useState(false)
  const chatBottomRef = useRef<HTMLDivElement>(null)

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
        team
          ? whatsappService
              .getConversationsByTeam(team.id, 200)
              .catch(() => [] as WhatsAppConversation[])
          : Promise.resolve([]),
      ])
        .then(([d, acts, dls, convs]) => {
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

          // Link WhatsApp conversation by deal or by normalized phone
          const cleanPhone = (d.contact_phone || '').replace(/\D/g, '')
          const matchingConv = convs.find(
            (c) =>
              c.deal === d.id ||
              (cleanPhone && c.phone_number?.replace(/\D/g, '').endsWith(cleanPhone.slice(-8))),
          )
          if (matchingConv) {
            setConversation(matchingConv)
            setChatMessages(matchingConv.messages_history || [])
          } else {
            setConversation(null)
            setChatMessages([])
          }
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
  }, [dealId, isOpen, team])

  useEffect(() => {
    if (activeTab === 'mensagens') {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [activeTab, chatMessages])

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

      // O nome editado pela equipe nunca volta a ser sobrescrito pelo perfil do
      // WhatsApp: grava a flag na conversa (o nome de exibição do inbox passa a
      // ser o título/nome de contato escolhido aqui).
      const tituloNovo = title.trim()
      const nomeMudou =
        !!tituloNovo && !!deal.title && tituloNovo !== deal.title
          ? true
          : !!tituloNovo &&
            !!(deal.contact_name || '').trim() &&
            contactName.trim() !== (deal.contact_name || '').trim()
      if (conversation && nomeMudou) {
        try {
          await whatsappService.updateConversation(conversation.id, {
            display_name: tituloNovo || contactName.trim(),
            name_edited: true,
          })
        } catch {
          // Sem conversa de WhatsApp vinculada (ou falha de rede): a edição do
          // deal vale só para o CRM — nada quebra.
        }
      }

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

  // Quick Action: Marcar visita realizada e criar follow-up
  const handleMarkVisitCompleted = async () => {
    if (!deal || !team) return
    const nowIso = new Date().toISOString()
    try {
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

      await activityService.createActivity({
        deal: deal.id,
        type: 'follow-up',
        title: 'Follow-up de Pós-Visita: Coletar feedback e impressões dos pais',
        due_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        completed: false,
        created_by: user?.id,
      })

      const acts = await activityService.getActivitiesByDeal(deal.id)
      setActivities(acts)

      toast({
        title: 'Visita confirmada!',
        description: 'Visita registrada e follow-up de pós-visita criado com sucesso.',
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
        toast({
          title: 'Tarefa concluída!',
        })
      }
    } catch {
      /* ignore */
    }
  }

  // Send message inside the "Mensagens" tab
  const handleSendChatMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const text = chatInput.trim()
    if (!text || !contactPhone) return

    setSendingMsg(true)
    const cleanPhone = contactPhone.replace(/\D/g, '')
    const parent = motherName || fatherName || contactName || 'Família'
    const newMsg: WhatsAppMessage = {
      sender: 'human',
      text,
      timestamp: new Date().toISOString(),
    }

    try {
      // Send via Meta Cloud API
      await whatsappOfficialService.sendMessage({
        phone: cleanPhone,
        name: parent,
        message: text,
      })

      const updatedHistory = [...chatMessages, newMsg]
      setChatMessages(updatedHistory)
      setChatInput('')

      if (conversation) {
        await whatsappService.updateConversation(conversation.id, {
          messages_history: updatedHistory,
          last_message: text,
          last_message_at: new Date().toISOString(),
          message_count: (conversation.message_count || 0) + 1,
        })
      }

      toast({
        title: 'Mensagem enviada!',
        description: `Entregue via WhatsApp Oficial para ${parent}.`,
      })
    } catch (err: any) {
      console.warn('Erro envio WhatsApp:', err)
      const errorMsg =
        err?.code === 'WHATSAPP_WINDOW_CLOSED'
          ? 'Janela de 24 horas fechada para este contato no WhatsApp.'
          : err?.code === 'META_CREDENTIALS_NOT_CONFIGURED'
            ? 'WhatsApp Oficial ainda não configurado (credenciais pendentes).'
            : err?.message || 'Falha ao conectar com WhatsApp Oficial.'

      toast({
        variant: 'destructive',
        title: 'WhatsApp Oficial: abrindo wa.me',
        description: `${errorMsg} Redirecionando...`,
      })

      const msg = encodeURIComponent(text)
      window.open(`https://wa.me/55${cleanPhone}?text=${msg}`, '_blank')
    } finally {
      setSendingMsg(false)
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

  const initials = getInitials(deal?.child_name || deal?.title || 'F')
  const isRemat =
    deal?.title?.toLowerCase().includes('rematr') ||
    deal?.notes?.toLowerCase().includes('rematrícula')

  return (
    <Sheet open={isOpen} onOpenChange={handleOpenChange}>
      <SheetContent className="sm:max-w-xl w-full p-0 overflow-hidden bg-white border-l border-[#E5E9F0] shadow-lg flex flex-col">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-400">Carregando detalhes...</div>
        ) : !deal ? (
          <div className="p-10 text-center text-xs text-slate-400">Família não encontrada.</div>
        ) : (
          <div className="flex flex-col h-full min-h-0 bg-white">
            {/* Header Clean - Inspiração RD Conversas */}
            <SheetHeader className="p-4 sm:p-5 bg-white border-b border-[#E5E9F0] shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Teal Gradient Rounded Avatar */}
                  <div className="w-11 h-11 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-2xs">
                    {initials}
                  </div>

                  <div className="min-w-0 text-left">
                    <div className="flex items-center gap-2 flex-wrap">
                      <SheetTitle className="text-base font-bold text-slate-900 tracking-tight truncate">
                        {deal.title}
                      </SheetTitle>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      {deal.child_name && (
                        <span className="text-[11px] font-medium text-teal-800">
                          {deal.child_name}
                        </span>
                      )}
                      {deal.grade && <TagChip label={deal.grade} variant="teal" size="xs" />}
                      {deal.shift && (
                        <TagChip
                          label={deal.shift === 'matutino' ? 'Matutino' : 'Vespertino'}
                          variant={deal.shift === 'matutino' ? 'amber' : 'indigo'}
                          size="xs"
                        />
                      )}
                      <TagChip
                        label={isRemat ? 'Rematrícula' : 'Nova Matrícula'}
                        variant={isRemat ? 'purple' : 'cyan'}
                        size="xs"
                      />
                      {deal.ad_headline && (
                        <TagChip
                          label={`Anúncio: ${deal.ad_headline}`}
                          variant="rose"
                          icon={<Megaphone className="w-2.5 h-2.5 text-rose-600" />}
                          size="xs"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Header Action: Excluir */}
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleDeleteDeal}
                    className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Excluir Família"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </SheetHeader>

            {/* Clean Tabs System: Perfil | Atividades | Mensagens */}
            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as any)}
              className="flex-1 flex flex-col min-h-0 bg-white"
            >
              <div className="px-5 border-b border-[#E5E9F0] bg-white shrink-0">
                <TabsList className="bg-transparent h-10 p-0 gap-6 border-0 rounded-none justify-start">
                  <TabsTrigger
                    value="perfil"
                    className="rounded-none border-b-2 border-transparent px-1 pb-2 pt-2 text-xs font-medium text-slate-500 data-[state=active]:border-teal-600 data-[state=active]:text-teal-900 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                  >
                    Perfil da Família
                  </TabsTrigger>
                  <TabsTrigger
                    value="atividades"
                    className="rounded-none border-b-2 border-transparent px-1 pb-2 pt-2 text-xs font-medium text-slate-500 data-[state=active]:border-teal-600 data-[state=active]:text-teal-900 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                  >
                    Atividades ({activities.length})
                  </TabsTrigger>
                  <TabsTrigger
                    value="mensagens"
                    className="rounded-none border-b-2 border-transparent px-1 pb-2 pt-2 text-xs font-medium text-slate-500 data-[state=active]:border-teal-600 data-[state=active]:text-teal-900 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                  >
                    Mensagens
                    {chatMessages.length > 0 && (
                      <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] bg-teal-50 text-teal-800 border border-[#c7ede6]">
                        {chatMessages.length}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* ABA 1: PERFIL */}
              <TabsContent
                value="perfil"
                className="flex-1 overflow-y-auto p-5 space-y-4 m-0 data-[state=inactive]:hidden"
              >
                {/* Ações Rápidas & Visita */}
                <div className="bg-[#f8fafc] p-3.5 rounded-xl border border-[#E5E9F0] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={handleMarkVisitCompleted}
                      className="h-8 text-xs font-medium text-teal-900 bg-white hover:bg-teal-50 border border-[#c7ede6] rounded-lg shadow-2xs flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                      <span>Confirmar Visita Realizada</span>
                    </Button>
                  </div>
                  {deal.visit_date && (
                    <span className="text-[11px] text-slate-500 font-medium">
                      Visita: {formatDateBR(deal.visit_date)}
                    </span>
                  )}
                </div>

                {/* Sugestão Proativa do Agente */}
                <div className="p-3 bg-teal-50/60 rounded-xl border border-[#c7ede6] flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 text-xs">
                    <span className="font-semibold text-teal-950 block">
                      Sugestão do Agente Nexo
                    </span>
                    <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">
                      {deal.visit_date
                        ? 'Envie uma mensagem de pós-visita para reforçar a proposta pedagógica e tirar dúvidas sobre a matrícula.'
                        : 'A família ainda não agendou visita. Convide-a para conhecer o colégio e a proposta pedagógica.'}
                    </p>
                  </div>
                </div>

                {/* Bloco 1: Dados do Aluno & Contatos */}
                <div className="bg-white p-4 rounded-xl border border-[#E5E9F0] shadow-2xs space-y-3">
                  <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Baby className="w-3.5 h-3.5 text-teal-600" />
                    <span>Dados do Aluno & Contatos</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">
                        Nome do Card / Família
                      </Label>
                      <Input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">Nome da Criança</Label>
                      <Input
                        value={childName}
                        onChange={(e) => setChildName(e.target.value)}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">Série Letiva</Label>
                      <GradePicker
                        value={grade}
                        onChange={setGrade}
                        placeholder="Selecione a série"
                        triggerClassName="h-8 border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">Turno</Label>
                      <Select value={shift} onValueChange={(v: SchoolShift) => setShift(v)}>
                        <SelectTrigger className="h-8 text-xs border-[#E5E9F0] rounded-lg">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="matutino">Matutino</SelectItem>
                          <SelectItem value="vespertino">Vespertino</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">
                        Data de Nascimento
                      </Label>
                      <Input
                        type="date"
                        value={childDob}
                        onChange={(e) => setChildDob(e.target.value)}
                        className="h-8 text-xs font-mono border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">
                        Telefone / WhatsApp
                      </Label>
                      <Input
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className="h-8 text-xs font-mono border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">Nome da Mãe</Label>
                      <Input
                        value={motherName}
                        onChange={(e) => setMotherName(e.target.value)}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">Nome do Pai</Label>
                      <Input
                        value={fatherName}
                        onChange={(e) => setFatherName(e.target.value)}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">
                        Contato Principal
                      </Label>
                      <Input
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">E-mail</Label>
                      <Input
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {/* Bloco 2: Visita Pedagógica & Origem */}
                <div className="bg-white p-4 rounded-xl border border-[#E5E9F0] shadow-2xs space-y-3">
                  <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-teal-600" />
                    <span>Visita Pedagógica & Origem</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs text-slate-600 font-normal">Origem do Lead</Label>
                      <Select value={origin} onValueChange={(v: LeadOrigin) => setOrigin(v)}>
                        <SelectTrigger className="h-8 text-xs border-[#E5E9F0] rounded-lg">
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
                      <Label className="text-xs text-slate-600 font-normal">Data da Visita</Label>
                      <Input
                        type="date"
                        value={visitDate}
                        onChange={(e) => setVisitDate(e.target.value)}
                        className="h-8 text-xs font-mono border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs text-slate-600 font-normal">
                        Condutor da Visita
                      </Label>
                      <Input
                        value={visitConductor}
                        onChange={(e) => setVisitConductor(e.target.value)}
                        placeholder="Ex: Profa. Ana Paula"
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs text-slate-600 font-normal">
                        Anotações da Visita & Observações Pedagógicas
                      </Label>
                      <Textarea
                        value={visitNotes}
                        onChange={(e) => setVisitNotes(e.target.value)}
                        placeholder="Pontos de maior interesse da família, proposta pedagógica, acolhimento..."
                        className="text-xs min-h-[70px] border-[#E5E9F0] rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {/* Save button */}
                <Button
                  onClick={handleSaveGeneral}
                  disabled={saving}
                  className="w-full h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg shadow-2xs"
                >
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </Button>
              </TabsContent>

              {/* ABA 2: ATIVIDADES */}
              <TabsContent
                value="atividades"
                className="flex-1 overflow-y-auto p-5 space-y-4 m-0 data-[state=inactive]:hidden"
              >
                {/* Form para nova tarefa */}
                <form
                  onSubmit={handleAddActivity}
                  className="bg-[#f8fafc] p-3.5 rounded-xl border border-[#E5E9F0] space-y-2.5"
                >
                  <span className="text-xs font-semibold text-slate-800 block">
                    Agendar Nova Tarefa ou Follow-up
                  </span>
                  <Input
                    value={newActivityTitle}
                    onChange={(e) => setNewActivityTitle(e.target.value)}
                    placeholder="Ex: Ligar para confirmar envio de documentos..."
                    className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg"
                  />
                  <div className="flex items-center gap-2">
                    <Select
                      value={newActivityType}
                      onValueChange={(v: any) => setNewActivityType(v)}
                    >
                      <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="follow-up">Follow-up</SelectItem>
                        <SelectItem value="call">Ligação</SelectItem>
                        <SelectItem value="meeting">Reunião</SelectItem>
                        <SelectItem value="note">Anotação</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="date"
                      value={newActivityDate}
                      onChange={(e) => setNewActivityDate(e.target.value)}
                      className="h-8 text-xs font-mono bg-white border-[#E5E9F0] rounded-lg w-36"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium ml-auto rounded-lg px-3"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Agendar
                    </Button>
                  </div>
                </form>

                {/* Lista de atividades clean */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-700 block">
                    Histórico & Tarefas ({activities.length})
                  </span>

                  {activities.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-[#E5E9F0] rounded-xl">
                      Nenhuma atividade registrada para esta família.
                    </div>
                  ) : (
                    activities.map((act) => (
                      <div
                        key={act.id}
                        onClick={() => handleToggleActivity(act)}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs cursor-pointer transition-all ${
                          act.completed
                            ? 'bg-slate-50 border-[#E5E9F0] text-slate-400 line-through'
                            : 'bg-white border-[#E5E9F0] hover:border-teal-400'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              act.completed
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 hover:border-teal-600'
                            }`}
                          >
                            {act.completed && <Check className="w-3 h-3" />}
                          </button>
                          <span className="truncate text-slate-800">{act.title}</span>
                        </div>
                        {act.due_at && (
                          <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-2">
                            {formatDateBR(act.due_at)}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>

              {/* ABA 3: MENSAGENS (WhatsApp Oficial / Histórico RD Conversas) */}
              <TabsContent
                value="mensagens"
                className="flex-1 flex flex-col min-h-0 p-0 m-0 data-[state=inactive]:hidden bg-slate-50"
              >
                {/* Top subheader */}
                <div className="px-5 py-3 bg-white border-b border-[#E5E9F0] flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="text-xs font-semibold text-slate-800">Conversa WhatsApp</span>
                    {contactPhone && (
                      <span className="text-[11px] font-mono text-slate-400">({contactPhone})</span>
                    )}
                  </div>
                  <span className="text-[11px] text-teal-800 font-medium bg-teal-50 px-2 py-0.5 rounded-full border border-[#c7ede6]">
                    Meta Cloud API Oficial
                  </span>
                </div>

                {/* Messages Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400 space-y-2">
                      <div className="w-10 h-10 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center border border-[#c7ede6]">
                        <MessageCircle className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-medium text-slate-700">
                        Nenhuma mensagem trocada ainda
                      </p>
                      <p className="text-[11px] text-slate-400 max-w-xs">
                        Envie uma mensagem pelo WhatsApp Oficial para iniciar o atendimento desta
                        família.
                      </p>
                    </div>
                  ) : (
                    chatMessages.map((m, idx) => {
                      const isFamily = m.sender === 'family'
                      return (
                        <div
                          key={idx}
                          className={`flex flex-col ${isFamily ? 'items-start' : 'items-end'}`}
                        >
                          <div
                            className={`max-w-[85%] p-3 rounded-2xl text-xs leading-relaxed shadow-2xs whitespace-pre-wrap ${
                              isFamily
                                ? 'bg-white border border-[#E5E9F0] text-slate-800 rounded-bl-xs'
                                : 'bg-teal-600 text-white rounded-br-xs'
                            }`}
                          >
                            <p>{m.text}</p>
                            <span
                              className={`text-[9px] block text-right mt-1 ${
                                isFamily ? 'text-slate-400' : 'text-teal-100'
                              }`}
                            >
                              {m.timestamp ? formatRelativeTimeBR(m.timestamp) : ''}
                            </span>
                          </div>
                        </div>
                      )
                    })
                  )}
                  <div ref={chatBottomRef} />
                </div>

                {/* Chat Input */}
                <div className="p-3 bg-white border-t border-[#E5E9F0] shrink-0">
                  <form onSubmit={handleSendChatMessage} className="flex items-center gap-2">
                    <Input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        contactPhone
                          ? 'Digite a mensagem para a família...'
                          : 'Adicione um telefone no perfil para enviar WhatsApp'
                      }
                      disabled={!contactPhone || sendingMsg}
                      className="h-9 text-xs border-[#E5E9F0] rounded-lg focus-visible:ring-1 focus-visible:ring-teal-500"
                    />
                    <Button
                      type="submit"
                      disabled={!contactPhone || !chatInput.trim() || sendingMsg}
                      size="sm"
                      className="h-9 px-3 bg-teal-600 hover:bg-teal-700 text-white rounded-lg shrink-0 shadow-2xs font-medium"
                    >
                      <Send className="w-3.5 h-3.5 mr-1" />
                      <span>{sendingMsg ? 'Enviando...' : 'Enviar'}</span>
                    </Button>
                  </form>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
export default DealDetailDrawer
