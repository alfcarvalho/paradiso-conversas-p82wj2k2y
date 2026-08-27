import React, { useEffect, useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  TrendingUp,
  DollarSign,
  Target,
  Percent,
  CheckCircle2,
  Calendar,
  PhoneCall,
  Mail,
  Users,
  Clock,
  ArrowRight,
  Flame,
  Briefcase,
  AlertCircle,
  FileText,
  UserCheck,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Cell,
} from 'recharts'
import { useAuth } from '@/context/AuthContext'
import { dealService, stageService, activityService, teamService } from '@/services/crm'
import { useRealtime } from '@/hooks/use-realtime'
import { formatBRL, formatCompactNumber, formatRelativeTimeBR, getInitials } from '@/lib/formatters'
import AnimatedCounter from '@/components/AnimatedCounter'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import type { Deal, PipelineStage, Activity, TeamMember } from '@/types/crm'

export const Dashboard: React.FC = () => {
  const { team, user, refreshFollowupsCount } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [deals, setDeals] = useState<Deal[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  const loadData = async () => {
    if (!team) return
    try {
      const [fetchedDeals, fetchedStages, fetchedActivities, fetchedMembers] = await Promise.all([
        dealService.getDeals(team.id),
        stageService.getStages(team.id),
        activityService.getRecentActivities(team.id, 15),
        teamService.getMembers(team.id),
      ])
      setDeals(fetchedDeals)
      setStages(fetchedStages)
      setActivities(fetchedActivities)
      setMembers(fetchedMembers)
    } catch (err) {
      console.error('Error loading dashboard data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Realtime updates
  useRealtime('deals', () => loadData(), !!team)
  useRealtime('pipeline_stages', () => loadData(), !!team)
  useRealtime(
    'activities',
    () => {
      loadData()
      refreshFollowupsCount()
    },
    !!team,
  )

  // --- KPI CALCULATIONS ---
  const kpis = useMemo(() => {
    const stageMap = new Map(stages.map((s) => [s.id, s]))

    // Open deals (not closed won or lost)
    const openDeals = deals.filter((d) => {
      const stage = stageMap.get(d.stage)
      return stage && !stage.is_closed
    })

    const pipelineTotal = openDeals.reduce((sum, d) => sum + (d.value || 0), 0)

    // Won deals in the current month
    const now = new Date()
    const currentMonth = now.getMonth()
    const currentYear = now.getFullYear()

    const wonDealsThisMonth = deals.filter((d) => {
      const stage = stageMap.get(d.stage)
      if (!stage || !stage.is_closed || stage.name.toLowerCase().includes('perdido')) {
        return false
      }
      if (!d.closed_at) return false
      const closedDate = new Date(d.closed_at)
      return closedDate.getMonth() === currentMonth && closedDate.getFullYear() === currentYear
    })

    const monthlyWonTotal = wonDealsThisMonth.reduce((sum, d) => sum + (d.value || 0), 0)

    // Average Ticket (weighted on open deals)
    const ticketMedio = openDeals.length > 0 ? pipelineTotal / openDeals.length : 0

    // Conversion rate: Won / (Won + Lost)
    const wonDealsAll = deals.filter((d) => {
      const stage = stageMap.get(d.stage)
      return (
        stage &&
        stage.is_closed &&
        (stage.name.toLowerCase().includes('ganho') || stage.name.toLowerCase().includes('won'))
      )
    })

    const lostDealsAll = deals.filter((d) => {
      const stage = stageMap.get(d.stage)
      return (
        stage &&
        stage.is_closed &&
        (stage.name.toLowerCase().includes('perdido') || stage.name.toLowerCase().includes('lost'))
      )
    })

    const totalClosed = wonDealsAll.length + lostDealsAll.length
    const conversionRate = totalClosed > 0 ? (wonDealsAll.length / totalClosed) * 100 : 0

    return {
      pipelineTotal,
      openDealsCount: openDeals.length,
      monthlyWonTotal,
      monthlyWonCount: wonDealsThisMonth.length,
      ticketMedio,
      conversionRate,
      wonCount: wonDealsAll.length,
      lostCount: lostDealsAll.length,
    }
  }, [deals, stages])

  // --- FUNNEL DATA ---
  const funnelData = useMemo(() => {
    const openStages = stages.filter((s) => !s.is_closed)
    const maxVal = Math.max(
      ...openStages.map((s) =>
        deals.filter((d) => d.stage === s.id).reduce((acc, curr) => acc + (curr.value || 0), 0),
      ),
      1,
    )

    return openStages.map((stage) => {
      const stageDeals = deals.filter((d) => d.stage === stage.id)
      const total = stageDeals.reduce((sum, d) => sum + (d.value || 0), 0)
      const percentage = Math.max(8, (total / maxVal) * 100)

      return {
        id: stage.id,
        name: stage.name,
        color: stage.color || '#3B82F6',
        total,
        count: stageDeals.length,
        percentage,
      }
    })
  }, [deals, stages])

  // --- REP PERFORMANCE DATA ---
  const repData = useMemo(() => {
    const stageMap = new Map(stages.map((s) => [s.id, s]))
    const memberMap = new Map(members.map((m) => [m.user, m.expand?.user?.name || 'Membro']))

    const totalsByRep: Record<string, { name: string; total: number; count: number }> = {}

    members.forEach((m) => {
      totalsByRep[m.user] = {
        name: m.expand?.user?.name || 'Membro',
        total: 0,
        count: 0,
      }
    })

    deals.forEach((d) => {
      const stage = stageMap.get(d.stage)
      if (stage && !stage.is_closed && d.owner && totalsByRep[d.owner]) {
        totalsByRep[d.owner].total += d.value || 0
        totalsByRep[d.owner].count += 1
      }
    })

    return Object.values(totalsByRep)
  }, [deals, stages, members])

  // --- FORECAST NEXT 3 MONTHS ---
  const forecastData = useMemo(() => {
    const months = []
    const now = new Date()
    const monthNames = [
      'Jan',
      'Fev',
      'Mar',
      'Abr',
      'Mai',
      'Jun',
      'Jul',
      'Ago',
      'Set',
      'Out',
      'Nov',
      'Dez',
    ]

    for (let i = 0; i < 3; i++) {
      const targetDate = new Date(now.getFullYear(), now.getMonth() + i, 1)
      const mIdx = targetDate.getMonth()
      const y = targetDate.getFullYear()
      const label = `${monthNames[mIdx]}/${y.toString().slice(2)}`

      const stageMap = new Map(stages.map((s) => [s.id, s]))
      const dealsInMonth = deals.filter((d) => {
        const stage = stageMap.get(d.stage)
        if (stage?.is_closed || !d.expected_close_date) return false
        const dDate = new Date(d.expected_close_date)
        return dDate.getMonth() === mIdx && dDate.getFullYear() === y
      })

      const total = dealsInMonth.reduce((sum, d) => sum + (d.value || 0), 0)

      months.push({
        name: label,
        total,
        count: dealsInMonth.length,
      })
    }

    return months
  }, [deals, stages])

  // --- TODAY & OVERDUE FOLLOW-UPS ---
  const todayFollowups = useMemo(() => {
    const now = new Date()
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)

    return activities
      .filter((a) => {
        if (a.completed || !a.due_at) return false
        const dueDate = new Date(a.due_at)
        return dueDate <= todayEnd
      })
      .slice(0, 5)
  }, [activities])

  const handleCompleteActivity = async (activityId: string) => {
    try {
      await activityService.completeActivity(activityId)
      toast({
        title: 'Atividade concluída!',
        description: 'Follow-up marcado como finalizado.',
      })
      loadData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: 'Não foi possível concluir a atividade.',
      })
    }
  }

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
    <div className="space-y-6 animate-fade-in">
      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Olá, {user?.name ? user.name.split(' ')[0] : 'Time'} 👋
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Visão unificada da operação comercial de{' '}
            <span className="font-semibold text-slate-700">{team?.name}</span>
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link to="/pipeline">
            <Button className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-9 rounded-lg shadow-sm">
              Ver Pipeline Kanban
              <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Row (4 cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Pipeline Total */}
        <Card className="p-5 rounded-2xl bg-white border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Pipeline Total
            </span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
            <AnimatedCounter value={kpis.pipelineTotal} formatter={(v) => formatBRL(v)} />
          </div>
          <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-teal-500" />
            {kpis.openDealsCount} oportunidades ativas
          </p>
        </Card>

        {/* Card 2: Ganhos no Mês */}
        <Card className="p-5 rounded-2xl bg-white border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Ganhos no Mês
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
            <AnimatedCounter value={kpis.monthlyWonTotal} formatter={(v) => formatBRL(v)} />
          </div>
          <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {kpis.monthlyWonCount} negócios fechados este mês
          </p>
        </Card>

        {/* Card 3: Ticket Médio */}
        <Card className="p-5 rounded-2xl bg-white border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Ticket Médio
            </span>
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
              <Target className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
            <AnimatedCounter value={kpis.ticketMedio} formatter={(v) => formatBRL(v)} />
          </div>
          <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-violet-500" />
            Média por proposta ativa
          </p>
        </Card>

        {/* Card 4: Taxa de Conversão */}
        <Card className="p-5 rounded-2xl bg-white border-slate-200/80 shadow-xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Taxa de Conversão
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900 tracking-tight font-mono">
            <AnimatedCounter value={kpis.conversionRate} formatter={(v) => `${v.toFixed(1)}%`} />
          </div>
          <p className="text-xs text-slate-500 mt-2 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />
            {kpis.wonCount} ganhos vs {kpis.lostCount} perdidos
          </p>
        </Card>
      </div>

      {/* Middle Grid: Funnel + Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Funil por etapa (2 cols on lg) */}
        <Card className="lg:col-span-2 p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Funil por Etapa</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribuição de volume e valor nas etapas abertas
              </p>
            </div>
            <Link
              to="/pipeline"
              className="text-xs font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1"
            >
              Abrir Pipeline
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-4">
            {funnelData.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Nenhuma etapa configurada.
              </div>
            ) : (
              funnelData.map((item, idx) => (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-semibold text-slate-800">{item.name}</span>
                      <span className="text-[11px] text-slate-400 font-medium">
                        ({item.count} {item.count === 1 ? 'negócio' : 'negócios'})
                      </span>
                    </div>
                    <span className="font-bold text-slate-900 font-mono">
                      {formatBRL(item.total)}
                    </span>
                  </div>

                  {/* Horizontal Bar */}
                  <div className="h-4 w-full bg-slate-100 rounded-lg overflow-hidden flex items-center p-0.5">
                    <div
                      className="h-full rounded-md transition-all duration-700 ease-out"
                      style={{
                        width: `${item.percentage}%`,
                        backgroundColor: item.color,
                        opacity: 0.88,
                        animationDelay: `${idx * 100}ms`,
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Previsão de Fechamento (1 col on lg) */}
        <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">
                  Previsão (3 meses)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Fechamentos estimados</p>
              </div>
              <Calendar className="w-4 h-4 text-violet-500" />
            </div>

            <div className="h-52 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={forecastData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <YAxis
                    stroke="#94A3B8"
                    fontSize={10}
                    tickLine={false}
                    tickFormatter={(v) => formatCompactNumber(v)}
                  />
                  <RechartsTooltip
                    formatter={(value: any) => [formatBRL(Number(value) || 0), 'Previsto']}
                    labelStyle={{ fontWeight: 'bold', color: '#0F172A' }}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="total" fill="#8B5CF6" radius={[6, 6, 0, 0]} barSize={36}>
                    {forecastData.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={index === 0 ? '#8B5CF6' : index === 1 ? '#6366F1' : '#4F46E5'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Volume total no trimestre:</span>
            <span className="font-bold text-slate-900">
              {formatBRL(forecastData.reduce((acc, m) => acc + m.total, 0))}
            </span>
          </div>
        </Card>
      </div>

      {/* Bottom Grid: Rep Performance + Today Followups + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Performance por Responsável */}
        <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Negócios por Responsável
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Pipeline em aberto por membro</p>
            </div>
            <Users className="w-4 h-4 text-teal-600" />
          </div>

          <div className="space-y-3.5">
            {repData.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Nenhum membro registrado.
              </div>
            ) : (
              repData.map((rep, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-slate-100 text-teal-700 font-bold text-xs flex items-center justify-center flex-shrink-0 border border-slate-200">
                      {getInitials(rep.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{rep.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {rep.count} {rep.count === 1 ? 'oportunidade' : 'oportunidades'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {formatBRL(rep.total)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Follow-ups de Hoje */}
        <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Follow-ups de Hoje
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Atividades pendentes ou atrasadas</p>
            </div>
            <Link
              to="/followups"
              className="text-xs font-semibold text-teal-600 hover:text-teal-700"
            >
              Ver todos
            </Link>
          </div>

          <div className="space-y-2.5">
            {todayFollowups.length === 0 ? (
              <div className="p-8 text-center flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold text-slate-800">
                  Nenhum follow-up pendente hoje.
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">Tudo em dia com seus clientes!</p>
              </div>
            ) : (
              todayFollowups.map((act) => (
                <div
                  key={act.id}
                  className="p-2.5 rounded-xl border border-slate-100 hover:border-slate-200 bg-slate-50/50 hover:bg-slate-50 flex items-center justify-between gap-2.5 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center flex-shrink-0">
                      {getActivityIcon(act.type)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{act.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {act.expand?.deal?.company || 'Sem empresa'}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleCompleteActivity(act.id)}
                    title="Concluir"
                    className="p-1 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors flex-shrink-0"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Atividade Recente */}
        <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">
                Atividade Recente
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Últimas ações da equipe</p>
            </div>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>

          <div className="space-y-3">
            {activities.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Nenhuma atividade recente registrada.
              </div>
            ) : (
              activities.slice(0, 5).map((act) => (
                <div key={act.id} className="flex items-start gap-2.5 text-xs">
                  <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                    {getActivityIcon(act.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-slate-800 leading-snug">
                      <span className="font-semibold text-slate-900">
                        {act.expand?.created_by?.name || 'Membro'}
                      </span>{' '}
                      {act.title}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {formatRelativeTimeBR(act.created)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}

export default Dashboard
