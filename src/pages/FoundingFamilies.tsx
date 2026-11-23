import React, { useState, useEffect, useMemo } from 'react'
import * as XLSX from 'xlsx'
import {
  Crown,
  Search,
  Plus,
  Upload,
  Download,
  Phone,
  Edit2,
  Trash2,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Users,
  Percent,
  Sparkles,
  ArrowUpDown,
  Filter,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { foundingFamiliesService } from '@/services/crm'
import { normalizarTexto } from '@/lib/texto'
import {
  FOUNDING_FAMILY_DISCOUNTS,
  type FoundingFamily,
  type FoundingFamilyTier,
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
  DialogDescription,
} from '@/components/ui/dialog'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

interface ParsedFamilyImportRow {
  index: number
  raw: Record<string, any>
  status: 'valid' | 'warning' | 'error'
  errors: string[]
  data?: Partial<FoundingFamily>
}

export const FoundingFamilies: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [families, setFamilies] = useState<FoundingFamily[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedTierFilter, setSelectedTierFilter] = useState<'ALL' | FoundingFamilyTier>('ALL')

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [editingFamily, setEditingFamily] = useState<FoundingFamily | null>(null)
  const [deleteFamilyId, setDeleteFamilyId] = useState<string | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)

  // Form states
  const [formTier, setFormTier] = useState<FoundingFamilyTier>('A')
  const [formMotherName, setFormMotherName] = useState('')
  const [formMotherPhone, setFormMotherPhone] = useState('')
  const [formFatherName, setFormFatherName] = useState('')
  const [formFatherPhone, setFormFatherPhone] = useState('')
  const [formNotes, setFormNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Import states
  const [importRows, setImportRows] = useState<ParsedFamilyImportRow[]>([])
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importing, setImporting] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const list = await foundingFamiliesService.getByTeam(team.id)
      setFamilies(list)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar a lista de Famílias Fundadoras.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  const openCreateModal = () => {
    setEditingFamily(null)
    setFormTier('A')
    setFormMotherName('')
    setFormMotherPhone('')
    setFormFatherName('')
    setFormFatherPhone('')
    setFormNotes('')
    setCreateModalOpen(true)
  }

  const openEditModal = (fam: FoundingFamily) => {
    setEditingFamily(fam)
    setFormTier(fam.tier || 'A')
    setFormMotherName(fam.mother_name || '')
    setFormMotherPhone(fam.mother_phone || '')
    setFormFatherName(fam.father_name || '')
    setFormFatherPhone(fam.father_phone || '')
    setFormNotes(fam.notes || '')
    setCreateModalOpen(true)
  }

  const handleSaveFamily = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team) return

    setSubmitting(true)
    try {
      if (editingFamily) {
        const updated = await foundingFamiliesService.update(editingFamily.id, {
          tier: formTier,
          mother_name: formMotherName.trim() || '',
          mother_phone: formMotherPhone.trim() || '',
          father_name: formFatherName.trim() || '',
          father_phone: formFatherPhone.trim() || '',
          notes: formNotes.trim() || '',
        })
        setFamilies((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))
        toast({
          title: 'Família atualizada',
          description: 'Os dados foram atualizados com sucesso.',
        })
      } else {
        const created = await foundingFamiliesService.create({
          team: team.id,
          tier: formTier,
          mother_name: formMotherName.trim() || '',
          mother_phone: formMotherPhone.trim() || '',
          father_name: formFatherName.trim() || '',
          father_phone: formFatherPhone.trim() || '',
          notes: formNotes.trim() || '',
        })
        setFamilies((prev) => [created, ...prev])
        toast({
          title: 'Família cadastrada',
          description: 'Família Fundadora adicionada com sucesso.',
        })
      }
      setCreateModalOpen(false)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar família',
        description: 'Verifique os dados e tente novamente.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteFamily = async () => {
    if (!deleteFamilyId) return
    try {
      await foundingFamiliesService.delete(deleteFamilyId)
      setFamilies((prev) => prev.filter((f) => f.id !== deleteFamilyId))
      setDeleteFamilyId(null)
      toast({
        title: 'Registro removido',
        description: 'A família fundadora foi excluída da base.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Não foi possível excluir o registro.',
      })
    }
  }

  // Export to Excel
  const handleExportExcel = () => {
    const dataToExport = filteredFamilies.map((fam) => {
      const tierInfo = FOUNDING_FAMILY_DISCOUNTS[fam.tier] || FOUNDING_FAMILY_DISCOUNTS.A
      return {
        Plano: fam.tier,
        'Desconto (%)': `${tierInfo.discountPercent}%`,
        Mãe: fam.mother_name || '',
        'Telefone Mãe': fam.mother_phone || '',
        Pai: fam.father_name || '',
        'Telefone Pai': fam.father_phone || '',
        Observações: fam.notes || '',
      }
    })

    const worksheet = XLSX.utils.json_to_sheet(dataToExport)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Familias Fundadoras')
    XLSX.writeFile(workbook, `familias_fundadoras_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  // Download template
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        Plano: 'A',
        Mãe: 'Juliana Silva Ramos',
        Telefone: '(11) 98123-4568',
        Pai: 'Rodrigo Ramos',
        Telefone_1: '(11) 98123-4567',
        Observações: 'Família fundadora pioneira desde a inauguração',
      },
      {
        Plano: 'B',
        Mãe: 'Fernanda Vasconcelos',
        Telefone: '(11) 97123-8800',
        Pai: 'Marcelo Costa',
        Telefone_1: '(11) 97123-8899',
        Observações: '2 filhos matriculados',
      },
      {
        Plano: 'C',
        Mãe: 'Ana Paula Rocha',
        Telefone: '(11) 96111-2233',
        Pai: 'Carlos Eduardo Rocha',
        Telefone_1: '(11) 96111-4455',
        Observações: '',
      },
    ]

    const worksheet = XLSX.utils.json_to_sheet(templateData)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Modelo Importação')
    XLSX.writeFile(workbook, 'modelo_familias_fundadoras.xlsx')
  }

  // Parse Excel / CSV for Import
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportFile(file)

    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const buffer = event.target?.result as ArrayBuffer
        const workbook = XLSX.read(buffer, { type: 'array' })
        const sheetName = workbook.SheetNames[0]
        if (!sheetName) throw new Error('Planilha sem abas.')

        const worksheet = workbook.Sheets[sheetName]
        // Read as raw json with headers
        const rawJson = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, {
          defval: '',
          raw: false,
        })

        if (rawJson.length === 0) {
          toast({
            variant: 'destructive',
            title: 'Arquivo vazio',
            description: 'Nenhum registro encontrado no arquivo.',
          })
          return
        }

        const parsed: ParsedFamilyImportRow[] = []

        rawJson.forEach((row, idx) => {
          // Normalize column keys
          const keys = Object.keys(row)
          let planoVal = ''
          let motherNameVal = ''
          let motherPhoneVal = ''
          let fatherNameVal = ''
          let fatherPhoneVal = ''
          let notesVal = ''

          // Track phones in order of appearance
          const phoneValues: string[] = []

          keys.forEach((k) => {
            const rawKey = k.trim()
            const cleanKey = rawKey
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
            const val = String(row[k] ?? '').trim()

            if (cleanKey === 'plano' || cleanKey === 'tier' || cleanKey === 'categoria') {
              planoVal = val
            } else if (
              cleanKey === 'mae' ||
              cleanKey === 'nome mae' ||
              cleanKey === 'nome da mae' ||
              cleanKey === 'mother_name' ||
              cleanKey === 'mae_nome'
            ) {
              motherNameVal = val
            } else if (
              cleanKey === 'pai' ||
              cleanKey === 'nome pai' ||
              cleanKey === 'nome do pai' ||
              cleanKey === 'father_name' ||
              cleanKey === 'pai_nome'
            ) {
              fatherNameVal = val
            } else if (
              cleanKey === 'observacoes' ||
              cleanKey === 'obs' ||
              cleanKey === 'notas' ||
              cleanKey === 'notes'
            ) {
              notesVal = val
            } else if (
              cleanKey.includes('telefone') ||
              cleanKey.includes('celular') ||
              cleanKey.includes('phone') ||
              cleanKey.includes('tel')
            ) {
              // Check if specific for father/mother
              if (cleanKey.includes('mae') || cleanKey.includes('mother')) {
                motherPhoneVal = val
              } else if (cleanKey.includes('pai') || cleanKey.includes('father')) {
                fatherPhoneVal = val
              } else {
                phoneValues.push(val)
              }
            }
          })

          // Assign duplicate "Telefone" columns if not explicitly named
          if (!motherPhoneVal && phoneValues.length > 0) {
            motherPhoneVal = phoneValues[0] || ''
          }
          if (!fatherPhoneVal && phoneValues.length > 1) {
            fatherPhoneVal = phoneValues[1] || ''
          }

          // Normalize Tier
          let tier: FoundingFamilyTier = 'A'
          const normPlano = planoVal.toUpperCase().trim()
          if (normPlano.includes('B')) tier = 'B'
          else if (normPlano.includes('C')) tier = 'C'
          else tier = 'A'

          const errors: string[] = []
          if (!motherNameVal && !fatherNameVal) {
            errors.push('Informe ao menos o nome da mãe ou do pai')
          }

          const hasAnyContent =
            planoVal ||
            motherNameVal ||
            motherPhoneVal ||
            fatherNameVal ||
            fatherPhoneVal ||
            notesVal
          if (!hasAnyContent) return

          parsed.push({
            index: idx + 1,
            raw: row,
            status: errors.length > 0 ? 'error' : 'valid',
            errors,
            data: {
              tier,
              mother_name: motherNameVal,
              mother_phone: motherPhoneVal,
              father_name: fatherNameVal,
              father_phone: fatherPhoneVal,
              notes: notesVal,
            },
          })
        })

        setImportRows(parsed)
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'Erro ao processar arquivo',
          description: err.message || 'Verifique o formato da planilha.',
        })
      }
    }

    reader.readAsArrayBuffer(file)
  }

  const handleExecuteImport = async () => {
    if (!team) return
    const validOnes = importRows.filter((r) => r.status === 'valid' && r.data)
    if (validOnes.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nenhum registro válido',
        description: 'Corrija os erros na tabela antes de importar.',
      })
      return
    }

    setImporting(true)
    try {
      const payload = validOnes.map((r) => r.data!)
      const res = await foundingFamiliesService.importBatch(team.id, payload)

      if (res.errors > 0) {
        toast({
          variant: 'destructive',
          title: 'Importação concluída com avisos',
          description: `${res.success} importados • ${res.skipped} duplicados ignorados • ${res.errors} não importados.`,
        })
      } else if (res.skipped > 0) {
        toast({
          title: 'Importação concluída com duplicados',
          description: `${res.success} famílias fundadoras importadas • ${res.skipped} duplicadas ignoradas.`,
        })
      } else {
        toast({
          title: 'Importação concluída!',
          description: `${res.success} famílias fundadoras importadas com sucesso.`,
        })
      }

      setImportModalOpen(false)
      setImportRows([])
      setImportFile(null)
      loadData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro na importação',
        description: 'Falha ao salvar os registros.',
      })
    } finally {
      setImporting(false)
    }
  }

  // Filtered list
  const filteredFamilies = useMemo(() => {
    return families.filter((f) => {
      // Tier filter
      if (selectedTierFilter !== 'ALL' && f.tier !== selectedTierFilter) {
        return false
      }
      // Search query — SEM ACENTO (regra geral): nome ignorando acentos/caixa
      // (normalizarTexto, src/lib/texto.ts).
      if (searchQuery.trim()) {
        const q = normalizarTexto(searchQuery)
        const motherMatch = normalizarTexto(f.mother_name || '').includes(q)
        const fatherMatch = normalizarTexto(f.father_name || '').includes(q)
        const motherPhoneMatch = f.mother_phone?.includes(q)
        const fatherPhoneMatch = f.father_phone?.includes(q)
        const notesMatch = normalizarTexto(f.notes || '').includes(q)
        return motherMatch || fatherMatch || motherPhoneMatch || fatherPhoneMatch || notesMatch
      }
      return true
    })
  }, [families, selectedTierFilter, searchQuery])

  // Count stats
  const countA = families.filter((f) => f.tier === 'A').length
  const countB = families.filter((f) => f.tier === 'B').length
  const countC = families.filter((f) => f.tier === 'C').length

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-500" />
            <span>Famílias Fundadoras</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gestão das famílias pioneiras da instituição com tiers de benefício e descontos
            contratuais
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={openCreateModal}
            size="sm"
            className="h-8.5 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Família</span>
          </Button>

          <Button
            onClick={() => {
              setImportRows([])
              setImportFile(null)
              setImportModalOpen(true)
            }}
            size="sm"
            variant="outline"
            className="h-8.5 text-xs text-slate-700 font-semibold rounded-xl border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-teal-600" />
            <span>Importar Excel</span>
          </Button>

          <Button
            onClick={handleExportExcel}
            size="sm"
            variant="outline"
            className="h-8.5 text-xs text-slate-700 font-semibold rounded-xl border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span>Exportar .xlsx</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards / Tier Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total de Famílias
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-slate-900">{families.length}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Famílias fundadoras cadastradas</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              Tier A (15% Desconto)
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-black text-xs">
              A
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-emerald-800">{countA}</div>
            <p className="text-[11px] text-emerald-600 mt-0.5">Benefício máximo concedido</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-blue-200/80 bg-blue-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
              Tier B (10% Desconto)
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-black text-xs">
              B
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-blue-800">{countB}</div>
            <p className="text-[11px] text-blue-600 mt-0.5">Benefício intermediário</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-amber-200/80 bg-amber-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
              Tier C (5% Desconto)
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-black text-xs">
              C
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-amber-800">{countC}</div>
            <p className="text-[11px] text-amber-600 mt-0.5">Benefício inicial</p>
          </div>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por mãe, pai, telefone ou observações..."
            className="pl-8.5 h-9 text-xs bg-slate-50 border-slate-200"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 font-medium flex items-center gap-1">
            <Filter className="w-3.5 h-3.5" />
            Tier:
          </span>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {(['ALL', 'A', 'B', 'C'] as const).map((tierOpt) => {
              const active = selectedTierFilter === tierOpt
              return (
                <button
                  key={tierOpt}
                  onClick={() => setSelectedTierFilter(tierOpt)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                    active
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tierOpt === 'ALL' ? 'Todos' : `Tier ${tierOpt}`}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Famílias Cadastradas ({filteredFamilies.length})
          </span>
        </div>

        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 w-[160px]">
                Tier / Desconto
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Mãe & Telefone
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Pai & Telefone
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Observações</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right w-[110px]">
                Ações
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-10 text-xs text-slate-400">
                  Carregando famílias fundadoras…
                </TableCell>
              </TableRow>
            ) : filteredFamilies.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-12 text-xs text-slate-400">
                  Nenhuma família fundadora encontrada com os filtros selecionados.
                </TableCell>
              </TableRow>
            ) : (
              filteredFamilies.map((fam) => {
                const tierInfo = FOUNDING_FAMILY_DISCOUNTS[fam.tier] || FOUNDING_FAMILY_DISCOUNTS.A

                return (
                  <TableRow key={fam.id} className="hover:bg-slate-50/60 transition-colors">
                    <TableCell className="py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${tierInfo.badgeColor} inline-flex items-center gap-1.5`}
                        >
                          <Crown className="w-3.5 h-3.5" />
                          <span>Tier {fam.tier}</span>
                          <span className="font-mono text-[11px] opacity-90">
                            (-{tierInfo.discountPercent}%)
                          </span>
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="py-3.5 text-xs">
                      <span className="font-bold text-slate-900 block">
                        {fam.mother_name || 'Não informado'}
                      </span>
                      {fam.mother_phone ? (
                        <span className="text-[11px] text-slate-500 font-mono inline-flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {fam.mother_phone}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 block">-</span>
                      )}
                    </TableCell>

                    <TableCell className="py-3.5 text-xs">
                      <span className="font-bold text-slate-900 block">
                        {fam.father_name || 'Não informado'}
                      </span>
                      {fam.father_phone ? (
                        <span className="text-[11px] text-slate-500 font-mono inline-flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {fam.father_phone}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 block">-</span>
                      )}
                    </TableCell>

                    <TableCell className="py-3.5 text-xs text-slate-600 max-w-xs">
                      <span className="line-clamp-2">{fam.notes || '-'}</span>
                    </TableCell>

                    <TableCell className="py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditModal(fam)}
                          className="h-7 w-7 p-0 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg"
                          title="Editar"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteFamilyId(fam.id)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* MODAL CRIAR / EDITAR FAMÍLIA */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-500" />
              {editingFamily ? 'Editar Família Fundadora' : 'Nova Família Fundadora'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cadastre os dados dos responsáveis e defina o Tier de desconto aplicável.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveFamily} className="p-6 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Tier do Plano & Desconto
              </Label>
              <Select
                value={formTier}
                onValueChange={(val: FoundingFamilyTier) => setFormTier(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="A">Tier A — 15% de Desconto (Pioneiros Fundadores)</SelectItem>
                  <SelectItem value="B">Tier B — 10% de Desconto (Segunda Rodada)</SelectItem>
                  <SelectItem value="C">Tier C — 5% de Desconto (Terceira Rodada)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome da Mãe</Label>
                <Input
                  value={formMotherName}
                  onChange={(e) => setFormMotherName(e.target.value)}
                  placeholder="Ex: Juliana Ramos"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Telefone / WhatsApp Mãe
                </Label>
                <Input
                  value={formMotherPhone}
                  onChange={(e) => setFormMotherPhone(e.target.value)}
                  placeholder="(11) 98123-4568"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome do Pai</Label>
                <Input
                  value={formFatherName}
                  onChange={(e) => setFormFatherName(e.target.value)}
                  placeholder="Ex: Rodrigo Ramos"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Telefone / WhatsApp Pai
                </Label>
                <Input
                  value={formFatherPhone}
                  onChange={(e) => setFormFatherPhone(e.target.value)}
                  placeholder="(11) 98123-4567"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações</Label>
              <Textarea
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Detalhes sobre a adesão, filhos vinculados, histórico..."
                className="text-xs min-h-[70px]"
              />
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
                disabled={submitting}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                {submitting
                  ? 'Salvando…'
                  : editingFamily
                    ? 'Salvar Alterações'
                    : 'Cadastrar Família'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL CONFIRMAÇÃO EXCLUSÃO */}
      <Dialog
        open={Boolean(deleteFamilyId)}
        onOpenChange={(open) => !open && setDeleteFamilyId(null)}
      >
        <DialogContent className="max-w-sm p-5 rounded-2xl shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Confirmar exclusão
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tem certeza que deseja remover esta família fundadora? Esta ação não pode ser
              desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteFamilyId(null)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteFamily}
              className="text-xs"
            >
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL IMPORTAÇÃO ESPECÍFICA DE EXCEL */}
      <Dialog open={importModalOpen} onOpenChange={setImportModalOpen}>
        <DialogContent className="max-w-3xl p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-teal-600" />
              Importação de Famílias Fundadoras (Excel)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Importe a planilha contendo as colunas:{' '}
              <strong>Plano | Mãe | Telefone | Pai | Telefone</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between bg-teal-50/50 p-3.5 rounded-xl border border-teal-100 text-xs">
              <div className="flex items-center gap-2 text-teal-900">
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                <span>
                  O sistema mapeia automaticamente Plano (A/B/C) → Tier e trata colunas duplicadas
                  de telefone.
                </span>
              </div>
              <Button
                onClick={handleDownloadTemplate}
                size="sm"
                variant="outline"
                className="h-7 text-[11px] border-teal-200 text-teal-800 bg-white hover:bg-teal-50 font-semibold"
              >
                <Download className="w-3 h-3 mr-1" />
                Baixar Modelo
              </Button>
            </div>

            {/* Upload area */}
            <label className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-2xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer bg-slate-50/60 hover:bg-teal-50/30 transition-all">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <div className="w-10 h-10 rounded-xl bg-teal-100/80 text-teal-700 flex items-center justify-center">
                <Upload className="w-5 h-5" />
              </div>
              <span className="text-xs font-bold text-slate-800">
                {importFile ? importFile.name : 'Clique para selecionar a planilha Excel (.xlsx)'}
              </span>
              <span className="text-[11px] text-slate-400">
                Suporte nativo para cabeçalhos com colunas duplicadas de telefone
              </span>
            </label>

            {/* Preview table */}
            {importRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Pré-visualização ({importRows.length} linhas lidas)
                  </span>
                  <span className="text-xs text-emerald-700 font-semibold">
                    {importRows.filter((r) => r.status === 'valid').length} válidas para inclusão
                  </span>
                </div>

                <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl">
                  <Table>
                    <TableHeader className="bg-slate-50 sticky top-0">
                      <TableRow>
                        <TableHead className="text-xs font-bold py-2.5">Status</TableHead>
                        <TableHead className="text-xs font-bold py-2.5">Tier</TableHead>
                        <TableHead className="text-xs font-bold py-2.5">Mãe & Telefone</TableHead>
                        <TableHead className="text-xs font-bold py-2.5">Pai & Telefone</TableHead>
                        <TableHead className="text-xs font-bold py-2.5">Observações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {importRows.map((row) => (
                        <TableRow
                          key={row.index}
                          className={row.status === 'error' ? 'bg-rose-50/50' : 'hover:bg-slate-50'}
                        >
                          <TableCell className="py-2 text-xs">
                            {row.status === 'valid' ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                Válido
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                                Erro
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="py-2 text-xs font-bold">
                            Tier {row.data?.tier}
                          </TableCell>
                          <TableCell className="py-2 text-xs">
                            <span className="font-semibold block">
                              {row.data?.mother_name || '-'}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {row.data?.mother_phone || ''}
                            </span>
                          </TableCell>
                          <TableCell className="py-2 text-xs">
                            <span className="font-semibold block">
                              {row.data?.father_name || '-'}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {row.data?.father_phone || ''}
                            </span>
                          </TableCell>
                          <TableCell className="py-2 text-xs text-slate-600 max-w-[140px] truncate">
                            {row.data?.notes || '-'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setImportModalOpen(false)}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleExecuteImport}
              disabled={importing || importRows.filter((r) => r.status === 'valid').length === 0}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              {importing ? 'Importando…' : `Confirmar e Importar Famílias`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default FoundingFamilies
