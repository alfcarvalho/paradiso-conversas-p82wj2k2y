import React, { useState, useEffect, useMemo } from 'react'
import * as XLSX from 'xlsx'
import { useSearchParams } from 'react-router-dom'
import {
  GraduationCap,
  Search,
  Download,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { studentService } from '@/services/crm'
import pb from '@/lib/pocketbase/client'
import { normalizarTexto, compararNome } from '@/lib/texto'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
import { type Student, type SchoolGrade, type SchoolClass } from '@/types/crm'
import { GradePicker } from '@/components/GradePicker'
import { TagsPessoa, carregarTagsDoTime, escopoAplica } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { idsPorEscopo } from '@/components/tagsEscopo'
import { PainelRelacoesAluno } from '@/components/PainelRelacoesAluno'
import { FormDadosAluno } from '@/components/FormDadosAluno'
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
import { useToast } from '@/hooks/use-toast'

/**
 * Tela de Alunos — v3 (15/12/2026).
 *
 * FUNDAÇÃO: o aluno é IDENTIDADE; o que muda de ano para ano vive na matrícula.
 *
 *   Série / Turma / Turno -> matrícula do ANO CORRENTE -> school_classes -> school_grades
 *   Matrículas ativas      -> anos das matrículas VIGENTES (>= ano corrente)
 *   Status                 -> existe matrícula vigente? Ativo : Inativo
 *   Responsáveis / Contato -> students.parents -> contacts (nome + telefone)
 *
 * ANO CORRENTE: `new Date().getFullYear()`. A tela se ajusta sozinha na virada
 * do ano — em 01/01/2027 as matrículas de 2026 deixam de ser vigentes (o ano
 * letivo venceu, não houve cancelamento) e a coluna passa a mostrar só 2027.
 *
 * MATRÍCULA VIGENTE:
 *   - arquivada = true                     -> nunca vigente
 *   - status_matricula preenchido          -> vigente quando "ativa"/"ativo"
 *   - status_matricula vazio               -> vale status legado: ativo = vigente
 *   - ano letivo < ano corrente            -> não vigente (ano vencido)
 *   - ano letivo ausente ou 0              -> vigente (não há como julgar)
 *
 * BADGES SECUNDÁRIOS:
 *   "Ex-aluno"             -> tem matrícula, nenhuma vigente
 *   "Rematrícula pendente" -> vigente no ano corrente e nada no ano seguinte
 *
 * CAMPOS QUE NÃO SÃO LIDOS AQUI (apagados de students):
 *   enrollment_year, matriculas, plan, father_name, mother_name,
 *   father_phone, mother_phone, deal, regime, etapa_ensino, family_email.
 * grade/class/shift são usados APENAS como último recurso, de forma tolerante.
 */

/* ------------------------------------------------------------------ anos */

const ANO_CORRENTE = new Date().getFullYear()
const ANO_SEGUINTE = ANO_CORRENTE + 1

/* ------------------------------------------------------------------ tipos */

interface EnrollmentLite {
  id: string
  student: string
  enrollment_year?: number | string
  turma?: string
  serie?: string
  grade?: string
  shift?: string
  turno?: string
  status?: string
  status_matricula?: string
  arquivada?: boolean
}

interface ClasseLite {
  id: string
  name?: string
  grade?: string
  shift?: string
  ano_letivo?: number | string
}

interface ContatoLite {
  id: string
  canonical_name?: string
  name?: string
  phones?: unknown
  vinculo_familiar?: string
}

/** Campos do aluno lidos de forma tolerante (alguns podem não existir mais). */
interface CamposAluno {
  parents?: string[]
  tags?: string[]
  notes?: string
  grade?: string
  class?: string
  shift?: string
  grade_override?: boolean
  grade_override_reason?: string
  date_of_birth?: string
  created?: string
}

const camposAluno = (s: Student): CamposAluno => s as unknown as CamposAluno

interface LinhaAluno {
  student: Student
  nome: string
  ativo: boolean
  exAluno: boolean
  rematriculaPendente: boolean
  anos: string[]
  serie: string
  turma: string
  turno: string
  responsaveis: { nome: string; tel: string; vinculo: string }[]
  tagsIds: string[]
}

const TAMANHO_PAGINA = 20

/* ------------------------------------------------------------- matrícula */

const anoNum = (e: EnrollmentLite): number => {
  const n = Number(String(e.enrollment_year ?? '').trim())
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** Cancelada / arquivada / encerrada por status — não é vigente por mérito. */
function matriculaCancelada(e: EnrollmentLite): boolean {
  if (e.arquivada) return true
  const sm = String(e.status_matricula || '')
    .trim()
    .toLowerCase()
  if (sm) return !(sm === 'ativa' || sm === 'ativo')
  const st = String(e.status || '')
    .trim()
    .toLowerCase()
  if (!st) return false
  return st !== 'ativo'
}

/** Vigente = não cancelada E ano letivo ainda não venceu. */
function matriculaVigente(e: EnrollmentLite): boolean {
  if (matriculaCancelada(e)) return false
  const a = anoNum(e)
  if (a === 0) return true
  return a >= ANO_CORRENTE
}

const Chip: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <span
    className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full border ${
      className || 'bg-slate-50 text-slate-600 border-slate-200'
    }`}
  >
    {children}
  </span>
)

export const Students: React.FC = () => {
  const { team, role } = useAuth()
  const ehAdmin = role === 'admin'
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [students, setStudents] = useState<Student[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [enrollments, setEnrollments] = useState<EnrollmentLite[]>([])
  const [contatos, setContatos] = useState<ContatoLite[]>([])
  const [loading, setLoading] = useState(true)

  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [tagsOverride, setTagsOverride] = useState<Record<string, string[]>>({})

  const [searchQuery, setSearchQuery] = useState('')
  const [filterGrade, setFilterGrade] = useState<string>('all')
  const [filterShift, setFilterShift] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [filterSituacao, setFilterSituacao] = useState<string>('all')
  const [filterTag, setFilterTag] = useState<string>('all')
  const [popoverTagsAberto, setPopoverTagsAberto] = useState(false)
  const [buscaTag, setBuscaTag] = useState('')

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [newFullName, setNewFullName] = useState('')
  const [saving, setSaving] = useState(false)

  const [pagina, setPagina] = useState(1)

  /* ------------------------------------------------------------ índices */

  const indice = useMemo(() => {
    const nomeGrade = new Map<string, string>()
    for (const g of grades) nomeGrade.set(String(g.id), g.name)

    // TODAS as turmas, de TODOS os anos: a matrícula pode apontar para
    // qualquer ano letivo e o mapa precisa resolver a relação.
    const classePorId = new Map<string, ClasseLite>()
    for (const c of classes) classePorId.set(String(c.id), c as unknown as ClasseLite)

    const enrollPorAluno = new Map<string, EnrollmentLite[]>()
    for (const e of enrollments) {
      if (!e.student) continue
      const arr = enrollPorAluno.get(e.student) || []
      arr.push(e)
      enrollPorAluno.set(e.student, arr)
    }

    const contatoPorId = new Map<string, { nome: string; tel: string; vinculo: string }>()
    for (const c of contatos) {
      const nome = String(c.canonical_name || c.name || '').trim()
      const phones = Array.isArray(c.phones) ? (c.phones as unknown[]) : []
      contatoPorId.set(String(c.id), {
        nome,
        tel: phones.length > 0 ? String(phones[0]) : '',
        vinculo: String(c.vinculo_familiar || ''),
      })
    }

    return { nomeGrade, classePorId, enrollPorAluno, contatoPorId }
  }, [grades, classes, enrollments, contatos])

  /* -------------------------------------------------------------- linhas */

  const linhas = useMemo<LinhaAluno[]>(() => {
    const { nomeGrade, classePorId, enrollPorAluno, contatoPorId } = indice

    return students.map((s) => {
      const campos = camposAluno(s)
      const todos = (enrollPorAluno.get(s.id) || []).filter((e) => !e.arquivada)
      const vigentes = todos.filter(matriculaVigente)

      const anos = Array.from(
        new Set(vigentes.map((e) => String(anoNum(e))).filter((a) => a !== '0')),
      ).sort()

      // Matrícula do ANO CORRENTE manda. Sem ela, a próxima futura (aluno que
      // já entrou para o ano que vem). Por último, a vigente mais antiga.
      const doAnoCorrente = vigentes.find((e) => anoNum(e) === ANO_CORRENTE)
      const futuras = vigentes
        .filter((e) => anoNum(e) > ANO_CORRENTE)
        .sort((a, b) => anoNum(a) - anoNum(b))
      const atual = doAnoCorrente || futuras[0] || vigentes[0]

      const turmaId = String(atual?.turma || '')
      const classe = turmaId ? classePorId.get(turmaId) : undefined

      const seriePorRelacao = atual?.serie ? nomeGrade.get(String(atual.serie)) || '' : ''

      const serie =
        (classe ? nomeGrade.get(String(classe.grade || '')) || '' : '') ||
        seriePorRelacao ||
        atual?.grade ||
        campos.grade ||
        ''

      const turma = classe ? String(classe.name || '').trim() : ''

      const turno = String(
        classe?.shift || atual?.shift || atual?.turno || campos.shift || '',
      ).toLowerCase()

      const paisIds = Array.isArray(campos.parents) ? campos.parents : []
      const responsaveis = paisIds
        .map((id) => contatoPorId.get(id))
        .filter((r): r is { nome: string; tel: string; vinculo: string } => Boolean(r))

      const temAnoCorrente = todos.some((e) => anoNum(e) === ANO_CORRENTE)
      const temAnoSeguinte = todos.some((e) => anoNum(e) === ANO_SEGUINTE)

      return {
        student: s,
        nome: String(s.full_name || ''),
        ativo: vigentes.length > 0,
        exAluno: todos.length > 0 && vigentes.length === 0,
        rematriculaPendente: temAnoCorrente && !temAnoSeguinte,
        anos,
        serie,
        turma,
        turno,
        responsaveis,
        tagsIds: tagsOverride[s.id] ?? (Array.isArray(campos.tags) ? campos.tags : []),
      }
    })
  }, [students, indice, tagsOverride])

  /* --------------------------------------------------------------- carga */

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stList, grList, clList, enList, ctList, tags] = await Promise.all([
        studentService.getStudentsByTeam(team.id),
        pb
          .collection('school_grades')
          .getFullList<SchoolGrade>({ filter: `team = '${team.id}'` })
          .catch(() => [] as SchoolGrade[]),
        pb
          .collection('school_classes')
          .getFullList<SchoolClass>({ filter: `team = '${team.id}'` })
          .catch(() => [] as SchoolClass[]),
        pb
          .collection('enrollments')
          .getFullList<EnrollmentLite>({
            filter: `team = '${team.id}'`,
            fields:
              'id,student,enrollment_year,turma,serie,grade,shift,turno,status,status_matricula,arquivada',
          })
          .catch(() => [] as EnrollmentLite[]),
        pb
          .collection('contacts')
          .getFullList<ContatoLite>({
            filter: `team = '${team.id}'`,
            fields: 'id,canonical_name,name,phones,vinculo_familiar',
          })
          .catch(() => [] as ContatoLite[]),
        carregarTagsDoTime(team.id).catch(() => [] as TagCatalogo[]),
      ])

      setStudents(stList)
      setGrades(grList)
      setClasses(clList)
      setEnrollments(enList)
      setContatos(ctList)
      setTagsDoTime(tags)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  /* ------------------------------------------------- deep-link ?foco=<id> */

  useEffect(() => {
    const foco = searchParams.get('foco')
    if (!foco) return
    const alvo = students.find((s) => s.id === foco)
    if (alvo) {
      setSelectedStudent(alvo)
      setSearchParams({}, { replace: true })
      return
    }
    if (loading) return
    pb.collection('students')
      .getOne<Student>(foco)
      .then((r) => {
        setSelectedStudent(r)
        setSearchParams({}, { replace: true })
      })
      .catch(() => setSearchParams({}, { replace: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, students.length, loading])

  /* ------------------------------------------------------------- filtros */

  const tagsFiltro = useMemo<{ id: string; nome: string }[]>(() => {
    return [...tagsDoTime]
      .filter((t) => escopoAplica(t.scope, 'student'))
      .sort((a, b) => compararNome(a.name, b.name))
      .map((t) => ({ id: t.id, nome: t.name }))
  }, [tagsDoTime])

  const filtradas = useMemo<LinhaAluno[]>(() => {
    const q = normalizarTexto(searchQuery)

    return linhas
      .filter((l) => {
        if (q) {
          const alvo = [l.nome, l.serie, l.turma, ...l.responsaveis.map((r) => r.nome)]
            .filter(Boolean)
            .map((v) => normalizarTexto(String(v)))
            .join(' ')
          if (!alvo.includes(q)) return false
        }

        if (filterTag !== 'all' && !l.tagsIds.includes(filterTag)) return false
        if (filterGrade !== 'all' && l.serie !== filterGrade) return false
        if (filterShift !== 'all' && l.turno !== filterShift) return false

        if (filterStatus === 'ativo' && !l.ativo) return false
        if (filterStatus === 'inativo' && l.ativo) return false

        if (filterSituacao === 'semProximo') {
          if (!(l.anos.includes(String(ANO_CORRENTE)) && !l.anos.includes(String(ANO_SEGUINTE))))
            return false
        }
        if (filterSituacao === 'rematriculado') {
          if (!(l.anos.includes(String(ANO_CORRENTE)) && l.anos.includes(String(ANO_SEGUINTE))))
            return false
        }
        if (filterSituacao === 'novo') {
          if (!(l.anos.includes(String(ANO_SEGUINTE)) && !l.anos.includes(String(ANO_CORRENTE))))
            return false
        }

        return true
      })
      .sort((a, b) => compararNome(a.nome, b.nome))
  }, [linhas, searchQuery, filterTag, filterGrade, filterShift, filterStatus, filterSituacao])

  const contadoresTag = useMemo(() => {
    return tagsFiltro.map((t) => ({
      id: t.id,
      nome: t.nome,
      n: filtradas.reduce((acc, l) => (l.tagsIds.includes(t.id) ? acc + 1 : acc), 0),
    }))
  }, [tagsFiltro, filtradas])

  const tagsFiltradasBusca = useMemo(() => {
    const q = normalizarTexto(buscaTag)
    if (!q) return contadoresTag
    return contadoresTag.filter((c) => normalizarTexto(c.nome).includes(q))
  }, [contadoresTag, buscaTag])

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / TAMANHO_PAGINA))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const linhasPagina = useMemo(
    () => filtradas.slice((paginaAtual - 1) * TAMANHO_PAGINA, paginaAtual * TAMANHO_PAGINA),
    [filtradas, paginaAtual],
  )

  useEffect(() => {
    setPagina(1)
  }, [searchQuery, filterTag, filterGrade, filterShift, filterStatus, filterSituacao])

  /* ------------------------------------------------------------ exportar */

  const handleExportExcel = () => {
    if (filtradas.length === 0) {
      toast({
        title: 'Nenhum aluno para exportar',
        description: 'Ajuste os filtros para gerar a planilha.',
      })
      return
    }

    const rows = filtradas.map((l) => ({
      Aluno: l.nome,
      Série: l.serie,
      Turma: l.turma,
      Turno: l.turno,
      Responsáveis: l.responsaveis
        .map((r) => r.nome)
        .filter(Boolean)
        .join(' / '),
      Telefones: l.responsaveis
        .map((r) => r.tel)
        .filter(Boolean)
        .join(' / '),
      'Matrículas ativas': l.anos.join(', '),
      Status: l.ativo ? 'Ativo' : 'Inativo',
      'Rematrícula pendente': l.rematriculaPendente ? 'Sim' : 'Não',
      'Exceção por laudo': camposAluno(l.student).grade_override ? 'Sim' : 'Não',
      'Ano de referência': ANO_CORRENTE,
    }))

    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Alunos')
    const nomeTime = (team?.name || 'escola').toLowerCase().replace(/[^a-z0-9]/gi, '_')
    XLSX.writeFile(wb, `alunos_${nomeTime}_${new Date().toISOString().split('T')[0]}.xlsx`)

    toast({
      title: 'Exportação concluída',
      description: `${filtradas.length} alunos exportados.`,
    })
  }

  /* -------------------------------------------------------------- criar */

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newFullName.trim()) return
    setSaving(true)
    try {
      const payload = {
        team: team.id,
        full_name: newFullName.trim(),
        status: 'ativo',
      }
      const created = await studentService.createStudent(payload as never)
      setStudents((prev) => [created, ...prev])
      setCreateModalOpen(false)
      setNewFullName('')
      toast({
        title: 'Aluno cadastrado',
        description: 'Agora registre a matrícula do ano letivo em Matrículas.',
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível salvar.'
      toast({ variant: 'destructive', title: 'Erro ao cadastrar aluno', description: msg })
    } finally {
      setSaving(false)
    }
  }

  /* ---------------------------------------------------------------- ações */

  const badgeStatus = (l: LinhaAluno) =>
    l.ativo ? (
      <Chip className="bg-emerald-100 text-emerald-800 border-emerald-200">Ativo</Chip>
    ) : (
      <Chip className="bg-slate-200 text-slate-700 border-slate-300">Inativo</Chip>
    )

  const abrirFicha = (s: Student) => setSelectedStudent(s)

  const totalAtivos = useMemo(() => linhas.filter((l) => l.ativo).length, [linhas])
  const totalInativos = linhas.length - totalAtivos

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Alunos</h1>
          <p className="text-xs text-slate-500 mt-1">
            {totalAtivos} ativos · {totalInativos} inativos · ano de referência{' '}
            <span className="font-semibold text-slate-700">{ANO_CORRENTE}</span>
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
          <Button
            onClick={() => setCreateModalOpen(true)}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Aluno</span>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              type="search"
              name="busca-alunos"
              autoComplete="off"
              inputMode="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar aluno, série, turma ou responsável..."
              className="h-9 text-xs pl-9 bg-slate-50 rounded-xl"
            />
          </div>

          <GradePicker
            value={filterGrade === 'all' ? '' : filterGrade}
            onChange={(v) => setFilterGrade(v || 'all')}
            grades={grades}
            permitirVazio
            placeholder="Série / Ano"
            triggerClassName="h-9 bg-slate-50"
          />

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

          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="h-9 text-xs bg-slate-50">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="ativo">Ativos</SelectItem>
              <SelectItem value="inativo">Inativos</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filterSituacao} onValueChange={setFilterSituacao}>
            <SelectTrigger className="h-9 text-xs bg-slate-50">
              <SelectValue placeholder="Matrícula" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as Matrículas</SelectItem>
              <SelectItem value="semProximo">Sem matrícula {ANO_SEGUINTE}</SelectItem>
              <SelectItem value="rematriculado">Rematriculados {ANO_SEGUINTE}</SelectItem>
              <SelectItem value="novo">Novos {ANO_SEGUINTE}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Filtro de tags */}
        <div className="mt-3">
          <Popover open={popoverTagsAberto} onOpenChange={setPopoverTagsAberto}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                aria-label="Filtrar por tag"
                className="h-9 w-full sm:w-64 justify-between text-xs font-normal bg-slate-50 border-slate-200 rounded-xl"
              >
                <span className="truncate">
                  {filterTag === 'all'
                    ? 'Tags'
                    : (tagsFiltro.find((t) => t.id === filterTag)?.nome ?? 'Tags')}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 p-0">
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
                  className={`w-full text-left text-xs font-semibold px-2.5 py-2 rounded-md flex items-center justify-between ${
                    filterTag === 'all'
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>Todas as tags</span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {filtradas.length}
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
                    className={`w-full text-left text-xs font-semibold px-2.5 py-2 rounded-md flex items-center justify-between ${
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

      {/* Tabela */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Aluno</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Série</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Turma</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Turno</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Responsáveis / Contato
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Matrículas ativas
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Status</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                <span className="sr-only">Ação</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-10 text-xs text-slate-400">
                  Carregando lista de alunos…
                </TableCell>
              </TableRow>
            ) : filtradas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-10 text-xs text-slate-400">
                  Nenhum aluno encontrado com os filtros selecionados.
                </TableCell>
              </TableRow>
            ) : (
              linhasPagina.map((l) => (
                <TableRow
                  key={l.student.id}
                  onClick={() => abrirFicha(l.student)}
                  className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <TableCell className="py-3">
                    <span className="text-xs font-bold text-slate-900 block truncate">
                      {l.nome}
                    </span>
                  </TableCell>

                  <TableCell className="py-3">
                    <span className="text-xs font-semibold text-slate-800">{l.serie || '—'}</span>
                  </TableCell>

                  <TableCell className="py-3">
                    {l.turma ? (
                      <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                        {l.turma}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </TableCell>

                  <TableCell className="py-3">
                    {l.turno ? (
                      <span className="capitalize text-xs font-semibold text-slate-700">
                        {l.turno}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </TableCell>

                  <TableCell className="py-3 text-xs">
                    {l.responsaveis.length === 0 ? (
                      <span className="text-xs text-slate-400">Sem responsável vinculado</span>
                    ) : (
                      <div className="space-y-1.5">
                        {l.responsaveis.slice(0, 3).map((r, i) => (
                          <div key={`${r.nome}-${i}`} className="min-w-0">
                            <span className="text-xs text-slate-800 block truncate">
                              {r.nome || r.vinculo || '—'}
                            </span>
                            <span className="text-[11px] text-slate-500 block truncate">
                              {formatarTelefoneExibicao(r.tel) || '—'}
                            </span>
                          </div>
                        ))}
                        {l.responsaveis.length > 3 && (
                          <span className="text-[10px] text-slate-400">
                            +{l.responsaveis.length - 3} responsável(is)
                          </span>
                        )}
                      </div>
                    )}
                  </TableCell>

                  <TableCell className="py-3">
                    {l.anos.length === 0 ? (
                      <span className="text-xs text-slate-400">—</span>
                    ) : (
                      <div className="flex flex-col items-start gap-0.5">
                        {l.anos.map((a) => (
                          <span key={a} className="text-xs font-bold text-slate-700">
                            {a}
                          </span>
                        ))}
                      </div>
                    )}
                  </TableCell>

                  <TableCell className="py-3">
                    <div className="flex flex-col items-start gap-1">
                      {badgeStatus(l)}
                      {l.exAluno && (
                        <Chip className="bg-amber-50 text-amber-800 border-amber-200">
                          Ex-aluno
                        </Chip>
                      )}
                      {l.rematriculaPendente && (
                        <Chip className="bg-orange-50 text-orange-800 border-orange-200">
                          Rematrícula pendente
                        </Chip>
                      )}
                    </div>
                  </TableCell>

                  <TableCell className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Ver ficha de ${l.nome}`}
                      onClick={() => abrirFicha(l.student)}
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

        {filtradas.length > TAMANHO_PAGINA && (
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

      {/* Ficha do aluno */}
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
                    Ficha Escolar
                  </span>
                  {(() => {
                    const l = linhas.find((x) => x.student.id === selectedStudent.id)
                    return l ? badgeStatus(l) : null
                  })()}
                </div>
                <SheetTitle className="text-lg font-bold text-slate-900">
                  {selectedStudent.full_name}
                </SheetTitle>
                <SheetDescription className="text-xs text-slate-500">
                  {(() => {
                    const l = linhas.find((x) => x.student.id === selectedStudent.id)
                    if (!l) return '—'
                    const partes = [l.serie, l.turma, l.turno].filter(Boolean).join(' · ')
                    return partes || 'Sem matrícula vigente'
                  })()}
                </SheetDescription>
              </SheetHeader>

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

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Tags
                </span>
                <TagsPessoa
                  escopo="student"
                  colecao="students"
                  registroId={selectedStudent.id}
                  idsAtuais={
                    tagsOverride[selectedStudent.id] ?? camposAluno(selectedStudent).tags ?? []
                  }
                  idsExibicao={idsPorEscopo(
                    tagsOverride[selectedStudent.id] ?? camposAluno(selectedStudent).tags ?? [],
                    tagsDoTime,
                    'student',
                  )}
                  tagsDoTime={tagsDoTime}
                  podeEditar={ehAdmin}
                  onAlterado={(novosIds) =>
                    setTagsOverride((prev) => ({
                      ...prev,
                      [selectedStudent.id]: novosIds,
                    }))
                  }
                />
              </div>

              <PainelRelacoesAluno alunoId={selectedStudent.id} teamId={team?.id} />

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Matrículas ativas
                </span>
                {(() => {
                  const l = linhas.find((x) => x.student.id === selectedStudent.id)
                  const anos = l?.anos ?? []
                  if (anos.length === 0) {
                    return (
                      <p className="text-xs text-slate-500">
                        Nenhuma matrícula vigente em {ANO_CORRENTE}. Aluno inativo.
                      </p>
                    )
                  }
                  return (
                    <div className="flex flex-wrap gap-1.5">
                      {anos.map((a) => (
                        <Chip key={a} className="bg-teal-50 text-teal-800 border-teal-200">
                          {a}
                        </Chip>
                      ))}
                    </div>
                  )
                })()}
                <p className="text-[11px] text-slate-500 pt-1">
                  Série, turma e turno vêm da matrícula do ano corrente e são editados em
                  Matrículas.
                </p>
              </div>

              {camposAluno(selectedStudent).notes && (
                <div className="p-4 bg-teal-50/50 rounded-2xl border border-teal-200/80 text-xs space-y-1">
                  <span className="font-bold text-teal-950 block">Observações:</span>
                  <p className="text-teal-900 leading-relaxed">
                    {camposAluno(selectedStudent).notes}
                  </p>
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

      {/* Novo aluno */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-teal-600" />
              Cadastrar Aluno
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
            <p className="text-[11px] text-slate-500">
              O cadastro guarda apenas a identidade. Série, turma, turno e ano letivo pertencem à
              matrícula, registrada em seguida na coleção de matrículas.
            </p>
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
