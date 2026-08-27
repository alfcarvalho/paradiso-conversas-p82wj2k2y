import React, { useState, useEffect } from 'react'
import { UserPlus, Baby, Users, Calendar, Sparkles, Info } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService } from '@/services/crm'
import { calculateGradeFromDob, SCHOOL_GRADES } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useToast } from '@/hooks/use-toast'
import type { PipelineStage, TeamMember, SchoolShift } from '@/types/crm'

interface CreateDealModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  stages: PipelineStage[]
  members: TeamMember[]
  onDealCreated: () => void
}

export const CreateDealModal: React.FC<CreateDealModalProps> = ({
  open,
  onOpenChange,
  stages,
  members,
  onDealCreated,
}) => {
  const { user, team } = useAuth()
  const { toast } = useToast()

  // Seção 1: Criança
  const [childName, setChildName] = useState('')
  const [childDob, setChildDob] = useState('')
  const [grade, setGrade] = useState('')
  const [shift, setShift] = useState<SchoolShift>('matutino')
  const [isGradeAutoCalculated, setIsGradeAutoCalculated] = useState(false)

  // Seção 2: Responsáveis
  const [fatherName, setFatherName] = useState('')
  const [motherName, setMotherName] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')

  // Seção 3: Pipeline e Visita
  const [stageId, setStageId] = useState<string>('')
  const [ownerId, setOwnerId] = useState<string>('')
  const [visitDate, setVisitDate] = useState('')
  const [notes, setNotes] = useState('')

  const [loading, setLoading] = useState(false)

  // Auto-fill defaults
  useEffect(() => {
    if (open) {
      if (stages.length > 0 && !stageId) {
        setStageId(stages[0].id)
      }
      if (user && !ownerId) {
        setOwnerId(user.id)
      }
    }
  }, [open, stages, user])

  // Handle auto-grade calculation on DOB change
  const handleDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setChildDob(val)
    if (val) {
      const calculated = calculateGradeFromDob(val)
      if (calculated) {
        setGrade(calculated)
        setIsGradeAutoCalculated(true)
      }
    }
  }

  // Auto-fill Responsável Principal suggestion
  const handleMotherNameChange = (val: string) => {
    setMotherName(val)
    if (!contactName && val) {
      setContactName(val)
    }
  }

  const handleFatherNameChange = (val: string) => {
    setFatherName(val)
    if (!contactName && !motherName && val) {
      setContactName(val)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team) return
    if (!childName.trim() && !contactName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Campos obrigatórios',
        description: 'Informe o nome da criança ou do responsável principal.',
      })
      return
    }

    // Auto title: Família <Sobrenome/Nome> (<Nome da Criança>)
    const mainName = childName.trim() || contactName.trim()
    const familyTitle = `Família ${contactName.trim().split(' ').slice(-1)[0] || mainName.split(' ')[0]} (${mainName})`

    setLoading(true)
    try {
      await dealService.createDeal({
        team: team.id,
        title: familyTitle,
        company: '', // Hidden/empty for school context
        value: 0,
        child_name: childName.trim() || undefined,
        child_dob: childDob ? new Date(childDob).toISOString() : undefined,
        grade: grade || undefined,
        shift: shift || 'matutino',
        father_name: fatherName.trim() || undefined,
        mother_name: motherName.trim() || undefined,
        contact_name: contactName.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        stage: stageId || stages[0]?.id,
        owner: ownerId || user?.id,
        visit_date: visitDate ? new Date(visitDate).toISOString() : undefined,
        notes: notes.trim() || undefined,
      })

      toast({
        title: 'Família cadastrada!',
        description: `"${familyTitle}" foi adicionada ao funil de captação.`,
      })

      // Reset
      setChildName('')
      setChildDob('')
      setGrade('')
      setShift('matutino')
      setIsGradeAutoCalculated(false)
      setFatherName('')
      setMotherName('')
      setContactName('')
      setContactPhone('')
      setContactEmail('')
      setVisitDate('')
      setNotes('')

      onDealCreated()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao cadastrar',
        description: err.message || 'Não foi possível cadastrar a família.',
      })
    } finally {
      setLoading(false)
    }
  }

  // Selected stage object
  const currentStage = stages.find((s) => s.id === stageId)
  const isVisitRelevant =
    currentStage && !currentStage.name.toLowerCase().includes('contato inicial')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border-slate-200">
        <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Baby className="w-5 h-5 text-teal-600" />
            Cadastrar Nova Família Interessada
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* SEÇÃO 1: DADOS DA CRIANÇA */}
          <div className="space-y-3.5 bg-slate-50/50 p-4 rounded-xl border border-slate-200/80">
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
              <Baby className="w-4 h-4 text-teal-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Seção 1: Dados da Criança
              </h3>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome completo da criança <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                placeholder="Ex: Lucas Silva Santos"
                required
                className="h-9 text-sm bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Nascimento</Label>
                <Input
                  type="date"
                  value={childDob}
                  onChange={handleDobChange}
                  className="h-9 text-sm bg-white"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">Série</Label>
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex items-center gap-1 text-[11px] text-teal-600 font-medium cursor-help">
                          <Info className="w-3 h-3" />
                          Auto (31/03)
                        </span>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs text-xs">
                        Calculado automaticamente pela data de nascimento (data de corte 31 de
                        março). Você pode alterar se necessário.
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Select
                  value={grade}
                  onValueChange={(val) => {
                    setGrade(val)
                    setIsGradeAutoCalculated(false)
                  }}
                >
                  <SelectTrigger className="h-9 text-xs bg-white">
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

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                <Select value={shift} onValueChange={(v: SchoolShift) => setShift(v)}>
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino</SelectItem>
                    <SelectItem value="vespertino">Vespertino</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* SEÇÃO 2: DADOS DOS RESPONSÁVEIS */}
          <div className="space-y-3.5 bg-slate-50/50 p-4 rounded-xl border border-slate-200/80">
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
              <Users className="w-4 h-4 text-teal-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Seção 2: Dados dos Responsáveis
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome do Pai</Label>
                <Input
                  value={fatherName}
                  onChange={(e) => handleFatherNameChange(e.target.value)}
                  placeholder="Nome completo do pai"
                  className="h-9 text-sm bg-white"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nome da Mãe</Label>
                <Input
                  value={motherName}
                  onChange={(e) => handleMotherNameChange(e.target.value)}
                  placeholder="Nome completo da mãe"
                  className="h-9 text-sm bg-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Responsável Principal (para contato) <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Ex: Mariana Silva"
                required
                className="h-9 text-sm bg-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp</Label>
                <Input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="(11) 98765-4321"
                  className="h-9 text-sm bg-white"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">E-mail</Label>
                <Input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="email@exemplo.com.br"
                  className="h-9 text-sm bg-white"
                />
              </div>
            </div>
          </div>

          {/* SEÇÃO 3: PIPELINE E VISITA */}
          <div className="space-y-3.5 bg-slate-50/50 p-4 rounded-xl border border-slate-200/80">
            <div className="flex items-center gap-2 pb-1 border-b border-slate-200">
              <Calendar className="w-4 h-4 text-teal-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Seção 3: Pipeline e Visita
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Etapa atual */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Etapa Atual</Label>
                <Select value={stageId} onValueChange={setStageId}>
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione a etapa" />
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: s.color }}
                          />
                          <span>{s.name}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Responsável pelo atendimento */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Responsável pelo Atendimento
                </Label>
                <Select value={ownerId} onValueChange={setOwnerId}>
                  <SelectTrigger className="h-9 text-xs bg-white">
                    <SelectValue placeholder="Selecione o responsável" />
                  </SelectTrigger>
                  <SelectContent>
                    {members.map((m) => (
                      <SelectItem key={m.user} value={m.user}>
                        {m.expand?.user?.name || m.expand?.user?.email || 'Membro'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Data da visita (quando for Visita Agendada ou posterior) */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>Data e Horário da Visita</span>
                {isVisitRelevant && (
                  <span className="text-[11px] text-teal-600 font-medium">
                    Importante para acompanhamento
                  </span>
                )}
              </Label>
              <Input
                type="datetime-local"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="h-9 text-sm bg-white"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações Iniciais</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Como a família conheceu a escola, interesses específicos, dúvidas..."
                className="text-xs resize-none bg-white"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold shadow-xs"
            >
              {loading ? 'Cadastrando…' : 'Cadastrar Família'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default CreateDealModal
