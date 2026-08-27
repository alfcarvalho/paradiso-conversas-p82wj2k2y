import React, { useState, useEffect } from 'react'
import {
  Users,
  GraduationCap,
  Percent,
  Calendar,
  Clock,
  Sparkles,
  ArrowUpRight,
  Filter,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  MessageSquare,
  Baby,
  ChevronRight,
  TrendingUp,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, stageService } from '@/services/crm'
import { formatDateBR, formatRelativeTimeBR } from '@/lib/formatters'
import { AnimatedCounter } from '@/components/AnimatedCounter'
import { SCHOOL_GRADES } from '@/types/crm'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import { CreateDealModal } from '@/components/CreateDealModal'
import { teamService } from '@/services/crm'
import type { Deal, PipelineStage, TeamMember } from '@/types/crm'
import { Link } from 'react-router-dom'

export const Dashboard: React.FC = () => {
  const { team } = useAuth()
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // Global grade filter for dashboard
  const [selectedGrade, setSelectedGrade] = useState<string>('all')

  // Modals & Drawers
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)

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
      // handled
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Filtered deals according to the selectedGrade
  const filteredDeals = deals.filter((d) => {
    if (selectedGrade === 'all') return true
    return d.grade === selectedGrade
  })

  // Calculations for KPIs
  // 1. "Famílias Ativas" — total de famílias no pipeline (excluindo Perdido e Matrícula Concluída)
  const activeDeals = filteredDeals.filter((d) => {
    const stageName = d.expand?.stage?.name?.toLowerCase() || ''
    return (
      !stageName.includes('perdido') &&
      !stageName.includes('matrícula concluída') &&
      !stageName.includes('matricula concluida')
    )
  })

  // 2. "Matrículas no Mês" — quantas famílias chegaram em "Matrícula Concluída" este mês
  const now = new Date()
  const currentMonth = now.getMonth()
  const currentYear = now.getFullYear()

  const completedDealsThisMonth = filteredDeals.filter((d) => {
    const stageName = d.expand?.stage?.name?.toLowerCase() || ''
    const isCompletedStage =
      stageName.includes('matrícula concluída') || stageName.includes('matricula concluida')
    if (!isCompletedStage) return false

    // check closed_at, registration_completed_at, or updated date
    const dateToCheck = d.registration_completed_at || d.closed_at || d.updated
    if (!dateToCheck) return true // fallback count
    const recordDate = new Date(dateToCheck)
    return recordDate.getMonth() === currentMonth && recordDate.getFullYear() === currentYear
  })

  // 3. "Taxa de Conversão" — % de famílias que chegaram em Matrícula Concluída vs total que entrou no funil
  const totalCompleted = filteredDeals.filter((d) => {
    const stageName = d.expand?.stage?.name?.toLowerCase() || ''
    return stageName.includes('matrícula concluída') || stageName.includes('matricula concluida')
  }).length

  const conversionRate =
    filteredDeals.length > 0 ? (totalCompleted / filteredDeals.length) * 100 : 0

  // 4. "Visitas Agendadas" — quantas visitas marcadas para os próximos 7 dias
  const next7DaysDeals = filteredDeals.filter((d) => {
    if (!d.visit_date) return false
    const vDate = new Date(d.visit_date)
    const sevenDaysFromNow = new Date()
    sevenDaysFromNow.setDate(now.getDate() + 7)
    // From start of today up to 7 days ahead
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    return vDate >= startOfToday && vDate <= sevenDaysFromNow
  })

  // Distribution by Grade (horizontal bar chart)
  const gradeDistribution: Record<string, number> = {}
  SCHOOL_GRADES.forEach((g) => {
    gradeDistribution[g] = 0
  })
  activeDeals.forEach((d) => {
    if (d.grade && gradeDistribution[d.grade] !== undefined) {
      gradeDistribution[d.grade] += 1
    } else if (d.grade) {
      gradeDistribution[d.grade] = (gradeDistribution[d.grade] || 0) + 1
    }
  })
  const maxGradeCount = Math.max(1, ...Object.values(gradeDistribution))

  // Seção "Famílias em Negociação" — destacando as que estão na etapa "Em Negociação"
  const negotiationDeals = filteredDeals.filter((d) => {
    const stageName = d.expand?.stage?.name?.toLowerCase() || ''
    return stageName.includes('negociação') || stageName.includes('negociacao')
  })

  // Seção "Pós-Visita Pendente" — famílias que estão em "Visita Realizada" há mais de 2 dias sem feedback enviado (post_visit_status !== 'enviado' && post_visit_status !== 'respondido')
  const pendingPostVisitDeals = filteredDeals.filter((d) => {
    const stageName = d.expand?.stage?.name?.toLowerCase() || ''
    const isVisited = stageName.includes('visita realizada')
    if (!isVisited) return false

    // Check if post_visit not sent or responded
    const notSent = !d.post_visit_status || d.post_visit_status === 'pendente'

    // Check if visit_date or last_activity is older than 2 days
    const refDate = d.visit_date ? new Date(d.visit_date) : new Date(d.updated)
    const twoDaysAgo = new Date()
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2)

    return notSent && refDate <= twoDaysAgo
  })

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-8 h-8 border-3 border-teal-600 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header with Grade Filter */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Painel de Captação Escolar</span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800">
              {team?.name || 'Colégio Horizonte'}
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Visão geral em tempo real do funil de matrículas e relacionamento com famílias
          </p>
        </div>

        {/* Global Filter by Grade */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200">
            <Filter className="w-3.5 h-3.5 text-teal-600" />
            <span className="text-xs font-semibold text-slate-700">Filtrar por Série:</span>
            <Select value={selectedGrade} onValueChange={setSelectedGrade}>
              <SelectTrigger className="h-8 text-xs bg-white w-44 font-medium">
                <SelectValue placeholder="Todas as séries" />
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
          </div>

          <Button
            onClick={() => setCreateModalOpen(true)}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl shadow-xs"
          >
            + Nova Família
          </Button>
        </div>
      </div>

      {/* 4 KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Famílias Ativas */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-teal-200 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Famílias Ativas
            </span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              <AnimatedCounter value={activeDeals.length} />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Em andamento no funil escolar</p>
          </div>
        </div>

        {/* KPI 2: Matrículas no Mês */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-emerald-200 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Matrículas no Mês
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-emerald-700 tracking-tight">
              <AnimatedCounter value={completedDealsThisMonth.length} />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Concluídas no mês atual</p>
          </div>
        </div>

        {/* KPI 3: Taxa de Conversão */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-teal-200 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Taxa de Conversão
            </span>
            <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {conversionRate.toFixed(1)}%
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {totalCompleted} de {filteredDeals.length} cadastros totais
            </p>
          </div>
        </div>

        {/* KPI 4: Visitas Agendadas */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-violet-200 transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Visitas Agendadas
            </span>
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              <AnimatedCounter value={next7DaysDeals.length} />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">Agendadas para os próximos 7 dias</p>
          </div>
        </div>
      </div>

      {/* Main Grid: Distribution by Grade + Action Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Gráfico de distribuição por série (barras horizontais) */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Baby className="w-4 h-4 text-teal-600" />
                Distribuição de Famílias Ativas por Série
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Volume de alunos em processo de captação em cada série letiva
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg">
              Total: {activeDeals.length} ativas
            </span>
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-2">
            {SCHOOL_GRADES.map((gradeName) => {
              const count = gradeDistribution[gradeName] || 0
              const percent = maxGradeCount > 0 ? (count / maxGradeCount) * 100 : 0

              return (
                <div key={gradeName} className="group flex items-center gap-3 text-xs">
                  <div className="w-28 text-right font-medium text-slate-700 truncate">
                    {gradeName}
                  </div>
                  <div className="flex-1 bg-slate-100 h-6 rounded-lg overflow-hidden relative">
                    <div
                      className={`h-full rounded-lg transition-all duration-500 ${
                        count > 0
                          ? 'bg-gradient-to-r from-teal-500 to-emerald-500'
                          : 'bg-transparent'
                      }`}
                      style={{ width: `${Math.max(count > 0 ? 8 : 0, percent)}%` }}
                    />
                    <div className="absolute inset-y-0 left-2.5 flex items-center text-[11px] font-bold text-slate-800">
                      {count > 0 ? `${count} ${count === 1 ? 'família' : 'famílias'}` : ''}
                    </div>
                  </div>
                  <div className="w-8 text-right font-semibold text-slate-400 group-hover:text-teal-600">
                    {count}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Seção "Pós-Visita Pendente" — famílias em Visita Realizada há mais de 2 dias */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-bold text-slate-900">Pós-Visita Pendente</h2>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                {pendingPostVisitDeals.length}
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Famílias que visitaram a escola há mais de 2 dias e ainda não receberam mensagem de
              pós-visita.
            </p>

            {pendingPostVisitDeals.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-700">Tudo em dia!</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Nenhum pós-visita atrasado no momento.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto">
                {pendingPostVisitDeals.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDealId(d.id)}
                    className="p-3 bg-amber-50/60 hover:bg-amber-100/60 border border-amber-200/70 rounded-xl cursor-pointer transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {d.child_name || d.title}
                      </span>
                      {d.grade && (
                        <span className="text-[10px] font-semibold text-amber-800 px-1.5 py-0.5 bg-amber-100 rounded">
                          {d.grade}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{d.contact_name || 'Contato'}</span>
                      <span className="text-amber-700 font-medium flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {d.visit_date ? formatDateBR(d.visit_date) : 'Visita recente'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 mt-4">
            <Link to="/pipeline">
              <Button
                variant="outline"
                className="w-full h-8 text-xs font-semibold text-teal-700 border-teal-200 hover:bg-teal-50 flex items-center justify-center gap-1"
              >
                <span>Ver funil completo</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Seção "Famílias em Negociação" */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-500" />
              Famílias em Negociação com a Direção
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Casos especiais que demandam condições comerciais, bolsas ou alinhamentos
              personalizados
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 bg-amber-100 text-amber-900 rounded-lg">
            {negotiationDeals.length} {negotiationDeals.length === 1 ? 'família' : 'famílias'}
          </span>
        </div>

        {negotiationDeals.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <p className="text-xs text-slate-500">
              Nenhuma família em negociação aberta no momento.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {negotiationDeals.map((d) => (
              <div
                key={d.id}
                onClick={() => setSelectedDealId(d.id)}
                className="p-4 bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl cursor-pointer transition-all hover:shadow-xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 truncate">
                    {d.child_name || d.title}
                  </span>
                  {d.grade && (
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full">
                      {d.grade}
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-600">
                  <p className="truncate">
                    <span className="text-slate-400 font-medium">Resp:</span>{' '}
                    {d.contact_name || 'Não informado'}
                  </p>
                  {d.contact_phone && (
                    <p className="text-[11px] text-slate-500 font-mono mt-0.5">{d.contact_phone}</p>
                  )}
                </div>

                {d.negotiation_notes ? (
                  <div className="p-2 bg-amber-50/80 rounded-lg border border-amber-200/60 text-[11px] text-amber-900 line-clamp-2">
                    {d.negotiation_notes}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 italic">
                    Sem notas de negociação registradas
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    {d.expand?.owner?.name
                      ? `Atendido por ${d.expand.owner.name}`
                      : 'Sem responsável'}
                  </span>
                  <span className="text-teal-600 font-semibold flex items-center gap-0.5">
                    Detalhes <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Drawer and Modal */}
      {selectedDealId && (
        <DealDetailDrawer
          dealId={selectedDealId}
          stages={stages}
          members={members}
          onClose={() => setSelectedDealId(null)}
          onDealUpdated={() => {
            loadData()
          }}
        />
      )}

      <CreateDealModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        stages={stages}
        members={members}
        onDealCreated={() => {
          loadData()
        }}
      />
    </div>
  )
}

export default Dashboard
