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
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { studentService, schoolStructureService } from '@/services/crm'
import {
  calculateGradeFromDob,
  type Student,
  type SchoolGrade,
  type SchoolShift,
  type StudentPlan,
} from '@/types/crm'
import { Button } from '@/components/ui/button'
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
  studentData?: Partial<Student>
}

export const Importation: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [parsing, setParsing] = useState(false)
  const [rows, setRows] = useState<ParsedStudentRow[]>([])
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{
    success: number
    warnings: number
    errors: number
  } | null>(null)

  useEffect(() => {
    if (team) {
      schoolStructureService
        .getGradesByTeam(team.id)
        .then((gr) => setGrades(gr))
        .catch(() => {})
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
      const serie = rowObj['serie'] || rowObj['série'] || rowObj['grade'] || rowObj['ano'] || ''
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

      if (!serie) {
        errors.push('Série é obrigatória')
      }

      if (email && !email.includes('@')) {
        errors.push('E-mail em formato inválido')
      }

      // Check DOB vs Grade calculation using cutoff rule (31/03)
      let isCutoffDivergence = false
      let calculatedGrade = ''
      if (dob) {
        calculatedGrade = calculateGradeFromDob(dob, anoLetivo, grades)
        if (
          calculatedGrade &&
          serie &&
          calculatedGrade.toLowerCase().trim() !== serie.toLowerCase().trim()
        ) {
          isCutoffDivergence = true
          warnings.push(`Data de nascimento sugere ${calculatedGrade}, mas foi informado ${serie}`)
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
        studentData: {
          full_name: nomeAluno,
          date_of_birth: dob || undefined,
          grade: serie,
          class: rowObj['turma'] || 'Turma A',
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
            ? `Exceção de importação: Idade sugere ${calculatedGrade}, informado ${serie}`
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
    try {
      const payload = validRows.map((r) => r.studentData!)
      const res = await studentService.importBatch(team.id, payload)

      const warningCount = rows.filter((r) => r.status === 'warning').length
      const errorCount = rows.filter((r) => r.status === 'error').length

      setImportResult({
        success: res.success,
        warnings: warningCount,
        errors: errorCount,
      })

      toast({
        title: 'Importação concluída!',
        description: `${res.success} alunos importados com sucesso.`,
      })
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

  const validCount = rows.filter((r) => r.status === 'valid').length
  const warningCount = rows.filter((r) => r.status === 'warning').length
  const errorCount = rows.filter((r) => r.status === 'error').length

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
                    ? 'Importando…'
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
                              {row.studentData?.grade}
                            </span>
                            {row.studentData?.grade_override && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                Exceção
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500 block">
                            {row.studentData?.class || 'Turma A'} • {row.studentData?.shift}
                          </span>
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

      {/* Success Completion Box */}
      {importResult && (
        <Card className="rounded-2xl border-emerald-200 bg-emerald-50/50 shadow-xs">
          <CardContent className="p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h2 className="text-lg font-bold text-emerald-950">
                Importação Processada com Sucesso!
              </h2>
              <p className="text-xs text-emerald-800 mt-1 max-w-md mx-auto">
                <strong>{importResult.success} alunos</strong> foram importados com sucesso para a
                base oficial da escola. {importResult.warnings} com avisos mantidos e{' '}
                {importResult.errors} ignorados por inconsistências.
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
    </div>
  )
}

export default Importation
