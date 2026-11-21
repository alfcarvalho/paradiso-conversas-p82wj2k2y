import React, { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContext'
import { aiAgentService, automationsService, knowledgeService } from '@/services/crm'
import { AiAgent, AgentExitSkill, KnowledgeItem } from '@/types/crm'
import { useToast } from '@/hooks/use-toast'
import { FormattedMessageRenderer } from '@/components/FormattedMessageRenderer'
import { EditorAgenteArquivos } from '@/pages/atendimento/EditorAgenteArquivos'
import { FolderOpen } from 'lucide-react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Plus,
  Play,
  MoreVertical,
  Check,
  ChevronRight,
  ArrowLeft,
  Bot,
  Sparkles,
  Info,
  RefreshCw,
  BookOpen,
  ShieldAlert,
  Trash2,
  Edit2,
  CheckCircle2,
} from 'lucide-react'

export const AgentsAndSkills: React.FC = () => {
  const { team, canManageSettingsAndTeam } = useAuth()
  const { toast } = useToast()

  // Editor de bases por ARQUIVOS (Run B 2a) — só admin: em não-admin, abre a
  // mensagem de acesso restrito no lugar do editor.
  const [editorArquivosPara, setEditorArquivosPara] = useState<AiAgent | null>(null)
  const [agenteAtualizado, setAgenteAtualizado] = useState<AiAgent | null>(null)

  // Abas estilo RD: "Agentes" e "Habilidades"
  const [activeTab, setActiveTab] = useState<'agents' | 'skills'>('agents')

  // Dados
  const [agents, setAgents] = useState<AiAgent[]>([])
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeItem[]>([])
  const [skills, setSkills] = useState<AgentExitSkill[]>([])
  const [loading, setLoading] = useState(true)

  // Assistente / Modal de Criação e Edição (3 passos)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null)
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1)
  const [savingAgent, setSavingAgent] = useState(false)

  // Formulário do Wizard
  const [formName, setFormName] = useState('')
  const [formPurpose, setFormPurpose] = useState('')
  const [formFallback, setFormFallback] = useState('')
  const [formSelectedKbs, setFormSelectedKbs] = useState<string[]>([])
  const [formSelectedSkills, setFormSelectedSkills] = useState<string[]>([])
  const [formIsActive, setFormIsActive] = useState(true)

  // Preview / Testar Agente (Drawer / Dialog lateral de teste)
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [testingAgent, setTestingAgent] = useState<AiAgent | null>(null)
  const [testPrompt, setTestPrompt] = useState(
    'Como funciona o horário de funcionamento e os valores?',
  )
  const [testReply, setTestReply] = useState('')
  const [testLoading, setTestLoading] = useState(false)

  // Modal de Confirmação de Exclusão
  const [deleteConfirmAgent, setDeleteConfirmAgent] = useState<AiAgent | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Carregar dados iniciais
  const loadData = async () => {
    if (!team?.id) return
    setLoading(true)
    try {
      const [agentsData, kbsData, skillsData] = await Promise.all([
        aiAgentService.getByTeam(team.id),
        knowledgeService.getByTeam(team.id),
        automationsService.getAgentExitSkills(team.id),
      ])
      setAgents(agentsData)
      setKnowledgeBases(kbsData)
      setSkills(skillsData)
      // Mantém o agente aberto no editor de arquivos em sincronia com o reload
      if (agenteAtualizado) {
        const recarregado = agentsData.find((a) => a.id === agenteAtualizado.id)
        if (recarregado) setAgenteAtualizado(recarregado)
      }
    } catch (err: any) {
      console.error('Erro ao carregar agentes e habilidades:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: err.message || 'Falha ao buscar agentes e habilidades.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  // Abrir wizard para novo agente
  const handleOpenCreateAgent = () => {
    setEditingAgentId(null)
    setWizardStep(1)
    setFormName('Meu agente')
    setFormPurpose(
      'Você é o assistente virtual da escola. Sua função é atender as famílias interessadas e alunos através de conversas com tom acolhedor, tirando dúvidas sobre turmas, valores e convidando para conhecer a escola.',
    )
    setFormFallback(
      'Me desculpe, não consigo entender esse tipo de conteúdo. Envie texto, imagem ou áudio com no máximo 15MB.',
    )
    // Seleciona todas as bases por padrão
    setFormSelectedKbs(knowledgeBases.map((k) => k.id))
    // Seleciona todas as habilidades ativas por padrão
    setFormSelectedSkills(skills.filter((s) => s.enabled).map((s) => s.key))
    setFormIsActive(true)
    setWizardOpen(true)
  }

  // Abrir wizard para editar agente existente
  const handleOpenEditAgent = (agent: AiAgent) => {
    setEditingAgentId(agent.id)
    setWizardStep(1)
    setFormName(agent.name)
    setFormPurpose(agent.purpose_instructions || '')
    setFormFallback(agent.fallback_message || '')
    setFormSelectedKbs(agent.knowledge_base_ids || [])
    setFormSelectedSkills(agent.skills_config || skills.filter((s) => s.enabled).map((s) => s.key))
    setFormIsActive(agent.is_active ?? true)
    setWizardOpen(true)
  }

  // Salvar agente no backend
  const handleSaveAgent = async () => {
    if (!team?.id || !formName.trim()) {
      toast({
        variant: 'destructive',
        title: 'Nome obrigatório',
        description: 'Informe um nome para o agente.',
      })
      return
    }

    setSavingAgent(true)
    try {
      const payload: Partial<AiAgent> = {
        team: team.id,
        name: formName.trim(),
        purpose_instructions: formPurpose.trim(),
        fallback_message: formFallback.trim(),
        knowledge_base_ids: formSelectedKbs,
        skills_config: formSelectedSkills,
        is_active: formIsActive,
      }

      if (editingAgentId) {
        await aiAgentService.update(editingAgentId, payload)
        toast({
          title: 'Agente atualizado com sucesso!',
          description: `O agente "${formName.trim()}" foi sincronizado.`,
        })
      } else {
        // Se for o primeiro da equipe, marcar como default
        if (agents.length === 0) {
          payload.is_default = true
        }
        await aiAgentService.create(payload)
        toast({
          title: 'Agente criado com sucesso!',
          description: `O agente "${formName.trim()}" já está pronto para uso.`,
        })
      }

      await loadData()
      setWizardOpen(false)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar agente',
        description: err.message || 'Falha ao persistir alterações.',
      })
    } finally {
      setSavingAgent(false)
    }
  }

  // Excluir agente
  const handleDeleteAgent = async () => {
    if (!deleteConfirmAgent) return
    setDeleting(true)
    try {
      await aiAgentService.delete(deleteConfirmAgent.id)
      toast({
        title: 'Agente excluído',
        description: `O agente "${deleteConfirmAgent.name}" foi removido.`,
      })
      await loadData()
      setDeleteConfirmAgent(null)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir agente',
        description: err.message || 'Falha ao excluir agente.',
      })
    } finally {
      setDeleting(false)
    }
  }

  // Definir como principal / default
  const handleSetDefaultAgent = async (agent: AiAgent) => {
    if (!team?.id) return
    try {
      await aiAgentService.setDefault(agent.id, team.id)
      toast({
        title: 'Agente padrão atualizado',
        description: `"${agent.name}" agora é o agente principal da Central WhatsApp.`,
      })
      await loadData()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar agente padrão',
        description: err.message,
      })
    }
  }

  // Toggle ativo / inativo do agente
  const handleToggleAgentActive = async (agent: AiAgent, checked: boolean) => {
    try {
      await aiAgentService.update(agent.id, { is_active: checked })
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, is_active: checked } : a)))
      toast({
        title: checked ? 'Agente ativado' : 'Agente desativado',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar status',
        description: err.message,
      })
    }
  }

  // Abrir teste do agente
  const handleOpenTest = (agent: AiAgent) => {
    setTestingAgent(agent)
    setTestReply('')
    setTestModalOpen(true)
  }

  // Executar teste do agente
  const handleRunTest = async () => {
    if (!team?.id || !testPrompt.trim()) return
    setTestLoading(true)
    try {
      const { agentService } = await import('@/services/crm')
      const res = await agentService.chat({
        team_id: team.id,
        message: `[TESTE DO AGENTE "${testingAgent?.name || 'Agente'}"]: ${testPrompt}`,
      })
      setTestReply(res.reply)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro no teste',
        description: err.message || 'Falha ao consultar a IA.',
      })
    } finally {
      setTestLoading(false)
    }
  }

  // Toggle de Habilidade na aba Habilidades
  const handleToggleSkill = async (key: string, enabled: boolean) => {
    if (!team?.id) return
    const updated = skills.map((s) => (s.key === key ? { ...s, enabled } : s))
    setSkills(updated)
    try {
      await automationsService.saveAgentExitSkills(team.id, updated)
      toast({
        title: 'Habilidade atualizada',
        description: `Regra ${enabled ? 'ativada' : 'pausada'} com sucesso.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar habilidade',
        description: err.message,
      })
    }
  }

  return (
    <div className="space-y-6 pb-20 max-w-6xl mx-auto">
      {/* Top Header - RD Station Style: "Inteligência Artificial" › "Agentes e habilidades" + "+ Criar" */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
        <div>
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Inteligência Artificial
          </span>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            Agentes e habilidades
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'agents' && (
            <Button
              onClick={handleOpenCreateAgent}
              className="h-10 px-5 text-xs font-bold bg-[#0F2942] hover:bg-[#0A1E30] text-white rounded-xl shadow-xs flex items-center gap-2 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Criar</span>
            </Button>
          )}

          <Button
            onClick={loadData}
            variant="outline"
            title="Recarregar"
            className="h-10 w-10 p-0 rounded-xl border-[#E5E9F0] text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-teal-600' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Tabs navigation: Agentes | Habilidades (Padrão RD Station Conversas) */}
      <div className="border-b border-[#E5E9F0] flex items-center gap-8">
        <button
          type="button"
          onClick={() => setActiveTab('agents')}
          className={`pb-3 text-sm font-semibold transition-all relative ${
            activeTab === 'agents'
              ? 'text-teal-600 border-b-2 border-teal-600'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Agentes</span>
          {agents.length > 0 && (
            <span className="ml-2 text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 font-bold">
              {agents.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('skills')}
          className={`pb-3 text-sm font-semibold transition-all relative ${
            activeTab === 'skills'
              ? 'text-teal-600 border-b-2 border-teal-600'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <span>Habilidades</span>
          {skills.length > 0 && (
            <span className="ml-2 text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 font-bold">
              {skills.length}
            </span>
          )}
        </button>
      </div>

      {/* ========================================================= */}
      {/* ABA 1: LISTA DE AGENTES (Estilo RD Conversas)              */}
      {/* ========================================================= */}
      {activeTab === 'agents' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Agentes usam Inteligência Artificial para responder automaticamente durante uma conversa
            no chatbot da Central WhatsApp.{' '}
            <a
              href="#instrucoes"
              onClick={(e) => {
                e.preventDefault()
                toast({
                  title: 'Múltiplos Agentes Especializados',
                  description:
                    'Crie agentes para Matrículas 2027, Rematrícula ou Financeiro com bases e propósitos específicos.',
                })
              }}
              className="text-teal-600 font-semibold hover:underline"
            >
              Saiba Mais
            </a>
          </p>

          {/* Clean White Table Card: NOME DO AGENTE | TESTAR | AÇÕES */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-xs overflow-hidden">
            <Table>
              <TableHeader className="bg-transparent border-b border-[#E5E9F0]">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pl-6">
                    Nome do Agente
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 w-44 text-center">
                    Bases Vinculadas
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 w-28 text-center">
                    Status
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pr-6 text-right w-44">
                    Ação
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      <RefreshCw className="w-4 h-4 animate-spin text-teal-600 inline mr-2" />
                      Carregando agentes…
                    </TableCell>
                  </TableRow>
                ) : agents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      Nenhum agente cadastrado. Clique no botão <strong>"+ Criar"</strong> acima
                      para adicionar o primeiro agente.
                    </TableCell>
                  </TableRow>
                ) : (
                  agents.map((ag) => {
                    const kbCount = (ag.knowledge_base_ids || []).length
                    return (
                      <TableRow
                        key={ag.id}
                        className="hover:bg-slate-50/50 transition-colors border-b border-[#E5E9F0]"
                      >
                        {/* Nome do Agente + Badge Principal */}
                        <TableCell className="py-4 pl-6">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                              <Bot className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-900">{ag.name}</span>
                                {ag.is_default && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-300">
                                    Principal (WhatsApp)
                                  </span>
                                )}
                              </div>
                              {ag.purpose_instructions && (
                                <p className="text-[11px] text-slate-500 line-clamp-1 max-w-md mt-0.5">
                                  {ag.purpose_instructions}
                                </p>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        {/* Bases Vinculadas */}
                        <TableCell className="py-4 text-center">
                          <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                            {kbCount === 0 ? 'Todas as bases' : `${kbCount} base(s)`}
                          </span>
                        </TableCell>

                        {/* Status Ativo / Inativo */}
                        <TableCell className="py-4 text-center">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                              ag.is_active
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}
                          >
                            {ag.is_active ? 'Ativo' : 'Pausado'}
                          </span>
                        </TableCell>

                        {/* Botão Testar + Menu de Ações (Editar, Excluir, Definir Padrão) */}
                        <TableCell className="py-4 pr-6 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* Botão Testar com ícone Play estilo RD */}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleOpenTest(ag)}
                              className="h-8 px-3 text-xs font-semibold text-[#026AA2] hover:text-[#025682] hover:bg-sky-50 flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-[#026AA2]" />
                              <span>Testar</span>
                            </Button>

                            {/* Menu de Ações */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                                  title="Opções"
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-48 text-xs rounded-xl">
                                <DropdownMenuItem
                                  onClick={() => handleOpenEditAgent(ag)}
                                  className="cursor-pointer gap-2"
                                >
                                  <Edit2 className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Editar</span>
                                </DropdownMenuItem>

                                {canManageSettingsAndTeam && (
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setEditorArquivosPara(ag)
                                      setAgenteAtualizado(ag)
                                    }}
                                    className="cursor-pointer gap-2"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Bases de arquivos</span>
                                  </DropdownMenuItem>
                                )}

                                {!ag.is_default && (
                                  <DropdownMenuItem
                                    onClick={() => handleSetDefaultAgent(ag)}
                                    className="cursor-pointer gap-2"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                                    <span>Definir como Principal</span>
                                  </DropdownMenuItem>
                                )}

                                <DropdownMenuItem
                                  onClick={() => handleToggleAgentActive(ag, !ag.is_active)}
                                  className="cursor-pointer gap-2"
                                >
                                  <Switch checked={ag.is_active} className="scale-75" />
                                  <span>{ag.is_active ? 'Pausar agente' : 'Ativar agente'}</span>
                                </DropdownMenuItem>

                                <DropdownMenuItem
                                  onClick={() => setDeleteConfirmAgent(ag)}
                                  className="cursor-pointer gap-2 text-rose-600 focus:text-rose-700 focus:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Excluir agente</span>
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>

            {/* Footer Paginação Estilo RD */}
            <div className="p-4 bg-white border-t border-[#E5E9F0] flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-3">
              <div className="flex items-center gap-2">
                <span>Exibindo</span>
                <span className="font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                  {agents.length}
                </span>
                <span>de {agents.length} agente(s)</span>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-slate-400 cursor-not-allowed">Anterior</span>
                <span className="w-6 h-6 rounded bg-slate-100 font-bold text-slate-800 flex items-center justify-center">
                  1
                </span>
                <span className="text-slate-400 cursor-not-allowed">Próximo</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* EDITOR DE BASES POR ARQUIVOS (Run B 2a — somente admin)    */}
      {/* ========================================================= */}
      {editorArquivosPara && team?.id && (
        <AreaGuardInline>
          <EditorAgenteArquivos
            agente={agenteAtualizado || editorArquivosPara}
            teamId={team.id}
            onAgenteAtualizado={(novo) => {
              setAgenteAtualizado(novo)
              // Reflete o toggle na lista de agentes
              setAgents((atual) => atual.map((a) => (a.id === novo.id ? novo : a)))
            }}
          />
        </AreaGuardInline>
      )}

      {/* ========================================================= */}
      {/* ABA 2: HABILIDADES DE SAÍDA DO AGENTE IA (Migradas aqui)   */}
      {/* ========================================================= */}
      {activeTab === 'skills' && (
        <div className="space-y-4">
          <div className="bg-[#F8FAFC] p-4 rounded-xl border border-[#E5E9F0] text-xs text-slate-600 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-semibold text-slate-800 block">
                Habilidades definem o que o agente pode fazer durante a conversa.
              </span>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Quando uma habilidade de saída é acionada, o agente transfere o atendimento
                imediatamente para um consultor humano na Central WhatsApp, atualiza o status para{' '}
                <strong>"Humano no controle"</strong> e emite notificação no CRM.
              </p>
            </div>
          </div>

          {/* Clean White Table Card (HABILIDADE | TIPO "SAÍDA DO AGENTE" | DESCRIÇÃO | STATUS) */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-xs overflow-hidden">
            <Table>
              <TableHeader className="bg-transparent border-b border-[#E5E9F0]">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pl-6">
                    Habilidade
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 w-36">
                    Tipo
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5">
                    Descrição
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pr-6 text-right w-28">
                    Status
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {skills.map((skill) => (
                  <TableRow
                    key={skill.key}
                    className="hover:bg-slate-50/50 transition-colors border-b border-[#E5E9F0]"
                  >
                    {/* Habilidade */}
                    <TableCell className="py-4 pl-6 font-bold text-xs text-slate-900 max-w-xs">
                      {skill.title}
                    </TableCell>

                    {/* Tipo: Badge "SAÍDA DO AGENTE" */}
                    <TableCell className="py-4">
                      <span className="inline-block px-2.5 py-1 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase tracking-wider border border-slate-200">
                        {skill.type || 'SAÍDA DO AGENTE'}
                      </span>
                    </TableCell>

                    {/* Descrição */}
                    <TableCell className="py-4 text-xs text-slate-600 leading-relaxed">
                      {skill.description}
                    </TableCell>

                    {/* Toggle */}
                    <TableCell className="py-4 pr-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Switch
                          checked={skill.enabled}
                          onCheckedChange={(val) => handleToggleSkill(skill.key, val)}
                        />
                        <span
                          className={`text-[11px] font-semibold w-12 text-left ${
                            skill.enabled ? 'text-teal-700' : 'text-slate-400'
                          }`}
                        >
                          {skill.enabled ? 'Ativa' : 'Pausada'}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* ASSISTENTE DE CRIAÇÃO / EDIÇÃO DE AGENTE (3 PASSOS RD)     */}
      {/* ========================================================= */}
      {wizardOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="bg-white w-full max-w-3xl rounded-2xl border border-[#E5E9F0] shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
            {/* Top Bar estilo RD: ← Novo agente | Cancelar e Avançar / Salvar no topo */}
            <div className="px-6 py-4 border-b border-[#E5E9F0] flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (wizardStep > 1) {
                      setWizardStep((prev) => (prev - 1) as 1 | 2 | 3)
                    } else {
                      setWizardOpen(false)
                    }
                  }}
                  className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                  <span className="text-[11px] text-slate-400 block font-medium">Agentes</span>
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight leading-tight">
                    {editingAgentId ? 'Editar agente' : 'Novo agente'}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWizardOpen(false)}
                  disabled={savingAgent}
                  className="h-9 px-4 text-xs font-semibold rounded-xl border-[#B9E6FE] bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0284C7] shadow-none"
                >
                  Cancelar
                </Button>

                {wizardStep < 3 ? (
                  <Button
                    type="button"
                    onClick={() => setWizardStep((prev) => (prev + 1) as 1 | 2 | 3)}
                    disabled={!formName.trim()}
                    className="h-9 px-5 text-xs font-bold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 shadow-none"
                  >
                    Avançar
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={handleSaveAgent}
                    disabled={savingAgent || !formName.trim()}
                    className="h-9 px-5 text-xs font-bold rounded-xl bg-[#0F2942] hover:bg-[#0A1E30] text-white shadow-xs"
                  >
                    {savingAgent ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                        <span>Salvando…</span>
                      </>
                    ) : (
                      'Salvar agente'
                    )}
                  </Button>
                )}
              </div>
            </div>

            {/* Breadcrumb Steps: Finalidade › Base de conhecimento › Habilidades */}
            <div className="px-6 py-3 border-b border-[#E5E9F0] bg-slate-50/60 flex items-center gap-2 text-xs font-medium">
              <button
                type="button"
                onClick={() => setWizardStep(1)}
                className={`transition-colors ${
                  wizardStep === 1
                    ? 'text-teal-700 font-bold'
                    : wizardStep > 1
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400'
                }`}
              >
                Finalidade
              </button>
              <ChevronRight className="w-3 h-3 text-slate-400" />
              <button
                type="button"
                onClick={() => setWizardStep(2)}
                className={`transition-colors ${
                  wizardStep === 2
                    ? 'text-teal-700 font-bold'
                    : wizardStep > 2
                      ? 'text-slate-600 hover:text-slate-900'
                      : 'text-slate-400'
                }`}
              >
                Base de conhecimento
              </button>
              <ChevronRight className="w-3 h-3 text-slate-400" />
              <button
                type="button"
                onClick={() => setWizardStep(3)}
                className={`transition-colors ${
                  wizardStep === 3 ? 'text-teal-700 font-bold' : 'text-slate-400'
                }`}
              >
                Habilidades
              </button>
            </div>

            {/* Wizard Body por Passo */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-white">
              {/* PASSO 1: FINALIDADE (Exatamente como o print da RD) */}
              {wizardStep === 1 && (
                <div className="space-y-6 max-w-xl">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Finalidade</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Explique ao agente o que ele deve fazer
                    </p>
                  </div>

                  {/* Nome do agente */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-800">
                      Nome do agente <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Meu agente"
                      className="h-10 text-xs rounded-xl border-[#E5E9F0] focus-visible:ring-teal-500"
                    />
                  </div>

                  {/* Finalidade do agente (instruções diretas) */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-800">Finalidade do agente</Label>
                    <Textarea
                      value={formPurpose}
                      onChange={(e) => setFormPurpose(e.target.value)}
                      rows={4}
                      placeholder="Você é o assistente virtual da empresa. Sua função é atender os visitantes do site através de um chat ao vivo na página."
                      className="text-xs rounded-xl border-[#E5E9F0] focus-visible:ring-teal-500 resize-none leading-relaxed"
                    />
                    <span className="text-[11px] text-slate-400 block">
                      Dê um propósito do agente através de instruções diretas
                    </span>
                  </div>

                  {/* Mensagem de fallback quando não entende o conteúdo */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-800">
                      Mensagem quando o agente recebe um tipo de conteúdo que não consegue entender
                    </Label>
                    <Input
                      value={formFallback}
                      onChange={(e) => setFormFallback(e.target.value)}
                      placeholder="Me desculpe, não consigo entender esse tipo de conteúdo. Envie texto, imagem ou áudio com no máximo 15MB."
                      className="h-10 text-xs rounded-xl border-[#E5E9F0] focus-visible:ring-teal-500"
                    />
                    <span className="text-[11px] text-slate-400 block">
                      A mensagem vai ser enviada quando o arquivo não puder ser analisado pelo
                      sistema.
                    </span>
                  </div>

                  {/* Toggle Ativo */}
                  <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-[#E5E9F0]">
                    <div>
                      <span className="text-xs font-bold text-slate-800 block">
                        Status do Agente
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formIsActive
                          ? 'Agente ativo e pronto para responder mensagens'
                          : 'Agente em pausa'}
                      </span>
                    </div>
                    <Switch checked={formIsActive} onCheckedChange={setFormIsActive} />
                  </div>
                </div>
              )}

              {/* PASSO 2: BASE DE CONHECIMENTO */}
              {wizardStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Bases de Conhecimento</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Selecione quais bases de conhecimento este agente deve consultar para
                      responder às dúvidas.
                    </p>
                  </div>

                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {knowledgeBases.length === 0 ? (
                      <div className="p-8 text-center border-2 border-dashed border-slate-200 rounded-2xl text-xs text-slate-500">
                        Nenhuma base cadastrada ainda. Acesse a aba{' '}
                        <strong>Base de Conhecimento</strong> para cadastrar seus conteúdos.
                      </div>
                    ) : (
                      knowledgeBases.map((kb) => {
                        const isSelected = formSelectedKbs.includes(kb.id)
                        return (
                          <div
                            key={kb.id}
                            onClick={() => {
                              if (isSelected) {
                                setFormSelectedKbs((prev) => prev.filter((id) => id !== kb.id))
                              } else {
                                setFormSelectedKbs((prev) => [...prev, kb.id])
                              }
                            }}
                            className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-teal-50/60 border-teal-300 shadow-2xs'
                                : 'bg-white border-[#E5E9F0] hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'bg-teal-600 text-white'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                <BookOpen className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="text-xs font-bold text-slate-900 block">
                                  {kb.title}
                                </span>
                                <span className="text-[11px] text-slate-500 line-clamp-1">
                                  {kb.content ? kb.content.substring(0, 100) : 'Sem resumo'}
                                </span>
                              </div>
                            </div>

                            <div
                              className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${
                                isSelected
                                  ? 'bg-teal-600 border-teal-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5" />}
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              )}

              {/* PASSO 3: HABILIDADES */}
              {wizardStep === 3 && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Habilidades e Regras de Handoff
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Defina em quais cenários este agente deve transferir a conversa para um
                      atendente humano.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {skills.map((sk) => {
                      const isSelected = formSelectedSkills.includes(sk.key)
                      return (
                        <div
                          key={sk.key}
                          onClick={() => {
                            if (isSelected) {
                              setFormSelectedSkills((prev) => prev.filter((k) => k !== sk.key))
                            } else {
                              setFormSelectedSkills((prev) => [...prev, sk.key])
                            }
                          }}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-3 ${
                            isSelected
                              ? 'bg-teal-50/60 border-teal-300 shadow-2xs'
                              : 'bg-white border-[#E5E9F0] hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                isSelected
                                  ? 'bg-teal-600 text-white'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              <ShieldAlert className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-slate-900 block">
                                {sk.title}
                              </span>
                              <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">
                                {sk.description}
                              </p>
                            </div>
                          </div>

                          <div
                            className={`w-5 h-5 rounded flex items-center justify-center border transition-colors shrink-0 mt-1 ${
                              isSelected
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Footer Navigation */}
            <div className="px-6 py-4 border-t border-[#E5E9F0] bg-white flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">Passo {wizardStep} de 3</span>

              <div className="flex items-center gap-2">
                {wizardStep > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setWizardStep((prev) => (prev - 1) as 1 | 2 | 3)}
                    className="h-9 px-4 text-xs font-semibold rounded-xl border-[#E5E9F0]"
                  >
                    Voltar
                  </Button>
                )}

                {wizardStep < 3 ? (
                  <Button
                    type="button"
                    onClick={() => setWizardStep((prev) => (prev + 1) as 1 | 2 | 3)}
                    disabled={!formName.trim()}
                    className="h-9 px-5 text-xs font-bold rounded-xl bg-[#0F2942] hover:bg-[#0A1E30] text-white"
                  >
                    Avançar
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={handleSaveAgent}
                    disabled={savingAgent || !formName.trim()}
                    className="h-9 px-5 text-xs font-bold rounded-xl bg-[#0F2942] hover:bg-[#0A1E30] text-white"
                  >
                    {savingAgent ? 'Salvando…' : 'Finalizar e Salvar'}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL DE TESTE DO AGENTE (Preview com FormattedMessageRenderer) */}
      {/* ========================================================= */}
      <Dialog open={testModalOpen} onOpenChange={setTestModalOpen}>
        <DialogContent className="max-w-2xl rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Play className="w-4 h-4 text-teal-600 fill-teal-600" />
              <span>Testar Agente: {testingAgent?.name}</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700">
                Pergunta da Família (Simulação)
              </Label>
              <Input
                value={testPrompt}
                onChange={(e) => setTestPrompt(e.target.value)}
                placeholder="Ex: Como funciona o horário de funcionamento e os valores?"
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <Button
              onClick={handleRunTest}
              disabled={testLoading || !testPrompt.trim()}
              className="h-9 px-4 text-xs bg-[#0F2942] hover:bg-[#0A1E30] text-white font-bold rounded-xl"
            >
              {testLoading ? 'Consultando IA…' : 'Simular Resposta'}
            </Button>

            {/* Caixa de Resposta */}
            <div className="p-4 rounded-xl bg-slate-900 text-white min-h-[140px] max-h-[260px] overflow-y-auto space-y-2 border border-slate-800">
              <div className="flex items-center justify-between text-[10px] text-teal-400 border-b border-slate-800 pb-1.5">
                <span className="font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Resposta Gerada pelo Agente
                </span>
                <span className="text-slate-400">{testingAgent?.name}</span>
              </div>

              {testReply ? (
                <div className="text-xs leading-relaxed text-slate-200">
                  <FormattedMessageRenderer content={testReply} bubbleType="sent" />
                </div>
              ) : (
                <p className="text-xs text-slate-500 italic pt-6 text-center">
                  Digite uma pergunta acima e clique em "Simular Resposta" para verificar como este
                  agente responde.
                </p>
              )}
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTestModalOpen(false)}
              className="h-9 text-xs rounded-xl"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO                          */}
      {/* ========================================================= */}
      <Dialog
        open={Boolean(deleteConfirmAgent)}
        onOpenChange={(open) => !open && setDeleteConfirmAgent(null)}
      >
        <DialogContent className="max-w-md rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-600" />
              <span>Excluir Agente</span>
            </DialogTitle>
          </DialogHeader>

          <p className="text-xs text-slate-600 py-2 leading-relaxed">
            Tem certeza que deseja excluir o agente <strong>"{deleteConfirmAgent?.name}"</strong>?
            Esta ação não pode ser desfeita.
          </p>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteConfirmAgent(null)}
              disabled={deleting}
              className="h-9 text-xs rounded-xl"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleDeleteAgent}
              disabled={deleting}
              className="h-9 text-xs rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              {deleting ? 'Excluindo…' : 'Sim, excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AgentsAndSkills

/**
 * Guarda de admin inline (mesma regra do AreaGuardAdmin, sem redirecionar):
 * em não-admin mostra a mensagem de acesso restrito no lugar do editor.
 */
function AreaGuardInline({ children }: { children: React.ReactNode }) {
  const { role } = useAuth()
  if (role !== 'admin') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
        <ShieldAlert className="w-6 h-6 text-rose-400" />
        A gestão de bases por arquivos é exclusiva de administradores.
      </div>
    )
  }
  return <>{children}</>
}
