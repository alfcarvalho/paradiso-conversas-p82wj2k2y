import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import * as XLSX from 'xlsx'
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  Info,
  RotateCcw,
  GraduationCap,
  Trash2,
  Crown,
  Cake,
  RefreshCw,
  Layers,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  studentService,
  schoolStructureService,
  foundingFamiliesService,
  birthdaysService,
  normalizeCrmText,
} from '@/services/crm'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  calculateGradeFromDob,
  type Student,
  type SchoolGrade,
  type SchoolShift,
  type StudentPlan,
} from '@/types/crm'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'

interface ParsedStudentRow {
  index: number
  raw: Record<string, string>
  status: 'valid' | 'warning' | 'error'
  warnings: string[]
  errors: string[]
  unmatchedGrade?: boolean
  unmatchedClass?: boolean
  studentData?: Partial<Student>
}

/**
 * Normaliza textos de séries e turmas para comparação (1 <-> I, 2 <-> II, 3 <-> III, 4 <-> IV, 5 <-> V)
 */
function normalizeStructureName(str?: string | null): string {
  if (!str) return ''
  let normalized = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[º°ª]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  // Mapear números arábicos no infantil para romano
  normalized = normalized.replace(/\binfantil\s*([1-5])\b/g, (_, num) => {
    const roman = ['i', 'ii', 'iii', 'iv', 'v'][parseInt(num, 10) - 1]
    return `infantil ${roman}`
  })

  // Mapear 1 ano fundamental -> 1 ano
  normalized = normalized.replace(/\bdo fundamental\b/g, 'fundamental')
  return normalized
}

/**
 * Tenta encontrar uma série cadastrada no time compatível com o texto da planilha
 */
function matchGradeWithTeam(rawGrade: string, teamGrades: SchoolGrade[]): SchoolGrade | null {
  if (!rawGrade || teamGrades.length === 0) return null

  // 1. Match exato
  const exact = teamGrades.find(
    (g) => g.name.toLowerCase().trim() === rawGrade.toLowerCase().trim(),
  )
  if (exact) return exact

  // 2. Match normalizado
  const normRaw = normalizeStructureName(rawGrade)
  const normMatch = teamGrades.find((g) => normalizeStructureName(g.name) === normRaw)
  if (normMatch) return normMatch

  // 3. Match flexível de fundamental (ex: "1º ano" ↔ "1º ano Fundamental")
  const fundMatch = rawGrade.match(/^([1-9])(?:º|o|ª|a)?\s*ano/i)
  if (fundMatch) {
    const num = fundMatch[1]
    const matched = teamGrades.find((g) => {
      const gNorm = normalizeStructureName(g.name)
      return gNorm.startsWith(`${num} ano`) || gNorm.startsWith(`${num}a serie`)
    })
    if (matched) return matched
  }

  return null
}

/**
 * Tenta encontrar uma turma cadastrada no time compatível com o texto da planilha (aceita "A" ↔ "Turma A")
 */
function matchClassWithTeam(
  rawClass: string,
  teamClasses: { id: string; name: string }[],
): { id: string; name: string } | null {
  if (!rawClass || teamClasses.length === 0) return null

  const cleanRaw = rawClass.trim()
  // Match exato
  const exact = teamClasses.find((c) => c.name.toLowerCase().trim() === cleanRaw.toLowerCase())
  if (exact) return exact

  // Match "A" ↔ "Turma A" ou "Turma A" ↔ "A"
  const rawLetter = cleanRaw
    .replace(/^turma\s+/i, '')
    .trim()
    .toUpperCase()
  const classMatch = teamClasses.find((c) => {
    const cLetter = c.name
      .replace(/^turma\s+/i, '')
      .trim()
      .toUpperCase()
    return cLetter === rawLetter || c.name.toLowerCase().trim() === cleanRaw.toLowerCase()
  })

  return classMatch || null
}

