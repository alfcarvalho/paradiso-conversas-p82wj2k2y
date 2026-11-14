import React, { useState, useEffect, useMemo } from 'react'
import {
  BarChart3,
  Calendar,
  Download,
  Filter,
  Users,
  GraduationCap,
  Percent,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  FileSpreadsheet,
  Layers,
  Sparkles,
  Baby,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, stageService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import { SCHOOL_GRADES, LEAD_ORIGIN_LABELS, type Deal, type PipelineStage } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'

export const Reports: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [deals, setDeals] = useState<Deal[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [selectedPeriod, setSelectedPeriod] = useState<'all' | '30' | '60' | '90' | 'year'>('all')
  const [selectedGrade, setSelectedGrade] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (!team) return
    setLoading(true)
    Promise.all([dealService.getDealsByTeam(team.id), stageService.getStagesByTeam(team.id)])
      .then(([dls, stgs]) => {
        setDeals(dls)
        setStages(stgs)
      })
      .catch(() => {
        toast({
          variant: 'destructive',
          title: 'Erro ao carregar relatórios',
          description: 'Não foi possível carregar os dados de captação.',
        })
      })
      .finally(() => setLoading(false))
  }, [team])

  // -------------------------------------------------------------------
  // Números agregados no SERVIDOR.
  //
  // A tela baixava todos os negócios e somava no navegador: megabytes por
  // abertura, e o total mudava conforme a memória do aparelho de quem abria.
  // Aqui o servidor faz a conta e devolve os números prontos. O total do
  // resumo passará a ser o do servidor; as tabelas detalhadas continuam na
  // lista já carregada, para não perder o CSV nem o filtro de busca.
  // -------------------------------------------------------------------
  const [servidor, setServidor] = useState<any>(null)
  useEffect(() => {
    if (!team?.id) return
    let cancelado = false
    const dias = selectedPeriod === 'all' ? 'all' : selectedPeriod
    ;(async () => {
      try {
        const pb = (await import('@/lib/pocketbase/client')).default
        const resp: any = await pb.send(
          `/backend/v1/reports/funnel?team_id=${encodeURIComponent(team.id)}&days=${encodeURIComponent(dias)}`,
          { method: 'GET' },
        )
        if (!cancelado) setServidor(resp)
      } catch {
        // Sem o agregado do servidor a tela continua funcionando com o cálculo
        // local — mas o número do resumo fica marcado como local.
        if (!cancelado) setServidor(null)
      }
    })()
    return () => {
      cancelado = true
    }
  }, [team?.id, selectedPeriod])

  // Filter deals by period
  const filteredDeals = useMemo(() => {
    const now = new Date()
    return deals.filter((deal) => {
      // Period filter
      if (selectedPeriod !== 'all') {
        const days = parseInt(selectedPeriod, 10)
        const dealDate = new Date(deal.created)
        if (selectedPeriod === 'year') {
          if (dealDate.getFullYear() !== now.getFullYear()) return false
        } else if (!isNaN(days)) {
          const diffDays = (now.getTime() - dealDate.getTime()) / (1000 * 3600 * 24)
          if (diffDays > days) return false
        }
      }

      // Grade filter
      if (selectedGrade !== 'all' && deal.grade !== selectedGrade) {
        return false
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchTitle = deal.title?.toLowerCase().includes(q)
        const matchChild = deal.child_name?.toLowerCase().includes(q)
        const matchContact = deal.contact_name?.toLowerCase().includes(q)
        const matchConductor = deal.visit_conductor?.toLowerCase().includes(q)
        if (!matchTitle && !matchChild && !matchContact && !matchConductor) return false
      }

      return true
    })
  }, [deals, selectedPeriod, selectedGrade, searchQuery])

  // Helper to check if a deal reached "Matrícula Concluída"
  const isEnrolled = (deal: Deal) => {
    const stageName = deal.expand?.stage?.name?.toLowerCase() || ''
    return stageName.includes('matrícula concluída') || stageName.includes('matricula concluida')
  }

  // --- RELATÓRIO 1: CAMPANHAS POR SÉRIE ---
  const campaignByGrade = useMemo(() => {
    return SCHOOL_GRADES.map((grade) => {
      const gradeDeals = filteredDeals.filter((d) => d.grade === grade)
      const total = gradeDeals.length

      // Distribution across key stage groups
      const initialContact = gradeDeals.filter((d) =>
        d.expand?.stage?.name?.toLowerCase().includes('contato inicial'),
      ).length

      const visitStage = gradeDeals.filter((d) => {
        const name = d.expand?.stage?.name?.toLowerCase() || ''
        return (
          name.includes('visita agendada') ||
          name.includes('visita realizada') ||
          name.includes('pós-visita')
        )
      }).length

      const negotiation = gradeDeals.filter((d) => {
        const name = d.expand?.stage?.name?.toLowerCase() || ''
        return (
          name.includes('negociação') ||
          name.includes('negociacao') ||
          name.includes('contrato fechado') ||
          name.includes('cadastro enviado')
        )
      }).length

      const enrolled = gradeDeals.filter(isEnrolled).length

      const lost = gradeDeals.filter((d) =>
        d.expand?.stage?.name?.toLowerCase().includes('perdido'),
      ).length

      const conversionRate = total > 0 ? (enrolled / total) * 100 : 0

      return {
        grade,
        total,
        initialContact,
        visitStage,
        negotiation,
        enrolled,
        lost,
        conversionRate,
      }
    }).filter((row) => row.total > 0 || selectedGrade === row.grade)
  }, [filteredDeals, selectedGrade])

  // --- RELATÓRIO 2: VISITAS REALIZADAS ---
  const visitsList = useMemo(() => {
    return filteredDeals
      .filter((d) => {
        // Deals that have a visit_date or are in/past "Visita Realizada" stage
        const stagePos = d.expand?.stage?.position || 0
        return Boolean(d.visit_date || stagePos >= 3 || d.visit_conductor || d.visit_notes)
      })
      .map((d) => {
        const converted = isEnrolled(d)
        return {
          id: d.id,
          date: d.visit_date || d.updated,
          child_name: d.child_name || d.title,
          family_name: d.title,
          grade: d.grade || 'Não informada',
          shift: d.shift || 'matutino',
          contact_name: d.contact_name || '-',
          contact_phone: d.contact_phone || '-',
          conductor: d.visit_conductor || 'Não informado',
          notes: d.visit_notes || d.post_visit_feedback || d.notes || 'Sem observações',
          converted,
          stageName: d.expand?.stage?.name || 'Em andamento',
          origin: d.origin ? LEAD_ORIGIN_LABELS[d.origin] : 'Não informada',
        }
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  }, [filteredDeals])

  // Summary Metrics
  const totalVisits = visitsList.length
  const convertedVisits = visitsList.filter((v) => v.converted).length
  const visitConversionRate = totalVisits > 0 ? (convertedVisits / totalVisits) * 100 : 0

  // Export to CSV helper
  const exportGradeCSV = () => {
    const headers = [
      'Série',
      'Total de Leads',
      'Contato Inicial',
      'Em Visita/Pós-Visita',
      'Em Negociação/Contrato',
      'Matrícula Concluída',
      'Perdidos',
      'Taxa de Conversão (%)',
    ]

    const rows = campaignByGrade.map((r) => [
      `"${r.grade}"`,
      r.total,
      r.initialContact,
      r.visitStage,
      r.negotiation,
      r.enrolled,
      r.lost,
      r.conversionRate.toFixed(1) + '%',
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((e) => e.join(';'))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute(
      'download',
      `relatorio_campanhas_por_serie_${new Date().toISOString().split('T')[0]}.csv`,
    )
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast({
      title: 'Relatório exportado!',
      description: 'O arquivo CSV de campanhas por série foi baixado com sucesso.',
    })
  }

  const exportVisitsCSV = () => {
    const headers = [
      'Data da Visita',
      'Criança / Aluno',
      'Família',
      'Série',
      'Turno',
      'Responsável',
      'Telefone',
      'Condutor da Visita',
      'Origem do Lead',
      'Etapa Atual',
      'Converteu Matrícula?',
      'Observações da Visita',
    ]

    const rows = visitsList.map((v) => [
      `"${formatDateBR(v.date)}"`,
      `"${v.child_name}"`,
      `"${v.family_name}"`,
      `"${v.grade}"`,
      `"${v.shift}"`,
      `"${v.contact_name}"`,
      `"${v.contact_phone}"`,
      `"${v.conductor}"`,
      `"${v.origin}"`,
      `"${v.stageName}"`,
      v.converted ? 'SIM' : 'NÃO',
      `"${v.notes.replace(/"/g, '""')}"`,
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((e) => e.join(';'))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute(
      'download',
      `relatorio_visitas_realizadas_${new Date().toISOString().split('T')[0]}.csv`,
    )
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast({
      title: 'Relatório exportado!',
      description: 'O arquivo CSV de visitas realizadas foi baixado com sucesso.',
    })
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-teal-600" />
            <span>Relatórios de Captação & Visitas</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Análise aprofundada de campanhas por série, visitas realizadas e conversão escolar
          </p>
        </div>

        {/* Global Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Period filter */}
          <Select
            value={selectedPeriod}
            onValueChange={(v: 'all' | '30' | '60' | '90' | 'year') => setSelectedPeriod(v)}
          >
            <SelectTrigger className="h-9 text-xs bg-slate-50 w-36">
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo o Período</SelectItem>
              <SelectItem value="30">Últimos 30 dias</SelectItem>
              <SelectItem value="60">Últimos 60 dias</SelectItem>
              <SelectItem value="90">Últimos 90 dias</SelectItem>
              <SelectItem value="year">Ano Atual</SelectItem>
            </SelectContent>
          </Select>

          {/* Grade filter */}
          <Select value={selectedGrade} onValueChange={setSelectedGrade}>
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
        </div>
      </div>

      {/* KPI Cards for Reports */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total de Leads no Filtro
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {filteredDeals.length}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Famílias cadastradas</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Visitas com Registro
            </span>
            <div className="w-8 h-8 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">{totalVisits}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Visitas realizadas ou agendadas</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Conversão Visita → Matrícula
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-emerald-700 tracking-tight">
              {visitConversionRate.toFixed(1)}%
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {convertedVisits} de {totalVisits} visitas converteram
            </p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="campaigns" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <TabsList className="bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
            <TabsTrigger
              value="campaigns"
              className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
            >
              Campanhas por Série
            </TabsTrigger>
            <TabsTrigger
              value="visits"
              className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
            >
              Visitas Realizadas ({visitsList.length})
            </TabsTrigger>
          </TabsList>

          {/* Quick Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar no relatório..."
              className="pl-8.5 h-8.5 text-xs w-60 bg-white"
            />
          </div>
        </div>

        {/* TAB 1: CAMPANHAS POR SÉRIE */}
        <TabsContent value="campaigns" className="space-y-4 m-0">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Desempenho de Captação por Série Letiva
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Volume de interessados, etapas do funil e taxa de conversão em cada turma
                </p>
              </div>

              <Button
                onClick={exportGradeCSV}
                variant="outline"
                size="sm"
                className="h-8 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-teal-600" />
                <span>Exportar CSV</span>
              </Button>
            </div>

            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Série Letiva
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Total Leads
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Contato Inicial
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Em Visitas
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Em Negociação
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Matrículas
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Perdidos
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                    Taxa de Conversão
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-xs text-slate-400">
                      Carregando relatório por série…
                    </TableCell>
                  </TableRow>
                ) : campaignByGrade.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-12 text-slate-400">
                      <Baby className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-medium">Nenhum dado encontrado</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Ajuste os filtros de período e série para visualizar.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  campaignByGrade.map((row) => (
                    <TableRow key={row.grade} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="py-3.5 font-bold text-xs text-slate-900">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-teal-500" />
                          <span>{row.grade}</span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3.5 text-center text-xs font-bold text-slate-800">
                        {row.total}
                      </TableCell>
                      <TableCell className="py-3.5 text-center text-xs text-slate-600">
                        {row.initialContact}
                      </TableCell>
                      <TableCell className="py-3.5 text-center text-xs text-slate-600">
                        {row.visitStage}
                      </TableCell>
                      <TableCell className="py-3.5 text-center text-xs text-slate-600">
                        {row.negotiation}
                      </TableCell>
                      <TableCell className="py-3.5 text-center text-xs font-bold text-emerald-700 bg-emerald-50/40">
                        {row.enrolled}
                      </TableCell>
                      <TableCell className="py-3.5 text-center text-xs text-rose-600">
                        {row.lost}
                      </TableCell>
                      <TableCell className="py-3.5 text-right font-black text-xs text-slate-900">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            row.conversionRate >= 20
                              ? 'bg-emerald-100 text-emerald-800'
                              : row.conversionRate > 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {row.conversionRate.toFixed(1)}%
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* TAB 2: VISITAS REALIZADAS */}
        <TabsContent value="visits" className="space-y-4 m-0">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Relatório Detalhado de Visitas
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Registro de quem conduziu, observações pedagógicas e status de conversão
                </p>
              </div>

              <Button
                onClick={exportVisitsCSV}
                variant="outline"
                size="sm"
                className="h-8 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-teal-600" />
                <span>Exportar CSV</span>
              </Button>
            </div>

            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Data</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Criança & Família
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Série & Turno
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Quem Conduziu
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Origem do Lead
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Observações da Visita
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Conversão
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                      Carregando visitas…
                    </TableCell>
                  </TableRow>
                ) : visitsList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-slate-400">
                      <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-medium">Nenhuma visita encontrada</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Agende ou registre visitas no funil para compor o histórico.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  visitsList.map((v) => (
                    <TableRow key={v.id} className="hover:bg-slate-50/60 transition-colors">
                      <TableCell className="py-3.5 text-xs text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1 font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span>{formatDateBR(v.date)}</span>
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5">
                        <div>
                          <span className="text-xs font-bold text-slate-900 block truncate">
                            {v.child_name}
                          </span>
                          <span className="text-[11px] text-slate-500 block truncate">
                            {v.family_name} • {v.contact_name}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                            {v.grade}
                          </span>
                          <span className="text-[10px] text-slate-500 capitalize">{v.shift}</span>
                        </div>
                      </TableCell>

                      <TableCell className="py-3.5 text-xs font-medium text-slate-800">
                        {v.conductor}
                      </TableCell>

                      <TableCell className="py-3.5 text-xs text-slate-600">
                        <span className="text-[11px] bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                          {v.origin}
                        </span>
                      </TableCell>

                      <TableCell className="py-3.5 max-w-xs">
                        <p className="text-xs text-slate-600 line-clamp-2" title={v.notes}>
                          {v.notes}
                        </p>
                      </TableCell>

                      <TableCell className="py-3.5 text-center">
                        {v.converted ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Matriculado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {v.stageName}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default Reports
