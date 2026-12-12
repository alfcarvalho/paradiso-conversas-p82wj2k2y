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
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertTriangle,
  FileCheck2,
  Edit2,
  Save,
  FileText,
  ChevronDown,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { studentService, schoolStructureService } from '@/services/crm'
import pb from '@/lib/pocketbase/client'
import { chaveTelefone, ultimos8 } from '@/lib/telefone'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
import { normalizarTexto, compararNome } from '@/lib/texto'
import {
  type Student,
  type SchoolGrade,
  type SchoolClass,
  type StudentStatus,
  type StudentPlan,
  type SchoolShift,
  validateStudentGradeDob,
} from '@/types/crm'
import { GradePicker } from '@/components/GradePicker'
import { TagsPessoa, carregarTagsDoTime, escopoAplica } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { idsPorEscopo } from '@/components/tagsEscopo'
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
  // Filtro por tag (padrão /contatos): guarda o ID da tag do catálogo.
  const [filterTag, setFilterTag] = useState<string>('all')
  // Run 7 — filtro pronto de matrícula 2027: 'all' | 'sem2027' |
  // 'rematriculado2027' | 'novo2027'.
  const [filterSituacao, setFilterSituacao] = useState<string>('all')

  // Popover de tags (padrão /conversas): busca + contagem por tag.
  const [popoverTagsAberto, setPopoverTagsAberto] = useState(false)
  const [buscaTag, setBuscaTag] = useState('')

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
  const [newGrade, setNewGrade] = useState('1º Ano')
  const [newClass, setNewClass] = useState('Turma A')
  const [newShift, setNewShift] = useState<SchoolShift>('matutino')
  const [newPlan, setNewPlan] = useState<StudentPlan>('fundamental_1')
  const [newMeals, setNewMeals] = useState(false)
  const [newFatherName, setNewFatherName] = useState('')
  const [newMotherName, setNewMotherName] = useState('')
  const [newFatherPhone, setNewFatherPhone] = useState('')
  const [newMotherPhone, setNewMotherPhone] = useState('')
  const [newOverrideReason, setNewOverrideReason] = useState('')
  const [newYear, setNewYear] = useState<number>(new Date().getFullYear())
  const [newNotes, setNewNotes] = useState('')
  const [saving, setSaving] = useState(false)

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

  // Filtro de tags (padrão /contatos e /conversas): Select alimentado pelo
  // catálogo local do time, sem acento na comparação, SEM query nova —
  // opera sobre students já carregados (carregamento progressivo da tela).
  const tagsFiltro = useMemo<TagCatalogo[]>(() => {
    return [...tagsDoTime]
      .filter((t) => escopoAplica(t.scope, 'student'))
      .sort((a, b) => compararNome(a.name, b.name))
  }, [tagsDoTime])

  // Filtered List
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      // Search query (student, father, mother)
      // SEM ACENTO (regra geral): nome comparado ignorando acentos/caixa
      // (normalizarTexto, src/lib/texto.ts).
      const q = normalizarTexto(searchQuery)
      if (q) {
        const responsavelCanonic = normalizarTexto(nomeResponsavel(s) || '')
        const matchesName = normalizarTexto(s.full_name || '').includes(q)
        const matchesFather = normalizarTexto(s.father_name || '').includes(q)
        const matchesMother = normalizarTexto(s.mother_name || '').includes(q)
        const matchesContato = responsavelCanonic.includes(q)
        if (!matchesName && !matchesFather && !matchesMother && !matchesContato) {
          return false
        }
      }

      // Filtro de tags (id): aluno entra quando tem a tag selecionada no
      // campo tags do registro (tagsOverride reflete edição feita na ficha).
      if (filterTag !== 'all') {
        const idsAtuais = tagsOverride[s.id] ?? (Array.isArray(s.tags) ? s.tags : [])
        if (!idsAtuais.includes(filterTag)) return false
      }

      if (filterGrade !== 'all' && s.grade !== filterGrade) return false
      if (filterShift !== 'all' && s.shift !== filterShift) return false
      if (filterStatus !== 'all' && s.status !== filterStatus) return false
      if (filterPlan !== 'all' && s.plan !== filterPlan) return false
      if (filterOverride === 'override' && !s.grade_override) return false
      if (filterOverride === 'standard' && s.grade_override) return false
      // Run 7 — filtro pronto: "Sem matrícula 2027" = matriculas só 2026.
      if (filterSituacao === 'sem2027') {
        const anos = Array.isArray(s.matriculas) ? s.matriculas : []
        if (!(anos.includes('2026') && !anos.includes('2027'))) return false
      }
      if (filterSituacao === 'rematriculado2027') {
        const anos = Array.isArray(s.matriculas) ? s.matriculas : []
        if (!(anos.includes('2026') && anos.includes('2027'))) return false
      }
      if (filterSituacao === 'novo2027') {
        const anos = Array.isArray(s.matriculas) ? s.matriculas : []
        if (!(!anos.includes('2026') && anos.includes('2027'))) return false
      }

      return true
    })
  }, [
    students,
    searchQuery,
    filterTag,
    tagsOverride,
    filterGrade,
    filterShift,
    filterStatus,
    filterPlan,
    filterOverride,
    filterSituacao,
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
      Série: s.grade,
      Turma: s.class || 'Turma A',
      Turno: s.shift,
      'Exceção por Laudo': s.grade_override ? 'Sim' : 'Não',
      'Motivo da Exceção': s.grade_override_reason || '',
      Plano: s.plan,
      'Alimentação Adicional': s.additional_meals ? 'Sim' : 'Não',
      'Nome do Pai': s.father_name || '',
      'Nome da Mãe': s.mother_name || '',
      'Telefone Pai': formatarTelefoneExibicao(s.father_phone) || '',
      'Telefone Mãe': formatarTelefoneExibicao(s.mother_phone) || '',
      'Ano Letivo': s.enrollment_year || '',
      Status: s.status,
      'Situação 2027': situacaoMatricula(s)?.rotulo || '',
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

    const isOverride = Boolean(newOverrideReason.trim())

    setSaving(true)
    try {
      const created = await studentService.createStudent({
        team: team.id,
        full_name: newFullName.trim(),
        grade: newGrade,
        class: newClass,
        shift: newShift,
        plan: newPlan,
        additional_meals: newMeals,
        father_name: newFatherName.trim(),
        mother_name: newMotherName.trim(),
        father_phone: newFatherPhone.trim(),
        mother_phone: newMotherPhone.trim(),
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
      setNewFatherName('')
      setNewMotherName('')
      setNewFatherPhone('')
      setNewMotherPhone('')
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
          <span className="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            Matutino
          </span>
        )
      case 'vespertino':
        return (
          <span className="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200">
            Vespertino
          </span>
        )
      case 'integral':
        return (
          <span className="inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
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

  // Run 7 — chip de situação de matrícula 2027, derivado de s.matriculas
  // (ex.: ["2026","2027"]) + enrollment_year (identidade do aluno).
  const situacaoMatricula = (s: Student): { rotulo: string; classe: string } | null => {
    const anos = Array.isArray(s.matriculas) ? s.matriculas : []
    const tem2027 = anos.includes('2027')
    const tem2026 = anos.includes('2026')
    if (tem2027 && tem2026)
      return {
        rotulo: 'Rematrículado 2027',
        classe: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      }
    if (tem2027)
      return {
        rotulo: 'Novo 2027',
        classe: 'bg-blue-100 text-blue-800 border border-blue-200',
      }
    if (tem2026)
      return {
        rotulo: 'Sem matrícula 2027',
        classe: 'bg-amber-100 text-amber-800 border border-amber-200',
      }
    if (s.enrollment_year)
      return {
        rotulo: 'Sem matrícula',
        classe: 'bg-slate-100 text-slate-700 border border-slate-200',
      }
    return null
  }

  // Contadores por tag (escopo aluno), recalculados sobre os alunos já
  // filtrados (em memória). Clicar aplica o filtro de tag.
  const contadoresTag = useMemo(() => {
    return tagsFiltro.map((t) => {
      const n = filteredStudents.reduce((acc, s) => {
        const ids = tagsOverride[s.id] ?? (Array.isArray(s.tags) ? s.tags : [])
        return ids.includes(t.id) ? acc + 1 : acc
      }, 0)
      return { id: t.id, nome: t.name, n }
    })
  }, [tagsFiltro, filteredStudents, tagsOverride])

  const tagsFiltradasBusca = useMemo(() => {
    const q = normalizarTexto(buscaTag)
    if (!q) return contadoresTag
    return contadoresTag.filter((c) => normalizarTexto(c.nome).includes(q))
  }, [contadoresTag, buscaTag])

  // Anos letivos do aluno a partir de s.matriculas (ex.: ["2026","2027"]).
  const anosLetivos = (s: Student): string[] => {
    const anos = Array.isArray(s.matriculas) ? s.matriculas.filter(Boolean) : []
    if (anos.length > 0) return anos
    return s.enrollment_year ? [String(s.enrollment_year)] : []
  }

  // Paginação em memória: 20 alunos por página sobre o conjunto já carregado.
  const TAMANHO_PAGINA = 20
  const [pagina, setPagina] = useState(1)
  const totalPaginas = Math.max(1, Math.ceil(filteredStudents.length / TAMANHO_PAGINA))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const alunosPagina = useMemo(
    () => filteredStudents.slice((paginaAtual - 1) * TAMANHO_PAGINA, paginaAtual * TAMANHO_PAGINA),
    [filteredStudents, paginaAtual],
  )
  useEffect(() => {
    setPagina(1)
  }, [searchQuery, filterTag, filterGrade, filterShift, filterStatus, filterPlan, filterSituacao])

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Alunos</h1>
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

      {/* Filters Bar */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-8 gap-3">
          {/* Search */}
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              type="search"
              name="busca-alunos"
              autoComplete="off"
              inputMode="search"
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

          {/* Run 7 — filtro pronto de matrícula 2027 */}
          <div>
            <Select value={filterSituacao} onValueChange={setFilterSituacao}>
              <SelectTrigger className="h-9 text-xs bg-slate-50">
                <SelectValue placeholder="Matrícula 2027" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as Matrículas</SelectItem>
                <SelectItem value="sem2027">Sem matrícula 2027</SelectItem>
                <SelectItem value="rematriculado2027">Rematrículados 2027</SelectItem>
                <SelectItem value="novo2027">Novos 2027</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Filtro de tags — popover com busca + contagem (padrão /conversas) */}
          <div>
            <Popover open={popoverTagsAberto} onOpenChange={setPopoverTagsAberto}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  aria-label="Filtrar por tag"
                  className="w-full h-9 justify-between text-xs font-normal bg-slate-50 border-slate-200 rounded-xl"
                >
                  <span className="truncate">
                    {filterTag === 'all'
                      ? 'Tags'
                      : (tagsFiltro.find((t) => t.id === filterTag)?.name ?? 'Tags')}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-0">
                <div className="relative border-b border-slate-100">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={buscaTag}
                    onChange={(e) => setBuscaTag(e.target.value)}
                    placeholder="Buscar tag..."
                    className="h-9 text-xs pl-8 border-0 rounded-b-none focus-visible:ring-0"
                    aria-label="Buscar tag"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterTag('all')
                      setPopoverTagsAberto(false)
                    }}
                    className={`w-full text-left text-xs font-semibold px-2.5 py-2 rounded-md flex items-center justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                      filterTag === 'all'
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>Todas as tags</span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {filteredStudents.length}
                    </span>
                  </button>
                  {tagsFiltradasBusca.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setFilterTag(filterTag === c.id ? 'all' : c.id)
                        setPopoverTagsAberto(false)
                      }}
                      className={`w-full text-left text-xs font-semibold px-2.5 py-2 rounded-md flex items-center justify-between focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                        filterTag === c.id
                          ? 'bg-teal-50 text-teal-800'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">{c.nome}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">{c.n}</span>
                    </button>
                  ))}
                  {tagsFiltradasBusca.length === 0 && (
                    <p className="text-xs text-slate-400 px-2.5 py-3">
                      Nenhuma tag encontrada para “{buscaTag}”.
                    </p>
                  )}
                </div>
              </PopoverContent>
            </Popover>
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
                <span className="sr-only">Ficha do contato</span>
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-xs text-slate-400">
                  Carregando lista de alunos…
                </TableCell>
              </TableRow>
            ) : filteredStudents.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-xs text-slate-400">
                  Nenhum aluno encontrado com os filtros selecionados.
                </TableCell>
              </TableRow>
            ) : (
              alunosPagina.map((student) => (
                <TableRow
                  key={student.id}
                  onClick={() => setSelectedStudent(student)}
                  className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <TableCell className="py-3">
                    <span className="text-xs font-bold text-slate-900 block truncate">
                      {student.full_name}
                    </span>
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-800">{student.grade}</span>
                      <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                        {student.class
                          ? `Turma ${String(student.class)
                              .replace(/^Turma\s+/i, '')
                              .trim()}`
                          : 'Turma A'}
                      </span>
                    </div>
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
                    <div className="space-y-1.5">
                      {[
                        { nome: student.father_name, tel: student.father_phone, rotulo: 'Pai' },
                        { nome: student.mother_name, tel: student.mother_phone, rotulo: 'Mãe' },
                      ]
                        .filter((r) => r.nome || r.tel)
                        .map((r) => (
                          <div key={r.rotulo} className="min-w-0">
                            <span className="text-xs text-slate-800 block truncate">
                              {r.nome || r.rotulo}
                            </span>
                            <span className="text-[11px] text-slate-500 block truncate">
                              {formatarTelefoneExibicao(r.tel) || '-'}
                            </span>
                          </div>
                        ))}
                      {!student.father_name &&
                        !student.mother_name &&
                        !student.father_phone &&
                        !student.mother_phone && (
                          <span className="text-xs text-slate-500">Responsável cadastrado</span>
                        )}
                    </div>
                  </TableCell>

                  <TableCell className="py-3 text-xs font-bold text-slate-700">
                    {(() => {
                      const anos = anosLetivos(student)
                      if (anos.length === 0) return '—'
                      return (
                        <div className="flex flex-col items-start gap-0.5">
                          {anos.map((a) => (
                            <span key={a}>{a}</span>
                          ))}
                        </div>
                      )
                    })()}
                  </TableCell>

                  <TableCell className="py-3">
                    <div className="flex flex-col items-start gap-1">
                      {getStatusBadge(student.status)}
                      {(() => {
                        const sit = situacaoMatricula(student)
                        if (!sit) return null
                        return (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${sit.classe}`}
                          >
                            {sit.rotulo}
                          </span>
                        )
                      })()}
                    </div>
                  </TableCell>

                  <TableCell className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Ver ficha de ${student.full_name}`}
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
        {filteredStudents.length > TAMANHO_PAGINA && (
          <nav
            aria-label="Paginação de alunos"
            className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3"
          >
            <span className="text-xs text-slate-500">
              Página {paginaAtual} de {totalPaginas}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2"
                onClick={() => setPagina(paginaAtual - 1)}
                disabled={paginaAtual <= 1}
                aria-label="Página anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="px-2 text-xs font-semibold tabular-nums text-slate-700">
                {paginaAtual} / {totalPaginas}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2"
                onClick={() => setPagina(paginaAtual + 1)}
                disabled={paginaAtual >= totalPaginas}
                aria-label="Próxima página"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </nav>
        )}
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
                  Ano Letivo: {selectedStudent.enrollment_year || '—'} • Cadastrado em{' '}
                  {new Date(selectedStudent.created).toLocaleDateString('pt-BR')}
                </SheetDescription>
                {(() => {
                  const sit = situacaoMatricula(selectedStudent)
                  if (!sit) return null
                  return (
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full inline-block ${sit.classe}`}
                    >
                      {sit.rotulo}
                    </span>
                  )
                })()}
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

              {/* Tags (coleção tags) — aplicar/remover é admin-only */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Tags
                </span>
                <TagsPessoa
                  escopo="student"
                  colecao="students"
                  registroId={selectedStudent.id}
                  idsAtuais={tagsOverride[selectedStudent.id] ?? selectedStudent.tags ?? []}
                  // Leitura por escopo: tags de pai (escopo contact) nunca
                  // aparecem na ficha do aluno, mesmo se o registro tiver.
                  // A escrita continua pelo array completo do registro.
                  idsExibicao={idsPorEscopo(
                    tagsOverride[selectedStudent.id] ?? selectedStudent.tags ?? [],
                    tagsDoTime,
                    'student',
                  )}
                  tagsDoTime={tagsDoTime}
                  podeEditar={ehAdmin}
                  onAlterado={(novosIds) =>
                    setTagsOverride((prev) => ({ ...prev, [selectedStudent.id]: novosIds }))
                  }
                />
              </div>

              {/* Família — ÚNICA seção: pais vinculados (relações reais de
                  contatos) + irmãos derivados (TODOS os usuários editam). */}
              <PainelRelacoesAluno alunoId={selectedStudent.id} teamId={team?.id} />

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

              {/* Notes */}
              {selectedStudent.notes && (
                <div className="p-4 bg-teal-50/50 rounded-2xl border border-teal-200/80 text-xs space-y-1">
                  <span className="font-bold text-teal-950 block">Observações Pedagógicas:</span>
                  <p className="text-teal-900 leading-relaxed">{selectedStudent.notes}</p>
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

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Série</Label>
              <GradePicker
                value={newGrade}
                onChange={setNewGrade}
                grades={grades}
                triggerClassName="h-9"
              />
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
