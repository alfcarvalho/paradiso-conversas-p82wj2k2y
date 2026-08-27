import React, { useState, useEffect } from 'react'
import {
  Settings,
  GripVertical,
  Plus,
  Trash2,
  Check,
  Bot,
  Layers,
  Save,
  Building,
  AlertTriangle,
  Info,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { stageService, teamService, dealService } from '@/services/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type { PipelineStage, Deal } from '@/types/crm'

const PRESET_COLORS = [
  '#3B82F6', // Blue
  '#8B5CF6', // Violet
  '#F59E0B', // Amber
  '#EF4444', // Red/Rose
  '#10B981', // Emerald
  '#6B7280', // Slate
  '#0EA5E9', // Sky
  '#EC4899', // Pink
  '#14B8A6', // Teal
  '#F97316', // Orange
]

export const SettingsPage: React.FC = () => {
  const { team, role, refreshAuth } = useAuth()
  const { toast } = useToast()

  const [stages, setStages] = useState<PipelineStage[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)

  // Team info form
  const [teamName, setTeamName] = useState('')
  const [teamDesc, setTeamDesc] = useState('')
  const [automationsEnabled, setAutomationsEnabled] = useState(true)
  const [savingTeam, setSavingTeam] = useState(false)

  // Stage reorder / drag state
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)

  // New stage modal
  const [newStageOpen, setNewStageOpen] = useState(false)
  const [newStageName, setNewStageName] = useState('')
  const [newStageColor, setNewStageColor] = useState('#3B82F6')
  const [newStageDays, setNewStageDays] = useState<number | ''>(5)
  const [creatingStage, setCreatingStage] = useState(false)

  // Delete stage confirmation
  const [stageToDelete, setStageToDelete] = useState<PipelineStage | null>(null)
  const [deletingStage, setDeletingStage] = useState(false)

  const loadData = async () => {
    if (!team) return
    try {
      const [fetchedStages, fetchedDeals, fetchedTeam] = await Promise.all([
        stageService.getStages(team.id),
        dealService.getDeals(team.id),
        teamService.getTeam(team.id),
      ])
      setStages(fetchedStages)
      setDeals(fetchedDeals)
      setTeamName(fetchedTeam.name)
      setTeamDesc(fetchedTeam.description || '')
      setAutomationsEnabled(fetchedTeam.automations_enabled ?? true)
    } catch (err) {
      console.error('Error loading settings data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Save Team Info & Automations toggle
  const handleSaveTeamSettings = async () => {
    if (!team || !teamName.trim()) return
    setSavingTeam(true)
    try {
      await teamService.updateTeam(team.id, {
        name: teamName.trim(),
        description: teamDesc.trim(),
        automations_enabled: automationsEnabled,
      })
      toast({
        title: 'Configurações salvas!',
        description: 'As alterações da equipe e automações foram atualizadas.',
      })
      refreshAuth()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Tente novamente.',
      })
    } finally {
      setSavingTeam(false)
    }
  }

  // Drag & drop stage reordering
  const handleStageDragStart = (index: number) => {
    setDraggedIndex(index)
  }

  const handleStageDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    if (draggedIndex === null || draggedIndex === index) return

    const updated = [...stages]
    const [removed] = updated.splice(draggedIndex, 1)
    updated.splice(index, 0, removed)

    // Update positions
    const reordered = updated.map((s, idx) => ({ ...s, position: idx + 1 }))
    setStages(reordered)
    setDraggedIndex(index)
  }

  const handleStageDragEnd = async () => {
    setDraggedIndex(null)
    try {
      await stageService.reorderStages(stages.map((s, idx) => ({ id: s.id, position: idx + 1 })))
      toast({
        title: 'Etapas reordenadas',
        description: 'A nova ordem do funil foi sincronizada com a equipe.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao reordenar',
        description: 'Não foi possível salvar a nova ordem.',
      })
      loadData()
    }
  }

  // Update stage field inline
  const handleUpdateStageField = async (
    stageId: string,
    field: keyof PipelineStage,
    value: any,
  ) => {
    try {
      setStages((prev) => prev.map((s) => (s.id === stageId ? { ...s, [field]: value } : s)))
      await stageService.updateStage(stageId, { [field]: value })
      toast({
        title: 'Etapa atualizada',
        description: 'Configurações da etapa foram salvas.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar',
        description: 'Tente novamente.',
      })
      loadData()
    }
  }

  // Add new stage
  const handleCreateStage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newStageName.trim()) return

    setCreatingStage(true)
    try {
      const maxPos = stages.reduce((max, s) => Math.max(max, s.position || 0), 0)
      await stageService.createStage(team.id, {
        name: newStageName.trim(),
        position: maxPos + 1,
        color: newStageColor,
        is_closed: false,
        follow_up_after_days: newStageDays === '' ? null : Number(newStageDays),
      })

      toast({
        title: 'Etapa criada!',
        description: `"${newStageName}" foi inserida no pipeline comercial.`,
      })

      setNewStageName('')
      setNewStageDays(5)
      setNewStageOpen(false)
      loadData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar etapa',
        description: 'Não foi possível cadastrar a nova etapa.',
      })
    } finally {
      setCreatingStage(false)
    }
  }

  // Delete stage
  const handleDeleteStage = async () => {
    if (!stageToDelete) return
    setDeletingStage(true)
    try {
      await stageService.deleteStage(stageToDelete.id)
      toast({
        title: 'Etapa excluída',
        description: 'A etapa foi removida do funil.',
      })
      setStageToDelete(null)
      loadData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Não foi possível remover a etapa.',
      })
    } finally {
      setDeletingStage(false)
    }
  }

  if (role !== 'admin') {
    return (
      <div className="p-8 text-center bg-white rounded-2xl border border-slate-200">
        <p className="text-sm font-semibold text-slate-800">
          Acesso restrito aos administradores da equipe.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">
          Configurações do CRM & Pipeline
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Personalize as etapas do funil de vendas, configure regras de automação e informações da
          equipe.
        </p>
      </div>

      {/* Section 1: Pipeline Stages Management */}
      <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-teal-600" />
              Etapas do Pipeline Comercial
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Arraste para reordenar a sequência das etapas no Kanban board.
            </p>
          </div>

          <Button
            onClick={() => setNewStageOpen(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-9 px-3 rounded-xl flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Etapa</span>
          </Button>
        </div>

        {/* Stages List */}
        <div className="space-y-2.5">
          {stages.map((stage, index) => {
            const dealsInStage = deals.filter((d) => d.stage === stage.id).length

            return (
              <div
                key={stage.id}
                draggable
                onDragStart={() => handleStageDragStart(index)}
                onDragOver={(e) => handleStageDragOver(e, index)}
                onDragEnd={handleStageDragEnd}
                className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  {/* Drag Handle */}
                  <div className="cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600">
                    <GripVertical className="w-4 h-4" />
                  </div>

                  {/* Color Swatch Picker */}
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        className="w-7 h-7 rounded-lg border border-slate-300 shadow-2xs flex-shrink-0 transition-transform hover:scale-105"
                        style={{ backgroundColor: stage.color }}
                      />
                    </PopoverTrigger>
                    <PopoverContent className="w-48 p-2 rounded-xl">
                      <div className="grid grid-cols-5 gap-1.5">
                        {PRESET_COLORS.map((c) => (
                          <button
                            key={c}
                            onClick={() => handleUpdateStageField(stage.id, 'color', c)}
                            className="w-6 h-6 rounded-md border border-slate-200 flex items-center justify-center transition-transform hover:scale-110"
                            style={{ backgroundColor: c }}
                          >
                            {stage.color === c && <Check className="w-3 h-3 text-white" />}
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>

                  {/* Name Input */}
                  <Input
                    value={stage.name}
                    onChange={(e) =>
                      setStages((prev) =>
                        prev.map((s) => (s.id === stage.id ? { ...s, name: e.target.value } : s)),
                      )
                    }
                    onBlur={(e) => handleUpdateStageField(stage.id, 'name', e.target.value)}
                    className="h-8 text-xs font-semibold bg-white max-w-xs"
                  />

                  {stage.is_closed && (
                    <span className="text-[10px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                      Fechamento ({stage.name.toLowerCase().includes('ganho') ? 'Ganho' : 'Perdido'}
                      )
                    </span>
                  )}
                </div>

                {/* Follow-up Days & Delete Action */}
                <div className="flex items-center gap-4 text-xs">
                  {!stage.is_closed ? (
                    <div className="flex items-center gap-1.5 text-slate-600">
                      <span className="text-[11px] text-slate-500 whitespace-nowrap">
                        Follow-up após:
                      </span>
                      <Input
                        type="number"
                        min="1"
                        max="90"
                        value={stage.follow_up_after_days ?? ''}
                        onChange={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value)
                          setStages((prev) =>
                            prev.map((s) =>
                              s.id === stage.id ? { ...s, follow_up_after_days: v } : s,
                            ),
                          )
                        }}
                        onBlur={(e) =>
                          handleUpdateStageField(
                            stage.id,
                            'follow_up_after_days',
                            e.target.value === '' ? null : Number(e.target.value),
                          )
                        }
                        placeholder="Off"
                        className="w-16 h-8 text-xs text-center bg-white"
                      />
                      <span className="text-[11px] text-slate-400">dias</span>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}

                  {/* Delete button (blocked if has deals) */}
                  <button
                    disabled={dealsInStage > 0}
                    onClick={() => setStageToDelete(stage)}
                    title={
                      dealsInStage > 0
                        ? `Mova os ${dealsInStage} negócios desta etapa antes de excluí-la.`
                        : 'Excluir etapa'
                    }
                    className={`p-1.5 rounded-lg transition-colors ${
                      dealsInStage > 0
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Section 2: Automations */}
      <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Bot className="w-4 h-4 text-teal-600" />
              Automações & Follow-ups Inteligentes
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-xl leading-relaxed">
              Quando um negócio ficar sem atividade pelo tempo definido na etapa, criamos um
              follow-up para o responsável automaticamente.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Switch
              checked={automationsEnabled}
              onCheckedChange={(checked) => {
                setAutomationsEnabled(checked)
                if (team) {
                  teamService.updateTeam(team.id, { automations_enabled: checked })
                  toast({
                    title: checked ? 'Automações ativadas' : 'Automações pausadas',
                  })
                }
              }}
            />
          </div>
        </div>

        {/* Read-only Summary Table of Stage Automation Rules */}
        <div className="rounded-xl border border-slate-200/80 overflow-hidden text-xs">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3.5">Etapa</th>
                <th className="py-2.5 px-3.5">Tempo sem interação</th>
                <th className="py-2.5 px-3.5">Status da Regra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stages.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3.5 font-medium text-slate-800 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.name}</span>
                  </td>
                  <td className="py-2.5 px-3.5 text-slate-600">
                    {s.is_closed
                      ? '— (Etapa finalizada)'
                      : s.follow_up_after_days
                        ? `${s.follow_up_after_days} dias sem atividade`
                        : 'Desativado para esta etapa'}
                  </td>
                  <td className="py-2.5 px-3.5">
                    {automationsEnabled && !s.is_closed && s.follow_up_after_days ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                        Ativa
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
                        Desativada
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Section 3: Team Information */}
      <Card className="p-5 sm:p-6 rounded-2xl bg-white border-slate-200/80 shadow-xs space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Building className="w-4 h-4 text-teal-600" />
            Dados da Equipe
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Informações cadastrais e de identificação do time comercial.
          </p>
        </div>

        <div className="space-y-3 max-w-lg">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Nome da Equipe</Label>
            <Input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="h-9 text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Descrição</Label>
            <Textarea
              value={teamDesc}
              onChange={(e) => setTeamDesc(e.target.value)}
              rows={2}
              className="text-xs resize-none"
            />
          </div>

          <Button
            onClick={handleSaveTeamSettings}
            disabled={savingTeam}
            className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-9 px-4 rounded-xl shadow-2xs flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingTeam ? 'Salvando…' : 'Salvar Alterações'}</span>
          </Button>
        </div>
      </Card>

      {/* Add Stage Dialog */}
      <Dialog open={newStageOpen} onOpenChange={setNewStageOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Nova Etapa do Funil
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateStage} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome da Etapa <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={newStageName}
                onChange={(e) => setNewStageName(e.target.value)}
                placeholder="Ex: Demonstração Técnica"
                required
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Cor do Identificador</Label>
              <div className="flex items-center gap-2 pt-1">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewStageColor(c)}
                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center transition-transform hover:scale-110"
                    style={{ backgroundColor: c }}
                  >
                    {newStageColor === c && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Alerta de Follow-up (dias sem atividade)
              </Label>
              <Input
                type="number"
                min="1"
                max="60"
                value={newStageDays}
                onChange={(e) =>
                  setNewStageDays(e.target.value === '' ? '' : Number(e.target.value))
                }
                placeholder="Ex: 5"
                className="h-9 text-sm"
              />
            </div>

            <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setNewStageOpen(false)}
                className="text-xs h-9"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={creatingStage}
                className="bg-teal-600 hover:bg-teal-700 text-white text-xs h-9 font-semibold"
              >
                {creatingStage ? 'Criando…' : 'Criar Etapa'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Stage Dialog */}
      <Dialog open={!!stageToDelete} onOpenChange={(open) => !open && setStageToDelete(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Excluir Etapa "{stageToDelete?.name}"?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              Esta etapa será removida do pipeline. Certifique-se de que nenhum negócio esteja
              alocado nela.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 mt-3">
            <Button
              variant="outline"
              onClick={() => setStageToDelete(null)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleDeleteStage}
              disabled={deletingStage}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 font-semibold"
            >
              {deletingStage ? 'Excluindo…' : 'Excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default SettingsPage
