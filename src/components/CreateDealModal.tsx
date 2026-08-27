import React, { useState } from 'react'
import { Plus, DollarSign, Building, User, Mail, Phone, Calendar } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService } from '@/services/crm'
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
import { useToast } from '@/hooks/use-toast'
import type { PipelineStage, TeamMember } from '@/types/crm'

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

  const [title, setTitle] = useState('')
  const [company, setCompany] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [value, setValue] = useState<number | ''>('')
  const [stageId, setStageId] = useState<string>('')
  const [ownerId, setOwnerId] = useState<string>('')
  const [closeDate, setCloseDate] = useState('')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)

  // Set default stage and owner on open
  React.useEffect(() => {
    if (open) {
      if (stages.length > 0 && !stageId) {
        setStageId(stages[0].id)
      }
      if (user && !ownerId) {
        setOwnerId(user.id)
      }
    }
  }, [open, stages, user])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team) return
    if (!title.trim() || !company.trim()) {
      toast({
        variant: 'destructive',
        title: 'Campos obrigatórios',
        description: 'Informe o título do negócio e o nome da empresa.',
      })
      return
    }

    setLoading(true)
    try {
      await dealService.createDeal({
        team: team.id,
        title: title.trim(),
        company: company.trim(),
        contact_name: contactName.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        value: Number(value) || 0,
        stage: stageId || stages[0]?.id,
        owner: ownerId || user?.id,
        expected_close_date: closeDate ? new Date(closeDate).toISOString() : undefined,
        notes: notes.trim() || undefined,
      })

      toast({
        title: 'Negócio criado!',
        description: `"${title}" foi adicionado ao pipeline com sucesso.`,
      })

      // Reset
      setTitle('')
      setCompany('')
      setContactName('')
      setContactEmail('')
      setContactPhone('')
      setValue('')
      setNotes('')
      setCloseDate('')

      onDealCreated()
      onOpenChange(false)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar',
        description: err.message || 'Não foi possível cadastrar o negócio.',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden rounded-2xl shadow-2xl border-slate-200">
        <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/50">
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-teal-600" />
            Novo Negócio no Pipeline
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">
              Título da Oportunidade <span className="text-rose-500">*</span>
            </Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Expansão de Licenças Q3"
              required
              className="h-9 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Empresa <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Nome da empresa"
                required
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Valor Previsto (R$)</Label>
              <Input
                type="number"
                min="0"
                step="100"
                value={value}
                onChange={(e) => setValue(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="0,00"
                className="h-9 text-sm font-mono"
              />
            </div>
          </div>

          {/* Contact Details */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
              Contato Principal (opcional)
            </span>
            <div className="space-y-1">
              <Input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Nome do contato (Ex: Mariana Costa)"
                className="h-8 text-xs bg-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="E-mail"
                className="h-8 text-xs bg-white"
              />
              <Input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Telefone / WhatsApp"
                className="h-8 text-xs bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Stage */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Etapa Inicial</Label>
              <Select value={stageId} onValueChange={setStageId}>
                <SelectTrigger className="h-9 text-xs">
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

            {/* Owner */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Responsável</Label>
              <Select value={ownerId} onValueChange={setOwnerId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Responsável" />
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

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Previsão de Fechamento</Label>
            <Input
              type="date"
              value={closeDate}
              onChange={(e) => setCloseDate(e.target.value)}
              className="h-9 text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Observações Iniciais</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Necessidades, dores do cliente, contexto..."
              className="text-xs resize-none"
            />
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
              {loading ? 'Criando…' : 'Criar Negócio'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
