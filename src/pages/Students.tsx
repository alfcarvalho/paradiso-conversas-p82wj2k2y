import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  GraduationCap,
  Search,
  Filter,
  Download,
  Plus,
  ArrowRight,
  Sparkles,
  User,
  Phone,
  Mail,
  Calendar,
  Layers,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  Building2,
  HeartHandshake,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { studentService, schoolStructureService, dealService } from '@/services/crm'
import {
  SCHOOL_GRADES,
  type Student,
  type SchoolGrade,
  type SchoolClass,
  type StudentStatus,
  type StudentPlan,
  type SchoolShift,
} from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const Students: React.FC = () => {
  const { team, canEditEnrollments, canEditPipeline } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [students, setStudents] = useState<Student[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [loading, setLoading] = useState(true)

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [filterGrade, setFilterGrade] = useState<string>('all')
  const [filterShift, setFilterShift] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [filterPlan, setFilterPlan] = useState<string>('all')

  // Selected student for drawer
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)

  // New student modal
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [newFullName, setNewFullName] = useState('')
  const [newDob, setNewDob] = useState('')
  const [newGrade, setNewGrade] = useState('1º Ano')
  const [newClass, setNewClass] = useState('Turma A')
  const [newShift, setNewShift] = useState<SchoolShift>('matutino')
  const [newPlan, setNewPlan] = useState<StudentPlan>('fundamental_1')
  const [newMeals, setNewMeals] = useState(false)
  const [newFatherName, setNewFatherName] = useState('')
  const [newMotherName, setNewMotherName] = useState('')
  const [newFatherPhone, setNewFatherPhone] = useState('')
  const [newMotherPhone, setNewMotherPhone] = useState('')
  const [newFamilyEmail, setNewFamilyEmail] = useState('')
  const [newYear, setNewYear] = useState<number>(new Date().getFullYear())
  const [newNotes, setNewNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stList, grList, clList] = await Promise.all([
        studentService.getStudentsByTeam(team.id),
        schoolStructureService.getGradesByTeam(team.id).catch(() => [] as SchoolGrade[]),
        schoolStructureService.getClassesByTeam(team.id).catch(() => [] as SchoolClass[]),
      ])
      setStudents(stList)
      setGrades(grList)
      setClasses(clList)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar alunos',
        description: 'Não foi possível carregar a lista de alunos.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  // Filtered List
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      // Search query (student, father, mother)
      const q = searchQuery.toLowerCase().trim()
      if (q) {
        const matchesName = (s.full_name || '').toLowerCase().includes(q)
        const matchesFather = (s.father_name || '').toLowerCase().includes(q)
        const matchesMother = (s.mother_name || '').toLowerCase().includes(q)
        const matchesEmail = (s.family_email || '').toLowerCase().includes(q)
        if (!matchesName && !matchesFather && !matchesMother && !matchesEmail) {
          return false
        }
      }

      if (filterGrade !== 'all' && s.grade !== filterGrade) return false
      if (filterShift !== 'all' && s.shift !== filterShift) return false
      if (filterStatus !== 'all' && s.status !== filterStatus) return false
      if (filterPlan !== 'all' && s.plan !== filterPlan) return false

      return true
    })
  }, [students, searchQuery, filterGrade, filterShift, filterStatus, filterPlan])

  // Export CSV
  const handleExportCSV = () => {
    if (filteredStudents.length === 0) {
      toast({
        title: 'Nenhum aluno para exportar',
        description: 'Ajuste os filtros para gerar a planilha.',
      })
      return
    }

    const headers = [
      'Nome do Aluno',
      'Data de Nascimento',
      'Série',
      'Turma',
      'Turno',
      'Plano',
      'Alimentação Adicional',
      'Nome do Pai',
      'Nome da Mãe',
      'Telefone Pai',
      'Telefone Mãe',
      'E-mail Família',
      'Ano Letivo',
      'Status',
    ]

    const rows = filteredStudents.map((s) => [
      `"${s.full_name}"`,
      s.date_of_birth || '',
      `"${s.grade}"`,
      `"${s.class || 'Turma A'}"`,
      s.shift,
      s.plan,
      s.additional_meals ? 'Sim' : 'Não',
      `"${s.father_name || ''}"`,
      `"${s.mother_name || ''}"`,
      `"${s.father_phone || ''}"`,
      `"${s.mother_phone || ''}"`,
      `"${s.family_email || ''}"`,
      s.enrollment_year,
      s.status,
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute(
      'download',
      `alunos_${team?.name || 'escola'}_${new Date().toISOString().split('T')[0]}.csv`,
    )
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast({
      title: 'Exportação concluída!',
      description: `${filteredStudents.length} alunos exportados para CSV.`,
    })
  }

  // Create Student
  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newFullName.trim()) return

    setSaving(true)
    try {
      const created = await studentService.createStudent({
        team: team.id,
        full_name: newFullName.trim(),
        date_of_birth: newDob || undefined,
        grade: newGrade,
        class: newClass,
        shift: newShift,
        plan: newPlan,
        additional_meals: newMeals,
        father_name: newFatherName.trim(),
        mother_name: newMotherName.trim(),
        father_phone: newFatherPhone.trim(),
        mother_phone: newMotherPhone.trim(),
        family_email: newFamilyEmail.trim(),
        enrollment_year: newYear,
        status: 'ativo',
        notes: newNotes.trim(),
      })

      setStudents((prev) => [created, ...prev])
      setCreateModalOpen(false)
      // reset
      setNewFullName('')
      setNewDob('')
      setNewFatherName('')
      setNewMotherName('')
      setNewFatherPhone('')
      setNewMotherPhone('')
      setNewFamilyEmail('')
      setNewNotes('')

      toast({
        title: 'Aluno matriculado com sucesso!',
        description: `${created.full_name} inserido no banco de alunos.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao cadastrar aluno',
        description: err.message || 'Não foi possível salvar.',
      })
    } finally {
      setSaving(false)
    }
  }

  // Status Badge Colors
  const getStatusBadge = (status: StudentStatus) => {
    switch (status) {
      case 'ativo':
        return (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
            Ativo
          </span>
        )
      case 'concluiu':
        return (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
            Concluiu
          </span>
        )
      case 'transferido':
        return (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
            Transferido
          </span>
        )
      case 'desistente':
        return (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
            Desistente
          </span>
        )
      default:
        return (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-800">
            Ativo
          </span>
        )
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-teal-600" />
            <span>Módulo 9 — Gestão de Alunos Matriculados</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
              {students.length} alunos
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Ficha escolar 360°, controle de turmas, turnos, histórico de matrícula e rematrícula
            automática
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={handleExportCSV}
            variant="outline"
            className="h-9 text-xs border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Exportar CSV</span>
          </Button>

          {canEditEnrollments && (
            <Button
              onClick={() => setCreateModalOpen(true)}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Aluno</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
          {/* Search */}
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por aluno, pai, mãe ou e-mail..."
              className="h-9 text-xs pl-9 bg-slate-50 rounded-xl"
            />
          </div>

          {/* Grade filter */}
          <div>
            <Select value={filterGrade} onValueChange={setFilterGrade}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Série / Ano" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Séries</SelectItem>
                {(grades.length > 0 ? grades.map((g) => g.name) : SCHOOL_GRADES).map((gr) => (
                  <SelectItem key={gr} value={gr}>
                    {gr}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Shift filter */}
          <div>
            <Select value={filterShift} onValueChange={setFilterShift}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Turno" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os Turnos</SelectItem>
                <SelectItem value="matutino">Matutino</SelectItem>
                <SelectItem value="vespertino">Vespertino</SelectItem>
                <SelectItem value="integral">Integral</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Status filter */}
          <div>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os Status</SelectItem>
                <SelectItem value="ativo">Ativo</SelectItem>
                <SelectItem value="concluiu">Concluiu</SelectItem>
                <SelectItem value="transferido">Transferido</SelectItem>
                <SelectItem value="desistente">Desistente</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Aluno</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Série & Turma
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Turno & Plano
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Responsáveis / Contato
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Ano Letivo</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Status</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                Ações
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                  Carregando lista de alunos…
                </TableCell>
              </TableRow>
            ) : filteredStudents.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                  Nenhum aluno encontrado com os filtros selecionados.
                </TableCell>
              </TableRow>
            ) : (
              filteredStudents.map((student) => (
                <TableRow
                  key={student.id}
                  onClick={() => setSelectedStudent(student)}
                  className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <TableCell className="py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs font-bold flex items-center justify-center shrink-0">
                        {student.full_name ? student.full_name.charAt(0).toUpperCase() : 'A'}
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-900 block truncate">
                          {student.full_name}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {student.date_of_birth
                            ? `Nasc: ${student.date_of_birth}`
                            : 'Data nasc. não inf.'}
                        </span>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    <span className="font-bold text-slate-800 block">{student.grade}</span>
                    <span className="text-[10px] text-slate-500">{student.class || 'Turma A'}</span>
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    <span className="capitalize text-slate-800 font-semibold block">
                      {student.shift}
                    </span>
                    <span className="text-[10px] text-slate-500">{student.plan}</span>
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    <span className="text-slate-800 block truncate">
                      {student.father_name || student.mother_name || 'Responsável cadastrado'}
                    </span>
                    <span className="text-[10px] text-slate-500 block truncate">
                      {student.family_email || student.father_phone || student.mother_phone || '-'}
                    </span>
                  </TableCell>

                  <TableCell className="py-3 text-xs font-bold text-slate-700">
                    {student.enrollment_year}
                  </TableCell>

                  <TableCell className="py-3">{getStatusBadge(student.status)}</TableCell>

                  <TableCell className="py-3 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-teal-600 hover:text-teal-700 hover:bg-teal-50 px-2"
                    >
                      <span>Ver Ficha</span>
                      <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* STUDENT DETAIL DRAWER (Ficha Completa 360°) */}
      <Sheet
        open={Boolean(selectedStudent)}
        onOpenChange={(open) => !open && setSelectedStudent(null)}
      >
        <SheetContent className="w-full sm:max-w-md p-6 overflow-y-auto space-y-6">
          {selectedStudent && (
            <>
              <SheetHeader className="space-y-1 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-teal-600 uppercase tracking-wider">
                    Ficha Escolar 360°
                  </span>
                  {getStatusBadge(selectedStudent.status)}
                </div>
                <SheetTitle className="text-lg font-bold text-slate-900">
                  {selectedStudent.full_name}
                </SheetTitle>
                <SheetDescription className="text-xs text-slate-500">
                  Ano Letivo: {selectedStudent.enrollment_year} • Cadastrado em{' '}
                  {new Date(selectedStudent.created).toLocaleDateString('pt-BR')}
                </SheetDescription>
              </SheetHeader>

              {/* Pedagógico & Turma */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Informações de Matrícula
                </span>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Série Atual:</span>
                    <span className="font-bold text-slate-800">{selectedStudent.grade}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Turma:</span>
                    <span className="font-bold text-slate-800">
                      {selectedStudent.class || 'Turma A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Turno:</span>
                    <span className="font-bold text-slate-800 capitalize">
                      {selectedStudent.shift}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Plano Contratado:</span>
                    <span className="font-bold text-slate-800">{selectedStudent.plan}</span>
                  </div>
                </div>
              </div>

              {/* Responsáveis */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-3 text-xs">
                <span className="font-bold text-slate-800 uppercase tracking-wider block">
                  Família & Responsáveis
                </span>
                <div className="space-y-2">
                  {selectedStudent.father_name && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Pai:</span>
                      <span className="font-bold text-slate-800">
                        {selectedStudent.father_name}
                      </span>
                    </div>
                  )}
                  {selectedStudent.father_phone && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Tel. Pai:</span>
                      <span className="text-slate-800 font-mono">
                        {selectedStudent.father_phone}
                      </span>
                    </div>
                  )}
                  {selectedStudent.mother_name && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Mãe:</span>
                      <span className="font-bold text-slate-800">
                        {selectedStudent.mother_name}
                      </span>
                    </div>
                  )}
                  {selectedStudent.mother_phone && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Tel. Mãe:</span>
                      <span className="text-slate-800 font-mono">
                        {selectedStudent.mother_phone}
                      </span>
                    </div>
                  )}
                  {selectedStudent.family_email && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">E-mail:</span>
                      <span className="text-slate-800 font-medium">
                        {selectedStudent.family_email}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Notes */}
              {selectedStudent.notes && (
                <div className="p-4 bg-teal-50/50 rounded-2xl border border-teal-200/80 text-xs space-y-1">
                  <span className="font-bold text-teal-950 block">Observações Pedagógicas:</span>
                  <p className="text-teal-900 leading-relaxed">{selectedStudent.notes}</p>
                </div>
              )}

              {/* Link to Deal Pipeline if exists */}
              {selectedStudent.deal && (
                <div className="p-3 bg-slate-100 rounded-xl flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Família no Funil Comercial:</span>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => navigate(`/pipeline`)}
                    className="text-xs text-teal-600 font-bold p-0 h-auto flex items-center gap-1"
                  >
                    <span>Ver no Pipeline</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}

              <SheetFooter className="pt-4 border-t border-slate-100">
                <Button
                  variant="outline"
                  onClick={() => setSelectedStudent(null)}
                  className="w-full text-xs h-9"
                >
                  Fechar Ficha
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* CREATE STUDENT MODAL */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-teal-600" />
              Cadastrar Novo Aluno
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateStudent} className="space-y-4 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome Completo do Aluno</Label>
              <Input
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="Ex: Pedro Henrique Silva"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Nascimento</Label>
                <Input
                  type="date"
                  value={newDob}
                  onChange={(e) => setNewDob(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Série</Label>
                <Select value={newGrade} onValueChange={setNewGrade}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(grades.length > 0 ? grades.map((g) => g.name) : SCHOOL_GRADES).map((gr) => (
                      <SelectItem key={gr} value={gr}>
                        {gr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turma</Label>
                <Input
                  value={newClass}
                  onChange={(e) => setNewClass(e.target.value)}
                  placeholder="Ex: Turma A"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                <Select value={newShift} onValueChange={(v: SchoolShift) => setNewShift(v)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino</SelectItem>
                    <SelectItem value="vespertino">Vespertino</SelectItem>
                    <SelectItem value="integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Plano</Label>
                <Select value={newPlan} onValueChange={(v: StudentPlan) => setNewPlan(v)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="infantil">Infantil</SelectItem>
                    <SelectItem value="fundamental_1">Fundamental 1</SelectItem>
                    <SelectItem value="fundamental_2">Fundamental 2</SelectItem>
                    <SelectItem value="medio">Médio</SelectItem>
                    <SelectItem value="semi_integral">Semi-Integral</SelectItem>
                    <SelectItem value="integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome do Pai</Label>
                <Input
                  value={newFatherName}
                  onChange={(e) => setNewFatherName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone Pai</Label>
                <Input
                  value={newFatherPhone}
                  onChange={(e) => setNewFatherPhone(e.target.value)}
                  placeholder="(11) 9..."
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome da Mãe</Label>
                <Input
                  value={newMotherName}
                  onChange={(e) => setNewMotherName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone Mãe</Label>
                <Input
                  value={newMotherPhone}
                  onChange={(e) => setNewMotherPhone(e.target.value)}
                  placeholder="(11) 9..."
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">E-mail da Família</Label>
              <Input
                type="email"
                value={newFamilyEmail}
                onChange={(e) => setNewFamilyEmail(e.target.value)}
                placeholder="familia@email.com"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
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
                disabled={saving}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold"
              >
                {saving ? 'Cadastrando…' : 'Cadastrar Aluno'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Students
