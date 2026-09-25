import React, { useState, useEffect, useMemo } from 'react'
import {
  Heart,
  Gift,
  Share2,
  Smile,
  Frown,
  Meh,
  MessageCircle,
  Phone,
  Mail,
  Calendar,
  Sparkles,
  Search,
  Plus,
  Send,
  CheckCircle2,
  AlertTriangle,
  Award,
  ChevronRight,
  TrendingUp,
  UserCheck,
  Building,
  Baby,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  loyaltyService,
  dealService,
  enrollmentService,
  teamService,
  whatsappOfficialService,
} from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import type {
  Deal,
  Enrollment,
  FamilyInteraction,
  Occurrence,
  SchoolEvent,
  EventAttendance,
  SatisfactionSurvey,
  Referral,
  InteractionType,
  OccurrenceType,
  SchoolEventType,
} from '@/types/crm'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const Loyalty: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [deals, setDeals] = useState<Deal[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [interactions, setInteractions] = useState<FamilyInteraction[]>([])
  const [occurrences, setOccurrences] = useState<Occurrence[]>([])
  const [events, setEvents] = useState<SchoolEvent[]>([])
  const [attendances, setAttendances] = useState<EventAttendance[]>([])
  const [surveys, setSurveys] = useState<SatisfactionSurvey[]>([])
  const [referrals, setReferrals] = useState<Referral[]>([])

  // Selection for 360° Family View
  const [selectedFamilyId, setSelectedFamilyId] = useState<string | null>(null)
  const [familySearchQuery, setFamilySearchQuery] = useState('')

  // Modals
  const [interactionModalOpen, setInteractionModalOpen] = useState(false)
  const [occurrenceModalOpen, setOccurrenceModalOpen] = useState(false)
  const [eventModalOpen, setEventModalOpen] = useState(false)
  const [surveyModalOpen, setSurveyModalOpen] = useState(false)
  const [referralModalOpen, setReferralModalOpen] = useState(false)
  const [birthdayModalOpen, setBirthdayModalOpen] = useState(false)

  // Forms state
  const [newInterType, setNewInterType] = useState<InteractionType>('whatsapp')
  const [newInterDesc, setNewInterDesc] = useState('')
  const [newInterDeal, setNewInterDeal] = useState('')

  const [newOccType, setNewOccType] = useState<OccurrenceType>('elogio')
  const [newOccDesc, setNewOccDesc] = useState('')
  const [newOccAction, setNewOccAction] = useState('')
  const [newOccDeal, setNewOccDeal] = useState('')
  const [newOccStudent, setNewOccStudent] = useState('')

  const [newEventName, setNewEventName] = useState('')
  const [newEventType, setNewEventType] = useState<SchoolEventType>('missa')
  const [newEventDate, setNewEventDate] = useState('')
  const [newEventDesc, setNewEventDesc] = useState('')
  const [newEventLoc, setNewEventLoc] = useState('')

  const [newSurveyScore, setNewSurveyScore] = useState(10)
  const [newSurveyComments, setNewSurveyComments] = useState('')
  const [newSurveyDeal, setNewSurveyDeal] = useState('')

  const [newRefReferrerDeal, setNewRefReferrerDeal] = useState('')
  const [newRefName, setNewRefName] = useState('')
  const [newRefPhone, setNewRefPhone] = useState('')

  // Birthday modal target
  const [selectedBirthdayStudent, setSelectedBirthdayStudent] = useState<{
    name: string
    parentPhone?: string
    parentName?: string
  } | null>(null)
  const [sendingBirthdayRd, setSendingBirthdayRd] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [dls, enrs, ints, occs, evts, atts, survs, refs] = await Promise.all([
        dealService.getDealsByTeam(team.id),
        enrollmentService.getEnrollmentsByTeam(team.id),
        loyaltyService.getInteractionsByTeam(team.id),
        loyaltyService.getOccurrencesByTeam(team.id),
        loyaltyService.getEventsByTeam(team.id),
        loyaltyService.getAttendanceByTeam(team.id),
        loyaltyService.getSurveysByTeam(team.id),
        loyaltyService.getReferralsByTeam(team.id),
      ])

      setDeals(dls)
      setEnrollments(enrs)
      setInteractions(ints)
      setOccurrences(occs)
      setEvents(evts)
      setAttendances(atts)
      setSurveys(survs)
      setReferrals(refs)

      // Default select first deal if none selected
      if (!selectedFamilyId && dls.length > 0) {
        setSelectedFamilyId(dls[0].id)
      }
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os dados de fidelização.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Selected Family 360 details
  const currentFamily = useMemo(() => {
    return deals.find((d) => d.id === selectedFamilyId) || null
  }, [deals, selectedFamilyId])

  const familyInteractions = useMemo(() => {
    if (!selectedFamilyId) return []
    return interactions.filter((i) => i.deal === selectedFamilyId)
  }, [interactions, selectedFamilyId])

  const familyOccurrences = useMemo(() => {
    if (!selectedFamilyId) return []
    return occurrences.filter((o) => o.deal === selectedFamilyId)
  }, [occurrences, selectedFamilyId])

  const familyAttendances = useMemo(() => {
    if (!selectedFamilyId) return []
    return attendances.filter((a) => a.deal === selectedFamilyId)
  }, [attendances, selectedFamilyId])

  const familySurveys = useMemo(() => {
    if (!selectedFamilyId) return []
    return surveys.filter((s) => s.deal === selectedFamilyId)
  }, [surveys, selectedFamilyId])

  const familyReferralsMade = useMemo(() => {
    if (!selectedFamilyId) return []
    return referrals.filter((r) => r.referrer_deal === selectedFamilyId)
  }, [referrals, selectedFamilyId])

  // Unified Timeline for 360 View
  const unifiedTimeline = useMemo(() => {
    const items: Array<{
      id: string
      date: string
      title: string
      subtitle: string
      badge: string
      color: string
      type: 'interaction' | 'occurrence' | 'survey' | 'event' | 'referral'
    }> = []

    // Interactions
    familyInteractions.forEach((i) => {
      items.push({
        id: `inter-${i.id}`,
        date: i.interaction_date || i.created,
        title: `Interação (${i.type.replace('_', ' ').toUpperCase()})`,
        subtitle: i.description,
        badge: i.type,
        color: 'bg-blue-500',
        type: 'interaction',
      })
    })

    // Occurrences
    familyOccurrences.forEach((o) => {
      items.push({
        id: `occ-${o.id}`,
        date: o.date || o.created,
        title: `${o.type === 'elogio' ? '🌟 Elogio Pedagógico' : '⚠️ Ocorrência'}: ${o.student_name || ''}`,
        subtitle: o.description + (o.action_taken ? ` | Encaminhamento: ${o.action_taken}` : ''),
        badge: o.type,
        color: o.type === 'elogio' ? 'bg-emerald-500' : 'bg-amber-500',
        type: 'occurrence',
      })
    })

    // Surveys
    familySurveys.forEach((s) => {
      items.push({
        id: `surv-${s.id}`,
        date: s.survey_date || s.created,
        title: `Pesquisa de Satisfação: Nota ${s.score}/10`,
        subtitle: s.comments || 'Sem comentários adicionais',
        badge: `Nota ${s.score}`,
        color: s.score >= 8 ? 'bg-teal-500' : s.score >= 6 ? 'bg-amber-500' : 'bg-rose-500',
        type: 'survey',
      })
    })

    // Event attendance
    familyAttendances.forEach((a) => {
      const eventObj = events.find((e) => e.id === a.event)
      items.push({
        id: `att-${a.id}`,
        date: eventObj?.event_date || a.created,
        title: `Presença em Evento: ${eventObj?.name || 'Evento da Escola'}`,
        subtitle: `${a.attendees_count || 1} participante(s)${a.notes ? ` • ${a.notes}` : ''}`,
        badge: eventObj?.type || 'evento',
        color: 'bg-purple-500',
        type: 'event',
      })
    })

    // Referrals made
    familyReferralsMade.forEach((r) => {
      items.push({
        id: `ref-${r.id}`,
        date: r.referral_date || r.created,
        title: `Indicação Feita: ${r.referred_name || 'Família Amiga'}`,
        subtitle: `Status: ${r.status.toUpperCase()} ${r.thanked ? '• Agradecimento Realizado' : '• Pendente Agradecimento'}`,
        badge: r.status,
        color: 'bg-indigo-500',
        type: 'referral',
      })
    })

    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  }, [
    familyInteractions,
    familyOccurrences,
    familySurveys,
    familyAttendances,
    familyReferralsMade,
    events,
  ])

  // KPIs
  const averageSatisfactionScore = useMemo(() => {
    if (surveys.length === 0) return 9.2 // default baseline
    const sum = surveys.reduce((acc, curr) => acc + curr.score, 0)
    return (sum / surveys.length).toFixed(1)
  }, [surveys])

  const totalReferrals = referrals.length
  const enrolledFromReferrals = referrals.filter((r) => r.status === 'matriculada').length
  const referralConversionRate =
    totalReferrals > 0 ? ((enrolledFromReferrals / totalReferrals) * 100).toFixed(0) : '0'

  // Aniversariantes do Mês Atual (Students)
  const currentMonth = new Date().getMonth() + 1
  const birthdayStudents = useMemo(() => {
    // Combine enrollments and deals with child_dob
    const list: Array<{
      id: string
      name: string
      dob: string
      day: number
      month: number
      parentName?: string
      parentPhone?: string
      grade?: string
    }> = []

    enrollments.forEach((e) => {
      if (e.student_dob) {
        const parts = e.student_dob.split('T')[0].split('-')
        if (parts.length >= 3) {
          const m = parseInt(parts[1], 10)
          const d = parseInt(parts[2], 10)
          if (m === currentMonth) {
            list.push({
              id: `enr-${e.id}`,
              name: e.student_name,
              dob: e.student_dob,
              day: d,
              month: m,
              parentName: e.mother_name || e.father_name,
              parentPhone: e.contact_phone,
              grade: e.grade,
            })
          }
        }
      }
    })

    deals.forEach((dealItem) => {
      if (dealItem.child_dob && !list.some((item) => item.name === dealItem.child_name)) {
        const parts = dealItem.child_dob.split('T')[0].split('-')
        if (parts.length >= 3) {
          const m = parseInt(parts[1], 10)
          const dayNum = parseInt(parts[2], 10)
          if (m === currentMonth) {
            list.push({
              id: `deal-${dealItem.id}`,
              name: dealItem.child_name || dealItem.title,
              dob: dealItem.child_dob,
              day: dayNum,
              month: m,
              parentName: dealItem.contact_name,
              parentPhone: dealItem.contact_phone,
              grade: dealItem.grade,
            })
          }
        }
      }
    })

    return list.sort((a, b) => a.day - b.day)
  }, [enrollments, deals, currentMonth])

  // Handlers for adding new items
  const handleCreateInteraction = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newInterDeal || !newInterDesc.trim()) return

    try {
      const created = await loyaltyService.createInteraction({
        team: team.id,
        deal: newInterDeal,
        type: newInterType,
        description: newInterDesc.trim(),
        interaction_date: new Date().toISOString(),
        responsible: user?.id,
      })
      setInteractions((prev) => [created, ...prev])
      setNewInterDesc('')
      setInteractionModalOpen(false)
      toast({
        title: 'Interação registrada!',
        description: 'O contato com a família foi salvo com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar interação',
        description: 'Tente novamente.',
      })
    }
  }

  const handleCreateOccurrence = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newOccDeal || !newOccDesc.trim()) return

    try {
      const created = await loyaltyService.createOccurrence({
        team: team.id,
        deal: newOccDeal,
        type: newOccType,
        student_name: newOccStudent.trim() || undefined,
        description: newOccDesc.trim(),
        action_taken: newOccAction.trim() || undefined,
        date: new Date().toISOString(),
        author: user?.id,
      })
      setOccurrences((prev) => [created, ...prev])
      setNewOccDesc('')
      setNewOccAction('')
      setNewOccStudent('')
      setOccurrenceModalOpen(false)
      toast({
        title: 'Registro salvo com sucesso!',
        description: `${newOccType === 'elogio' ? 'Elogio pedagógico' : 'Ocorrência'} anotado na ficha do aluno.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar ocorrência',
        description: 'Tente novamente.',
      })
    }
  }

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newSurveyDeal) return

    try {
      const created = await loyaltyService.createSurvey({
        team: team.id,
        deal: newSurveyDeal,
        score: Number(newSurveyScore),
        comments: newSurveyComments.trim() || undefined,
        survey_date: new Date().toISOString(),
        followup_status: newSurveyScore <= 5 ? 'pendente' : 'resolvido',
      })
      setSurveys((prev) => [created, ...prev])
      setNewSurveyComments('')
      setSurveyModalOpen(false)
      toast({
        title: 'Pesquisa registrada!',
        description:
          newSurveyScore <= 5
            ? '⚠️ Alerta: Nota baixa disparou aviso para plano de recuperação de relacionamento.'
            : 'Avaliação de satisfação registrada com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao registrar pesquisa',
        description: 'Tente novamente.',
      })
    }
  }

  const handleCreateReferral = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newRefReferrerDeal || !newRefName.trim()) return

    try {
      const created = await loyaltyService.createReferral({
        team: team.id,
        referrer_deal: newRefReferrerDeal,
        referred_name: newRefName.trim(),
        referred_phone: newRefPhone.trim() || undefined,
        status: 'aguardando',
        referral_date: new Date().toISOString(),
        reward_notes: 'Kit Boas-Vindas + Agradecimento',
        thanked: false,
      })
      setReferrals((prev) => [created, ...prev])
      setNewRefName('')
      setNewRefPhone('')
      setReferralModalOpen(false)
      toast({
        title: 'Indicação registrada!',
        description: 'A família indicada foi adicionada ao programa com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar indicação',
        description: 'Tente novamente.',
      })
    }
  }

  const handleToggleThanked = async (referralId: string, currentStatus: boolean) => {
    try {
      const updated = await loyaltyService.updateReferral(referralId, {
        thanked: !currentStatus,
      })
      setReferrals((prev) => prev.map((r) => (r.id === referralId ? updated : r)))
      toast({
        title: !currentStatus ? 'Agradecimento confirmado!' : 'Agradecimento desmarcado',
        description: 'Status atualizado no programa de indicação.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar status',
        description: 'Tente novamente.',
      })
    }
  }

  const handleSendBirthdayMessage = async (forceWaMe = false) => {
    if (!selectedBirthdayStudent) return
    const phone = selectedBirthdayStudent.parentPhone?.replace(/\D/g, '')
    const studentName = selectedBirthdayStudent.name.split(' ')[0]
    const parentName = selectedBirthdayStudent.parentName || 'Família'
    const rawMessage = `Olá, ${parentName}! 🎂 Toda a equipe do Colégio deseja um feliz aniversário para o(a) ${studentName}! Que seja um novo ano de muitas bênçãos, descobertas e crescimento. É uma alegria ter sua família conosco! ❤️`

    if (!phone) {
      toast({
        variant: 'destructive',
        title: 'Telefone não informado',
        description: 'Cadastre o WhatsApp do responsável antes de enviar.',
      })
      return
    }

    if (forceWaMe) {
      const message = encodeURIComponent(rawMessage)
      window.open(`https://wa.me/55${phone}?text=${message}`, '_blank')
      setBirthdayModalOpen(false)
      return
    }

    setSendingBirthdayRd(true)
    try {
      await whatsappOfficialService.sendMessage({
        phone,
        name: parentName,
        message: rawMessage,
      })

      toast({
        title: 'Mensagem enviada pelo WhatsApp Oficial! 🎉',
        description: `Felicitação enviada com sucesso para ${parentName}.`,
      })
      setBirthdayModalOpen(false)
    } catch (err: any) {
      console.warn('Erro ao enviar pelo WhatsApp Oficial:', err)
      const errorMsg =
        err?.code === 'WHATSAPP_WINDOW_CLOSED'
          ? 'Janela de 24h fechada no WhatsApp.'
          : err?.code === 'META_CREDENTIALS_NOT_CONFIGURED'
            ? 'Credenciais do WhatsApp Oficial da Meta ainda não configuradas.'
            : err?.message || 'Falha na conexão com WhatsApp Oficial.'

      toast({
        variant: 'destructive',
        title: 'WhatsApp Oficial: Abrindo WhatsApp Web',
        description: `${errorMsg} Abrindo via link direto...`,
      })

      const message = encodeURIComponent(rawMessage)
      window.open(`https://wa.me/55${phone}?text=${message}`, '_blank')
      setBirthdayModalOpen(false)
    } finally {
      setSendingBirthdayRd(false)
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Heart className="w-5 h-5 text-teal-600" />
            <span>Pilar 3: Relacionamento & Fidelização</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Visão 360° da família, programa de indicações, pesquisa de satisfação e ocorrências
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => {
              setNewInterDeal(selectedFamilyId || '')
              setInteractionModalOpen(true)
            }}
            size="sm"
            className="h-8.5 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Interação</span>
          </Button>

          <Button
            onClick={() => {
              setNewOccDeal(selectedFamilyId || '')
              setOccurrenceModalOpen(true)
            }}
            size="sm"
            variant="outline"
            className="h-8.5 text-xs text-slate-700 font-semibold rounded-xl border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Elogio / Ocorrência</span>
          </Button>

          <Button
            onClick={() => {
              setNewRefReferrerDeal(selectedFamilyId || '')
              setReferralModalOpen(true)
            }}
            size="sm"
            variant="outline"
            className="h-8.5 text-xs text-slate-700 font-semibold rounded-xl border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5 text-indigo-500" />
            <span>Registrar Indicação</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards Fidelização */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Satisfação Média */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Satisfação Média (NPS)
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <Smile className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-teal-700 tracking-tight">
              {averageSatisfactionScore}{' '}
              <span className="text-sm font-normal text-slate-400">/ 10</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {surveys.length} pesquisas respondidas
            </p>
          </div>
        </div>

        {/* KPI 2: Indicações Feitas */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Programa de Indicação
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Share2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-indigo-700 tracking-tight">
              {totalReferrals}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {enrolledFromReferrals} viraram matrículas ativas ({referralConversionRate}%)
            </p>
          </div>
        </div>

        {/* KPI 3: Aniversariantes do Mês */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Aniversários no Mês
            </span>
            <div className="w-8 h-8 rounded-xl bg-pink-50 text-pink-600 flex items-center justify-center">
              <Gift className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-pink-700 tracking-tight">
              {birthdayStudents.length}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Alunos celebrando neste mês</p>
          </div>
        </div>

        {/* KPI 4: Retenção Geral */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Retenção Geral
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-emerald-700 tracking-tight">94.5%</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Renovação ano a ano das famílias</p>
          </div>
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="360" className="space-y-4">
        <TabsList className="bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <TabsTrigger
            value="360"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
          >
            Visão 360° da Família
          </TabsTrigger>
          <TabsTrigger
            value="birthdays"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
          >
            Aniversariantes ({birthdayStudents.length})
          </TabsTrigger>
          <TabsTrigger
            value="referrals"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
          >
            Programa de Indicação ({referrals.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: VISÃO 360° DA FAMÍLIA */}
        <TabsContent value="360" className="space-y-4 m-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Select Family */}
            <div className="lg:col-span-4 space-y-3">
              <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Selecione a Família
                  </h2>
                  <span className="text-[11px] text-slate-400">{deals.length} famílias</span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="text"
                    value={familySearchQuery}
                    onChange={(e) => setFamilySearchQuery(e.target.value)}
                    placeholder="Filtrar por nome ou aluno..."
                    className="pl-8.5 h-8.5 text-xs bg-slate-50"
                  />
                </div>

                <div className="max-h-[500px] overflow-y-auto space-y-1.5 pr-1">
                  {deals
                    .filter((d) => {
                      if (!familySearchQuery.trim()) return true
                      const q = familySearchQuery.toLowerCase()
                      return (
                        d.title.toLowerCase().includes(q) ||
                        d.child_name?.toLowerCase().includes(q) ||
                        d.contact_name?.toLowerCase().includes(q)
                      )
                    })
                    .map((d) => {
                      const isSelected = d.id === selectedFamilyId
                      return (
                        <div
                          key={d.id}
                          onClick={() => setSelectedFamilyId(d.id)}
                          className={`p-3 rounded-xl border cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-teal-50 border-teal-300 text-teal-950 shadow-2xs'
                              : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold truncate">{d.title}</span>
                            {d.grade && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-700">
                                {d.grade}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                            <span>Aluno: {d.child_name || 'Não informado'}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        </div>
                      )
                    })}
                </div>
              </div>
            </div>

            {/* Right Column: 360 Consolidated Profile & Unified Timeline */}
            <div className="lg:col-span-8 space-y-4">
              {currentFamily ? (
                <>
                  {/* Family Header Card */}
                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-slate-900">
                            {currentFamily.title}
                          </h2>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">
                            {currentFamily.expand?.stage?.name || 'Em Andamento'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Aluno: <strong>{currentFamily.child_name || '-'}</strong> • Série:{' '}
                          <strong>{currentFamily.grade || '-'}</strong> (
                          {currentFamily.shift || 'matutino'})
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setNewSurveyDeal(currentFamily.id)
                            setSurveyModalOpen(true)
                          }}
                          className="h-8 text-xs font-semibold text-slate-700 border-slate-300"
                        >
                          <Smile className="w-3.5 h-3.5 mr-1 text-teal-600" />
                          Avaliar Satisfação
                        </Button>
                      </div>
                    </div>

                    {/* Quick Stats of this Family */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Interações
                        </span>
                        <span className="text-base font-bold text-slate-800">
                          {familyInteractions.length}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Elogios / Ocorrências
                        </span>
                        <span className="text-base font-bold text-slate-800">
                          {familyOccurrences.length}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Eventos Presentes
                        </span>
                        <span className="text-base font-bold text-slate-800">
                          {familyAttendances.length}
                        </span>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Indicações Feitas
                        </span>
                        <span className="text-base font-bold text-slate-800">
                          {familyReferralsMade.length}
                        </span>
                      </div>
                    </div>

                    {/* Conexão com quem indicou (se houver) */}
                    {currentFamily.referred_by && (
                      <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Share2 className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>
                            Esta família veio por indicação de:{' '}
                            <strong className="text-indigo-900">
                              {currentFamily.expand?.referred_by?.title || 'Outra Família'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Unified Relationship Timeline */}
                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Timeline Unificada de Relacionamento
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        {unifiedTimeline.length} eventos registrados
                      </span>
                    </div>

                    {unifiedTimeline.length === 0 ? (
                      <div className="text-center py-8 text-slate-400 text-xs">
                        Nenhuma interação ou ocorrência registrada ainda para esta família.
                      </div>
                    ) : (
                      <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                        {unifiedTimeline.map((item) => (
                          <div key={item.id} className="relative group">
                            {/* Dot indicator */}
                            <div
                              className={`absolute -left-6 top-1 w-2.5 h-2.5 rounded-full ring-4 ring-white ${item.color}`}
                            />
                            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-900">
                                  {item.title}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  {formatDateBR(item.date)}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600">{item.subtitle}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400">
                  Selecione uma família à esquerda para abrir a visão 360°.
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: ANIVERSARIANTES DO MÊS */}
        <TabsContent value="birthdays" className="space-y-4 m-0">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                  <Gift className="w-4 h-4 text-pink-500" />
                  <span>Aniversariantes do Mês ({birthdayStudents.length})</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Lembrete para parabenizar os alunos e estreitar laços com as famílias
                </p>
              </div>
            </div>

            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Dia</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Nome do Aluno
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Série</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Responsável
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Telefone / WhatsApp
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                    Ação Rápida
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {birthdayStudents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-xs text-slate-400">
                      Nenhum aniversariante cadastrado para este mês.
                    </TableCell>
                  </TableRow>
                ) : (
                  birthdayStudents.map((st) => (
                    <TableRow key={st.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="py-3.5">
                        <span className="w-8 h-8 rounded-full bg-pink-100 text-pink-700 font-black text-xs flex items-center justify-center">
                          {st.day}
                        </span>
                      </TableCell>
                      <TableCell className="py-3.5 font-bold text-xs text-slate-900">
                        {st.name}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs text-slate-600">
                        {st.grade || '-'}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs text-slate-700">
                        {st.parentName || 'Responsável'}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs font-mono text-slate-600">
                        {st.parentPhone || '-'}
                      </TableCell>
                      <TableCell className="py-3.5 text-right">
                        <Button
                          size="sm"
                          onClick={() => {
                            setSelectedBirthdayStudent(st)
                            setBirthdayModalOpen(true)
                          }}
                          className="h-7.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg flex items-center gap-1.5 ml-auto"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Enviar Parabéns</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* TAB 3: PROGRAMA DE INDICAÇÃO */}
        <TabsContent value="referrals" className="space-y-4 m-0">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-indigo-600" />
                  <span>Famílias Embaixadoras & Indicações</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Rastreamento de quem indicou quem e status de agradecimento / recompensa
                </p>
              </div>

              <Button
                onClick={() => setReferralModalOpen(true)}
                size="sm"
                className="h-8 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Indicação</span>
              </Button>
            </div>

            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Data</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Família que Indicou
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Família / Aluno Indicado
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Status da Matrícula
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Agradecimento
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {referrals.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-10 text-xs text-slate-400">
                      Nenhuma indicação registrada no momento.
                    </TableCell>
                  </TableRow>
                ) : (
                  referrals.map((ref) => (
                    <TableRow key={ref.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="py-3.5 text-xs text-slate-600">
                        {formatDateBR(ref.referral_date || ref.created)}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs font-bold text-slate-900">
                        {ref.expand?.referrer_deal?.title || 'Família da Escola'}
                      </TableCell>
                      <TableCell className="py-3.5 text-xs text-slate-800">
                        <div>
                          <span className="font-semibold">{ref.referred_name || '-'}</span>
                          {ref.referred_phone && (
                            <span className="block text-[11px] text-slate-500 font-mono">
                              {ref.referred_phone}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="py-3.5 text-center">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            ref.status === 'matriculada'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ref.status === 'aguardando'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {ref.status === 'matriculada'
                            ? 'Matrícula Concluída'
                            : ref.status === 'aguardando'
                              ? 'Em Atendimento'
                              : 'Perdida'}
                        </span>
                      </TableCell>
                      <TableCell className="py-3.5 text-center">
                        <Button
                          size="sm"
                          variant={ref.thanked ? 'outline' : 'default'}
                          onClick={() => handleToggleThanked(ref.id, Boolean(ref.thanked))}
                          className={`h-7 text-xs font-semibold px-2.5 rounded-lg ${
                            ref.thanked
                              ? 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                          }`}
                        >
                          {ref.thanked ? '✓ Agradecido' : 'Confirmar Agradecimento'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* MODAL NOVA INTERAÇÃO */}
      <Dialog open={interactionModalOpen} onOpenChange={setInteractionModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-teal-600" />
              Registrar Nova Interação
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateInteraction} className="p-6 space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Família / Aluno</Label>
              <Select value={newInterDeal} onValueChange={setNewInterDeal} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a família" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {deals.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.title} ({d.child_name || 'Sem aluno'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Canal / Tipo</Label>
              <Select
                value={newInterType}
                onValueChange={(val: InteractionType) => setNewInterType(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="ligacao">Ligação Telefônica</SelectItem>
                  <SelectItem value="email">E-mail</SelectItem>
                  <SelectItem value="reuniao_presencial">Reunião Presencial</SelectItem>
                  <SelectItem value="evento">Evento Escolar</SelectItem>
                  <SelectItem value="outro">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Resumo da Conversa <span className="text-rose-500">*</span>
              </Label>
              <Textarea
                value={newInterDesc}
                onChange={(e) => setNewInterDesc(e.target.value)}
                placeholder="Principais pontos conversados, dúvidas esclarecidas ou alinhamentos..."
                required
                className="text-xs min-h-[90px]"
              />
            </div>

            <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setInteractionModalOpen(false)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                Salvar Interação
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL NOVO ELOGIO / OCORRÊNCIA */}
      <Dialog open={occurrenceModalOpen} onOpenChange={setOccurrenceModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              Novo Elogio / Ocorrência por Aluno
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateOccurrence} className="p-6 space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Família / Aluno</Label>
              <Select value={newOccDeal} onValueChange={setNewOccDeal} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a família" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {deals.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.title} ({d.child_name || 'Sem aluno'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Tipo de Registro</Label>
              <Select
                value={newOccType}
                onValueChange={(val: OccurrenceType) => setNewOccType(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="elogio">🌟 Elogio Pedagógico / Destaque</SelectItem>
                  <SelectItem value="ocorrencia_leve">⚠️ Ocorrência Leve</SelectItem>
                  <SelectItem value="ocorrencia_grave">🚨 Ocorrência Grave</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Aluno</Label>
              <Input
                value={newOccStudent}
                onChange={(e) => setNewOccStudent(e.target.value)}
                placeholder="Ex: Gabriel Santos"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Descrição do Fato</Label>
              <Textarea
                value={newOccDesc}
                onChange={(e) => setNewOccDesc(e.target.value)}
                placeholder="Descreva o que motivou o elogio ou ocorrência..."
                required
                className="text-xs min-h-[80px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Encaminhamento / Ação Tomada
              </Label>
              <Input
                value={newOccAction}
                onChange={(e) => setNewOccAction(e.target.value)}
                placeholder="Ex: Feedback enviado aos pais via agenda digital"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOccurrenceModalOpen(false)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                Salvar Registro
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL PESQUISA DE SATISFAÇÃO */}
      <Dialog open={surveyModalOpen} onOpenChange={setSurveyModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Smile className="w-5 h-5 text-teal-600" />
              Registrar Pesquisa de Satisfação
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateSurvey} className="p-6 space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Família Avaliada</Label>
              <Select value={newSurveyDeal} onValueChange={setNewSurveyDeal} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a família" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {deals.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">
                  Nota de Satisfação (0 a 10)
                </Label>
                <span className="text-base font-black text-teal-700">{newSurveyScore}</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                value={newSurveyScore}
                onChange={(e) => setNewSurveyScore(Number(e.target.value))}
                className="w-full accent-teal-600"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Comentários da Família</Label>
              <Textarea
                value={newSurveyComments}
                onChange={(e) => setNewSurveyComments(e.target.value)}
                placeholder="Elogios, sugestões ou pontos de melhoria informados..."
                className="text-xs min-h-[80px]"
              />
            </div>

            <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSurveyModalOpen(false)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                Salvar Avaliação
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL REGISTRAR INDICAÇÃO */}
      <Dialog open={referralModalOpen} onOpenChange={setReferralModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Share2 className="w-5 h-5 text-indigo-600" />
              Registrar Indicação de Família
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateReferral} className="p-6 space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Família que Indicou</Label>
              <Select value={newRefReferrerDeal} onValueChange={setNewRefReferrerDeal} required>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a família de origem" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {deals.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome da Família / Aluno Indicado <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={newRefName}
                onChange={(e) => setNewRefName(e.target.value)}
                placeholder="Ex: Família Castro (Beatriz)"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp</Label>
              <Input
                value={newRefPhone}
                onChange={(e) => setNewRefPhone(e.target.value)}
                placeholder="(11) 98234-5678"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReferralModalOpen(false)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="h-9 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
              >
                Salvar Indicação
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL ENVIO RÁPIDO PARABÉNS WHATSAPP */}
      <Dialog open={birthdayModalOpen} onOpenChange={setBirthdayModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Gift className="w-5 h-5 text-pink-500" />
              Mensagem de Aniversário
            </DialogTitle>
          </DialogHeader>

          {selectedBirthdayStudent && (
            <div className="p-6 space-y-4">
              <div className="bg-pink-50/60 p-3.5 rounded-xl border border-pink-200 text-xs space-y-1">
                <span className="font-bold text-pink-900 block">
                  {selectedBirthdayStudent.name}
                </span>
                <span className="text-pink-700 block">
                  Responsável: {selectedBirthdayStudent.parentName || 'Família'} (
                  {selectedBirthdayStudent.parentPhone || 'Sem telefone'})
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed">
                "Olá, {selectedBirthdayStudent.parentName || 'Família'}! 🎂 Toda a equipe do Colégio
                deseja um feliz aniversário para o(a) {selectedBirthdayStudent.name.split(' ')[0]}!
                Que seja um novo ano de muitas bênçãos, descobertas e crescimento. É uma alegria ter
                sua família conosco! ❤️"
              </div>

              <DialogFooter className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setBirthdayModalOpen(false)}
                  className="h-9 text-xs"
                >
                  Fechar
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={sendingBirthdayRd}
                  onClick={() => handleSendBirthdayMessage(true)}
                  className="h-9 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  Link wa.me
                </Button>
                <Button
                  type="button"
                  onClick={() => handleSendBirthdayMessage(false)}
                  disabled={sendingBirthdayRd}
                  className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold flex items-center justify-center gap-1.5 shadow-2xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingBirthdayRd ? 'Enviando...' : 'Enviar RD Conversas'}</span>
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Loyalty
