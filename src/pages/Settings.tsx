import React, { useState, useEffect } from 'react'
import {
  Settings as SettingsIcon,
  Plus,
  Trash2,
  Layers,
  Save,
  Sparkles,
  Image as ImageIcon,
  GraduationCap,
  Upload,
  BookOpen,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  stageService,
  teamService,
  schoolStructureService,
  getPocketBaseFileUrl,
} from '@/services/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type {
  PipelineStage,
  SchoolGrade,
  SchoolClass,
  SchoolSegment,
  SchoolShift,
} from '@/types/crm'

export const Settings: React.FC = () => {
  const { team, role, refreshAuth, canManageSettingsAndTeam } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)

  // Tab 1: General & Funnel
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [automationsEnabled, setAutomationsEnabled] = useState(false)
  const [newStageName, setNewStageName] = useState('')
  const [newStageColor, setNewStageColor] = useState('#3B82F6')
  const [newStageFollowup, setNewStageFollowup] = useState('2')
  const [addingStage, setAddingStage] = useState(false)

  // Tab 2: Identity & Branding
  const [teamName, setTeamName] = useState('')
  const [teamDescription, setTeamDescription] = useState('')
  const [savingBrand, setSavingBrand] = useState(false)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string>('')

  // Tab 3: Grades & Classes (Módulo 10)
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [loadingStructure, setLoadingStructure] = useState(false)

  // Add Grade Form
  const [newGradeName, setNewGradeName] = useState('')
  const [newGradeSegment, setNewGradeSegment] = useState<SchoolSegment>('Infantil')
  const [newGradeOrder, setNewGradeOrder] = useState<number>(1)
  const [newGradeCapacity, setNewGradeCapacity] = useState<number>(16)
  const [savingGrade, setSavingGrade] = useState(false)

  // Edit Grade Modal
  const [editingGrade, setEditingGrade] = useState<SchoolGrade | null>(null)
  const [editGradeName, setEditGradeName] = useState('')
  const [editGradeSegment, setEditGradeSegment] = useState<SchoolSegment>('Infantil')
  const [editGradeOrder, setEditGradeOrder] = useState<number>(1)
  const [editGradeCapacity, setEditGradeCapacity] = useState<number>(16)

  // Add Class Form / Modal
  const [addClassGradeId, setAddClassGradeId] = useState<string | null>(null)
  const [newClassName, setNewClassName] = useState('Turma A')
  const [newClassShift, setNewClassShift] = useState<SchoolShift>('matutino')
  const [newClassCapacity, setNewClassCapacity] = useState<number>(16)
  const [savingClass, setSavingClass] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stgs, grds, clss] = await Promise.all([
        stageService.getStagesByTeam(team.id),
        schoolStructureService.getGradesByTeam(team.id),
        schoolStructureService.getClassesByTeam(team.id),
      ])
      setStages(stgs)
      setGrades(grds)
      setClasses(clss)
      setAutomationsEnabled(team.automations_enabled ?? true)
      setTeamName(team.name || '')
      setTeamDescription(team.description || '')

      if (team.logo) {
        setLogoPreview(getPocketBaseFileUrl('teams', team.id, team.logo))
      }
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar configurações',
        description: 'Não foi possível carregar os dados.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  // Update default capacity when segment changes
  const handleSegmentChange = (segment: SchoolSegment) => {
    setNewGradeSegment(segment)
    if (segment === 'Infantil') setNewGradeCapacity(16)
    else if (segment === 'Fundamental 1' || segment === 'Fundamental 2') setNewGradeCapacity(22)
    else if (segment === 'Médio') setNewGradeCapacity(25)
  }

  // Handle Logo file pick
  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 2 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'Arquivo muito grande',
        description: 'O logotipo deve ter no máximo 2MB (PNG, JPG ou SVG).',
      })
      return
    }

    setLogoFile(file)
    const reader = new FileReader()
    reader.onload = () => {
      setLogoPreview(reader.result as string)
    }
    reader.readAsDataURL(file)
  }

  // Save Identity & Branding (Módulo 6)
  const handleSaveBrand = async () => {
    if (!team || !teamName.trim()) return
    setSavingBrand(true)
    try {
      const formData = new FormData()
      formData.append('name', teamName.trim())
      formData.append('description', teamDescription.trim())
      if (logoFile) {
        formData.append('logo', logoFile)
      }

      const updated = await teamService.updateTeam(team.id, formData)
      await refreshAuth()

      // Update favicon if logo exists
      if (updated.logo) {
        const logoUrl = getPocketBaseFileUrl('teams', updated.id, updated.logo)
        const favicon = document.querySelector("link[rel*='icon']") as HTMLLinkElement
        if (favicon) {
          favicon.href = logoUrl
        }
      }

      toast({
        title: 'Identidade da escola atualizada!',
        description: 'O logotipo e nome foram aplicados em toda a plataforma.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: err.message || 'Não foi possível salvar a identidade.',
      })
    } finally {
      setSavingBrand(false)
    }
  }

  // Toggle automations
  const handleToggleAutomations = async (checked: boolean) => {
    if (!team) return
    setAutomationsEnabled(checked)
    try {
      await teamService.updateTeam(team.id, { automations_enabled: checked })
      await refreshAuth()
      toast({
        title: 'Automação atualizada',
        description: checked ? 'Automações ativadas.' : 'Automações desativadas.',
      })
    } catch {
      setAutomationsEnabled(!checked)
    }
  }

  // Add Stage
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
        title: 'Erro ao excluir etapa',
        description: 'Verifique se não há famílias vinculadas a esta etapa.',
      })
    }
  }

  // --- MÓDULO 10: SÉRIES E TURMAS ---
  const handleAddGrade = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newGradeName.trim()) return
    setSavingGrade(true)
    try {
      const highestOrder = grades.reduce((max, g) => Math.max(max, g.order), 0)
      const created = await schoolStructureService.createGrade({
        team: team.id,
        name: newGradeName.trim(),
        segment: newGradeSegment,
        order: highestOrder + 1,
        capacity: newGradeCapacity,
      })

      // Create default Turma A for this grade
      await schoolStructureService.createClass({
        team: team.id,
        grade: created.id,
        name: 'Turma A',
        shift: 'matutino',
        capacity: newGradeCapacity,
      })

      await loadData()
      setNewGradeName('')
      toast({
        title: 'Série adicionada com sucesso!',
        description: `${created.name} (${created.segment}) adicionada com capacidade de ${created.capacity} vagas.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao adicionar série',
        description: err.message || 'Não foi possível criar a série.',
      })
    } finally {
      setSavingGrade(false)
    }
  }

  const handleUpdateGrade = async () => {
    if (!editingGrade) return
    try {
      await schoolStructureService.updateGrade(editingGrade.id, {
        name: editGradeName.trim(),
        segment: editGradeSegment,
        order: editGradeOrder,
        capacity: editGradeCapacity,
      })
      await loadData()
      setEditingGrade(null)
      toast({
        title: 'Série atualizada!',
        description: 'As alterações foram salvas com sucesso.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar série',
        description: err.message || 'Não foi possível atualizar.',
      })
    }
  }

  const handleDeleteGrade = async (grade: SchoolGrade) => {
    if (!team) return
    try {
      await schoolStructureService.deleteGrade(grade.id, team.id)
      setGrades((prev) => prev.filter((g) => g.id !== grade.id))
      toast({
        title: 'Série removida',
        description: `${grade.name} foi removida.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Não é possível excluir esta série',
        description:
          err.message || 'Esta série tem alunos vinculados. Realoque-os antes de excluir.',
      })
    }
  }

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !addClassGradeId || !newClassName.trim()) return
    setSavingClass(true)
    try {
      await schoolStructureService.createClass({
        team: team.id,
        grade: addClassGradeId,
        name: newClassName.trim(),
        shift: newClassShift,
        capacity: newClassCapacity,
      })
      await loadData()
      setAddClassGradeId(null)
      setNewClassName('Turma B')
      toast({
        title: 'Turma criada!',
        description: 'Nova turma vinculada à série.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao adicionar turma',
        description: err.message || 'Não foi possível salvar a turma.',
      })
    } finally {
      setSavingClass(false)
    }
  }

  const handleDeleteClass = async (classId: string) => {
    try {
      await schoolStructureService.deleteClass(classId)
      setClasses((prev) => prev.filter((c) => c.id !== classId))
      toast({
        title: 'Turma excluída',
        description: 'A turma foi removida.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir turma',
        description: 'Não foi possível excluir a turma.',
      })
    }
  }

  const isAdmin = canManageSettingsAndTeam

  return (
    <div className="max-w-5xl space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-teal-600" />
          <span>Configurações da Escola & Estrutura Pedagógica</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Identidade visual (Módulo 6), Séries e Turmas com progressão de vagas (Módulo 10) e funil
          de captação
        </p>
      </div>

      <Tabs defaultValue="identity" className="space-y-4">
        <TabsList className="bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <TabsTrigger
            value="identity"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Identidade & Branding (Módulo 6)</span>
          </TabsTrigger>
          <TabsTrigger
            value="grades"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Séries, Turmas & Vagas (Módulo 10)</span>
          </TabsTrigger>
          <TabsTrigger
            value="pipeline"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Funil de Captação & Follow-ups</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: IDENTIDADE & BRANDING (MÓDULO 6) */}
        <TabsContent value="identity" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <CardTitle className="text-base text-slate-800">Identidade da Escola</CardTitle>
              <CardDescription className="text-xs">
                Logotipo e nome da instituição exibidos na barra lateral, login e favicon
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Logo Upload & Preview */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-6 p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
                <div className="shrink-0 flex flex-col items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    Preview em Tempo Real
                  </span>
                  <div className="w-24 h-24 rounded-2xl bg-white border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden shadow-xs relative">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt="Logo da Escola"
                        className="w-full h-full object-contain p-2"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center text-white font-black text-2xl shadow-sm">
                        N
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {logoPreview ? 'Logo personalizado' : 'Ícone "N" padrão'}
                  </span>
                </div>

                <div className="flex-1 space-y-3">
                  <div>
                    <Label className="text-xs font-bold text-slate-700">Upload de Logotipo</Label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Formatos aceitos: PNG, JPG ou SVG. Tamanho máximo recomendado: 2MB.
                    </p>
                    {isAdmin && (
                      <div className="flex items-center gap-3">
                        <label className="cursor-pointer">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/svg+xml,image/webp"
                            onChange={handleLogoChange}
                            className="hidden"
                          />
                          <div className="h-9 px-4 text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-xl flex items-center gap-1.5 shadow-2xs">
                            <Upload className="w-3.5 h-3.5 text-teal-600" />
                            <span>Selecionar Imagem</span>
                          </div>
                        </label>
                        {logoFile && (
                          <span className="text-xs text-emerald-700 font-medium truncate max-w-xs">
                            Arquivo selecionado: {logoFile.name}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* School Name & Description */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Nome Oficial da Escola
                  </Label>
                  <Input
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    disabled={!isAdmin}
                    placeholder="Ex: Colégio Horizonte"
                    className="h-10 text-xs bg-slate-50 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Slogan / Unidade</Label>
                  <Input
                    value={teamDescription}
                    onChange={(e) => setTeamDescription(e.target.value)}
                    disabled={!isAdmin}
                    placeholder="Ex: Unidade Jardins • Ensino Bilíngue"
                    className="h-10 text-xs bg-slate-50 rounded-xl"
                  />
                </div>
              </div>

              {isAdmin && (
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <Button
                    onClick={handleSaveBrand}
                    disabled={savingBrand}
                    className="h-10 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-xs flex items-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingBrand ? 'Salvando Alterações…' : 'Salvar Identidade Visual'}</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: SÉRIES, TURMAS E VAGAS (MÓDULO 10) */}
        <TabsContent value="grades" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-slate-800 flex items-center justify-between">
                <span>Estrutura de Séries & Turmas</span>
                <span className="text-xs font-bold px-2.5 py-0.5 bg-teal-50 text-teal-700 border border-teal-200 rounded-full">
                  {grades.length} séries cadastradas
                </span>
              </CardTitle>
              <CardDescription className="text-xs">
                Defina a sequência de progressão automática de rematrícula e capacidade máxima por
                turma
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Add Grade Form */}
              {isAdmin && (
                <form
                  onSubmit={handleAddGrade}
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3"
                >
                  <span className="text-xs font-bold text-slate-800 block">
                    + Adicionar Nova Série Escolar
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1 sm:col-span-1">
                      <Label className="text-xs font-semibold text-slate-700">Nome da Série</Label>
                      <Input
                        value={newGradeName}
                        onChange={(e) => setNewGradeName(e.target.value)}
                        placeholder="Ex: 1º Ano Fundamental"
                        required
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Segmento</Label>
                      <Select
                        value={newGradeSegment}
                        onValueChange={(val: SchoolSegment) => handleSegmentChange(val)}
                      >
                        <SelectTrigger className="h-9 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Infantil">Infantil (16 vagas)</SelectItem>
                          <SelectItem value="Fundamental 1">Fundamental 1 (22 vagas)</SelectItem>
                          <SelectItem value="Fundamental 2">Fundamental 2 (22 vagas)</SelectItem>
                          <SelectItem value="Médio">Médio (25 vagas)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Capacidade Total
                      </Label>
                      <Input
                        type="number"
                        min="1"
                        value={newGradeCapacity}
                        onChange={(e) => setNewGradeCapacity(parseInt(e.target.value, 10) || 16)}
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <div className="flex items-end">
                      <Button
                        type="submit"
                        disabled={savingGrade}
                        className="w-full h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl"
                      >
                        {savingGrade ? 'Salvando…' : 'Adicionar Série'}
                      </Button>
                    </div>
                  </div>
                </form>
              )}

              {/* Grades & Classes Tree List */}
              <div className="space-y-3">
                {grades.map((grade, idx) => {
                  const gradeClasses = classes.filter((c) => c.grade === grade.id)
                  const totalClassCapacity = gradeClasses.reduce((sum, c) => sum + c.capacity, 0)
                  const isConcluinte = idx === grades.length - 1

                  return (
                    <div
                      key={grade.id}
                      className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                            {grade.order}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-slate-900">{grade.name}</span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                {grade.segment}
                              </span>
                              {isConcluinte && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                                  Concluinte (Última Série)
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500">
                              Capacidade da Série: <strong>{grade.capacity} vagas</strong> (Turmas
                              alocadas: {totalClassCapacity})
                            </span>
                          </div>
                        </div>

                        {isAdmin && (
                          <div className="flex items-center gap-1.5 self-end sm:self-center">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setAddClassGradeId(grade.id)
                                setNewClassName(
                                  `Turma ${String.fromCharCode(65 + gradeClasses.length)}`,
                                )
                                setNewClassCapacity(
                                  Math.ceil(grade.capacity / Math.max(1, gradeClasses.length + 1)),
                                )
                              }}
                              className="h-7 text-xs text-teal-700 border-teal-200 hover:bg-teal-50 px-2 font-semibold"
                            >
                              + Turma
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingGrade(grade)
                                setEditGradeName(grade.name)
                                setEditGradeSegment(grade.segment)
                                setEditGradeOrder(grade.order)
                                setEditGradeCapacity(grade.capacity)
                              }}
                              className="h-7 text-xs text-slate-600 hover:text-slate-900 px-2"
                            >
                              Editar
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDeleteGrade(grade)}
                              className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Turmas Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        {gradeClasses.length === 0 ? (
                          <div className="text-[11px] text-slate-400 italic sm:col-span-3">
                            Nenhuma turma cadastrada nesta série. Clique em "+ Turma" para
                            adicionar.
                          </div>
                        ) : (
                          gradeClasses.map((cl) => (
                            <div
                              key={cl.id}
                              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs"
                            >
                              <div>
                                <span className="font-bold text-slate-800 block">{cl.name}</span>
                                <span className="text-[10px] text-slate-500 capitalize">
                                  {cl.shift} • {cl.capacity} vagas
                                </span>
                              </div>
                              {isAdmin && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteClass(cl.id)}
                                  className="h-6 w-6 p-0 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: FUNIL DE CAPTAÇÃO & FOLLOW-UPS */}
        <TabsContent value="pipeline" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base text-slate-800">
                    Automações de Follow-up
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Criação de tarefas automáticas ao avançar etapas no funil de captação.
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

          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <CardTitle className="text-base text-slate-800">
                Etapas do Funil de Captação Escolar
              </CardTitle>
              <CardDescription className="text-xs">
                Etapas padronizadas para guiar a família da captação até o fechamento.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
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
                    <Label className="text-xs font-semibold text-slate-700">Cor & Follow-up</Label>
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
        </TabsContent>
      </Tabs>

      {/* MODAL EDIT GRADE */}
      <Dialog open={Boolean(editingGrade)} onOpenChange={(open) => !open && setEditingGrade(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">Editar Série</DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Série</Label>
              <Input
                value={editGradeName}
                onChange={(e) => setEditGradeName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Segmento</Label>
              <Select
                value={editGradeSegment}
                onValueChange={(val: SchoolSegment) => setEditGradeSegment(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Infantil">Infantil</SelectItem>
                  <SelectItem value="Fundamental 1">Fundamental 1</SelectItem>
                  <SelectItem value="Fundamental 2">Fundamental 2</SelectItem>
                  <SelectItem value="Médio">Médio</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ordem de Progressão</Label>
                <Input
                  type="number"
                  value={editGradeOrder}
                  onChange={(e) => setEditGradeOrder(parseInt(e.target.value, 10) || 1)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Capacidade Total</Label>
                <Input
                  type="number"
                  value={editGradeCapacity}
                  onChange={(e) => setEditGradeCapacity(parseInt(e.target.value, 10) || 16)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingGrade(null)}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleUpdateGrade}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              Salvar Alterações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL ADD CLASS */}
      <Dialog
        open={Boolean(addClassGradeId)}
        onOpenChange={(open) => !open && setAddClassGradeId(null)}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Adicionar Nova Turma à Série
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleAddClass} className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Turma</Label>
              <Input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Ex: Turma B"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                <Select
                  value={newClassShift}
                  onValueChange={(val: SchoolShift) => setNewClassShift(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino</SelectItem>
                    <SelectItem value="vespertino">Vespertino</SelectItem>
                    <SelectItem value="integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Capacidade de Vagas</Label>
                <Input
                  type="number"
                  min="1"
                  value={newClassCapacity}
                  onChange={(e) => setNewClassCapacity(parseInt(e.target.value, 10) || 16)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddClassGradeId(null)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingClass}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                {savingClass ? 'Criando…' : 'Criar Turma'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Settings
