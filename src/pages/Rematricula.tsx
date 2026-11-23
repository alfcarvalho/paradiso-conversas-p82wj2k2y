import React, { useState, useEffect, useMemo } from 'react'
import {
  FileCheck2,
  Users2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Sparkles,
  Download,
  Filter,
  Layers,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  BarChart3,
  Check,
  Building2,
  GraduationCap,
  Sun,
  Moon,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { enrollmentService, studentService, schoolStructureService } from '@/services/crm'
import {
  REQUIRED_ENROLLMENT_DOCS,
  type Enrollment,
  type Student,
  type SchoolGrade,
  type SchoolClass,
  type RematriculaIntention,
  type EnrollmentStatus,
} from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { normalizarTexto } from '@/lib/texto' // busca sem acento/caixa (regra geral do projeto)

export const Rematricula: React.FC = () => {
  const { team, canEditEnrollments } = useAuth()
  const { toast } = useToast()

  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [loading, setLoading] = useState(true)

  // Filter & Search
  const [search, setSearch] = useState('')
  const [filterIntention, setFilterIntention] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [filterGrade, setFilterGrade] = useState<string>('all')

  // Selected for Document checklist modal
  const [selectedEnrollment, setSelectedEnrollment] = useState<Enrollment | null>(null)
  const [savingDoc, setSavingDoc] = useState(false)

  // Progression Modal (Módulo 10)
  const [progressionModalOpen, setProgressionModalOpen] = useState(false)
  const [processingProgression, setProcessingProgression] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [enrList, stList, grList, clList] = await Promise.all([
        enrollmentService.getEnrollmentsByTeam(team.id),
        studentService.getStudentsByTeam(team.id),
        schoolStructureService.getGradesByTeam(team.id).catch(() => [] as SchoolGrade[]),
        schoolStructureService.getClassesByTeam(team.id).catch(() => [] as SchoolClass[]),
      ])
      setEnrollments(enrList)
      setStudents(stList)
      setGrades(grList)
      setClasses(clList)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os registros de rematrícula.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  // --- MÓDULO 10: DASHBOARD DE VAGAS ---
  const gradeCapacityDashboard = useMemo(() => {
    const sortedGrades = [...grades].sort((a, b) => a.order - b.order)
    return sortedGrades.map((grade) => {
      const gradeClasses = classes.filter((c) => c.grade === grade.id)
      const currentStudents = students.filter(
        (s) => s.grade === grade.name && s.status === 'ativo',
      ).length
      const confirmedEnrollments = enrollments.filter(
        (e) => e.grade === grade.name && e.status === 'confirmada',
      ).length

      const totalOccupied = currentStudents + confirmedEnrollments
      const totalCapacity =
        gradeClasses.length > 0
          ? gradeClasses.reduce((sum, cl) => sum + cl.capacity, 0)
          : grade.capacity || 20
      const availableSpots = Math.max(0, totalCapacity - totalOccupied)

      // Badges: >= 3 green, 1-2 yellow, 0 red
      let statusColor = 'bg-emerald-50 text-emerald-800 border-emerald-200'
      let statusText = `${availableSpots} vagas disponíveis`
      let dotColor = 'bg-emerald-500'

      if (availableSpots === 0) {
        statusColor = 'bg-rose-50 text-rose-800 border-rose-200'
        statusText = 'Turma lotada (0)'
        dotColor = 'bg-rose-500'
      } else if (availableSpots <= 2) {
        statusColor = 'bg-amber-50 text-amber-800 border-amber-200'
        statusText = `Poucas vagas (${availableSpots})`
        dotColor = 'bg-amber-500'
      }

      return {
        grade,
        classes: gradeClasses,
        capacity: totalCapacity,
        occupied: totalOccupied,
        availableSpots,
        statusColor,
        statusText,
        dotColor,
      }
    })
  }, [grades, classes, students, enrollments])

  // Progression Simulation Summary
  const progressionSummary = useMemo(() => {
    const sortedGrades = [...grades].sort((a, b) => a.order - b.order)
    const activeStudents = students.filter((s) => s.status === 'ativo')
    const lastGradeOrder =
      sortedGrades.length > 0 ? sortedGrades[sortedGrades.length - 1].order : 999

    let willPromoteCount = 0
    let graduatingCount = 0
    let overrideExcludedCount = 0
    let alreadyDroppedCount = students.filter((s) => s.status === 'desistente').length

    activeStudents.forEach((st) => {
      if (st.grade_override) {
        overrideExcludedCount++
        return
      }

      const currentG = sortedGrades.find((g) => g.name === st.grade)
      if (currentG && currentG.order >= lastGradeOrder) {
        graduatingCount++
      } else {
        willPromoteCount++
      }
    })

    const fullClassesCount = gradeCapacityDashboard.filter((g) => g.availableSpots === 0).length

    return {
      totalActive: activeStudents.length,
      willPromote: willPromoteCount,
      graduating: graduatingCount,
      overrideExcluded: overrideExcludedCount,
      dropped: alreadyDroppedCount,
      fullClasses: fullClassesCount,
    }
  }, [students, grades, gradeCapacityDashboard])

  // Count active students with override for top banner
  const totalOverrideStudents = useMemo(() => {
    return students.filter((s) => s.grade_override && s.status === 'ativo').length
  }, [students])

  // Execute Automatic Progression
  const handleExecuteProgression = async () => {
    if (!team) return
    setProcessingProgression(true)
    try {
      const sortedGrades = [...grades].sort((a, b) => a.order - b.order)
      const nextYear = new Date().getFullYear() + 1
      let promoted = 0
      let graduated = 0
      let keptOverride = 0

      for (const st of students.filter((s) => s.status === 'ativo')) {
        // Alunos com exceção de laudo mantêm sua série atual (não progridem automaticamente)
        if (st.grade_override) {
          keptOverride++
          await studentService.updateStudent(st.id, {
            enrollment_year: nextYear,
            notes:
              `${st.notes || ''} • Mantido em ${st.grade} por exceção/laudo para revisão manual (${nextYear})`.trim(),
          })

          await enrollmentService.createEnrollment({
            team: team.id,
            student_name: st.full_name,
            student_dob: st.date_of_birth,
            grade: st.grade,
            shift: st.shift || 'matutino',
            father_name: st.father_name,
            mother_name: st.mother_name,
            contact_phone: st.father_phone || st.mother_phone,
            contact_email: st.family_email,
            enrollment_type: 'rematricula',
            status: 'pendente_documentos',
            intention: 'sim',
          })
          continue
        }

        const currentGradeIdx = sortedGrades.findIndex((g) => g.name === st.grade)
        if (currentGradeIdx !== -1) {
          if (currentGradeIdx === sortedGrades.length - 1) {
            // Concluded / Graduated
            await studentService.updateStudent(st.id, {
              status: 'concluiu',
              notes:
                `${st.notes || ''} • Concluiu última série (${st.grade}) em ${new Date().getFullYear()}`.trim(),
            })
            graduated++
          } else {
            // Advance to next grade order (preservando o turno do aluno)
            const nextGrade = sortedGrades[currentGradeIdx + 1]
            // Procura turma correspondente no mesmo turno se existir
            const targetGradeClasses = classes.filter((c) => c.grade === nextGrade.id)
            const matchingShiftClass = targetGradeClasses.find((c) => c.shift === st.shift)

            await studentService.updateStudent(st.id, {
              grade: nextGrade.name,
              class: matchingShiftClass ? matchingShiftClass.name : st.class || 'Turma A',
              shift: st.shift || 'matutino',
              enrollment_year: nextYear,
              notes:
                `${st.notes || ''} • Promovido de ${st.grade} para ${nextGrade.name} mantendo turno ${st.shift || 'matutino'} (${nextYear})`.trim(),
            })

            // Create Rematrícula record in enrollments if not existing
            await enrollmentService.createEnrollment({
              team: team.id,
              student_name: st.full_name,
              student_dob: st.date_of_birth,
              grade: nextGrade.name,
              shift: st.shift || 'matutino',
              father_name: st.father_name,
              mother_name: st.mother_name,
              contact_phone: st.father_phone || st.mother_phone,
              contact_email: st.family_email,
              enrollment_type: 'rematricula',
              status: 'pendente_documentos',
              intention: 'sim',
            })

            promoted++
          }
        }
      }

      await loadData()
      setProgressionModalOpen(false)

      toast({
        title: 'Progressão processada com sucesso!',
        description: `${promoted} alunos promovidos, ${graduated} concluintes e ${keptOverride} alunos em exceção mantidos para revisão manual (${nextYear}).`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro no processamento',
        description: err.message || 'Falha ao processar a progressão escolar.',
      })
    } finally {
      setProcessingProgression(false)
    }
  }

  // Toggle Single Document Check
  const handleToggleDocument = async (docKey: string) => {
    if (!selectedEnrollment) return
    setSavingDoc(true)
    try {
      const currentDocs = selectedEnrollment.documents_status || {}
      const currentVal = currentDocs[docKey]
      const nextVal: 'pendente' | 'entregue' = currentVal === 'entregue' ? 'pendente' : 'entregue'

      const updatedDocs: Record<string, 'pendente' | 'entregue'> = {
        ...(currentDocs as Record<string, 'pendente' | 'entregue'>),
        [docKey]: nextVal,
      }

      // Check if all are delivered
      const allDelivered = REQUIRED_ENROLLMENT_DOCS.every((d) => updatedDocs[d.key] === 'entregue')

      const updated = await enrollmentService.updateEnrollment(selectedEnrollment.id, {
        documents_status: updatedDocs,
        status: allDelivered ? 'confirmada' : selectedEnrollment.status,
      })

      setSelectedEnrollment(updated)
      setEnrollments((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))

      toast({
        title: 'Checklist atualizado',
        description: `Documento marcado como ${nextVal}.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar checklist',
        description: 'Tente novamente.',
      })
    } finally {
      setSavingDoc(false)
    }
  }

  // Helper to normalize class names for comparison (ex: "A" === "Turma A", "turma b" === "B")
  const normalizeTurma = (v?: string) => {
    if (!v) return ''
    return v
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/turma\s*/g, '')
      .trim()
  }

  // Filtered Rematricula List
  const filteredEnrollments = enrollments.filter((e) => {
    // SEM ACENTO (regra geral): nome ignorando acentos/caixa (src/lib/texto.ts).
    const q = normalizarTexto(search)
    if (q) {
      const matchName = normalizarTexto(e.student_name).includes(q)
      const matchParent =
        normalizarTexto(e.father_name).includes(q) || normalizarTexto(e.mother_name).includes(q)
      if (!matchName && !matchParent) return false
    }

    if (filterIntention !== 'all' && e.intention !== filterIntention) return false
    if (filterStatus !== 'all' && e.status !== filterStatus) return false
    if (filterGrade !== 'all' && e.grade !== filterGrade) return false

    return true
  })

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-teal-600" />
            <span>Rematrícula & Dashboard de Vagas (Módulo 10)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gestão de vagas em tempo real, progressão automática de séries e controle de retenção
          </p>
        </div>

        {canEditEnrollments && (
          <Button
            onClick={() => setProgressionModalOpen(true)}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl flex items-center gap-2 shadow-xs"
          >
            <Sparkles className="w-4 h-4" />
            <span>Gerar Rematrícula / Novo Ano</span>
          </Button>
        )}
      </div>

      {/* Top Warning Banner for Manual Overrides if any */}
      {totalOverrideStudents > 0 && (
        <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 flex items-center justify-between text-xs text-amber-950">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <span className="font-bold block">
                {totalOverrideStudents}{' '}
                {totalOverrideStudents === 1 ? 'aluno possui' : 'alunos possuem'} exceção de série e{' '}
                {totalOverrideStudents === 1 ? 'precisa' : 'precisam'} de revisão manual.
              </span>
              <span className="text-[11px] text-amber-800">
                Alunos com laudo não progridem automaticamente na virada de ano letivo.
              </span>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setProgressionModalOpen(true)}
            className="h-7 text-xs border-amber-300 text-amber-900 bg-white hover:bg-amber-100 font-semibold"
          >
            Simular Rematrícula
          </Button>
        </div>
      )}

      <Tabs defaultValue="vagas" className="space-y-4">
        <TabsList className="bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <TabsTrigger
            value="vagas"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Dashboard de Vagas por Série</span>
          </TabsTrigger>
          <TabsTrigger
            value="enrollments"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <Users2 className="w-3.5 h-3.5" />
            <span>Controle de Rematrículas ({enrollments.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: DASHBOARD DE VAGAS POR SÉRIE -> TURNO -> TURMAS */}
        <TabsContent value="vagas" className="space-y-4 m-0">
          <div className="space-y-4">
            {gradeCapacityDashboard.map((row) => {
              const gradeStudents = students.filter(
                (s) => s.grade === row.grade.name && s.status === 'ativo',
              )
              const matutinoClasses = row.classes.filter((c) => c.shift === 'matutino')
              const vespertinoClasses = row.classes.filter((c) => c.shift === 'vespertino')
              const integralClasses = row.classes.filter((c) => c.shift === 'integral')

              return (
                <Card
                  key={row.grade.id}
                  className="rounded-2xl border-slate-200/80 shadow-xs overflow-hidden"
                >
                  <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-teal-600 text-white font-mono font-bold text-xs flex items-center justify-center">
                        {row.grade.order}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{row.grade.name}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-200">
                            {row.grade.segment}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          Capacidade da Série: <strong>{row.capacity} vagas</strong> • Alunos
                          ativos: {row.occupied}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border inline-flex items-center gap-1.5 ${row.statusColor}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${row.dotColor}`} />
                        {row.statusText}
                      </span>
                    </div>
                  </div>

                  <CardContent className="p-4">
                    {row.classes.length === 0 ? (
                      <div className="text-xs text-slate-400 italic p-2 bg-slate-50 rounded-xl">
                        Nenhuma turma cadastrada. Acesse Configurações &gt; Séries e Turmas para
                        adicionar.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {/* Bloco Turno Matutino */}
                        {matutinoClasses.length > 0 && (
                          <div className="p-3 bg-amber-50/40 rounded-xl border border-amber-200/70 space-y-2">
                            <span className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5 uppercase tracking-wider">
                              <Sun className="w-3.5 h-3.5 text-amber-600" />
                              Turno Matutino ({matutinoClasses.length} turmas)
                            </span>
                            <div className="space-y-1.5">
                              {matutinoClasses.map((cl) => {
                                const classStCount = gradeStudents.filter(
                                  (s) =>
                                    normalizeTurma(s.class) === normalizeTurma(cl.name) &&
                                    (s.shift === cl.shift || !cl.shift),
                                ).length
                                const left = Math.max(0, cl.capacity - classStCount)
                                return (
                                  <div
                                    key={cl.id}
                                    className="p-2 rounded-lg bg-white border border-amber-200/60 flex items-center justify-between text-xs shadow-2xs"
                                  >
                                    <div>
                                      <span className="font-bold text-slate-800">{cl.name}</span>
                                      <span className="text-[10px] text-slate-500 block">
                                        {classStCount} / {cl.capacity} vagas preenchidas
                                      </span>
                                    </div>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        left === 0
                                          ? 'bg-rose-100 text-rose-800'
                                          : left <= 2
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {left === 0 ? 'Lotada' : `${left} livres`}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {/* Bloco Turno Vespertino */}
                        {vespertinoClasses.length > 0 && (
                          <div className="p-3 bg-indigo-50/40 rounded-xl border border-indigo-200/70 space-y-2">
                            <span className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5 uppercase tracking-wider">
                              <Moon className="w-3.5 h-3.5 text-indigo-600" />
                              Turno Vespertino ({vespertinoClasses.length} turmas)
                            </span>
                            <div className="space-y-1.5">
                              {vespertinoClasses.map((cl) => {
                                const classStCount = gradeStudents.filter(
                                  (s) =>
                                    normalizeTurma(s.class) === normalizeTurma(cl.name) &&
                                    (s.shift === cl.shift || !cl.shift),
                                ).length
                                const left = Math.max(0, cl.capacity - classStCount)
                                return (
                                  <div
                                    key={cl.id}
                                    className="p-2 rounded-lg bg-white border border-indigo-200/60 flex items-center justify-between text-xs shadow-2xs"
                                  >
                                    <div>
                                      <span className="font-bold text-slate-800">{cl.name}</span>
                                      <span className="text-[10px] text-slate-500 block">
                                        {classStCount} / {cl.capacity} vagas preenchidas
                                      </span>
                                    </div>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        left === 0
                                          ? 'bg-rose-100 text-rose-800'
                                          : left <= 2
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {left === 0 ? 'Lotada' : `${left} livres`}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {/* Bloco Turno Integral */}
                        {integralClasses.length > 0 && (
                          <div className="p-3 bg-teal-50/40 rounded-xl border border-teal-200/70 space-y-2">
                            <span className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5 uppercase tracking-wider">
                              <Clock className="w-3.5 h-3.5 text-teal-600" />
                              Turno Integral ({integralClasses.length} turmas)
                            </span>
                            <div className="space-y-1.5">
                              {integralClasses.map((cl) => {
                                const classStCount = gradeStudents.filter(
                                  (s) =>
                                    normalizeTurma(s.class) === normalizeTurma(cl.name) &&
                                    (s.shift === cl.shift || !cl.shift),
                                ).length
                                const left = Math.max(0, cl.capacity - classStCount)
                                return (
                                  <div
                                    key={cl.id}
                                    className="p-2 rounded-lg bg-white border border-teal-200/60 flex items-center justify-between text-xs shadow-2xs"
                                  >
                                    <div>
                                      <span className="font-bold text-slate-800">{cl.name}</span>
                                      <span className="text-[10px] text-slate-500 block">
                                        {classStCount} / {cl.capacity} vagas preenchidas
                                      </span>
                                    </div>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        left === 0
                                          ? 'bg-rose-100 text-rose-800'
                                          : left <= 2
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {left === 0 ? 'Lotada' : `${left} livres`}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </TabsContent>

        {/* TAB 2: REMATRICULAS TABLE */}
        <TabsContent value="enrollments" className="space-y-4 m-0">
          {/* Filters */}
          <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar aluno ou responsável..."
              className="h-9 text-xs bg-slate-50"
            />

            <Select value={filterIntention} onValueChange={setFilterIntention}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Intenção" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Intenções</SelectItem>
                <SelectItem value="sim">Sim (Confirmada)</SelectItem>
                <SelectItem value="indeciso">Indeciso</SelectItem>
                <SelectItem value="nao">Não (Desistente)</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Status Doc." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os Status</SelectItem>
                <SelectItem value="pendente_documentos">Pendente Documentos</SelectItem>
                <SelectItem value="confirmada">Confirmada</SelectItem>
                <SelectItem value="cancelada">Cancelada</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterGrade} onValueChange={setFilterGrade}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Série" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Séries</SelectItem>
                {grades.map((g) => (
                  <SelectItem key={g.id} value={g.name}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Enrollments Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Aluno</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Série Destino
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">Turno</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Intenção
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                    Documentação
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                    Ação
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                      Carregando rematrículas…
                    </TableCell>
                  </TableRow>
                ) : filteredEnrollments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                      Nenhum registro de rematrícula encontrado. Clique em "Gerar Rematrícula" para
                      iniciar.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredEnrollments.map((enr) => {
                    const docs = enr.documents_status || {}
                    const deliveredCount = Object.values(docs).filter(
                      (v) => v === 'entregue',
                    ).length
                    const totalDocs = REQUIRED_ENROLLMENT_DOCS.length

                    return (
                      <TableRow key={enr.id} className="hover:bg-slate-50/60">
                        <TableCell className="py-3">
                          <span className="text-xs font-bold text-slate-900 block">
                            {enr.student_name}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Resp: {enr.father_name || enr.mother_name || '-'}
                          </span>
                        </TableCell>

                        <TableCell className="py-3 text-xs font-bold text-slate-800">
                          {enr.grade}
                        </TableCell>

                        <TableCell className="py-3 text-xs capitalize text-slate-600">
                          {enr.shift || 'matutino'}
                        </TableCell>

                        <TableCell className="py-3">
                          {enr.intention === 'sim' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              Confirmou
                            </span>
                          )}
                          {enr.intention === 'indeciso' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                              Indeciso
                            </span>
                          )}
                          {enr.intention === 'nao' && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                              Não Renova
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="py-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-700">
                              {deliveredCount}/{totalDocs}
                            </span>
                            <div className="w-16 h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full bg-teal-500 rounded-full"
                                style={{ width: `${(deliveredCount / totalDocs) * 100}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedEnrollment(enr)}
                            className="h-7 text-xs text-teal-700 border-teal-200 hover:bg-teal-50 px-2.5 font-semibold"
                          >
                            Checklist Docs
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
      </Tabs>

      {/* MODAL CHECKLIST DOCUMENTOS */}
      <Dialog
        open={Boolean(selectedEnrollment)}
        onOpenChange={(open) => !open && setSelectedEnrollment(null)}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-teal-600" />
              Checklist de Documentos de Matrícula
            </DialogTitle>
          </DialogHeader>

          {selectedEnrollment && (
            <div className="space-y-4 py-2">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                <span className="font-bold text-slate-800 block">
                  {selectedEnrollment.student_name}
                </span>
                <span className="text-slate-500 block">
                  Série: {selectedEnrollment.grade} • Tipo:{' '}
                  {selectedEnrollment.enrollment_type === 'rematricula'
                    ? 'Rematrícula'
                    : 'Nova Matrícula'}
                </span>
              </div>

              <div className="space-y-2">
                {REQUIRED_ENROLLMENT_DOCS.map((doc) => {
                  const isDelivered = selectedEnrollment.documents_status?.[doc.key] === 'entregue'
                  return (
                    <div
                      key={doc.key}
                      onClick={() => !savingDoc && handleToggleDocument(doc.key)}
                      className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        isDelivered
                          ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 font-semibold'
                          : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <span className="text-xs">{doc.label}</span>
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                          isDelivered
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isDelivered && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                    </div>
                  )
                })}
              </div>

              <DialogFooter className="pt-2">
                <Button
                  onClick={() => setSelectedEnrollment(null)}
                  className="w-full text-xs h-9 bg-slate-900"
                >
                  Concluir Checklist
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL CONFIRMAÇÃO PROGRESSÃO AUTOMÁTICA (Módulo 10) */}
      <Dialog open={progressionModalOpen} onOpenChange={setProgressionModalOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-teal-600" />
              Progressão Automática de Séries & Abertura de Rematrícula
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs text-slate-700">
            <p className="leading-relaxed">
              O motor de inteligência do Nexo CRM processará a progressão escolar de todos os alunos
              ativos conforme a <strong>ordem sequencial de séries</strong> configurada.
            </p>

            {/* Alerta de Exceção por laudo na simulação */}
            {progressionSummary.overrideExcluded > 0 && (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-300 text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {progressionSummary.overrideExcluded}{' '}
                    {progressionSummary.overrideExcluded === 1 ? 'aluno possui' : 'alunos possuem'}{' '}
                    exceção de série e{' '}
                    {progressionSummary.overrideExcluded === 1 ? 'precisa' : 'precisam'} de revisão
                    manual
                  </span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Alunos com laudo/exceção <strong>mantêm sua série atual</strong> e não são
                  promovidos automaticamente para evitar alocação indevida.
                </p>
              </div>
            )}

            <div className="p-4 bg-teal-50/80 rounded-2xl border border-teal-200 space-y-2">
              <span className="font-bold text-teal-950 block text-xs uppercase tracking-wider">
                Resumo da Simulação de Progressão:
              </span>
              <div className="space-y-1.5 text-xs text-teal-900">
                <div className="flex items-center justify-between">
                  <span>• Alunos a serem promovidos para a série seguinte:</span>
                  <span className="font-bold">{progressionSummary.willPromote} alunos</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>• Alunos concluintes (última série da escola):</span>
                  <span className="font-bold">{progressionSummary.graduating} alunos</span>
                </div>
                {progressionSummary.overrideExcluded > 0 && (
                  <div className="flex items-center justify-between text-amber-900 font-bold">
                    <span>• Alunos em exceção mantidos na série atual:</span>
                    <span>{progressionSummary.overrideExcluded} alunos</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span>• Alunos já desistentes/transferidos:</span>
                  <span className="font-bold">{progressionSummary.dropped}</span>
                </div>
                {progressionSummary.fullClasses > 0 && (
                  <div className="flex items-center justify-between text-amber-800 font-bold pt-1 border-t border-teal-200/80">
                    <span>⚠️ Turmas com previsão de ocupação máxima:</span>
                    <span>{progressionSummary.fullClasses} turmas</span>
                  </div>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              * Serão geradas fichas de rematrícula para cada família com retenção de turno e turma
              preferenciais.
            </p>

            <DialogFooter className="pt-2">
              <Button
                variant="outline"
                onClick={() => setProgressionModalOpen(false)}
                className="text-xs h-9"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleExecuteProgression}
                disabled={processingProgression}
                className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-bold"
              >
                {processingProgression ? 'Processando…' : 'Confirmar & Processar Progressão'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Rematricula
