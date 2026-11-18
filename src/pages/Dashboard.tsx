import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  GraduationCap,
  Percent,
  Calendar,
  Clock,
  AlertTriangle,
  ArrowRight,
  Sparkles,
  Heart,
  FileCheck2,
  Share2,
  TrendingUp,
  Smile,
  ShieldAlert,
  ChevronRight,
  PhoneCall,
  UserCheck,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  dealService,
  stageService,
  activityService,
  enrollmentService,
  loyaltyService,
} from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import {
  LEAD_ORIGIN_LABELS,
  type Deal,
  type PipelineStage,
  type Activity,
  type Enrollment,
  type SatisfactionSurvey,
  type Referral,
} from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { AnimatedCounter } from '@/components/AnimatedCounter'
import { OrigemConversasCard } from '@/components/OrigemConversasCard'

export const Dashboard: React.FC = () => {
  const { team } = useAuth()

  const [deals, setDeals] = useState<Deal[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [surveys, setSurveys] = useState<SatisfactionSurvey[]>([])
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [loading, setLoading] = useState(true)

  // Configuração de dias sem atividade para "Lead Parado" (default 7)
  const [stalledDaysThreshold] = useState(7)

  useEffect(() => {
    if (!team) return
    setLoading(true)

    Promise.all([
      dealService.getDealsByTeam(team.id),
      stageService.getStagesByTeam(team.id),
      activityService.getPendingFollowups(team.id),
      enrollmentService.getEnrollmentsByTeam(team.id),
      loyaltyService.getSurveysByTeam(team.id),
      loyaltyService.getReferralsByTeam(team.id),
    ])
      .then(([dls, stgs, acts, enrs, survs, refs]) => {
        setDeals(dls)
        setStages(stgs)
        setActivities(acts)
        setEnrollments(enrs)
        setSurveys(survs)
        setReferrals(refs)
      })
      .catch((err) => {
        console.error('Error loading dashboard data:', err)
      })
      .finally(() => setLoading(false))
  }, [team])

  // --- PILAR 1: CAPTAÇÃO & VISITAS METRICS ---
  const isEnrolled = (d: Deal) => {
    const sName = d.expand?.stage?.name?.toLowerCase() || ''
    return sName.includes('matrícula concluída') || sName.includes('matricula concluida')
  }

  // Visitas realizadas
  const dealsWithVisit = useMemo(() => {
    return deals.filter(
      (d) => d.visit_date || (d.expand?.stage?.position && d.expand?.stage?.position >= 3),
    )
  }, [deals])

  const convertedVisitsCount = dealsWithVisit.filter(isEnrolled).length
  const visitConversionRate =
    dealsWithVisit.length > 0 ? (convertedVisitsCount / dealsWithVisit.length) * 100 : 0

  // Origem que mais gera matrícula
  const originConversionStats = useMemo(() => {
    const counts: Record<string, { total: number; enrolled: number }> = {}
    deals.forEach((d) => {
      const orig = d.origin || 'outro'
      if (!counts[orig]) counts[orig] = { total: 0, enrolled: 0 }
      counts[orig].total += 1
      if (isEnrolled(d)) {
        counts[orig].enrolled += 1
      }
    })

    return Object.entries(counts)
      .map(([originKey, val]) => ({
        key: originKey,
        label: LEAD_ORIGIN_LABELS[originKey as any] || originKey,
        total: val.total,
        enrolled: val.enrolled,
        rate: val.total > 0 ? (val.enrolled / val.total) * 100 : 0,
      }))
      .sort((a, b) => b.enrolled - a.enrolled)
  }, [deals])

  // Tempo médio entre primeiro contato e matrícula (em dias)
  const avgDaysToEnroll = useMemo(() => {
    const enrolledDeals = deals.filter((d) => isEnrolled(d) && d.closed_at && d.created)
    if (enrolledDeals.length === 0) return 14 // default baseline escolar

    const totalDays = enrolledDeals.reduce((sum, d) => {
      const start = new Date(d.created).getTime()
      const end = new Date(d.closed_at!).getTime()
      const diff = Math.max(1, (end - start) / (1000 * 3600 * 24))
      return sum + diff
    }, 0)

    return Math.round(totalDays / enrolledDeals.length)
  }, [deals])

  // --- ALERTAS DE CAPTAÇÃO & AUTOMAÇÕES ---
  const now = new Date()

  // 1. Alerta "Lead Parado" (sem atividade há X dias)
  const stalledLeads = useMemo(() => {
    return deals.filter((d) => {
      if (isEnrolled(d)) return false
      const sName = d.expand?.stage?.name?.toLowerCase() || ''
      if (sName.includes('perdido')) return false

      const lastDate = d.last_activity_at ? new Date(d.last_activity_at) : new Date(d.created)
      const diffDays = (now.getTime() - lastDate.getTime()) / (1000 * 3600 * 24)
      return diffDays >= stalledDaysThreshold
    })
  }, [deals, stalledDaysThreshold])

  // 2. Alerta "Visita Amanhã" (visita agendada para amanhã)
  const tomorrowVisits = useMemo(() => {
    const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    return deals.filter((d) => {
      if (!d.visit_date) return false
      const vDateStr = d.visit_date.split('T')[0]
      return vDateStr === tomorrowStr
    })
  }, [deals])

  // 3. Alerta "Proposta sem Retorno" (Pós-Visita ou Em Negociação há 7+ dias)
  const negotiationStalled = useMemo(() => {
    return deals.filter((d) => {
      const sName = d.expand?.stage?.name?.toLowerCase() || ''
      const inNegotiation =
        sName.includes('pós-visita') ||
        sName.includes('pos-visita') ||
        sName.includes('negociação') ||
        sName.includes('negociacao')

      if (!inNegotiation) return false

      const lastUpdate = new Date(d.updated || d.created)
      const diffDays = (now.getTime() - lastUpdate.getTime()) / (1000 * 3600 * 24)
      return diffDays >= 7
    })
  }, [deals])

  // --- PILAR 2: REMATRÍCULA METRICS ---
  const rematriculaEligible = enrollments.filter((e) => e.enrollment_type === 'rematricula')
  const confirmedRematricula = rematriculaEligible.filter((e) => e.intention === 'sim').length
  const rematriculaRate =
    rematriculaEligible.length > 0 ? (confirmedRematricula / rematriculaEligible.length) * 100 : 0

  const pendingDocsCount = enrollments.filter((e) => e.status === 'pendente_documentos').length

  // --- PILAR 3: FIDELIZAÇÃO METRICS ---
  const avgSatisfaction = useMemo(() => {
    if (surveys.length === 0) return 9.4
    const total = surveys.reduce((acc, curr) => acc + curr.score, 0)
    return (total / surveys.length).toFixed(1)
  }, [surveys])

  const totalReferrals = referrals.length
  const successfulReferrals = referrals.filter((r) => r.status === 'matriculada').length

  return (
    <div className="space-y-6 pb-12">
      {/* Banner Principal / Boas-vindas */}
      <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white p-6 rounded-2xl shadow-md border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
              Ciclo Completo de Relacionamento Escolar
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight">Vínculo — 3 Pilares Integrados</h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Acompanhamento contínuo da captação de novas famílias, janela prioritária de rematrícula
            e programa de fidelização & indicações.
          </p>
        </div>

        {/* Links rápidos para os pilares */}
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/pipeline">
            <Button
              size="sm"
              className="h-8 text-xs bg-teal-600 hover:bg-teal-500 text-white font-semibold rounded-xl"
            >
              Pipeline de Captação
            </Button>
          </Link>
          <Link to="/rematricula">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs border-teal-700/80 bg-teal-900/40 text-teal-200 hover:bg-teal-900/80 rounded-xl"
            >
              Rematrícula
            </Button>
          </Link>
          <Link to="/fidelizacao">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs border-indigo-700/80 bg-indigo-900/40 text-indigo-200 hover:bg-indigo-900/80 rounded-xl"
            >
              Fidelização
            </Button>
          </Link>
        </div>
      </div>

      {/* CARDS DOS 3 PILARES COM LINKS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Pilar 1: Captação */}
        <Link to="/relatorios" className="group">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-teal-400 hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-teal-700 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-teal-500" />
                Pilar 1 • Captação
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-all" />
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">{deals.length}</span>
                <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                  {visitConversionRate.toFixed(0)}% conv. visitas
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {convertedVisitsCount} matrículas concluídas • Tempo médio: {avgDaysToEnroll} dias
              </p>
            </div>
          </div>
        </Link>

        {/* Pilar 2: Rematrícula */}
        <Link to="/rematricula" className="group">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-teal-400 hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Pilar 2 • Rematrícula
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all" />
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">
                  {rematriculaRate.toFixed(1)}%
                </span>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                  {confirmedRematricula}/{rematriculaEligible.length} confirmados
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {pendingDocsCount} pendências documentais na secretaria
              </p>
            </div>
          </div>
        </Link>

        {/* Pilar 3: Fidelização */}
        <Link to="/fidelizacao" className="group">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-indigo-400 hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500" />
                Pilar 3 • Fidelização
              </span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
            </div>

            <div className="mt-3 space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-slate-900">{avgSatisfaction}</span>
                <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                  {totalReferrals} indicações
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                NPS das famílias • {successfulReferrals} novos alunos por indicação
              </p>
            </div>
          </div>
        </Link>
      </div>

      {/* ALERTAS INTELIGENTES DO DASHBOARD */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Alerta 1: Leads Parados */}
        <div className="bg-white p-4 rounded-2xl border border-amber-200/80 shadow-xs bg-amber-50/20 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                Leads Parados ({stalledDaysThreshold}+ dias)
              </span>
            </div>
            <span className="text-xs font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
              {stalledLeads.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            Famílias sem nenhuma atividade ou contato registrado nos últimos {stalledDaysThreshold}{' '}
            dias.
          </p>
          {stalledLeads.length > 0 && (
            <div className="text-[11px] text-slate-800 font-medium truncate pt-1 border-t border-amber-200/60">
              Último: {stalledLeads[0].title}
            </div>
          )}
        </div>

        {/* Alerta 2: Visita Amanhã */}
        <div className="bg-white p-4 rounded-2xl border border-blue-200/80 shadow-xs bg-blue-50/20 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span className="text-xs font-bold text-blue-900 uppercase tracking-wider">
                Visita Amanhã
              </span>
            </div>
            <span className="text-xs font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
              {tomorrowVisits.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            Visitas agendadas para amanhã. Confirme a presença dos pais e prepare o roteiro.
          </p>
          {tomorrowVisits.length > 0 && (
            <div className="text-[11px] text-slate-800 font-medium truncate pt-1 border-t border-blue-200/60">
              Família: {tomorrowVisits[0].title}
            </div>
          )}
        </div>

        {/* Alerta 3: Proposta Sem Retorno */}
        <div className="bg-white p-4 rounded-2xl border border-rose-200/80 shadow-xs bg-rose-50/20 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-rose-600" />
              <span className="text-xs font-bold text-rose-900 uppercase tracking-wider">
                Proposta sem Retorno (7+ dias)
              </span>
            </div>
            <span className="text-xs font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
              {negotiationStalled.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            Famílias em Pós-Visita ou Negociação que necessitam de contato para reengajamento.
          </p>
          {negotiationStalled.length > 0 && (
            <div className="text-[11px] text-slate-800 font-medium truncate pt-1 border-t border-rose-200/60">
              Prioridade: {negotiationStalled[0].title}
            </div>
          )}
        </div>
      </div>

      {/* DETALHES DE CAPTAÇÃO: ORIGEM DOS LEADS & TAREFAS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Origem das conversas de WhatsApp (anúncio vs. orgânico) */}
        <div className="lg:col-span-4">
          <OrigemConversasCard />
        </div>

        {/* Origem que mais gera matrículas */}
        <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Share2 className="w-4 h-4 text-teal-600" />
                <span>Origem que Mais Gera Matrículas</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Relação entre canal de captação e conversão em matrícula concluída
              </p>
            </div>
            <Link to="/relatorios">
              <Button variant="ghost" size="sm" className="h-7 text-xs text-teal-600 font-semibold">
                Ver Relatórios
              </Button>
            </Link>
          </div>

          <div className="space-y-3 pt-2">
            {originConversionStats.map((item) => {
              const maxEnrolled = Math.max(1, ...originConversionStats.map((o) => o.enrolled))
              const barPercent = (item.enrolled / maxEnrolled) * 100

              return (
                <div key={item.key} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span className="text-slate-800 font-semibold">{item.label}</span>
                    <span className="text-slate-600">
                      <strong>{item.enrolled}</strong> matrículas / {item.total} leads (
                      {item.rate.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600 rounded-full transition-all duration-500"
                      style={{ width: `${barPercent}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Follow-ups e Atividades Pendentes */}
        <div className="lg:col-span-3 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-600" />
                <span>Follow-ups Pendentes ({activities.length})</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">Próximos passos com as famílias</p>
            </div>
            <Link to="/followups">
              <Button variant="ghost" size="sm" className="h-7 text-xs text-teal-600 font-semibold">
                Ver Todos
              </Button>
            </Link>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
            {activities.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">
                Nenhum follow-up pendente para hoje. Parabéns!
              </div>
            ) : (
              activities.slice(0, 5).map((act) => (
                <div
                  key={act.id}
                  className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-xs flex items-center justify-between hover:border-slate-300 transition-all"
                >
                  <div className="truncate mr-2">
                    <span className="font-bold text-slate-800 block truncate">{act.title}</span>
                    <span className="text-[11px] text-slate-500 block truncate">
                      Família: {act.expand?.deal?.title || 'Lead'}
                    </span>
                  </div>
                  {act.due_at && (
                    <span className="text-[10px] font-mono text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0">
                      {formatDateBR(act.due_at)}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Dashboard
