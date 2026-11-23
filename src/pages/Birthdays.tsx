import React, { useState, useEffect, useMemo } from 'react'
import {
  Cake,
  Gift,
  Search,
  Plus,
  Send,
  Calendar,
  Phone,
  Edit2,
  Trash2,
  User,
  GraduationCap,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Filter,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { birthdaysService, whatsappOfficialService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import { normalizarTexto } from '@/lib/texto'
import type { BirthdayRecord } from '@/types/crm'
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
import { useToast } from '@/hooks/use-toast'

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export const Birthdays: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const currentMonthIdx = new Date().getMonth() + 1

  const [loading, setLoading] = useState(true)
  const [birthdaysList, setBirthdaysList] = useState<BirthdayRecord[]>([])
  const [selectedMonth, setSelectedMonth] = useState<number | 'ALL'>(currentMonthIdx)
  const [searchQuery, setSearchQuery] = useState('')

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [editingBirthday, setEditingBirthday] = useState<BirthdayRecord | null>(null)
  const [deleteBirthdayId, setDeleteBirthdayId] = useState<string | null>(null)
  const [whatsappModalOpen, setWhatsappModalOpen] = useState(false)
  const [selectedForWhatsApp, setSelectedForWhatsApp] = useState<BirthdayRecord | null>(null)
  const [sendingRdMessage, setSendingRdMessage] = useState(false)

  // Form states
  const [formPersonName, setFormPersonName] = useState('')
  const [formDob, setFormDob] = useState('')
  const [formParentName, setFormParentName] = useState('')
  const [formContactPhone, setFormContactPhone] = useState('')
  const [formGrade, setFormGrade] = useState('')
  const [formNotes, setFormNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const list = await birthdaysService.getByTeam(team.id)
      setBirthdaysList(list)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar aniversariantes',
        description: 'Não foi possível carregar a lista de aniversários.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  const openCreateModal = () => {
    setEditingBirthday(null)
    setFormPersonName('')
    setFormDob('')
    setFormParentName('')
    setFormContactPhone('')
    setFormGrade('')
    setFormNotes('')
    setCreateModalOpen(true)
  }

  const openEditModal = (rec: BirthdayRecord) => {
    setEditingBirthday(rec)
    setFormPersonName(rec.person_name || '')
    setFormDob(rec.date_of_birth ? rec.date_of_birth.split('T')[0] : '')
    setFormParentName(rec.parent_name || '')
    setFormContactPhone(rec.contact_phone || '')
    setFormGrade(rec.grade || '')
    setFormNotes(rec.notes || '')
    setCreateModalOpen(true)
  }

  const handleSaveBirthday = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !formPersonName.trim() || !formDob) return

    setSubmitting(true)
    try {
      if (editingBirthday) {
        const updated = await birthdaysService.update(editingBirthday.id, {
          person_name: formPersonName.trim(),
          date_of_birth: formDob,
          parent_name: formParentName.trim() || '',
          contact_phone: formContactPhone.trim() || '',
          grade: formGrade.trim() || '',
          notes: formNotes.trim() || '',
        })
        setBirthdaysList((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
        toast({
          title: 'Aniversariante atualizado',
          description: 'Registro salvo com sucesso.',
        })
      } else {
        const created = await birthdaysService.create({
          team: team.id,
          person_name: formPersonName.trim(),
          date_of_birth: formDob,
          parent_name: formParentName.trim() || '',
          contact_phone: formContactPhone.trim() || '',
          grade: formGrade.trim() || '',
          notes: formNotes.trim() || '',
        })
        setBirthdaysList((prev) => [created, ...prev])
        toast({
          title: 'Aniversariante cadastrado',
          description: 'Novo registro adicionado com sucesso.',
        })
      }
      setCreateModalOpen(false)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Verifique os dados e tente novamente.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteBirthday = async () => {
    if (!deleteBirthdayId) return
    try {
      await birthdaysService.delete(deleteBirthdayId)
      setBirthdaysList((prev) => prev.filter((b) => b.id !== deleteBirthdayId))
      setDeleteBirthdayId(null)
      toast({
        title: 'Registro excluído',
        description: 'Aniversariante removido com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Não foi possível excluir o registro.',
      })
    }
  }

  // Parse day and month helper
  const extractDayAndMonth = (dobString: string): { day: number; month: number } | null => {
    if (!dobString) return null
    const parts = dobString.split('T')[0].split('-')
    if (parts.length < 3) return null
    const m = parseInt(parts[1], 10)
    const d = parseInt(parts[2], 10)
    if (isNaN(d) || isNaN(m)) return null
    return { day: d, month: m }
  }

  // Enhanced list with day and month
  const processedBirthdays = useMemo(() => {
    return birthdaysList.map((item) => {
      const dm = extractDayAndMonth(item.date_of_birth)
      return {
        ...item,
        day: dm?.day ?? 1,
        month: dm?.month ?? 1,
      }
    })
  }, [birthdaysList])

  // Filtered by search and month
  const filteredList = useMemo(() => {
    return processedBirthdays
      .filter((item) => {
        // Month filter
        if (selectedMonth !== 'ALL' && item.month !== selectedMonth) {
          return false
        }
        // Search filter
        if (searchQuery.trim()) {
          // SEM ACENTO: nome comparado ignorando acentos/caixa (src/lib/texto.ts).
          const q = normalizarTexto(searchQuery)
          const nameMatch = normalizarTexto(item.person_name).includes(q)
          const parentMatch = normalizarTexto(item.parent_name || '').includes(q)
          const phoneMatch = item.contact_phone?.includes(q)
          const gradeMatch = normalizarTexto(item.grade || '').includes(q)
          return nameMatch || parentMatch || phoneMatch || gradeMatch
        }
        return true
      })
      .sort((a, b) => {
        if (a.month !== b.month) return a.month - b.month
        return a.day - b.day
      })
  }, [processedBirthdays, selectedMonth, searchQuery])

  // Count by current month and total
  const countCurrentMonth = useMemo(() => {
    return processedBirthdays.filter((b) => b.month === currentMonthIdx).length
  }, [processedBirthdays, currentMonthIdx])

  const openWhatsAppModal = (rec: BirthdayRecord) => {
    setSelectedForWhatsApp(rec)
    setWhatsappModalOpen(true)
  }

  const handleSendWhatsApp = async (forceWaMe = false) => {
    if (!selectedForWhatsApp) return
    const phone = selectedForWhatsApp.contact_phone?.replace(/\D/g, '')
    const personFirstName = selectedForWhatsApp.person_name.split(' ')[0]
    const parentName = selectedForWhatsApp.parent_name || 'Família'
    const rawMessage = `Olá, ${parentName}! 🎂 Toda a equipe do Colégio deseja um feliz aniversário para o(a) ${personFirstName}! Que seja um novo ano repleto de bênçãos, saúde, alegrias e muitas conquistas. É uma honra e alegria caminhar junto com vocês! ❤️🎉`

    if (!phone) {
      toast({
        variant: 'destructive',
        title: 'Telefone ausente',
        description: 'Cadastre um número de telefone com WhatsApp para enviar a mensagem.',
      })
      return
    }

    // Se o usuário solicitou explicitamente fallback wa.me
    if (forceWaMe) {
      const encodedMsg = encodeURIComponent(rawMessage)
      window.open(`https://wa.me/55${phone}?text=${encodedMsg}`, '_blank')
      toast({
        title: 'WhatsApp aberto!',
        description: `Link direto gerado para ${selectedForWhatsApp.person_name}.`,
      })
      setWhatsappModalOpen(false)
      return
    }

    setSendingRdMessage(true)
    try {
      await whatsappOfficialService.sendMessage({
        phone,
        name: selectedForWhatsApp.parent_name || selectedForWhatsApp.person_name,
        message: rawMessage,
      })

      toast({
        title: 'Mensagem enviada pelo WhatsApp Oficial! 🎉',
        description: `Felicitação entregue com sucesso pelo número oficial da escola para ${selectedForWhatsApp.person_name}.`,
      })
      setWhatsappModalOpen(false)
    } catch (err: any) {
      console.warn('Erro ao enviar pelo WhatsApp Oficial:', err)
      const errorMsg =
        err?.code === 'WHATSAPP_WINDOW_CLOSED'
          ? 'Não foi possível enviar: janela de 24h fechada no WhatsApp para este contato.'
          : err?.code === 'META_CREDENTIALS_NOT_CONFIGURED'
            ? 'Credenciais do WhatsApp Oficial da Meta ainda não configuradas.'
            : err?.message || 'Falha na conexão com WhatsApp Oficial.'

      toast({
        variant: 'destructive',
        title: 'WhatsApp Oficial: abrindo contingência',
        description: `${errorMsg} Abrindo via link direto do WhatsApp (wa.me)...`,
      })

      // Fallback automático para wa.me
      const encodedMsg = encodeURIComponent(rawMessage)
      window.open(`https://wa.me/55${phone}?text=${encodedMsg}`, '_blank')
      setWhatsappModalOpen(false)
    } finally {
      setSendingRdMessage(false)
    }
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Cake className="w-5 h-5 text-pink-500" />
            <span>Central de Aniversários</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Calendário e gestão de aniversários dos alunos e membros da comunidade escolar
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={openCreateModal}
            size="sm"
            className="h-8.5 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Aniversariante</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total de Cadastros
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-slate-900">{birthdaysList.length}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Aniversariantes na base</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-pink-200/80 bg-pink-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-pink-800 uppercase tracking-wider">
              Aniversários em {MONTH_NAMES[currentMonthIdx - 1]}
            </span>
            <div className="w-8 h-8 rounded-xl bg-pink-100 text-pink-700 flex items-center justify-center">
              <Gift className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-pink-800">{countCurrentMonth}</div>
            <p className="text-[11px] text-pink-600 mt-0.5">Celebrando neste mês atual</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-teal-200/80 bg-teal-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-teal-800 uppercase tracking-wider">
              Filtro Selecionado
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold text-xs">
              <Cake className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-teal-800">{filteredList.length}</div>
            <p className="text-[11px] text-teal-600 mt-0.5">
              {selectedMonth === 'ALL'
                ? 'Exibindo todos os meses'
                : `Exibindo mês de ${MONTH_NAMES[Number(selectedMonth) - 1]}`}
            </p>
          </div>
        </div>
      </div>

      {/* Month Selector Bar */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          <button
            onClick={() => setSelectedMonth('ALL')}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
              selectedMonth === 'ALL'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            Todos os Meses
          </button>

          {MONTH_NAMES.map((name, idx) => {
            const mNum = idx + 1
            const isCurrent = mNum === currentMonthIdx
            const isSelected = selectedMonth === mNum
            const monthCount = processedBirthdays.filter((b) => b.month === mNum).length

            return (
              <button
                key={name}
                onClick={() => setSelectedMonth(mNum)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-pink-600 text-white shadow-xs'
                    : isCurrent
                      ? 'bg-pink-50 border border-pink-200 text-pink-700 hover:bg-pink-100'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/60'
                }`}
              >
                <span>{name}</span>
                {monthCount > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-extrabold ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : isCurrent
                          ? 'bg-pink-200 text-pink-900'
                          : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {monthCount}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por aniversariante, responsável, telefone ou série..."
            className="pl-8.5 h-9 text-xs bg-slate-50 border-slate-200"
          />
        </div>

        <span className="text-xs text-slate-400 font-medium hidden sm:inline">
          Ordenado por dia do mês
        </span>
      </div>

      {/* Table of Birthdays */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
            <Cake className="w-4 h-4 text-pink-500" />
            <span>
              Aniversariantes{' '}
              {selectedMonth === 'ALL'
                ? '(Geral)'
                : `— Mês de ${MONTH_NAMES[Number(selectedMonth) - 1]}`}{' '}
              ({filteredList.length})
            </span>
          </span>
        </div>

        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 w-[80px]">
                Dia
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Nome do Aniversariante
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Série</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Responsável</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Telefone / WhatsApp
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Observações</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right w-[190px]">
                Ações
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                  Carregando aniversariantes…
                </TableCell>
              </TableRow>
            ) : filteredList.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12 text-xs text-slate-400">
                  Nenhum aniversariante encontrado neste período.
                </TableCell>
              </TableRow>
            ) : (
              filteredList.map((item) => {
                const isCurrentMonth = item.month === currentMonthIdx

                return (
                  <TableRow key={item.id} className="hover:bg-slate-50/60 transition-colors">
                    <TableCell className="py-3.5">
                      <span
                        className={`w-9 h-9 rounded-xl font-black text-xs flex items-center justify-center shadow-2xs ${
                          isCurrentMonth
                            ? 'bg-pink-100 text-pink-700 border border-pink-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {item.day}/{String(item.month).padStart(2, '0')}
                      </span>
                    </TableCell>

                    <TableCell className="py-3.5 font-bold text-xs text-slate-900">
                      <div>
                        <span>{item.person_name}</span>
                        {item.date_of_birth && (
                          <span className="text-[10px] text-slate-400 font-normal block">
                            Nasc: {formatDateBR(item.date_of_birth)}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="py-3.5 text-xs text-slate-600">
                      {item.grade ? (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                          {item.grade}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </TableCell>

                    <TableCell className="py-3.5 text-xs text-slate-700 font-medium">
                      {item.parent_name || '-'}
                    </TableCell>

                    <TableCell className="py-3.5 text-xs font-mono text-slate-600">
                      {item.contact_phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {item.contact_phone}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </TableCell>

                    <TableCell className="py-3.5 text-xs text-slate-500 max-w-xs truncate">
                      {item.notes || '-'}
                    </TableCell>

                    <TableCell className="py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          onClick={() => openWhatsAppModal(item)}
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg flex items-center gap-1 shadow-2xs px-2"
                        >
                          <Send className="w-3 h-3" />
                          <span>Parabéns</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditModal(item)}
                          className="h-7 w-7 p-0 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-lg"
                          title="Editar"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeleteBirthdayId(item.id)}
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

      {/* MODAL CRIAR / EDITAR ANIVERSARIANTE */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Cake className="w-5 h-5 text-pink-500" />
              {editingBirthday ? 'Editar Aniversariante' : 'Novo Aniversariante'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cadastre a data de nascimento e o contato do responsável para felicitações.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveBirthday} className="p-6 space-y-4">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome da Pessoa / Aluno <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={formPersonName}
                onChange={(e) => setFormPersonName(e.target.value)}
                placeholder="Ex: Pedro Henrique Assis"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Data de Nascimento <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="date"
                  value={formDob}
                  onChange={(e) => setFormDob(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Série (Opcional)</Label>
                <Input
                  value={formGrade}
                  onChange={(e) => setFormGrade(e.target.value)}
                  placeholder="Ex: 3º Ano"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome do Responsável</Label>
                <Input
                  value={formParentName}
                  onChange={(e) => setFormParentName(e.target.value)}
                  placeholder="Ex: Mariana Assis"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp</Label>
                <Input
                  value={formContactPhone}
                  onChange={(e) => setFormContactPhone(e.target.value)}
                  placeholder="(11) 98765-4321"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações</Label>
              <Textarea
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Ex: Aluno gosta de receber cartão de aniversário na turma"
                className="text-xs min-h-[60px]"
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
                {submitting ? 'Salvando…' : editingBirthday ? 'Salvar Alterações' : 'Cadastrar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL ENVIAR PARABÉNS WHATSAPP */}
      <Dialog open={whatsappModalOpen} onOpenChange={setWhatsappModalOpen}>
        <DialogContent className="max-w-md p-0 rounded-2xl shadow-2xl border-slate-200">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Gift className="w-5 h-5 text-pink-500" />
              Enviar Felicitação de Aniversário
            </DialogTitle>
          </DialogHeader>

          {selectedForWhatsApp && (
            <div className="p-6 space-y-4">
              <div className="bg-pink-50/70 p-3.5 rounded-xl border border-pink-200 text-xs space-y-1">
                <span className="font-bold text-pink-900 block text-sm">
                  {selectedForWhatsApp.person_name}
                </span>
                <span className="text-pink-700 block">
                  Responsável: {selectedForWhatsApp.parent_name || 'Família'} (
                  {selectedForWhatsApp.contact_phone || 'Sem telefone'})
                </span>
                {selectedForWhatsApp.grade && (
                  <span className="text-[11px] text-pink-600 block">
                    Série: {selectedForWhatsApp.grade}
                  </span>
                )}
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 leading-relaxed font-mono">
                "Olá, {selectedForWhatsApp.parent_name || 'Família'}! 🎂 Toda a equipe do Colégio
                deseja um feliz aniversário para o(a){' '}
                {selectedForWhatsApp.person_name.split(' ')[0]}! Que seja um novo ano repleto de
                bênçãos, saúde, alegrias e muitas conquistas. É uma honra e alegria caminhar junto
                com vocês! ❤️🎉"
              </div>

              <div className="bg-teal-50/60 p-2.5 rounded-xl border border-teal-200/80 text-[11px] text-teal-800 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                <span>
                  Disparo direto via <strong>WhatsApp Oficial da Escola (Meta Cloud API)</strong>{' '}
                  com contingência automática para link direto (wa.me).
                </span>
              </div>

              <DialogFooter className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWhatsappModalOpen(false)}
                  className="h-9 text-xs"
                >
                  Fechar
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => handleSendWhatsApp(true)}
                  disabled={sendingRdMessage}
                  className="h-9 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  title="Abrir no app/web sem usar API"
                >
                  Link wa.me
                </Button>
                <Button
                  type="button"
                  onClick={() => handleSendWhatsApp(false)}
                  disabled={sendingRdMessage}
                  className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold flex items-center justify-center gap-1.5 shadow-2xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingRdMessage ? 'Enviando WhatsApp...' : 'Enviar WhatsApp Oficial'}
                  </span>
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL CONFIRMAÇÃO EXCLUSÃO */}
      <Dialog
        open={Boolean(deleteBirthdayId)}
        onOpenChange={(open) => !open && setDeleteBirthdayId(null)}
      >
        <DialogContent className="max-w-sm p-5 rounded-2xl shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Confirmar exclusão
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tem certeza que deseja remover este aniversariante? Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteBirthdayId(null)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteBirthday}
              className="text-xs"
            >
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Birthdays
