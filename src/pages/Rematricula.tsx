import React, { useState, useEffect, useMemo } from 'react'
import {
  GraduationCap,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Clock,
  Filter,
  Search,
  Plus,
  FileCheck2,
  FileX2,
  ShieldAlert,
  Send,
  Eye,
  Edit,
  Baby,
  Users,
  ChevronRight,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { enrollmentService, dealService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import {
  SCHOOL_GRADES,
  REQUIRED_ENROLLMENT_DOCS,
  type Enrollment,
  type RematriculaIntention,
  type CancellationReason,
  type SchoolShift,
  type Deal,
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
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'

export const Rematricula: React.FC = () => {
  const { team, role } = useAuth()
  const { toast } = useToast()

  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)

  // Rematricula campaign dates (stored in localStorage for simplicity per team)
  const [windowStartDate, setWindowStartDate] = useState<string>(() => {
    return (
      localStorage.getItem(`rematricula_start_${team?.id}`) ||
      new Date().toISOString().split('T')[0]
    )
  })
  const [windowEndDate, setWindowEndDate] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 30)
    return localStorage.getItem(`rematricula_end_${team?.id}`) || d.toISOString().split('T')[0]
  })

  // Filters
  const [filterIntention, setFilterIntention] = useState<string>('all')
  const [filterGrade, setFilterGrade] = useState<string>('all')
  const [filterRiskOnly, setFilterRiskOnly] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Edit/Detail Modal
  const [selectedEnrollment, setSelectedEnrollment] = useState<Enrollment | null>(null)
  const [detailModalOpen, setDetailModalOpen] = useState(false)

  // New Enrollment / Rematricula Modal
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [newStudentName, setNewStudentName] = useState('')
  const [newStudentDob, setNewStudentDob] = useState('')
  const [newGrade, setNewGrade] = useState('')
  const [newShift, setNewShift] = useState<SchoolShift>('matutino')
  const [newFatherName, setNewFatherName] = useState('')
  const [newMotherName, setNewMotherName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newType, setNewType] = useState<'rematricula' | 'nova_matricula'>('rematricula')
  const [newIntention, setNewIntention] = useState<RematriculaIntention>('sim')
  const [newRiskInadimplente, setNewRiskInadimplente] = useState(false)
  const [newRiskFaltas, setNewRiskFaltas] = useState(false)
  const [newRiskReclamacoes, setNewRiskReclamacoes] = useState(false)
  const [creating, setCreating] = useState(false)

  // Load data
  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [enrs, dls] = await Promise.all([
        enrollmentService.getEnrollmentsByTeam(team.id),
        dealService.getDealsByTeam(team.id),
      ])
      setEnrollments(enrs)
      setDeals(dls)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar o módulo de matrículas.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  const handleSaveDates = () => {
    if (!team) return
    localStorage.setItem(`rematricula_start_${team.id}`, windowStartDate)
    localStorage.setItem(`rematricula_end_${team.id}`, windowEndDate)
    toast({
      title: 'Período salvo com sucesso!',
      description: `Janela configurada de ${formatDateBR(windowStartDate)} até ${formatDateBR(windowEndDate)}.`,
    })
  }

  // Days left until window closes
  const daysUntilDeadline = useMemo(() => {
    if (!windowEndDate) return null
    const deadline = new Date(windowEndDate).getTime()
    const now = new Date().getTime()
    const diff = Math.ceil((deadline - now) / (1000 * 3600 * 24))
    return diff
  }, [windowEndDate])

  // Filtering
  const filteredEnrollments = useMemo(() => {
    return enrollments.filter((item) => {
      // Intention filter
      if (filterIntention !== 'all') {
        if (item.intention !== filterIntention) return false
      }

      // Grade filter
      if (filterGrade !== 'all') {
        if (item.grade !== filterGrade) return false
      }

      // Risk flag filter
      if (filterRiskOnly) {
        const hasRisk =
          item.risk_flags?.inadimplencia ||
          item.risk_flags?.faltas_frequentes ||
          item.risk_flags?.reclamacoes
        if (!hasRisk) return false
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchName = item.student_name?.toLowerCase().includes(q)
        const matchMother = item.mother_name?.toLowerCase().includes(q)
        const matchFather = item.father_name?.toLowerCase().includes(q)
        const matchPhone = item.contact_phone?.toLowerCase().includes(q)
        if (!matchName && !matchMother && !matchFather && !matchPhone) return false
      }

      return true
    })
  }, [enrollments, filterIntention, filterGrade, filterRiskOnly, searchQuery])

  // KPIs
  const rematriculaEligible = enrollments.filter((e) => e.enrollment_type === 'rematricula')
  const totalEligibleCount = rematriculaEligible.length
  const confirmedCount = rematriculaEligible.filter((e) => e.intention === 'sim').length
  const undecidedCount = rematriculaEligible.filter((e) => e.intention === 'indeciso').length
  const canceledCount = rematriculaEligible.filter((e) => e.intention === 'nao').length

  const rematriculaRate = totalEligibleCount > 0 ? (confirmedCount / totalEligibleCount) * 100 : 0

  // Cancellation reasons breakdown
  const cancellationReasonsCount = useMemo(() => {
    const map: Record<string, number> = {
      mudanca: 0,
      valor: 0,
      metodologia: 0,
      outro: 0,
    }
    enrollments.forEach((e) => {
      if (e.intention === 'nao' && e.cancellation_reason) {
        map[e.cancellation_reason] = (map[e.cancellation_reason] || 0) + 1
      }
    })
    return map
  }, [enrollments])

  // Document pendencies by grade
  const docPendenciesByGrade = useMemo(() => {
    const summary: Record<string, { total: number; withPendency: number }> = {}
    SCHOOL_GRADES.forEach((g) => {
      summary[g] = { total: 0, withPendency: 0 }
    })

    enrollments.forEach((e) => {
      const g = e.grade || 'Outro'
      if (!summary[g]) summary[g] = { total: 0, withPendency: 0 }
      summary[g].total += 1

      // check if any document is pendente
      const docs = e.documents_status || {}
      const hasPendingDoc = Object.values(docs).some((status) => status === 'pendente')
      if (hasPendingDoc || e.status === 'pendente_documentos') {
        summary[g].withPendency += 1
      }
    })

    return summary
  }, [enrollments])

  // Quick action: update intention
  const handleUpdateIntention = async (
    enrollmentId: string,
    intention: RematriculaIntention,
    cancellationReason?: CancellationReason,
  ) => {
    try {
      const updateData: Partial<Enrollment> = {
        intention,
        status:
          intention === 'sim'
            ? 'confirmada'
            : intention === 'nao'
              ? 'cancelada'
              : 'pendente_documentos',
      }
      if (cancellationReason) {
        updateData.cancellation_reason = cancellationReason
      }
      const updated = await enrollmentService.updateEnrollment(enrollmentId, updateData)
      setEnrollments((prev) => prev.map((e) => (e.id === enrollmentId ? updated : e)))
      if (selectedEnrollment?.id === enrollmentId) {
        setSelectedEnrollment(updated)
      }
      toast({
        title: 'Status atualizado!',
        description: `Intenção de rematrícula registrada como "${intention.toUpperCase()}".`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar',
        description: 'Não foi possível salvar a intenção.',
      })
    }
  }

  // Quick action: toggle document status
  const handleToggleDocument = async (enrollmentId: string, docKey: string) => {
    const target = enrollments.find((e) => e.id === enrollmentId)
    if (!target) return

    const currentDocs = target.documents_status || {}
    const currentStatus = currentDocs[docKey] || 'pendente'
    const newStatus: 'pendente' | 'entregue' =
      currentStatus === 'entregue' ? 'pendente' : 'entregue'

    const updatedDocs: Record<string, 'pendente' | 'entregue'> = {
      ...currentDocs,
      [docKey]: newStatus,
    }

    // if all required delivered, check if status can be confirmada
    const allDelivered = REQUIRED_ENROLLMENT_DOCS.every((d) => updatedDocs[d.key] === 'entregue')

    try {
      const updated = await enrollmentService.updateEnrollment(enrollmentId, {
        documents_status: updatedDocs,
        status: allDelivered && target.intention === 'sim' ? 'confirmada' : target.status,
      })
      setEnrollments((prev) => prev.map((e) => (e.id === enrollmentId ? updated : e)))
      if (selectedEnrollment?.id === enrollmentId) {
        setSelectedEnrollment(updated)
      }
      toast({
        title: 'Documento atualizado',
        description: `${docKey.replace(/_/g, ' ').toUpperCase()}: ${newStatus}.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar documento',
        description: 'Não foi possível salvar a alteração.',
      })
    }
  }

  // Create enrollment
  const handleCreateEnrollment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newStudentName.trim()) return

    setCreating(true)
    try {
      const defaultDocs: Record<string, 'pendente' | 'entregue'> = {}
      REQUIRED_ENROLLMENT_DOCS.forEach((doc) => {
        defaultDocs[doc.key] = newType === 'rematricula' ? 'entregue' : 'pendente'
      })

      const created = await enrollmentService.createEnrollment({
        team: team.id,
        student_name: newStudentName.trim(),
        student_dob: newStudentDob ? new Date(newStudentDob).toISOString() : undefined,
        grade: newGrade || undefined,
        shift: newShift,
        father_name: newFatherName.trim() || undefined,
        mother_name: newMotherName.trim() || undefined,
        contact_phone: newPhone.trim() || undefined,
        contact_email: newEmail.trim() || undefined,
        enrollment_type: newType,
        status: newIntention === 'sim' ? 'confirmada' : 'pendente_documentos',
        intention: newIntention,
        documents_status: defaultDocs,
        risk_flags: {
          inadimplencia: newRiskInadimplente,
          faltas_frequentes: newRiskFaltas,
          reclamacoes: newRiskReclamacoes,
        },
      })

      setEnrollments((prev) => [created, ...prev])
      toast({
        title: 'Aluno registrado!',
        description: `${created.student_name} foi cadastrado com sucesso.`,
      })

      // Reset form
      setNewStudentName('')
      setNewStudentDob('')
      setNewGrade('')
      setNewFatherName('')
      setNewMotherName('')
      setNewPhone('')
      setNewEmail('')
      setNewRiskInadimplente(false)
      setNewRiskFaltas(false)
      setNewRiskReclamacoes(false)
      setCreateModalOpen(false)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao cadastrar',
        description: err.message || 'Não foi possível registrar o aluno.',
      })
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-teal-600" />
            <span>Pilar 2: Matrícula & Rematrícula Escolar</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gestão da janela exclusiva de rematrícula dos alunos atuais e controle documental
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            onClick={() => setCreateModalOpen(true)}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Aluno</span>
          </Button>
        </div>
      </div>

      {/* Janela de Rematrícula Banner & Configuração de Prazos */}
      <div className="bg-gradient-to-r from-slate-900 to-teal-950 text-white p-5 rounded-2xl shadow-md border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-teal-300">
              Janela Exclusiva de Rematrícula
            </span>
          </div>
          <h2 className="text-base font-bold">
            Prioridade para Alunos da Casa antes da Abertura Geral
          </h2>
          <p className="text-xs text-slate-300">
            {daysUntilDeadline !== null && daysUntilDeadline > 0 ? (
              <span>
                Restam <strong className="text-teal-400 font-bold">{daysUntilDeadline} dias</strong>{' '}
                para o encerramento do prazo prioritário.
              </span>
            ) : (
              <span className="text-rose-300 font-semibold">
                O prazo da janela prioritária encerrou.
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/80">
          <div className="space-y-0.5">
            <span className="text-[10px] text-slate-400 block font-semibold">Abertura</span>
            <input
              type="date"
              value={windowStartDate}
              onChange={(e) => setWindowStartDate(e.target.value)}
              className="h-7 text-xs bg-slate-900 text-slate-200 border border-slate-700 rounded px-2"
            />
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] text-slate-400 block font-semibold">Fechamento</span>
            <input
              type="date"
              value={windowEndDate}
              onChange={(e) => setWindowEndDate(e.target.value)}
              className="h-7 text-xs bg-slate-900 text-slate-200 border border-slate-700 rounded px-2"
            />
          </div>

          <Button
            size="sm"
            onClick={handleSaveDates}
            className="h-7 text-xs bg-teal-600 hover:bg-teal-500 text-white font-semibold self-end"
          >
            Salvar Prazos
          </Button>
        </div>
      </div>

      {/* KPIs de Rematrícula */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Taxa de Rematrícula */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Taxa de Rematrícula
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-teal-700 tracking-tight">
              {rematriculaRate.toFixed(1)}%
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {confirmedCount} de {totalEligibleCount} confirmados
            </p>
          </div>
        </div>

        {/* KPI 2: Indecisos (Risco de Perda) */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Famílias Indecisas
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <HelpCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-amber-600 tracking-tight">
              {undecidedCount}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Demanda ação de fidelização</p>
          </div>
        </div>

        {/* KPI 3: Desistências / Não */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Desistências Registradas
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <XCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-rose-700 tracking-tight">{canceledCount}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Com motivo registrado</p>
          </div>
        </div>

        {/* KPI 4: Pendências de Documentos */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Pendências Documentais
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <FileCheck2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-slate-900 tracking-tight">
              {enrollments.filter((e) => e.status === 'pendente_documentos').length}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Necessitam envio à secretaria</p>
          </div>
        </div>
      </div>

      {/* Main Tabs: Alunos & Rematrículas / Indicadores & Desistências */}
      <Tabs defaultValue="list" className="space-y-4">
        <TabsList className="bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <TabsTrigger
            value="list"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
          >
            Lista de Rematrícula ({filteredEnrollments.length})
          </TabsTrigger>
          <TabsTrigger
            value="analytics"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg"
          >
            Motivos de Desistência & Pendências
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: LISTAGEM E CONTROLE */}
        <TabsContent value="list" className="space-y-4 m-0">
          {/* Filters Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar aluno, pais ou telefone..."
                  className="pl-8.5 h-9 text-xs bg-slate-50"
                />
              </div>

              {/* Intention filter */}
              <Select value={filterIntention} onValueChange={setFilterIntention}>
                <SelectTrigger className="h-9 text-xs bg-slate-50">
                  <SelectValue placeholder="Status de Confirmação" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as Intenções</SelectItem>
                  <SelectItem value="sim">Confirmado (SIM)</SelectItem>
                  <SelectItem value="indeciso">Indeciso (?)</SelectItem>
                  <SelectItem value="nao">Não Rematricula (NÃO)</SelectItem>
                </SelectContent>
              </Select>

              {/* Grade filter */}
              <Select value={filterGrade} onValueChange={setFilterGrade}>
                <SelectTrigger className="h-9 text-xs bg-slate-50">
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

              {/* Risk Toggle */}
              <Button
                variant={filterRiskOnly ? 'default' : 'outline'}
                onClick={() => setFilterRiskOnly(!filterRiskOnly)}
                className={`h-9 text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  filterRiskOnly
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'text-slate-700 border-slate-300'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Apenas Alunos com Risco</span>
              </Button>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Aluno / Turma
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Responsáveis & Contato
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Tipo</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Sinais de Risco
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Documentos
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-center">
                    Intenção
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                    Ações
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                      Carregando alunos…
                    </TableCell>
                  </TableRow>
                ) : filteredEnrollments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-slate-400">
                      <GraduationCap className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-medium">Nenhum aluno encontrado</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Ajuste os filtros ou cadastre novos registros.
                      </p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredEnrollments.map((enr) => {
                    const hasInadimplencia = enr.risk_flags?.inadimplencia
                    const hasFaltas = enr.risk_flags?.faltas_frequentes
                    const hasReclamacoes = enr.risk_flags?.reclamacoes
                    const hasAnyRisk = hasInadimplencia || hasFaltas || hasReclamacoes

                    const docs = enr.documents_status || {}
                    const deliveredDocsCount = Object.values(docs).filter(
                      (v) => v === 'entregue',
                    ).length
                    const totalDocs = REQUIRED_ENROLLMENT_DOCS.length

                    return (
                      <TableRow key={enr.id} className="hover:bg-slate-50/60 transition-colors">
                        {/* Aluno & Turma */}
                        <TableCell className="py-3.5">
                          <div>
                            <span className="text-xs font-bold text-slate-900 block truncate">
                              {enr.student_name}
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {enr.grade && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 bg-teal-50 text-teal-800 border border-teal-200 rounded">
                                  {enr.grade}
                                </span>
                              )}
                              {enr.shift && (
                                <span className="text-[10px] text-slate-500 capitalize">
                                  {enr.shift}
                                </span>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        {/* Pais & Contato */}
                        <TableCell className="py-3.5 text-xs text-slate-600">
                          <div>
                            <span className="text-slate-800 font-medium block truncate">
                              {enr.mother_name || enr.father_name || 'Responsável'}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {enr.contact_phone || enr.contact_email || '-'}
                            </span>
                          </div>
                        </TableCell>

                        {/* Tipo */}
                        <TableCell className="py-3.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              enr.enrollment_type === 'rematricula'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {enr.enrollment_type === 'rematricula' ? 'Rematrícula' : 'Nova'}
                          </span>
                        </TableCell>

                        {/* Sinais de Risco */}
                        <TableCell className="py-3.5">
                          {hasAnyRisk ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              {hasInadimplencia && (
                                <span
                                  className="text-[10px] font-bold px-1.5 py-0.5 bg-rose-100 text-rose-800 rounded border border-rose-200"
                                  title="Inadimplência financeira registrada"
                                >
                                  Inadimplente
                                </span>
                              )}
                              {hasFaltas && (
                                <span
                                  className="text-[10px] font-bold px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded border border-amber-200"
                                  title="Faltas frequentes no semestre"
                                >
                                  Faltas
                                </span>
                              )}
                              {hasReclamacoes && (
                                <span
                                  className="text-[10px] font-bold px-1.5 py-0.5 bg-orange-100 text-orange-800 rounded border border-orange-200"
                                  title="Reclamações abertas"
                                >
                                  Reclamação
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Nenhum</span>
                          )}
                        </TableCell>

                        {/* Documentos */}
                        <TableCell className="py-3.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[11px] font-semibold ${
                                deliveredDocsCount === totalDocs
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {deliveredDocsCount}/{totalDocs} entregues
                            </span>
                          </div>
                        </TableCell>

                        {/* Intenção */}
                        <TableCell className="py-3.5 text-center">
                          {enr.intention === 'sim' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              Confirmado
                            </span>
                          )}
                          {enr.intention === 'indeciso' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                              Indeciso
                            </span>
                          )}
                          {enr.intention === 'nao' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
                              <XCircle className="w-3.5 h-3.5 text-rose-600" />
                              Não
                            </span>
                          )}
                          {!enr.intention && (
                            <span className="text-[11px] text-slate-400">Pendente</span>
                          )}
                        </TableCell>

                        {/* Ações */}
                        <TableCell className="py-3.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedEnrollment(enr)
                              setDetailModalOpen(true)
                            }}
                            className="h-7 text-xs text-teal-600 hover:text-teal-700 hover:bg-teal-50 px-2 font-semibold"
                          >
                            Gerenciar
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* TAB 2: MOTIVOS DE DESISTÊNCIA E PENDÊNCIAS */}
        <TabsContent value="analytics" className="space-y-6 m-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Motivos de Desistência */}
            <Card className="rounded-2xl border-slate-200/80 shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-rose-600" />
                  Principais Motivos de Desistência
                </CardTitle>
                <CardDescription className="text-xs">
                  Análise das justificativas fornecidas pelas famílias que optaram por não renovar
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3">
                {[
                  { key: 'mudanca', label: 'Mudança de Cidade / Bairro', color: 'bg-blue-500' },
                  { key: 'valor', label: 'Questões Financeiras / Valor', color: 'bg-rose-500' },
                  {
                    key: 'metodologia',
                    label: 'Metodologia / Proposta Pedagógica',
                    color: 'bg-purple-500',
                  },
                  { key: 'outro', label: 'Outros Motivos Pessoais', color: 'bg-slate-500' },
                ].map((reason) => {
                  const count = cancellationReasonsCount[reason.key] || 0
                  const totalCanceled = Math.max(1, canceledCount)
                  const percent = (count / totalCanceled) * 100

                  return (
                    <div key={reason.key} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between font-medium">
                        <span className="text-slate-700">{reason.label}</span>
                        <span className="font-bold text-slate-900">{count} famílias</span>
                      </div>
                      <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${reason.color} transition-all duration-500`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>

            {/* Pendências Documentais por Turma */}
            <Card className="rounded-2xl border-slate-200/80 shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-amber-600" />
                  Pendências de Documentos por Série
                </CardTitle>
                <CardDescription className="text-xs">
                  Acompanhamento da secretaria para regularização de cadastros
                </CardDescription>
              </CardHeader>

              <CardContent className="max-h-72 overflow-y-auto space-y-2">
                {SCHOOL_GRADES.map((grade) => {
                  const item = docPendenciesByGrade[grade] || { total: 0, withPendency: 0 }
                  if (item.total === 0) return null

                  return (
                    <div
                      key={grade}
                      className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-200/80 text-xs"
                    >
                      <span className="font-bold text-slate-800">{grade}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">{item.total} alunos</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            item.withPendency > 0
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {item.withPendency} com pendência
                        </span>
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* MODAL DETALHE & GERENCIAMENTO DE ALUNO / DOCUMENTOS */}
      <Dialog open={detailModalOpen} onOpenChange={setDetailModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-teal-600" />
                <span>{selectedEnrollment?.student_name}</span>
              </div>
              {selectedEnrollment?.grade && (
                <span className="text-xs font-bold px-2 py-0.5 bg-teal-100 text-teal-800 rounded-full">
                  {selectedEnrollment.grade}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>

          {selectedEnrollment && (
            <div className="p-6 space-y-6">
              {/* Confirmação de Intenção */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Status de Intenção de Matrícula
                </h3>

                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant={selectedEnrollment.intention === 'sim' ? 'default' : 'outline'}
                    onClick={() => handleUpdateIntention(selectedEnrollment.id, 'sim')}
                    className={`h-9 text-xs font-bold ${
                      selectedEnrollment.intention === 'sim'
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'text-slate-700 border-slate-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" />
                    Confirmar (SIM)
                  </Button>

                  <Button
                    type="button"
                    variant={selectedEnrollment.intention === 'indeciso' ? 'default' : 'outline'}
                    onClick={() => handleUpdateIntention(selectedEnrollment.id, 'indeciso')}
                    className={`h-9 text-xs font-bold ${
                      selectedEnrollment.intention === 'indeciso'
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'text-slate-700 border-slate-300'
                    }`}
                  >
                    <HelpCircle className="w-4 h-4 mr-1.5" />
                    Indeciso (?)
                  </Button>

                  <Button
                    type="button"
                    variant={selectedEnrollment.intention === 'nao' ? 'default' : 'outline'}
                    onClick={() => handleUpdateIntention(selectedEnrollment.id, 'nao', 'mudanca')}
                    className={`h-9 text-xs font-bold ${
                      selectedEnrollment.intention === 'nao'
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'text-slate-700 border-slate-300'
                    }`}
                  >
                    <XCircle className="w-4 h-4 mr-1.5" />
                    Não Renovar
                  </Button>
                </div>

                {/* Se não for renovar, selecionar motivo */}
                {selectedEnrollment.intention === 'nao' && (
                  <div className="pt-2 space-y-2 border-t border-slate-200">
                    <Label className="text-xs font-semibold text-rose-800">
                      Motivo Principal da Desistência
                    </Label>
                    <Select
                      value={selectedEnrollment.cancellation_reason || 'mudanca'}
                      onValueChange={(val: CancellationReason) =>
                        handleUpdateIntention(selectedEnrollment.id, 'nao', val)
                      }
                    >
                      <SelectTrigger className="h-9 text-xs bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mudanca">Mudança de Cidade / Residência</SelectItem>
                        <SelectItem value="valor">Questões Financeiras / Valor</SelectItem>
                        <SelectItem value="metodologia">
                          Metodologia / Proposta Pedagógica
                        </SelectItem>
                        <SelectItem value="outro">Outro Motivo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* Checklist de Documentos */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Checklist Documental da Secretaria
                  </h3>
                  <span className="text-[11px] text-slate-500">Clique para alternar o status</span>
                </div>

                <div className="space-y-2">
                  {REQUIRED_ENROLLMENT_DOCS.map((doc) => {
                    const status = selectedEnrollment.documents_status?.[doc.key] || 'pendente'
                    const isDelivered = status === 'entregue'

                    return (
                      <div
                        key={doc.key}
                        onClick={() => handleToggleDocument(selectedEnrollment.id, doc.key)}
                        className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                          isDelivered
                            ? 'bg-emerald-50/60 border-emerald-200 hover:bg-emerald-100/60'
                            : 'bg-white border-slate-200 hover:border-amber-300'
                        }`}
                      >
                        <span className="text-xs font-semibold text-slate-800">{doc.label}</span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            isDelivered
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isDelivered ? 'Entregue' : 'Pendente'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="p-4 border-t border-slate-100">
            <Button
              onClick={() => setDetailModalOpen(false)}
              className="w-full h-9 text-xs bg-slate-900"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL NOVO ALUNO / REMATRÍCULA */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Baby className="w-5 h-5 text-teal-600" />
              Adicionar Aluno para Matrícula / Rematrícula
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateEnrollment} className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1 col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome do Aluno <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  placeholder="Nome completo do aluno"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Processo</Label>
                <Select
                  value={newType}
                  onValueChange={(val: 'rematricula' | 'nova_matricula') => setNewType(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rematricula">Rematrícula (Aluno Atual)</SelectItem>
                    <SelectItem value="nova_matricula">Nova Matrícula</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Série</Label>
                <Select value={newGrade} onValueChange={setNewGrade}>
                  <SelectTrigger className="h-9 text-xs">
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
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                <Select value={newShift} onValueChange={(val: SchoolShift) => setNewShift(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino</SelectItem>
                    <SelectItem value="vespertino">Vespertino</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Intenção de Confirmação
                </Label>
                <Select
                  value={newIntention}
                  onValueChange={(val: RematriculaIntention) => setNewIntention(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sim">Confirmado (SIM)</SelectItem>
                    <SelectItem value="indeciso">Indeciso</SelectItem>
                    <SelectItem value="nao">Não</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome da Mãe</Label>
                <Input
                  value={newMotherName}
                  onChange={(e) => setNewMotherName(e.target.value)}
                  placeholder="Nome da mãe"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome do Pai</Label>
                <Input
                  value={newFatherName}
                  onChange={(e) => setNewFatherName(e.target.value)}
                  placeholder="Nome do pai"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone</Label>
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="(11) 98765-4321"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">E-mail</Label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="email@exemplo.com.br"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Sinalizadores de Risco */}
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2">
              <Label className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-600" />
                Sinalizadores de Risco (Atenção antes do período)
              </Label>
              <div className="flex items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRiskInadimplente}
                    onChange={(e) => setNewRiskInadimplente(e.target.checked)}
                    className="rounded text-amber-600"
                  />
                  <span>Inadimplência</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRiskFaltas}
                    onChange={(e) => setNewRiskFaltas(e.target.checked)}
                    className="rounded text-amber-600"
                  />
                  <span>Faltas frequentes</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRiskReclamacoes}
                    onChange={(e) => setNewRiskReclamacoes(e.target.checked)}
                    className="rounded text-amber-600"
                  />
                  <span>Reclamações</span>
                </label>
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateModalOpen(false)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={creating}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                {creating ? 'Salvando…' : 'Salvar Aluno'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Rematricula
