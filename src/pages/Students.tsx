import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import * as XLSX from 'xlsx'
import {
  GraduationCap,
  Search,
  Download,
  Plus,
  Sparkles,
  ExternalLink,
  ChevronRight,
  Sun,
  Moon,
  Clock,
  AlertTriangle,
  FileCheck2,
  Edit2,
  Save,
  FileText,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { studentService, schoolStructureService } from '@/services/crm'
import pb from '@/lib/pocketbase/client'
import { chaveTelefone, ultimos8 } from '@/lib/telefone'
import {
  type Student,
  type SchoolGrade,
  type SchoolClass,
  type StudentStatus,
  type StudentPlan,
  type SchoolShift,
  calculateGradeFromDob,
  validateStudentGradeDob,
} from '@/types/crm'
import { GradePicker } from '@/components/GradePicker'
import { TagsPessoa, carregarTagsDoTime } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { PainelRelacoesAluno } from '@/components/PainelRelacoesAluno'
import { FormDadosAluno } from '@/components/FormDadosAluno'
import { useSearchParams } from 'react-router-dom'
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
  const { team, canEditEnrollments, role } = useAuth()
  const ehAdmin = role === 'admin'
  const { toast } = useToast()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [students, setStudents] = useState<Student[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [classes, setClasses] = useState<SchoolClass[]>([])
  // Fase 3B: base canônica de contatos — nome do responsável vem daqui quando
  // o telefone do aluno casa (chaveTelefone), com fallback aos campos crus.
  const [nomePorChave, setNomePorChave] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  // Tags do time (coleção tags) e override local por aluno (pós-gravação).
  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [tagsOverride, setTagsOverride] = useState<Record<string, string[]>>({})

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [filterGrade, setFilterGrade] = useState<string>('all')
  const [filterShift, setFilterShift] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [filterPlan, setFilterPlan] = useState<string>('all')
  const [filterOverride, setFilterOverride] = useState<string>('all') // 'all' | 'override' | 'standard'

  // Selected student for drawer
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [isEditingDrawer, setIsEditingDrawer] = useState(false)
  const [editGrade, setEditGrade] = useState('')
  const [editClass, setEditClass] = useState('')
  const [editShift, setEditShift] = useState<SchoolShift>('matutino')
  const [editStatus, setEditStatus] = useState<StudentStatus>('ativo')
  const [editOverrideReason, setEditOverrideReason] = useState('')
  const [savingDrawer, setSavingDrawer] = useState(false)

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
  const [newOverrideReason, setNewOverrideReason] = useState('')
  const [newYear, setNewYear] = useState<number>(new Date().getFullYear())
  const [newNotes, setNewNotes] = useState('')
  const [saving, setSaving] = useState(false)

  // DOB vs Grade Cutoff validation for Creation Modal
  const creationValidation = useMemo(() => {
    if (!newDob || !newGrade) return null
    return validateStudentGradeDob(newDob, newGrade, newYear, grades)
  }, [newDob, newGrade, newYear, grades])

  // DOB vs Grade Cutoff validation for Selected Student Edit Drawer
  const editDrawerValidation = useMemo(() => {
    if (!selectedStudent?.date_of_birth || !editGrade) return null
    return validateStudentGradeDob(
      selectedStudent.date_of_birth,
      editGrade,
      selectedStudent.enrollment_year || new Date().getFullYear(),
      grades,
    )
  }, [selectedStudent, editGrade, grades])

  // Deep-link ?foco=<id>: abre a ficha do aluno apontada por outro painel
  // (ex.: link de irmão). Limpa o parâmetro depois de aplicar.
  useEffect(() => {
    const foco = searchParams.get('foco')
    if (!foco) return
    const abrir = (lista: Student[]) => {
      const alvo = lista.find((s) => s.id === foco)
      if (!alvo) return false
      setSelectedStudent(alvo)
      setSearchParams({}, { replace: true })
      return true
    }
    if (students.length > 0 && abrir(students)) return
    if (loading) return
    // Lista já carregada sem o aluno: busca direta na coleção.
    pb.collection('students')
      .getOne<Student>(foco)
      .then((r) => {
        setSelectedStudent(r)
        setSearchParams({}, { replace: true })
      })
      .catch(() => setSearchParams({}, { replace: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, students.length, loading])

  // When selected student changes, populate edit state
  useEffect(() => {
    if (selectedStudent) {
      setEditGrade(selectedStudent.grade || '')
      setEditClass(selectedStudent.class || 'Turma A')
      setEditShift(selectedStudent.shift || 'matutino')
      setEditStatus(selectedStudent.status || 'ativo')
      setEditOverrideReason(selectedStudent.grade_override_reason || '')
      setIsEditingDrawer(false)
    }
  }, [selectedStudent])

  // Auto-suggest grade in creation modal on DOB change
  const handleDobChangeModal = (val: string) => {
    setNewDob(val)
    if (val) {
      const suggested = calculateGradeFromDob(val, newYear, grades)
      if (suggested) {
        setNewGrade(suggested)
      }
    }
  }

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stList, grList, clList, contatos, tags] = await Promise.all([
        studentService.getStudentsByTeam(team.id),
        schoolStructureService.getGradesByTeam(team.id).catch(() => [] as SchoolGrade[]),
        schoolStructureService.getClassesByTeam(team.id).catch(() => [] as SchoolClass[]),
        // Contatos canônicos (nome + telefones) para casar o responsável.
        pb
          .collection('contacts')
          .getFullList<{ id: string; canonical_name?: string; name?: string; phones?: unknown }>({
            fields: 'id,canonical_name,name,phones',
          })
          .catch(() => []),
        // Catálogo de tags do time (coleção tags) — para a ficha do aluno.
        carregarTagsDoTime(team.id).catch(() => [] as TagCatalogo[]),
      ])
      setStudents(stList)
      setGrades(grList)
      setClasses(clList)
      setTagsDoTime(tags)

      const mapa = new Map<string, string>()
      for (const c of contatos) {
        const nome = (c.canonical_name || c.name || '').trim()
        if (!nome) continue
        const phones = Array.isArray(c.phones) ? (c.phones as unknown[]) : []
        for (const tel of phones) {
          const k = chaveTelefone(String(tel))
          if (!k) continue
          if (!mapa.has(k)) mapa.set(k, nome)
          // contatos antigos gravados sem DDD (8 dígitos) casam pelo final
          const k8 = ultimos8(k)
          if (k8 && !mapa.has(k8)) mapa.set(k8, nome)
        }
      }
      setNomePorChave(mapa)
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

  /**
   * Nome do responsável do aluno: quando pai/mãe casa com um contato da base
   * canônica pela chave de telefone, mostra o NOME CANÔNICO (1 registro por
   * pessoa); senão, fallback atual (pai/mãe crus do registro).
   */
  const nomeResponsavel = (s: Student): string | null => {
    const chaves = [chaveTelefone(s.father_phone || ''), chaveTelefone(s.mother_phone || '')]
    for (const k of chaves) {
      if (!k) continue
      const nome = nomePorChave.get(k) || nomePorChave.get(ultimos8(k))
      if (nome) return nome
    }
    return null
  }

  // Filtered List
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      // Search query (student, father, mother)
      const q = searchQuery.toLowerCase().trim()
      if (q) {
        const responsavelCanonic = (nomeResponsavel(s) || '').toLowerCase()
        const matchesName = (s.full_name || '').toLowerCase().includes(q)
        const matchesFather = (s.father_name || '').toLowerCase().includes(q)
        const matchesMother = (s.mother_name || '').toLowerCase().includes(q)
        const matchesEmail = (s.family_email || '').toLowerCase().includes(q)
        const matchesContato = responsavelCanonic.includes(q)
        if (!matchesName && !matchesFather && !matchesMother && !matchesEmail && !matchesContato) {
          return false
        }
      }

      if (filterGrade !== 'all' && s.grade !== filterGrade) return false
      if (filterShift !== 'all' && s.shift !== filterShift) return false
      if (filterStatus !== 'all' && s.status !== filterStatus) return false
      if (filterPlan !== 'all' && s.plan !== filterPlan) return false
      if (filterOverride === 'override' && !s.grade_override) return false
      if (filterOverride === 'standard' && s.grade_override) return false

      return true
    })
  }, [
    students,
    searchQuery,
    filterGrade,
    filterShift,
    filterStatus,
    filterPlan,
    filterOverride,
    nomePorChave,
  ])

  // Export Excel (.xlsx)
  const handleExportExcel = () => {
    if (filteredStudents.length === 0) {
      toast({
        title: 'Nenhum aluno para exportar',
        description: 'Ajuste os filtros para gerar a planilha.',
      })
      return
    }

    const exportRows = filteredStudents.map((s) => ({
      'Nome do Aluno': s.full_name,
      'Data de Nascimento': s.date_of_birth || '',
      Série: s.grade,
      Turma: s.class || 'Turma A',
      Turno: s.shift,
      'Exceção por Laudo': s.grade_override ? 'Sim' : 'Não',
      'Motivo da Exceção': s.grade_override_reason || '',
      Plano: s.plan,
      'Alimentação Adicional': s.additional_meals ? 'Sim' : 'Não',
      'Nome do Pai': s.father_name || '',
      'Nome da Mãe': s.mother_name || '',
      'Telefone Pai': s.father_phone || '',
      'Telefone Mãe': s.mother_phone || '',
      'E-mail Família': s.family_email || '',
      'Ano Letivo': s.enrollment_year,
      Status: s.status,
    }))

    const worksheet = XLSX.utils.json_to_sheet(exportRows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Alunos')

    const cleanTeamName = (team?.name || 'escola').toLowerCase().replace(/[^a-z0-9]/gi, '_')
    const fileName = `alunos_${cleanTeamName}_${new Date().toISOString().split('T')[0]}.xlsx`
    XLSX.writeFile(workbook, fileName)

    toast({
      title: 'Exportação concluída!',
      description: `${filteredStudents.length} alunos exportados para Excel (.xlsx).`,
    })
  }

  // Create Student
  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newFullName.trim()) return

    const hasDivergence = creationValidation && !creationValidation.isValid
    const isOverride = Boolean(hasDivergence || newOverrideReason.trim())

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
        grade_override: isOverride,
        grade_override_reason:
          newOverrideReason.trim() || (isOverride ? 'Exceção por corte etário / laudo' : undefined),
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
      setNewOverrideReason('')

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

  // Update Student from Drawer
  const handleSaveDrawer = async () => {
    if (!selectedStudent) return
    setSavingDrawer(true)
    try {
      const hasDivergence = editDrawerValidation && !editDrawerValidation.isValid
      const isOverride = Boolean(hasDivergence || editOverrideReason.trim())

      const updated = await studentService.updateStudent(selectedStudent.id, {
        grade: editGrade,
        class: editClass,
        shift: editShift,
        status: editStatus,
        grade_override: isOverride,
        grade_override_reason:
          editOverrideReason.trim() ||
          (isOverride ? 'Exceção registrada por laudo / alteração manual' : undefined),
      })

      setSelectedStudent(updated)
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      setIsEditingDrawer(false)

      toast({
        title: 'Ficha do aluno atualizada!',
        description: 'Dados escolares e pedagógicos salvos com sucesso.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar alterações',
        description: err.message || 'Não foi possível atualizar o aluno.',
      })
    } finally {
      setSavingDrawer(false)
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

  // Shift Badge helper with icons
  const getShiftBadge = (shift: SchoolShift) => {
    switch (shift) {
      case 'matutino':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            <Sun className="w-3 h-3 text-amber-600" />
            Matutino
          </span>
        )
      case 'vespertino':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
            <Moon className="w-3 h-3 text-indigo-600" />
            Vespertino
          </span>
        )
      case 'integral':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
            <Clock className="w-3 h-3 text-teal-600" />
            Integral
          </span>
        )
      default:
        return (
          <span className="capitalize text-slate-700 text-xs font-semibold">
            {shift || 'matutino'}
          </span>
        )
    }
  }

  // Summary counts
  const totalStudents = students.length
  const overrideCount = students.filter((s) => s.grade_override).length
  const matutinoCount = students.filter(
    (s) => s.shift === 'matutino' && s.status === 'ativo',
  ).length
  const vespertinoCount = students.filter(
    (s) => s.shift === 'vespertino' && s.status === 'ativo',
  ).length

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
            Ficha escolar 360°, controle de turnos (matutino/vespertino), turmas, exceções por laudo
            e rematrícula
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={handleExportExcel}
            variant="outline"
            className="h-9 text-xs border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Exportar Excel (.xlsx)</span>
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

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="rounded-2xl border-slate-200/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">
                Total de Alunos
              </span>
              <span className="text-xl font-extrabold text-slate-900">{totalStudents}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600">
              <GraduationCap className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">Turno Matutino</span>
              <span className="text-xl font-extrabold text-amber-700">{matutinoCount}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
              <Sun className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-slate-200/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold text-slate-500 block">
                Turno Vespertino
              </span>
              <span className="text-xl font-extrabold text-indigo-700">{vespertinoCount}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <Moon className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={`rounded-2xl border-slate-200/80 shadow-xs ${overrideCount > 0 ? 'bg-amber-50/40 border-amber-200/70' : ''}`}
        >
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold text-slate-600 block">
                Exceções por Laudo
              </span>
              <span className="text-xl font-extrabold text-amber-800">{overrideCount}</span>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
          {/* Search */}
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar aluno, turma, pai, mãe..."
              className="h-9 text-xs pl-9 bg-slate-50 rounded-xl"
            />
          </div>

          {/* Grade filter */}
          <div>
            <GradePicker
              value={filterGrade === 'all' ? '' : filterGrade}
              onChange={(v) => setFilterGrade(v || 'all')}
              grades={grades}
              permitirVazio
              placeholder="Série / Ano"
              triggerClassName="h-9 bg-slate-50"
            />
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

          {/* Override filter */}
          <div>
            <Select value={filterOverride} onValueChange={setFilterOverride}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Exceções" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Fichas</SelectItem>
                <SelectItem value="override">Com Exceção de Série</SelectItem>
                <SelectItem value="standard">Padrão por Idade</SelectItem>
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
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-800">{student.grade}</span>
                      {student.grade_override && (
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-0.5"
                          title={student.grade_override_reason || 'Exceção por laudo pedagógico'}
                        >
                          <AlertTriangle className="w-2.5 h-2.5 text-amber-700" />
                          Exceção
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded mt-0.5 inline-block">
                      {student.class || 'Turma A'}
                    </span>
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    <div className="space-y-1">
                      {getShiftBadge(student.shift)}
                      <span className="text-[10px] text-slate-500 block uppercase tracking-wider font-medium">
                        {student.plan}
                      </span>
                    </div>
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    <span className="text-slate-800 block truncate">
                      {nomeResponsavel(student) ||
                        student.father_name ||
                        student.mother_name ||
                        'Responsável cadastrado'}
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

              {/* Dados gerais do aluno — TODOS os usuários editam (nome,
                  nascimento, observações). Série/turno/plano são espelho do
                  enrollment do ano corrente e ficam na seção pedagógica. */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
                <FormDadosAluno
                  aluno={selectedStudent}
                  onSalvo={(atualizado) => {
                    setSelectedStudent((prev) =>
                      prev && prev.id === atualizado.id
                        ? ({ ...prev, ...atualizado } as Student)
                        : prev,
                    )
                    void loadData()
                  }}
                />
              </div>

              {/* Tags do time (coleção tags) — aplicar/remover é admin-only */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Tags do time
                </span>
                <TagsPessoa
                  escopo="student"
                  colecao="students"
                  registroId={selectedStudent.id}
                  idsAtuais={tagsOverride[selectedStudent.id] ?? selectedStudent.tags ?? []}
                  tagsDoTime={tagsDoTime}
                  podeEditar={ehAdmin}
                  onAlterado={(novosIds) =>
                    setTagsOverride((prev) => ({ ...prev, [selectedStudent.id]: novosIds }))
                  }
                />
              </div>

              {/* Pais & Irmãos — TODOS os usuários editam (Run A); irmãos derivam dos pais comuns. */}
              {team && <PainelRelacoesAluno alunoId={selectedStudent.id} teamId={team.id} />}

              {/* Pedagógico & Turma (Visão ou Edição) */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                    Informações Pedagógicas & Turma
                  </span>
                  {canEditEnrollments && !isEditingDrawer && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsEditingDrawer(true)}
                      className="h-6 text-[11px] text-teal-600 font-bold px-2 hover:bg-teal-50"
                    >
                      <Edit2 className="w-3 h-3 mr-1" />
                      Editar Série / Turno
                    </Button>
                  )}
                </div>

                {!isEditingDrawer ? (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-slate-500 block text-[11px]">Série Atual:</span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-bold text-slate-900">{selectedStudent.grade}</span>
                          {selectedStudent.grade_override && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-0.5">
                              <AlertTriangle className="w-2.5 h-2.5 text-amber-700" />
                              Exceção
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">Turma:</span>
                        <span className="font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200 inline-block mt-0.5">
                          {selectedStudent.class || 'Turma A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">Turno Escolar:</span>
                        <div className="mt-0.5">{getShiftBadge(selectedStudent.shift)}</div>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">Plano Contratado:</span>
                        <span className="font-bold text-slate-800 uppercase tracking-wider mt-0.5 block">
                          {selectedStudent.plan}
                        </span>
                      </div>
                    </div>

                    {/* Exceção por laudo banner na ficha */}
                    {selectedStudent.grade_override && (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-1">
                        <div className="flex items-center gap-1.5 text-amber-900 font-bold text-xs">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          <span>Exceção por Laudo / Alocação Manual</span>
                        </div>
                        <p className="text-[11px] text-amber-800 leading-relaxed">
                          {selectedStudent.grade_override_reason ||
                            'Aluno alocado em série diferente da data de corte por determinação pedagógica.'}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Form de edição no Drawer */
                  <div className="space-y-3 pt-1">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Série</Label>
                      <GradePicker
                        value={editGrade}
                        onChange={setEditGrade}
                        grades={grades}
                        triggerClassName="h-8 bg-white"
                      />
                    </div>

                    {/* Alerta de divergência de série na edição */}
                    {editDrawerValidation && !editDrawerValidation.isValid && (
                      <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 space-y-1">
                        <div className="flex items-center gap-1.5 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>⚠️ Série diferente da recomendada pela idade.</span>
                        </div>
                        <p className="text-[11px] text-amber-800">
                          {editDrawerValidation.message} Isso será registrado como exceção.
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">Turma</Label>
                        <Input
                          value={editClass}
                          onChange={(e) => setEditClass(e.target.value)}
                          placeholder="Ex: Turma A"
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                        <Select
                          value={editShift}
                          onValueChange={(v: SchoolShift) => setEditShift(v)}
                        >
                          <SelectTrigger className="h-8 text-xs bg-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="matutino">Matutino</SelectItem>
                            <SelectItem value="vespertino">Vespertino</SelectItem>
                            <SelectItem value="integral">Integral</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Status</Label>
                      <Select
                        value={editStatus}
                        onValueChange={(v: StudentStatus) => setEditStatus(v)}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ativo">Ativo</SelectItem>
                          <SelectItem value="concluiu">Concluiu</SelectItem>
                          <SelectItem value="transferido">Transferido</SelectItem>
                          <SelectItem value="desistente">Desistente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Motivo da Exceção / Laudo (opcional)
                      </Label>
                      <Input
                        value={editOverrideReason}
                        onChange={(e) => setEditOverrideReason(e.target.value)}
                        placeholder="Ex: Laudo pedagógico — avanço autorizado pela coordenação"
                        className="h-8 text-xs bg-white"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setIsEditingDrawer(false)}
                        className="h-8 text-xs"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSaveDrawer}
                        disabled={savingDrawer}
                        className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingDrawer ? 'Salvando…' : 'Salvar Ficha'}</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Responsáveis */}
              <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-3 text-xs">
                <span className="font-bold text-slate-800 uppercase tracking-wider block">
                  Família & Responsáveis
                </span>
                <div className="space-y-2">
                  {nomeResponsavel(selectedStudent) && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Responsável (base de contatos):</span>
                      <span className="font-bold text-teal-700">
                        {nomeResponsavel(selectedStudent)}
                      </span>
                    </div>
                  )}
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
                  onChange={(e) => handleDobChangeModal(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Série</Label>
                <GradePicker
                  value={newGrade}
                  onChange={setNewGrade}
                  grades={grades}
                  sugerida={calculateGradeFromDob(newDob, newYear, grades) || undefined}
                  triggerClassName="h-9"
                />
              </div>
            </div>

            {/* Alerta sutil quando a série for divergente da recomendada pela data de corte */}
            {creationValidation && !creationValidation.isValid && (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>⚠️ Série diferente da recomendada pela idade.</span>
                </div>
                <p className="text-[11px] text-amber-800">
                  {creationValidation.message} Isso será registrado como exceção.
                </p>
                <div className="space-y-1 pt-1">
                  <Label className="text-[11px] font-semibold text-amber-900">
                    Motivo da Exceção / Laudo Pedagógico (opcional):
                  </Label>
                  <Input
                    value={newOverrideReason}
                    onChange={(e) => setNewOverrideReason(e.target.value)}
                    placeholder="Ex: Laudo pedagógico — avanço autorizado pela coordenação"
                    className="h-8 text-xs bg-white border-amber-200"
                  />
                </div>
              </div>
            )}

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
