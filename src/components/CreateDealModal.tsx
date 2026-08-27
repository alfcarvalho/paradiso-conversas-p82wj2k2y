import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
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
  Baby,
  Users,
  GraduationCap,
  Calendar,
  Phone,
  Mail,
  Sparkles,
  Layers,
  HeartHandshake,
  Share2,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, schoolStructureService } from '@/services/crm'
import {
  calculateGradeFromDob,
  validateStudentGradeDob,
  SCHOOL_GRADES,
  LEAD_ORIGIN_LABELS,
  type PipelineStage,
  type SchoolShift,
  type SchoolGrade,
  type Deal,
  type LeadOrigin,
} from '@/types/crm'
import { useToast } from '@/hooks/use-toast'

interface CreateDealModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  stages: PipelineStage[]
  members?: any[]
  onDealCreated: (deal?: Deal) => void | Promise<void>
}

export const CreateDealModal: React.FC<CreateDealModalProps> = ({
  open,
  onOpenChange,
  stages,
  onDealCreated,
}) => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Seção 1: Criança / Aluno
  const [childName, setChildName] = useState('')
  const [childDob, setChildDob] = useState('')
  const [grade, setGrade] = useState('')
  const [shift, setShift] = useState<SchoolShift>('matutino')
  const [isGradeAutoCalculated, setIsGradeAutoCalculated] = useState(false)
  const [gradesList, setGradesList] = useState<SchoolGrade[]>([])

  // Seção 2: Responsáveis
  const [fatherName, setFatherName] = useState('')
  const [motherName, setMotherName] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')

  // Seção 3: Informações do Funil & Origem (Pilar 1)
  const [title, setTitle] = useState('')
  const [stageId, setStageId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [origin, setOrigin] = useState<LeadOrigin>('site')
  const [referredBy, setReferredBy] = useState<string>('')
  const [visitConductor, setVisitConductor] = useState('')
  const [visitNotes, setVisitNotes] = useState('')
  const [notes, setNotes] = useState('')

  // Famílias cadastradas para indicação
  const [existingDeals, setExistingDeals] = useState<Deal[]>([])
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
      if (team) {
        dealService
          .getDealsByTeam(team.id)
          .then((dls) => setExistingDeals(dls))
          .catch(() => {})

        schoolStructureService
          .getGradesByTeam(team.id)
          .then((gr) => setGradesList(gr))
          .catch(() => {})
      }
    }
  }, [open, stages, user, team])

  // Auto-calculate grade based on birthdate
  const handleDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const dob = e.target.value
    setChildDob(dob)
    if (dob) {
      const calculated = calculateGradeFromDob(dob, new Date().getFullYear(), gradesList)
      if (calculated) {
        setGrade(calculated)
        setIsGradeAutoCalculated(true)
      }
    } else {
      setIsGradeAutoCalculated(false)
    }
  }

  // Check divergence between chosen grade and DOB
  const dobValidation = React.useMemo(() => {
    if (!childDob || !grade) return null
    return validateStudentGradeDob(childDob, grade, new Date().getFullYear(), gradesList)
  }, [childDob, grade, gradesList])

  // Auto-fill title if empty
  const handleChildNameBlur = () => {
    if (childName && !title) {
      const parent = motherName || fatherName || contactName
      if (parent) {
        const lastName = parent.trim().split(' ').pop() || ''
        setTitle(`Família ${lastName} (${childName})`)
      } else {
        setTitle(`Família do(a) ${childName}`)
      }
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team) return

    setLoading(true)
    try {
      const dealTitle = title.trim() || `Família ${childName ? `(${childName})` : 'Interessada'}`

      const newDeal = await dealService.createDeal({
        team: team.id,
        title: dealTitle,
        stage: stageId || (stages[0] ? stages[0].id : ''),
        owner: ownerId || undefined,

        // Criança
        child_name: childName.trim() || undefined,
        child_dob: childDob ? new Date(childDob).toISOString() : undefined,
        grade: grade || undefined,
        shift,

        // Responsáveis
        father_name: fatherName.trim() || undefined,
        mother_name: motherName.trim() || undefined,
        contact_name: contactName.trim() || motherName.trim() || fatherName.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,

        // Pilar 1 & Fidelização
        origin: origin || undefined,
        referred_by: referredBy || undefined,
        visit_conductor: visitConductor.trim() || undefined,
        visit_notes: visitNotes.trim() || undefined,

        notes: notes.trim() || undefined,
      })

      toast({
        title: 'Família cadastrada com sucesso!',
        description: `${dealTitle} foi adicionada ao pipeline de captação.`,
      })

      onDealCreated(newDeal)
      onOpenChange(false)

      // Reset form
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
      setTitle('')
      setOrigin('site')
      setReferredBy('')
      setVisitConductor('')
      setVisitNotes('')
      setNotes('')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar cadastro',
        description: err.message || 'Verifique as informações preenchidas.',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl shadow-2xl border-slate-200">
        <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/70 sticky top-0 z-10">
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Baby className="w-5 h-5 text-teal-600" />
            <span>Cadastrar Família & Aluno Interessado</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* SEÇÃO 1: DADOS DO ALUNO */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider pb-1 border-b border-slate-100">
              <Baby className="w-4 h-4 text-teal-600" />
              <span>1. Dados da Criança / Aluno</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome da Criança <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={childName}
                  onChange={(e) => setChildName(e.target.value)}
                  onBlur={handleChildNameBlur}
                  placeholder="Ex: Pedro Henrique Silva"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Data de Nascimento</Label>
                <Input
                  type="date"
                  value={childDob}
                  onChange={handleDobChange}
                  className="h-9 text-xs font-mono"
                />
                {isGradeAutoCalculated && (
                  <span className="text-[10px] text-teal-600 font-medium flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Série sugerida automaticamente pela data de
                    corte (31/03)
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Série Letiva Pretendida
                </Label>
                <Select
                  value={grade}
                  onValueChange={(val) => {
                    setGrade(val)
                    setIsGradeAutoCalculated(false)
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione a série" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {(gradesList.length > 0 ? gradesList.map((g) => g.name) : SCHOOL_GRADES).map(
                      (g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>

              {/* Alerta sutil de exceção por série manual */}
              {childDob && dobValidation && !dobValidation.isValid && (
                <div className="sm:col-span-2 p-2.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <span className="text-amber-600 font-bold text-sm leading-none">⚠️</span>
                  <div className="space-y-0.5">
                    <span className="font-semibold block">
                      Série diferente da recomendada pela idade.
                    </span>
                    <span className="text-[11px] text-amber-800 block">
                      {dobValidation.message} Isso será registrado como exceção.
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Turno de Preferência</Label>
                <Select value={shift} onValueChange={(v: SchoolShift) => setShift(v)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino (Manhã)</SelectItem>
                    <SelectItem value="vespertino">Vespertino (Tarde)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Identificador / Título da Família
                </Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Família Silva (Pedro Henrique)"
                  className="h-9 text-xs"
                />
              </div>
            </div>
          </div>

          {/* SEÇÃO 2: DADOS DOS PAIS & ORIGEM */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider pb-1 border-b border-slate-100">
              <Users className="w-4 h-4 text-teal-600" />
              <span>2. Dados dos Responsáveis & Origem do Lead</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nome da Mãe</Label>
                <Input
                  value={motherName}
                  onChange={(e) => setMotherName(e.target.value)}
                  placeholder="Ex: Maria Clara Silva"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nome do Pai</Label>
                <Input
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value)}
                  placeholder="Ex: Carlos Alberto Silva"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Telefone / WhatsApp</Label>
                <Input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="(11) 98765-4321"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">E-mail de Contato</Label>
                <Input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="familia@exemplo.com.br"
                  className="h-9 text-xs"
                />
              </div>

              {/* Origem do Lead */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Origem do Lead</Label>
                <Select value={origin} onValueChange={(v: LeadOrigin) => setOrigin(v)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(LEAD_ORIGIN_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Família que indicou (se for indicação) */}
              {origin === 'indicacao' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-indigo-700 flex items-center gap-1">
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Família que Indicou</span>
                  </Label>
                  <Select value={referredBy} onValueChange={setReferredBy}>
                    <SelectTrigger className="h-9 text-xs bg-indigo-50/50 border-indigo-200">
                      <SelectValue placeholder="Selecione quem indicou" />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      {existingDeals.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.title} ({d.child_name || 'Aluno'})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </div>

          {/* SEÇÃO 3: ETAPA DO PIPELINE & VISITA */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider pb-1 border-b border-slate-100">
              <Layers className="w-4 h-4 text-teal-600" />
              <span>3. Etapa do Funil & Observações Iniciais</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Etapa Inicial</Label>
                <Select value={stageId} onValueChange={setStageId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione a etapa" />
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Condutor da Visita (se houver)
                </Label>
                <Input
                  value={visitConductor}
                  onChange={(e) => setVisitConductor(e.target.value)}
                  placeholder="Ex: Profa. Ana Paula"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações da Família / Educação Personalizada
                </Label>
                <Textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Expectativas dos pais, preferências pedagógicas, formação de virtudes, irmãos..."
                  className="text-xs min-h-[70px]"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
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
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              {loading ? 'Salvando...' : 'Cadastrar Família'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
