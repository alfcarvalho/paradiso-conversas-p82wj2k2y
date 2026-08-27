import React, { useState, useEffect } from 'react'
import {
  Settings as SettingsIcon,
  Plus,
  Trash2,
  GripVertical,
  Bot,
  Layers,
  Save,
  CheckCircle2,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { stageService, teamService } from '@/services/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import type { PipelineStage } from '@/types/crm'

export const Settings: React.FC = () => {
  const { team, role, refreshAuth } = useAuth()
  const { toast } = useToast()

  const [stages, setStages] = useState<PipelineStage[]>([])
  const [loading, setLoading] = useState(true)
  const [automationsEnabled, setAutomationsEnabled] = useState(false)
  const [teamName, setTeamName] = useState('')
  const [savingTeam, setSavingTeam] = useState(false)

  // New stage form
  const [newStageName, setNewStageName] = useState('')
  const [newStageColor, setNewStageColor] = useState('#3B82F6')
  const [newStageFollowup, setNewStageFollowup] = useState('2')
  const [addingStage, setAddingStage] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const stgs = await stageService.getStagesByTeam(team.id)
      setStages(stgs)
      setAutomationsEnabled(team.automations_enabled ?? true)
      setTeamName(team.name || '')
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar configurações',
        description: 'Não foi possível carregar as etapas.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  const handleToggleAutomations = async (checked: boolean) => {
    if (!team) return
    setAutomationsEnabled(checked)
    try {
      await teamService.updateTeam(team.id, { automations_enabled: checked })
      await refreshAuth()
      toast({
        title: 'Automação atualizada',
        description: checked
          ? 'Automações de follow-up ativadas.'
          : 'Automações de follow-up desativadas.',
      })
    } catch {
      setAutomationsEnabled(!checked)
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar',
        description: 'Não foi possível alterar o estado da automação.',
      })
    }
  }

  const handleSaveTeamName = async () => {
    if (!team || !teamName.trim()) return
    setSavingTeam(true)
    try {
      await teamService.updateTeam(team.id, { name: teamName.trim() })
      await refreshAuth()
      toast({
        title: 'Nome da escola atualizado!',
        description: 'As alterações foram salvas com sucesso.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: 'Não foi possível atualizar o nome.',
      })
    } finally {
      setSavingTeam(false)
    }
  }

  const handleAddStage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newStageName.trim()) return

    setAddingStage(true)
    try {
      const highestPos = stages.reduce((max, s) => Math.max(max, s.position), 0)
      const days = parseInt(newStageFollowup, 10)
      const created = await stageService.createStage(team.id, {
        name: newStageName.trim(),
        color: newStageColor,
        position: highestPos + 1,
        is_closed: false,
        follow_up_after_days: isNaN(days) ? null : days,
      })

      setStages((prev) => [...prev, created])
      setNewStageName('')
      toast({
        title: 'Etapa criada!',
        description: `"${created.name}" foi adicionada ao funil.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar etapa',
        description: 'Não foi possível adicionar a nova etapa.',
      })
    } finally {
      setAddingStage(false)
    }
  }

  const handleDeleteStage = async (id: string, name: string) => {
    try {
      await stageService.deleteStage(id)
      setStages((prev) => prev.filter((s) => s.id !== id))
      toast({
        title: 'Etapa excluída',
        description: `"${name}" foi removida.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir',
        description: 'Certifique-se de que não há famílias nesta etapa antes de excluir.',
      })
    }
  }

  const isAdmin = role === 'admin'

  return (
    <div className="max-w-4xl space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Configurações da Escola & Funil</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Gerencie o nome da instituição, etapas do funil de captação e automações de follow-up
        </p>
      </div>

      {/* School Info Card */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-base text-slate-800">Instituição de Ensino</CardTitle>
          <CardDescription className="text-xs">
            Nome do colégio ou instituição exibido em toda a plataforma.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            <div className="flex-1 max-w-md">
              <Input
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                disabled={!isAdmin}
                placeholder="Ex: Colégio Horizonte"
                className="h-9 text-xs bg-slate-50"
              />
            </div>
            {isAdmin && (
              <Button
                onClick={handleSaveTeamName}
                disabled={savingTeam}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                {savingTeam ? 'Salvando…' : 'Salvar Nome'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Automations Card */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base text-slate-800">Automações de Captação</CardTitle>
              <CardDescription className="text-xs">
                Criação automática de lembretes e follow-ups de contato ao avançar etapas no funil.
              </CardDescription>
            </div>
            <Switch
              checked={automationsEnabled}
              onCheckedChange={handleToggleAutomations}
              disabled={!isAdmin}
            />
          </div>
        </CardHeader>
      </Card>

      {/* Pipeline Stages Card */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-base text-slate-800">
            Etapas do Funil de Captação Escolar
          </CardTitle>
          <CardDescription className="text-xs">
            Etapas padronizadas para acompanhar a jornada da família até a matrícula concluída.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Stages List */}
          <div className="space-y-2">
            {stages.map((stage) => (
              <div
                key={stage.id}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: stage.color }}
                  />
                  <span className="font-semibold text-slate-800 truncate">
                    {stage.position}. {stage.name}
                  </span>
                  {stage.is_closed && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                      Fechamento
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {stage.follow_up_after_days ? (
                    <span className="text-[11px] text-slate-500">
                      Follow-up em {stage.follow_up_after_days} dias
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">Sem follow-up</span>
                  )}

                  {isAdmin && stages.length > 2 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteStage(stage.id, stage.name)}
                      className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Add Stage Form */}
          {isAdmin && (
            <form
              onSubmit={handleAddStage}
              className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
            >
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nova Etapa</Label>
                <Input
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  placeholder="Nome da etapa..."
                  className="h-8 text-xs bg-slate-50"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cor</Label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={newStageColor}
                    onChange={(e) => setNewStageColor(e.target.value)}
                    className="w-8 h-8 rounded border border-slate-200 cursor-pointer p-0.5 bg-white"
                  />
                  <Input
                    type="number"
                    value={newStageFollowup}
                    onChange={(e) => setNewStageFollowup(e.target.value)}
                    placeholder="Dias"
                    min="1"
                    className="h-8 text-xs w-20 bg-slate-50"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={addingStage}
                className="h-8 text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
              >
                + Adicionar Etapa
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default Settings