export const Importation: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [schoolClasses, setSchoolClasses] = useState<{ id: string; name: string }[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [parsing, setParsing] = useState(false)
  const [rows, setRows] = useState<ParsedStudentRow[]>([])
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  })
  const [importResult, setImportResult] = useState<{
    success: number
    skipped: number
    warnings: number
    errors: number
  } | null>(null)

  // Counts for imported data management
  const [counts, setCounts] = useState<{
    students: number
    foundingFamilies: number
    birthdays: number
  }>({
    students: 0,
    foundingFamilies: 0,
    birthdays: 0,
  })
  const [loadingCounts, setLoadingCounts] = useState(false)

  // Clear data confirmation modal
  const [deleteModalCategory, setDeleteModalCategory] = useState<
    'students' | 'founding_families' | 'birthdays' | null
  >(null)
  const [clearing, setClearing] = useState(false)

  const loadCounts = async () => {
    if (!team) return
    setLoadingCounts(true)
    try {
      const [stCount, ffCount, bdCount] = await Promise.all([
        studentService.countByTeam(team.id).catch(() => 0),
        foundingFamiliesService.countByTeam(team.id).catch(() => 0),
        birthdaysService.countByTeam(team.id).catch(() => 0),
      ])
      setCounts({
        students: stCount,
        foundingFamilies: ffCount,
        birthdays: bdCount,
      })
    } finally {
      setLoadingCounts(false)
    }
  }

  useEffect(() => {
    if (team) {
      schoolStructureService
        .getGradesByTeam(team.id)
        .then((gr) => setGrades(gr || []))
        .catch(() => {})
      schoolStructureService
        .getClassesByTeam(team.id)
        .then((cls) => setSchoolClasses(cls || []))
        .catch(() => {})
      loadCounts()
    }
  }, [team?.id])

  // XLSX Template download
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        nome_aluno: 'Enzo Gabriel Silva Ramos',
        data_nascimento: '2018-04-12',
        serie: '1º Ano',
        turno: 'matutino',
        turma: 'Turma A',
        nome_pai: 'Rodrigo Ramos',
        nome_mae: 'Juliana Silva',
        telefone_pai: '(11) 98123-4567',
        telefone_mae: '(11) 98123-4568',
        email: 'familia.ramos@exemplo.com.br',
        plano: 'fundamental_1',
        alimentacao_adicional: 'sim',
        ano_letivo: 2024,
      },
      {
        nome_aluno: 'Beatriz Vasconcelos Costa',
        data_nascimento: '2019-02-20',
        serie: 'Infantil 5',
        turno: 'vespertino',
        turma: 'Turma B',
        nome_pai: 'Marcelo Costa',
        nome_mae: 'Fernanda Vasconcelos',
        telefone_pai: '(11) 97123-8899',
        telefone_mae: '(11) 97123-8800',
        email: 'beatriz.costa@exemplo.com.br',
        plano: 'infantil',
        alimentacao_adicional: 'nao',
        ano_letivo: 2024,
      },
    ]

    const worksheet = XLSX.utils.json_to_sheet(templateData)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Alunos')
    XLSX.writeFile(workbook, 'modelo_importacao_alunos_nexo.xlsx')
  }

  // Decode CSV text with fallback to Windows-1252 and BOM removal
  const decodeCsvText = (buffer: ArrayBuffer): string => {
    let text = ''
    try {
      const utf8Decoder = new TextDecoder('utf-8', { fatal: true })
      text = utf8Decoder.decode(buffer)
    } catch {
      const winDecoder = new TextDecoder('windows-1252')
      text = winDecoder.decode(buffer)
    }
    // Remove UTF-8 BOM if present
    if (text.charCodeAt(0) === 0xfeff || text.startsWith('\uFEFF')) {
      text = text.slice(1)
    }
    return text
  }

  // Format date helper (handles Date objects, excel serial numbers, and string variations)
  const normalizeDate = (val: any): string => {
    if (!val) return ''
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return ''
      return val.toISOString().split('T')[0]
    }
    const str = String(val).trim()
    if (!str) return ''

    // DD/MM/YYYY or DD-MM-YYYY format
    const brMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
    if (brMatch) {
      const day = brMatch[1].padStart(2, '0')
      const month = brMatch[2].padStart(2, '0')
      const year = brMatch[3]
      return `${year}-${month}-${day}`
    }

    // YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      return str.slice(0, 10)
    }

    return str
  }

  // Process rows extracted from workbook
  const processRawRows = (rawRows: Record<string, any>[]) => {
    if (rawRows.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Arquivo vazio',
        description: 'O arquivo não possui linhas de dados para importar.',
      })
      return
    }

    const parsedRows: ParsedStudentRow[] = []

    rawRows.forEach((row, idx) => {
      // Normalize keys: trim, lowercase and remove accents
      const rowObj: Record<string, string> = {}
      Object.keys(row).forEach((k) => {
        const cleanKey = k
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/["']/g, '')
        const val = row[k]
        rowObj[cleanKey] = val !== undefined && val !== null ? String(val).trim() : ''
      })

      // Skip completely empty rows
      const hasAnyValue = Object.values(rowObj).some((v) => v.length > 0)
      if (!hasAnyValue) return

      const warnings: string[] = []
      const errors: string[] = []

      // Validation logic
      const nomeAluno =
        rowObj['nome_aluno'] || rowObj['nome'] || rowObj['aluno'] || rowObj['nome do aluno'] || ''
      const rawDob =
        row['data_nascimento'] ||
        row['nascimento'] ||
        rowObj['data_nascimento'] ||
        rowObj['nascimento'] ||
        rowObj['data de nascimento'] ||
        ''
      const dob = normalizeDate(rawDob)
      const rawSerie = rowObj['serie'] || rowObj['série'] || rowObj['grade'] || rowObj['ano'] || ''
      const rawTurma = rowObj['turma'] || rowObj['class'] || rowObj['sala'] || 'Turma A'
      const turnoRaw = (rowObj['turno'] || 'matutino').toLowerCase()
      const email =
        rowObj['email'] ||
        rowObj['e-mail'] ||
        rowObj['family_email'] ||
        rowObj['email familia'] ||
        rowObj['email família'] ||
        ''
      const anoLetivoStr =
        rowObj['ano_letivo'] || rowObj['ano letivo'] || String(new Date().getFullYear())
      const anoLetivo = parseInt(anoLetivoStr, 10) || new Date().getFullYear()

      if (!nomeAluno) {
        errors.push('Nome do aluno é obrigatório')
      }

      if (!rawSerie) {
        errors.push('Série é obrigatória')
      }

      if (email && !email.includes('@')) {
        errors.push('E-mail em formato inválido')
      }

      // Normalização e validação de série
      let finalGrade = rawSerie
      let unmatchedGrade = false
      if (rawSerie && grades.length > 0) {
        const matchedGrade = matchGradeWithTeam(rawSerie, grades)
        if (matchedGrade) {
          finalGrade = matchedGrade.name
        } else {
          unmatchedGrade = true
          warnings.push(`Série '${rawSerie}' não existe nas opções cadastradas`)
        }
      }

      // Normalização e validação de turma
      let finalClass = rawTurma
      let unmatchedClass = false
      if (rawTurma && schoolClasses.length > 0) {
        const matchedClass = matchClassWithTeam(rawTurma, schoolClasses)
        if (matchedClass) {
          finalClass = matchedClass.name
        } else {
          unmatchedClass = true
          warnings.push(`Turma '${rawTurma}' não existe nas opções cadastradas`)
        }
      }

      // Check DOB vs Grade calculation using cutoff rule (31/03)
      let isCutoffDivergence = false
      let calculatedGrade = ''
      if (dob) {
        calculatedGrade = calculateGradeFromDob(dob, anoLetivo, grades)
        if (
          calculatedGrade &&
          finalGrade &&
          normalizeStructureName(calculatedGrade) !== normalizeStructureName(finalGrade)
        ) {
          isCutoffDivergence = true
          warnings.push(
            `Data de nascimento sugere ${calculatedGrade}, mas foi informado ${rawSerie}`,
          )
        }
      }

      let turno: SchoolShift = 'matutino'
      if (turnoRaw.includes('vesp')) turno = 'vespertino'
      else if (turnoRaw.includes('integ')) turno = 'integral'

      let plano: StudentPlan = 'fundamental_1'
      const planoRaw = (rowObj['plano'] || '').toLowerCase()
      if (planoRaw.includes('infant')) plano = 'infantil'
      else if (planoRaw.includes('medio') || planoRaw.includes('médio')) plano = 'medio'
      else if (
        planoRaw.includes('fund_2') ||
        planoRaw.includes('fundamental_2') ||
        planoRaw.includes('fundamental 2')
      )
        plano = 'fundamental_2'
      else if (planoRaw.includes('semi')) plano = 'semi_integral'
      else if (planoRaw.includes('integ')) plano = 'integral'

      const mealValue = (
        rowObj['alimentacao_adicional'] ||
        rowObj['alimentação adicional'] ||
        ''
      ).toLowerCase()
      const isMeals =
        mealValue === 'sim' || mealValue === 'true' || mealValue === '1' || mealValue === 's'

      let rowStatus: 'valid' | 'warning' | 'error' = 'valid'
      if (errors.length > 0) rowStatus = 'error'
      else if (warnings.length > 0) rowStatus = 'warning'

      parsedRows.push({
        index: idx + 1,
        raw: rowObj,
        status: rowStatus,
        warnings,
        errors,
        unmatchedGrade,
        unmatchedClass,
        studentData: {
          full_name: nomeAluno,
          date_of_birth: dob || undefined,
          grade: finalGrade,
          class: finalClass,
          shift: turno,
          plan: plano,
          additional_meals: isMeals,
          father_name: rowObj['nome_pai'] || rowObj['nome do pai'] || rowObj['pai'] || '',
          mother_name:
            rowObj['nome_mae'] ||
            rowObj['nome da mae'] ||
            rowObj['nome da mãe'] ||
            rowObj['mae'] ||
            rowObj['mãe'] ||
            '',
          father_phone:
            rowObj['telefone_pai'] || rowObj['telefone do pai'] || rowObj['tel_pai'] || '',
          mother_phone:
            rowObj['telefone_mae'] ||
            rowObj['telefone da mae'] ||
            rowObj['telefone da mãe'] ||
            rowObj['tel_mae'] ||
            '',
          family_email: email || '',
          enrollment_year: anoLetivo,
          status: 'ativo',
          grade_override: isCutoffDivergence,
          grade_override_reason: isCutoffDivergence
            ? `Exceção de importação: Idade sugere ${calculatedGrade}, informado ${rawSerie}`
            : undefined,
          notes: `Importado via planilha em ${new Date().toLocaleDateString('pt-BR')}`,
        },
      })
    })

    if (parsedRows.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Arquivo sem dados válidos',
        description: 'Não foram encontradas linhas com conteúdo no arquivo.',
      })
      return
    }

    setRows(parsedRows)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploaded = e.target.files?.[0]
    if (!uploaded) return
    setFile(uploaded)
    setParsing(true)
    setImportResult(null)

    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const buffer = event.target?.result as ArrayBuffer
        const bytes = new Uint8Array(buffer)

        // Detect file type by content signature (magic bytes):
        // 0x50 0x4B (PK = ZIP archive for .xlsx/.xls openxml or compound)
        const isZipSpreadsheet = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b

        let workbook: XLSX.WorkBook

        if (isZipSpreadsheet) {
          workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
        } else {
          // CSV / TXT / Legacy text
          const text = decodeCsvText(buffer)
          workbook = XLSX.read(text, { type: 'string', raw: true })
        }

        const firstSheetName = workbook.SheetNames[0]
        if (!firstSheetName) {
          throw new Error('Nenhuma aba encontrada no arquivo.')
        }

        const worksheet = workbook.Sheets[firstSheetName]
        const rawJson = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, {
          defval: '',
          raw: false,
        })

        processRawRows(rawJson)
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'Erro ao ler arquivo',
          description: err.message || 'Não foi possível ler a planilha.',
        })
      } finally {
        setParsing(false)
      }
    }

    reader.onerror = () => {
      toast({
        variant: 'destructive',
        title: 'Erro na leitura do arquivo',
        description: 'Não foi possível abrir o arquivo selecionado.',
      })
      setParsing(false)
    }

    reader.readAsArrayBuffer(uploaded)
  }

  const handleImport = async () => {
    if (!team) return
    const validRows = rows.filter((r) => r.status !== 'error')
    if (validRows.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nenhum registro válido',
        description: 'Corrija os erros na planilha antes de importar.',
      })
      return
    }

    setImporting(true)
    const payload = validRows.map((r) => r.studentData!)
    setImportProgress({ current: 0, total: payload.length })

    try {
      const res = await studentService.importBatch(team.id, payload, (current, total) => {
        setImportProgress({ current, total })
      })

      const invalidRowsCount = rows.filter((r) => r.status === 'error').length
      const warningRowsCount = rows.filter((r) => r.status === 'warning').length
      const totalErrors = res.errors + invalidRowsCount

      setImportResult({
        success: res.success,
        skipped: res.skipped,
        warnings: warningRowsCount,
        errors: totalErrors,
      })

      if (res.errors > 0 || invalidRowsCount > 0) {
        toast({
          variant: 'destructive',
          title: 'Importação concluída com avisos',
          description: `${res.success} importados • ${res.skipped} duplicados ignorados • ${totalErrors} com erro.`,
        })
      } else if (res.skipped > 0) {
        toast({
          title: 'Importação concluída com duplicados',
          description: `${res.success} importados • ${res.skipped} duplicados ignorados.`,
        })
      } else {
        toast({
          title: 'Importação concluída!',
          description: `${res.success} alunos importados com sucesso.`,
        })
      }
      loadCounts()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro na importação',
        description: err.message || 'Falha ao processar alunos.',
      })
    } finally {
      setImporting(false)
    }
  }

  const handleConfirmDeleteAll = async () => {
    if (!team || !deleteModalCategory) return
    setClearing(true)
    try {
      let countDeleted = 0
      if (deleteModalCategory === 'students') {
        const res = await studentService.deleteAllByTeam(team.id)
        countDeleted = res.deleted
        toast({
          title: 'Base de alunos apagada',
          description: `${countDeleted} registro(s) de alunos excluídos com sucesso.`,
        })
      } else if (deleteModalCategory === 'founding_families') {
        const res = await foundingFamiliesService.deleteAllByTeam(team.id)
        countDeleted = res.deleted
        toast({
          title: 'Famílias fundadoras apagadas',
          description: `${countDeleted} registro(s) de famílias fundadoras excluídos com sucesso.`,
        })
      } else if (deleteModalCategory === 'birthdays') {
        const res = await birthdaysService.deleteAllByTeam(team.id)
        countDeleted = res.deleted
        toast({
          title: 'Base de aniversários apagada',
          description: `${countDeleted} registro(s) de aniversários excluídos com sucesso.`,
        })
      }
      setDeleteModalCategory(null)
      await loadCounts()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao apagar dados',
        description: err.message || 'Falha ao processar a exclusão dos registros.',
      })
    } finally {
      setClearing(false)
    }
  }

  const getDeleteModalInfo = () => {
    switch (deleteModalCategory) {
      case 'students':
        return {
          title: 'Excluir todos os Alunos',
          count: counts.students,
          description: `Tem certeza que deseja apagar todos os ${counts.students} aluno(s) cadastrados na sua escola? Todos os dados pedagógicos, séries e vínculos serão removidos permanentemente. Esta ação não pode ser desfeita.`,
          btnLabel: 'Excluir todos os alunos',
        }
      case 'founding_families':
        return {
          title: 'Excluir todas as Famílias Fundadoras',
          count: counts.foundingFamilies,
          description: `Tem certeza que deseja apagar todas as ${counts.foundingFamilies} família(s) fundadora(s) cadastradas no seu time? Os tiers e dados de contato associados serão excluídos permanentemente. Esta ação não pode ser desfeita.`,
          btnLabel: 'Excluir todas as famílias',
        }
      case 'birthdays':
        return {
          title: 'Excluir todos os Aniversários',
          count: counts.birthdays,
          description: `Tem certeza que deseja apagar todos os ${counts.birthdays} aniversariante(s) cadastrados no seu time? Esta ação não pode ser desfeita.`,
          btnLabel: 'Excluir todos os aniversários',
        }
      default:
        return {
          title: 'Confirmar exclusão',
          count: 0,
          description: 'Tem certeza? Esta ação não pode ser desfeita.',
          btnLabel: 'Excluir',
        }
    }
  }

  const validCount = rows.filter((r) => r.status === 'valid').length
  const warningCount = rows.filter((r) => r.status === 'warning').length
  const errorCount = rows.filter((r) => r.status === 'error').length

  const handleUpdateRowGrade = (rowIndex: number, newGrade: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.index !== rowIndex) return r
        const updatedStudent = {
          ...r.studentData,
          grade: newGrade,
        }
        // Remove aviso de série se foi resolvida
        const newWarnings = r.warnings.filter((w) => !w.startsWith("Série '"))
        const hasOtherWarnings = newWarnings.length > 0
        return {
          ...r,
          studentData: updatedStudent,
          unmatchedGrade: false,
          warnings: newWarnings,
          status: r.errors.length > 0 ? 'error' : hasOtherWarnings ? 'warning' : 'valid',
        }
      }),
    )
  }

  const handleUpdateRowClass = (rowIndex: number, newClass: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.index !== rowIndex) return r
        const updatedStudent = {
          ...r.studentData,
          class: newClass,
        }
        // Remove aviso de turma se foi resolvida
        const newWarnings = r.warnings.filter((w) => !w.startsWith("Turma '"))
        const hasOtherWarnings = newWarnings.length > 0
        return {
          ...r,
          studentData: updatedStudent,
          unmatchedClass: false,
          warnings: newWarnings,
          status: r.errors.length > 0 ? 'error' : hasOtherWarnings ? 'warning' : 'valid',
        }
      }),
    )
  }

  return (
    <div className="max-w-6xl space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Upload className="w-5 h-5 text-teal-600" />
            <span>Módulo 8 — Importação de Alunos & Base Escolar</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Importe dados legados da escola via planilha Excel (.xlsx, .xls) ou CSV com validação de
            consistência e alocação automática
          </p>
        </div>

        <Button
          onClick={handleDownloadTemplate}
          variant="outline"
          className="h-9 text-xs border-teal-200 text-teal-800 hover:bg-teal-50 font-semibold rounded-xl flex items-center gap-2 shadow-2xs"
        >
          <Download className="w-4 h-4 text-teal-600" />
          <span>Baixar Modelo Excel (.xlsx)</span>
        </Button>
      </div>

      {/* Upload Box */}
      {!importResult && (
        <Card className="rounded-2xl border-slate-200/80 shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-slate-800 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-teal-600" />
              Upload do Arquivo Preenchido
            </CardTitle>
            <CardDescription className="text-xs">
              Selecione o arquivo Excel (.xlsx, .xls) ou CSV preenchido conforme as colunas padrão
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <label className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-2xl p-8 flex flex-col items-center justify-center gap-3 cursor-pointer bg-slate-50/60 hover:bg-teal-50/30 transition-all">
              <input
                type="file"
                accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={handleFileUpload}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl bg-teal-100/70 text-teal-700 flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-center">
                <span className="text-xs font-bold text-slate-800 block">
                  {file
                    ? file.name
                    : parsing
                      ? 'Lendo planilha…'
                      : 'Clique para selecionar ou arraste o arquivo Excel (.xlsx) ou CSV aqui'}
                </span>
                <span className="text-[11px] text-slate-500">
                  Suporta arquivos .xlsx, .xls e .csv (separadores , ou ;)
                </span>
              </div>
            </label>
          </CardContent>
        </Card>
      )}

      {/* Preview & Validation Results */}
      {rows.length > 0 && !importResult && (
        <div className="space-y-4">
          {/* Summary Badges */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <div>
                  <span className="text-xs font-bold text-emerald-950 block">Linhas Válidas</span>
                  <span className="text-[10px] text-emerald-700">Prontas para inclusão</span>
                </div>
              </div>
              <span className="text-lg font-black text-emerald-700">{validCount}</span>
            </div>

            <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <div>
                  <span className="text-xs font-bold text-amber-950 block">Linhas com Aviso</span>
                  <span className="text-[10px] text-amber-700">Idade vs Série divergente</span>
                </div>
              </div>
              <span className="text-lg font-black text-amber-700">{warningCount}</span>
            </div>

            <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <XCircle className="w-5 h-5 text-rose-600" />
                <div>
                  <span className="text-xs font-bold text-rose-950 block">Linhas com Erro</span>
                  <span className="text-[10px] text-rose-700">Serão ignoradas na importação</span>
                </div>
              </div>
              <span className="text-lg font-black text-rose-700">{errorCount}</span>
            </div>
          </div>

          {/* Table Preview */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Pré-visualização dos Registros ({rows.length} linhas)
              </span>

              <Button
                onClick={handleImport}
                disabled={importing || validCount + warningCount === 0}
                className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-xs flex items-center gap-1.5"
              >
                <span>
                  {importing
                    ? `Importando… (${importProgress.current}/${importProgress.total})`
                    : `Importar ${validCount + warningCount} Alunos Válidos`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            <div className="max-h-96 overflow-y-auto">
              <Table>
                <TableHeader className="bg-slate-50/90 sticky top-0 z-10">
                  <TableRow>
                    <TableHead className="text-xs font-bold py-3 text-slate-700">Status</TableHead>
                    <TableHead className="text-xs font-bold py-3 text-slate-700">Aluno</TableHead>
                    <TableHead className="text-xs font-bold py-3 text-slate-700">
                      Nascimento
                    </TableHead>
                    <TableHead className="text-xs font-bold py-3 text-slate-700">
                      Série / Turma
                    </TableHead>
                    <TableHead className="text-xs font-bold py-3 text-slate-700">
                      Responsáveis
                    </TableHead>
                    <TableHead className="text-xs font-bold py-3 text-slate-700">
                      Validação / Avisos
                    </TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {rows.map((row) => {
                    const isErr = row.status === 'error'
                    const isWarn = row.status === 'warning'
                    const isValid = row.status === 'valid'

                    return (
                      <TableRow
                        key={row.index}
                        className={
                          isErr
                            ? 'bg-rose-50/40 hover:bg-rose-50/60'
                            : isWarn
                              ? 'bg-amber-50/30 hover:bg-amber-50/50'
                              : 'hover:bg-slate-50/60'
                        }
                      >
                        <TableCell className="py-2.5">
                          {isValid && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Válido
                            </span>
                          )}
                          {isWarn && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-amber-600" />
                                Aviso
                              </span>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-900 block text-center">
                                Exceção Marcada
                              </span>
                            </div>
                          )}
                          {isErr && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3 text-rose-600" />
                              Erro
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="py-2.5">
                          <span className="text-xs font-bold text-slate-900 block">
                            {row.studentData?.full_name || 'Sem nome'}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            Plano: {row.studentData?.plan} • Turno: {row.studentData?.shift}
                          </span>
                        </TableCell>

                        <TableCell className="py-2.5 text-xs text-slate-600">
                          {row.studentData?.date_of_birth || '-'}
                        </TableCell>

                        <TableCell className="py-2.5 text-xs">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-800">
                              {row.studentData?.grade || '-'}
                            </span>
                            {row.studentData?.grade_override && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                Exceção
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500 block mb-1">
                            {row.studentData?.class || 'Turma A'} • {row.studentData?.shift}
                          </span>

                          {/* Seletor de substituição quando série ou turma não existem */}
                          {(row.unmatchedGrade || row.unmatchedClass) && (
                            <div className="mt-1.5 p-1.5 rounded-lg bg-amber-50 border border-amber-200/80 space-y-1.5 text-[11px]">
                              {row.unmatchedGrade && grades.length > 0 && (
                                <div className="space-y-0.5">
                                  <span className="text-[10px] font-bold text-amber-900 block">
                                    Substituir série:
                                  </span>
                                  <Select
                                    value={row.studentData?.grade || ''}
                                    onValueChange={(val) => handleUpdateRowGrade(row.index, val)}
                                  >
                                    <SelectTrigger className="h-7 text-xs bg-white border-amber-300">
                                      <SelectValue placeholder="Escolher série cadastrada" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {grades.map((g) => (
                                        <SelectItem key={g.id} value={g.name} className="text-xs">
                                          {g.name}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              )}

                              {row.unmatchedClass && schoolClasses.length > 0 && (
                                <div className="space-y-0.5">
                                  <span className="text-[10px] font-bold text-amber-900 block">
                                    Substituir turma:
                                  </span>
                                  <Select
                                    value={row.studentData?.class || ''}
                                    onValueChange={(val) => handleUpdateRowClass(row.index, val)}
                                  >
                                    <SelectTrigger className="h-7 text-xs bg-white border-amber-300">
                                      <SelectValue placeholder="Escolher turma cadastrada" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {schoolClasses.map((c) => (
                                        <SelectItem key={c.id} value={c.name} className="text-xs">
                                          {c.name}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              )}
                            </div>
                          )}
                        </TableCell>

                        <TableCell className="py-2.5 text-xs">
                          <span className="text-slate-800 block truncate">
                            {row.studentData?.father_name || row.studentData?.mother_name || '-'}
                          </span>
                          <span className="text-[10px] text-slate-500 block truncate">
                            {row.studentData?.family_email || row.studentData?.father_phone || '-'}
                          </span>
                        </TableCell>

                        <TableCell className="py-2.5 text-xs">
                          {row.errors.length > 0 && (
                            <span className="text-[11px] text-rose-600 font-semibold block">
                              {row.errors.join('; ')}
                            </span>
                          )}
                          {row.warnings.length > 0 && (
                            <span className="text-[11px] text-amber-700 block">
                              {row.warnings.join('; ')}
                            </span>
                          )}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-[11px] text-emerald-600 font-medium">
                              Campos validados com sucesso
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}

      {/* Completion Box */}
      {importResult && (
        <Card
          className={`rounded-2xl shadow-xs ${
            importResult.errors > 0
              ? 'border-amber-200 bg-amber-50/40'
              : 'border-emerald-200 bg-emerald-50/50'
          }`}
        >
          <CardContent className="p-6 text-center space-y-4">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${
                importResult.errors > 0
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {importResult.errors > 0 ? (
                <AlertTriangle className="w-8 h-8" />
              ) : (
                <CheckCircle2 className="w-8 h-8" />
              )}
            </div>

            <div>
              <h2
                className={`text-lg font-bold ${
                  importResult.errors > 0 ? 'text-amber-950' : 'text-emerald-950'
                }`}
              >
                {importResult.errors > 0
                  ? 'Importação Concluída com Alertas'
                  : 'Importação Processada com Sucesso!'}
              </h2>
              <p
                className={`text-xs mt-1 max-w-md mx-auto ${
                  importResult.errors > 0 ? 'text-amber-900' : 'text-emerald-800'
                }`}
              >
                <strong>{importResult.success} alunos</strong> importados para a base oficial da
                escola.
                {importResult.skipped > 0 && (
                  <span className="text-teal-900 font-semibold block sm:inline">
                    {' '}
                    • {importResult.skipped} duplicados ignorados automaticamente.
                  </span>
                )}
                {importResult.warnings > 0 && ` ${importResult.warnings} com avisos mantidos.`}
                {importResult.errors > 0 && (
                  <span className="block mt-1 font-semibold text-rose-700">
                    {importResult.errors} registro(s) não puderam ser importados.
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                onClick={() => {
                  setRows([])
                  setFile(null)
                  setImportResult(null)
                }}
                variant="outline"
                className="text-xs h-9 bg-white"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Nova Importação
              </Button>
              <Button
                onClick={() => navigate('/alunos')}
                className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-bold"
              >
                <GraduationCap className="w-4 h-4 mr-1.5" />
                Ver Alunos Cadastrados
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Seção: Gerenciar dados importados */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200/80 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Layers className="w-4 h-4 text-teal-600" />
              <span>Gerenciar dados importados</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Consulte a quantidade de registros por base e limpe dados importados do seu time de
              uma vez quando necessário
            </p>
          </div>

          <Button
            onClick={loadCounts}
            disabled={loadingCounts}
            variant="ghost"
            size="sm"
            className="h-8 text-xs text-slate-600 hover:text-slate-900 font-medium self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loadingCounts ? 'animate-spin' : ''}`} />
            <span>Atualizar contagens</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card Alunos */}
          <Card className="rounded-2xl border-slate-200/80 shadow-xs hover:border-teal-200 transition-all flex flex-col justify-between">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200/60 text-teal-700 flex items-center justify-center">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  Coleção students
                </span>
              </div>
              <CardTitle className="text-sm font-bold text-slate-900 mt-2">
                Alunos Matriculados
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Base oficial de alunos importados ou cadastrados na escola
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-0">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-600 font-medium">Registros no seu time:</span>
                <span className="text-lg font-black text-slate-900">
                  {loadingCounts ? '…' : counts.students}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={() => navigate('/alunos')}
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs text-slate-700 font-semibold"
                >
                  Ver alunos
                </Button>
                <Button
                  onClick={() => setDeleteModalCategory('students')}
                  disabled={counts.students === 0 || loadingCounts}
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 font-semibold flex items-center gap-1.5"
                  title="Excluir todos os alunos da base"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar base</span>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Card Famílias Fundadoras */}
          <Card className="rounded-2xl border-slate-200/80 shadow-xs hover:border-amber-200 transition-all flex flex-col justify-between">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/60 text-amber-600 flex items-center justify-center">
                  <Crown className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  Coleção founding_families
                </span>
              </div>
              <CardTitle className="text-sm font-bold text-slate-900 mt-2">
                Famílias Fundadoras
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Pioneiros com tiers e descontos contratuais cadastrados
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-0">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-600 font-medium">Registros no seu time:</span>
                <span className="text-lg font-black text-slate-900">
                  {loadingCounts ? '…' : counts.foundingFamilies}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={() => navigate('/familias-fundadoras')}
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs text-slate-700 font-semibold"
                >
                  Ver famílias
                </Button>
                <Button
                  onClick={() => setDeleteModalCategory('founding_families')}
                  disabled={counts.foundingFamilies === 0 || loadingCounts}
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 font-semibold flex items-center gap-1.5"
                  title="Excluir todas as famílias fundadoras da base"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar base</span>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Card Aniversários */}
          <Card className="rounded-2xl border-slate-200/80 shadow-xs hover:border-pink-200 transition-all flex flex-col justify-between">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-pink-50 border border-pink-200/60 text-pink-600 flex items-center justify-center">
                  <Cake className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  Coleção birthdays
                </span>
              </div>
              <CardTitle className="text-sm font-bold text-slate-900 mt-2">
                Central de Aniversários
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Calendário e registros para felicitações escolares
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-0">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-600 font-medium">Registros no seu time:</span>
                <span className="text-lg font-black text-slate-900">
                  {loadingCounts ? '…' : counts.birthdays}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={() => navigate('/aniversarios')}
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs text-slate-700 font-semibold"
                >
                  Ver aniversários
                </Button>
                <Button
                  onClick={() => setDeleteModalCategory('birthdays')}
                  disabled={counts.birthdays === 0 || loadingCounts}
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300 font-semibold flex items-center gap-1.5"
                  title="Excluir todos os aniversariantes da base"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar base</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Confirmação de Exclusão em Massa */}
      <Dialog
        open={Boolean(deleteModalCategory)}
        onOpenChange={(open) => !open && !clearing && setDeleteModalCategory(null)}
      >
        <DialogContent className="max-w-md p-6 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <DialogTitle className="text-base font-bold text-slate-900">
              {getDeleteModalInfo().title}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 leading-relaxed">
              {getDeleteModalInfo().description}
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200/80 text-xs text-amber-900 flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Apenas os dados vinculados à sua escola (<strong>{team?.name || 'Seu Time'}</strong>)
              serão excluídos.
            </span>
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={clearing}
              onClick={() => setDeleteModalCategory(null)}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={clearing}
              onClick={handleConfirmDeleteAll}
              className="h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{clearing ? 'Excluindo registros…' : getDeleteModalInfo().btnLabel}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Importation
