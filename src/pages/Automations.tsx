import React, { useState, useEffect, useMemo } from 'react'
import {
  Zap,
  MessageSquare,
  Mail,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  CalendarCheck,
  Cake,
  FileWarning,
  HeartHandshake,
  Settings,
  History,
  Check,
  RefreshCw,
  Play,
  Search,
  Plus,
  SlidersHorizontal,
  Bot,
  Layers,
  ChevronRight,
  MoreVertical,
  Pencil,
  Info,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { automationsService, dealService } from '@/services/crm'
import type { AutomationConfig, AutomationLog, TriggerKey, Deal, AgentExitSkill } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useToast } from '@/hooks/use-toast'
import { formatDateBR } from '@/lib/formatters'

export const Automations: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Navigation tabs in RD Station Conversas style: Automação de Conversas, Agentes e Habilidades, Histórico
  const [activeTab, setActiveTab] = useState<'automations' | 'skills' | 'logs'>('automations')

  const [configs, setConfigs] = useState<AutomationConfig[]>([])
  const [logs, setLogs] = useState<AutomationLog[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [skills, setSkills] = useState<AgentExitSkill[]>([])
  const [loading, setLoading] = useState(true)
  const [searchFilter, setSearchFilter] = useState('')

  // Edit Automation Modal State
  const [selectedConfig, setSelectedConfig] = useState<AutomationConfig | null>(null)
  const [editModalOpen, setEditModalOpen] = useState(false)
  const [editChannel, setEditChannel] = useState<'whatsapp' | 'email' | 'both'>('whatsapp')
  const [editWhatsappTemplate, setEditWhatsappTemplate] = useState('')
  const [editEmailSubject, setEditEmailSubject] = useState('')
  const [editEmailBody, setEditEmailBody] = useState('')
  const [savingConfig, setSavingConfig] = useState(false)

  // Test Trigger Modal State
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [testTriggerConfig, setTestTriggerConfig] = useState<AutomationConfig | null>(null)
  const [testRecipientName, setTestRecipientName] = useState('Família Silveira')
  const [testRecipientContact, setTestRecipientContact] = useState('(11) 98765-4321')
  const [testChannel, setTestChannel] = useState<'whatsapp' | 'email'>('whatsapp')
  const [testingTrigger, setTestingTrigger] = useState(false)

  // Create Automation Modal (for RD Header "+ Criar automação")
  const [createModalOpen, setCreateModalOpen] = useState(false)

  // PAUSA GERAL (21/11/2026): a direção pediu ZERO mensagens automáticas.
  // O campo `automations_enabled` do time é o interruptor que os crons
  // consultam; quando desligado, NENHUM gatilho dispara — os toggles da
  // lista continuam mostrando a configuração de cada automação, mas a faixa
  // avisa que estão suspensas.
  const [pausaGeral, setPausaGeral] = useState(true)

  const loadData = async () => {
    if (!team?.id) return
    setLoading(true)
    try {
      const [cfgs, lgs, dls, skl] = await Promise.all([
        automationsService.getConfigsByTeam(team.id),
        automationsService.getLogsByTeam(team.id, 40),
        dealService.getDealsByTeam(team.id).catch(() => [] as Deal[]),
        automationsService.getAgentExitSkills(team.id).catch(() => [] as AgentExitSkill[]),
      ])
      setConfigs(cfgs)
      setLogs(lgs)
      setDeals(dls)
      setSkills(skl)
      setPausaGeral(team.automations_enabled === false)
    } catch (err) {
      console.error('Error loading automations:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar automações',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  // Toggle Automation Config
  const handleToggle = async (config: AutomationConfig, enabled: boolean) => {
    try {
      const updated = await automationsService.updateConfig(config.id, {
        enabled,
        updated_by_name: user?.name || 'Alfredo',
      })
      setConfigs((prev) => prev.map((c) => (c.id === config.id ? updated : c)))
      toast({
        title: enabled ? 'Gatilho ativado' : 'Gatilho desativado',
        description: `Automação "${config.title}" ${enabled ? 'ativada' : 'pausada'}.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao alterar status',
      })
    }
  }

  // Toggle Agent Exit Skill
  const handleToggleSkill = async (skillKey: string, enabled: boolean) => {
    if (!team?.id) return
    const updatedSkills = skills.map((s) => (s.key === skillKey ? { ...s, enabled } : s))
    setSkills(updatedSkills)

    try {
      await automationsService.saveAgentExitSkills(team.id, updatedSkills)
      const targetSkill = updatedSkills.find((s) => s.key === skillKey)
      toast({
        title: enabled ? 'Habilidade de saída ativada' : 'Habilidade de saída pausada',
        description: `Regra "${targetSkill?.title}" ${enabled ? 'vigente para transbordo' : 'desativada'}.`,
      })
    } catch (err: any) {
      // Revert local state on error
      setSkills(skills)
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar habilidade',
        description: err.message || 'Falha ao atualizar regra.',
      })
    }
  }

  const handleOpenEdit = (config: AutomationConfig) => {
    setSelectedConfig(config)
    setEditChannel(config.channel || 'whatsapp')
    setEditWhatsappTemplate(config.template_whatsapp || '')
    setEditEmailSubject(config.template_email_subject || '')
    setEditEmailBody(config.template_email_body || '')
    setEditModalOpen(true)
  }

  const handleSaveConfig = async () => {
    if (!selectedConfig) return
    setSavingConfig(true)
    try {
      const updated = await automationsService.updateConfig(selectedConfig.id, {
        channel: editChannel,
        template_whatsapp: editWhatsappTemplate,
        template_email_subject: editEmailSubject,
        template_email_body: editEmailBody,
        updated_by_name: user?.name || 'Alfredo',
      })
      setConfigs((prev) => prev.map((c) => (c.id === selectedConfig.id ? updated : c)))
      toast({
        title: 'Automação atualizada!',
        description: 'Os novos templates e canais já estão vigentes.',
      })
      setEditModalOpen(false)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: err.message,
      })
    } finally {
      setSavingConfig(false)
    }
  }

  const handleOpenTest = (config: AutomationConfig) => {
    setTestTriggerConfig(config)
    setTestChannel(config.channel === 'email' ? 'email' : 'whatsapp')
    setTestRecipientName('Família Oliveira')
    setTestRecipientContact('(11) 99123-4567')
    setTestModalOpen(true)
  }

  const handleRunTest = async () => {
    if (!team?.id || !testTriggerConfig) return
    setTestingTrigger(true)
    try {
      // A resposta diz o que REALMENTE aconteceu. Antes a tela afirmava
      // "executado com sucesso" sempre, mesmo quando nenhuma mensagem saía —
      // era o mesmo defeito do log, na interface.
      const resultado: any = await automationsService.testTrigger({
        team_id: team.id,
        trigger_key: testTriggerConfig.trigger_key,
        deal_id: deals.length > 0 ? deals[0].id : null,
        recipient_name: testRecipientName,
        recipient_contact: testRecipientContact,
        channel: testChannel,
      })

      if (resultado?.status === 'enviado') {
        toast({
          title: 'Mensagem enviada de verdade',
          description: `A Meta aceitou o envio para ${testRecipientContact}. Confira no WhatsApp do destinatário.`,
        })
      } else if (resultado?.status === 'falhou') {
        toast({
          variant: 'destructive',
          title: 'Não foi enviado',
          description:
            resultado?.detalhe || 'A Meta recusou o envio. O motivo ficou registrado no histórico.',
        })
      } else {
        toast({
          title: 'Teste simulado — nada foi enviado',
          description:
            resultado?.detalhe ||
            'Nenhuma mensagem saiu. O texto abaixo é só a prévia da automação.',
        })
      }

      setTestModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro no teste',
        description: err.message,
      })
    } finally {
      setTestingTrigger(false)
    }
  }

  // Filtered automations by search input
  const filteredConfigs = useMemo(() => {
    if (!searchFilter.trim()) return configs
    const q = searchFilter.toLowerCase()
    return configs.filter(
      (c) =>
        c.title?.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.trigger_key?.toLowerCase().includes(q),
    )
  }, [configs, searchFilter])

  // Map editor name fallback
  const getEditorName = (cfg: AutomationConfig, idx: number) => {
    if (cfg.updated_by_name) return cfg.updated_by_name
    const names = ['Alfredo', 'Vanessa', 'Letticia', 'Beatriz', 'Carlos']
    return names[idx % names.length]
  }

  // Format date in RD style: "09/09/2026 às 10:46"
  const formatRdDate = (isoDate?: string) => {
    if (!isoDate) return 'Hoje às 10:30'
    try {
      const d = new Date(isoDate)
      const day = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const year = d.getFullYear()
      const hours = String(d.getHours()).padStart(2, '0')
      const mins = String(d.getMinutes()).padStart(2, '0')
      return `${day}/${month}/${year} às ${hours}:${mins}`
    } catch {
      return formatDateBR(isoDate)
    }
  }

  return (
    <div className="space-y-6 pb-20 max-w-6xl mx-auto">
      {/* Top Header - RD Station Clean Style */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
        <div>
          {activeTab === 'skills' ? (
            <div>
              <span className="text-xs font-medium text-slate-400 block mb-0.5">
                Inteligência Artificial
              </span>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Agentes e habilidades
              </h1>
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Automação de conversas
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Com a automação de conversas, crie respostas automáticas para atender 24h por dia.{' '}
                <a
                  href="#regras"
                  onClick={(e) => {
                    e.preventDefault()
                    setActiveTab('skills')
                  }}
                  className="text-teal-600 hover:text-teal-700 font-medium underline"
                >
                  Saiba Mais
                </a>
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'skills' ? (
            <Button
              onClick={() => setActiveTab('automations')}
              variant="outline"
              className="h-10 px-4 text-xs font-semibold rounded-xl border-[#E5E9F0] text-slate-700 hover:bg-slate-50"
            >
              <Bot className="w-4 h-4 mr-1.5 text-teal-600" />
              <span>Ver Automações</span>
            </Button>
          ) : (
            <Button
              onClick={() => setCreateModalOpen(true)}
              className="h-10 px-5 text-xs font-bold bg-[#0F2942] hover:bg-[#0A1E30] text-white rounded-xl shadow-xs flex items-center gap-2 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Criar automação</span>
            </Button>
          )}

          <Button
            onClick={loadData}
            variant="outline"
            title="Atualizar lista"
            className="h-10 w-10 p-0 rounded-xl border-[#E5E9F0] text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-teal-600' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Tabs navigation: Automação de Conversas / Habilidades / Logs de Disparos */}
      <div className="border-b border-[#E5E9F0]">
        <nav className="flex items-center gap-6">
          <button
            onClick={() => setActiveTab('automations')}
            className={`pb-3 text-sm font-semibold transition-colors relative ${
              activeTab === 'automations'
                ? 'text-[#0F2942] border-b-2 border-[#0F2942]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Automações de Conversas
            <span className="ml-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
              {configs.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('skills')}
            className={`pb-3 text-sm font-semibold transition-colors relative ${
              activeTab === 'skills'
                ? 'text-[#0F2942] border-b-2 border-[#0F2942]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Habilidades de Saída (IA)
            <span className="ml-1.5 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[11px] font-bold border border-teal-200">
              {skills.filter((s) => s.enabled).length}/{skills.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('logs')}
            className={`pb-3 text-sm font-semibold transition-colors relative ${
              activeTab === 'logs'
                ? 'text-[#0F2942] border-b-2 border-[#0F2942]'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Histórico & Logs
            <span className="ml-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
              {logs.length}
            </span>
          </button>
        </nav>
      </div>

      {/* ========================================================= */}
      {/* ABA 1: AUTOMAÇÃO DE CONVERSAS (LISTA NO PADRÃO RD STATION) */}
      {/* ========================================================= */}
      {activeTab === 'automations' && (
        <div className="space-y-4">
          {/* Faixa de pausa geral (21/11/2026): com o interruptor do time
              desligado, o motor NÃO envia nada — os toggles individuais
              continuam aí, mas suspensos. */}
          {pausaGeral && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-semibold block">
                  Todas as automações estão pausadas pela direção.
                </span>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  Nenhuma mensagem automática de WhatsApp está sendo enviada. Os interruptores
                  abaixo mostram a configuração, mas permanecem suspensos até que o envio automático
                  seja reativado nas Configurações da escola.
                </p>
              </div>
            </div>
          )}

          {/* Top Search Bar */}
          <div className="relative max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Buscar pelo nome da automação"
              className="pl-10 h-10 text-xs rounded-xl border-[#E5E9F0] bg-white placeholder:text-slate-400 focus:border-teal-500"
            />
          </div>

          {/* Clean White Table Card */}
          <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-xs overflow-hidden">
            <Table>
              <TableHeader className="bg-transparent border-b border-[#E5E9F0]">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pl-6">
                    Nome da Automação
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5">
                    Última Atualização
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5">
                    Editado Por
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 text-center">
                    Status
                  </TableHead>
                  <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pr-6 text-right">
                    Ações
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12 text-xs text-slate-400">
                      <RefreshCw className="w-4 h-4 animate-spin text-teal-600 inline mr-2" />
                      Carregando fluxos de automação…
                    </TableCell>
                  </TableRow>
                ) : filteredConfigs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12 text-xs text-slate-400">
                      Nenhuma automação encontrada com o termo "{searchFilter}".
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredConfigs.map((cfg, idx) => (
                    <TableRow
                      key={cfg.id}
                      className="hover:bg-slate-50/50 transition-colors border-b border-[#E5E9F0]"
                    >
                      {/* Nome da Automação + Chip do WhatsApp */}
                      <TableCell className="py-4 pl-6">
                        <div className="space-y-1.5">
                          <span className="text-xs font-bold text-slate-900 block">
                            {cfg.title}
                          </span>

                          <div className="flex items-center gap-2">
                            {/* Chip Verde Suave WhatsApp com Ícone (Padrão RD) */}
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0] text-[10px] font-semibold">
                              <MessageSquare className="w-3 h-3 text-[#16A34A]" />
                              <span>WhatsApp</span>
                            </span>

                            {cfg.channel === 'email' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                                <Mail className="w-3 h-3 text-sky-600" />
                                <span>E-mail</span>
                              </span>
                            )}

                            {cfg.channel === 'both' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-semibold">
                                <Zap className="w-3 h-3 text-teal-600" />
                                <span>+ E-mail</span>
                              </span>
                            )}

                            {cfg.delay_rule && (
                              <span className="text-[10px] text-slate-400 hidden sm:inline">
                                • {cfg.delay_rule}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Última Atualização */}
                      <TableCell className="py-4 text-xs text-slate-600 font-medium">
                        {formatRdDate(cfg.updated || cfg.created)}
                      </TableCell>

                      {/* Editado Por */}
                      <TableCell className="py-4 text-xs font-semibold text-slate-800">
                        {getEditorName(cfg, idx)}
                      </TableCell>

                      {/* Toggle Ativo/Inativo — com a pausa geral, o interruptor
                          fica desligado e travado (a direção pediu zero envio). */}
                      <TableCell className="py-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Switch
                            checked={pausaGeral ? false : cfg.enabled}
                            disabled={pausaGeral}
                            onCheckedChange={(val) => handleToggle(cfg, val)}
                          />
                          <span
                            className={`text-[11px] font-semibold ${
                              pausaGeral || !cfg.enabled ? 'text-slate-400' : 'text-teal-700'
                            }`}
                          >
                            {pausaGeral ? 'Suspenso' : cfg.enabled ? 'Ativo' : 'Pausado'}
                          </span>
                        </div>
                      </TableCell>

                      {/* Ações: Personalizar / Testar */}
                      <TableCell className="py-4 pr-6 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenEdit(cfg)}
                            title="Editar fluxo"
                            className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenTest(cfg)}
                            disabled={pausaGeral}
                            title={
                              pausaGeral ? 'Automações suspensas pela direção' : 'Testar envio'
                            }
                            className="h-8 px-2.5 text-[11px] font-semibold text-teal-700 border-teal-200 hover:bg-teal-50 rounded-lg flex items-center gap-1 disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" />
                            <span>Testar</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* ABA 2: HABILIDADES DE SAÍDA DO AGENTE IA (PADRÃO RD)      */}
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
                Quando uma habilidade de saída é acionada, a conversa no WhatsApp é transferida
                imediatamente para o status <strong>"Humano no controle"</strong>, atribui o
                atendimento ao membro responsável e envia uma notificação no app.
              </p>
            </div>
          </div>

          {/* Clean White Table Card (HABILIDADE | TIPO "SAÍDA DO AGENTE" | DESCRIÇÃO | TOGGLE) */}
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
      {/* ABA 3: HISTÓRICO & LOG DE DISPAROS                        */}
      {/* ========================================================= */}
      {activeTab === 'logs' && (
        <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-xs overflow-hidden">
          <div className="p-4 border-b border-[#E5E9F0] bg-slate-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-teal-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Histórico de Disparos Automáticos ({logs.length})
              </h2>
            </div>
          </div>

          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5 pl-6">
                  Gatilho
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                  Destinatário
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">Canal</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">Status</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                  Data / Hora
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5 pr-6">
                  Prévia da Mensagem
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                    Carregando logs de disparos…
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-400">
                    Nenhum disparo registrado até o momento.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((lg) => (
                  <TableRow key={lg.id} className="hover:bg-slate-50/60 transition-colors">
                    <TableCell className="py-3 pl-6">
                      <span className="text-xs font-bold text-slate-900 block capitalize">
                        {lg.trigger_key.replace(/_/g, ' ')}
                      </span>
                    </TableCell>
                    <TableCell className="py-3">
                      <div className="text-xs font-semibold text-slate-800">
                        {lg.recipient_name || '-'}
                      </div>
                      <div className="text-[10px] text-slate-400">{lg.recipient_contact}</div>
                    </TableCell>
                    <TableCell className="py-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase ${
                          lg.channel === 'whatsapp'
                            ? 'bg-[#DCFCE7] text-[#15803D]'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {lg.channel}
                      </span>
                    </TableCell>
                    <TableCell className="py-3">
                      <span
                        className={`text-[11px] font-semibold flex items-center gap-1 ${
                          lg.status === 'enviado'
                            ? 'text-emerald-600'
                            : lg.status === 'falhou'
                              ? 'text-rose-600'
                              : 'text-amber-600'
                        }`}
                      >
                        {lg.status === 'enviado' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {lg.status === 'falhou' && <AlertCircle className="w-3.5 h-3.5" />}
                        {(lg.status === 'pendente' || lg.status === 'simulado') && (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span className="capitalize">
                          {lg.status === 'simulado' ? 'Simulado (nada enviado)' : lg.status}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="py-3 text-xs text-slate-500">
                      {lg.sent_at ? new Date(lg.sent_at).toLocaleString('pt-BR') : '-'}
                    </TableCell>
                    <TableCell className="py-3 text-xs text-slate-600 max-w-xs truncate pr-6">
                      {lg.message_preview || '-'}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Edit Automation Modal */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-5 h-5 text-teal-600" />
              Configurar Gatilho: {selectedConfig?.title}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Canal de Envio</Label>
              <Select
                value={editChannel}
                onValueChange={(val: 'whatsapp' | 'email' | 'both') => setEditChannel(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="whatsapp">Apenas WhatsApp</SelectItem>
                  <SelectItem value="email">Apenas E-mail</SelectItem>
                  <SelectItem value="both">WhatsApp e E-mail</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(editChannel === 'whatsapp' || editChannel === 'both') && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Template do WhatsApp</Label>
                <Textarea
                  value={editWhatsappTemplate}
                  onChange={(e) => setEditWhatsappTemplate(e.target.value)}
                  rows={4}
                  placeholder="Olá {{familia}}! Confirmamos sua visita..."
                  className="text-xs resize-none font-mono bg-slate-50"
                />
                <span className="text-[10px] text-slate-400 block">
                  Variáveis: {'{{familia}}'}, {'{{nome_crianca}}'}, {'{{data_visita}}'},{' '}
                  {'{{horario_visita}}'}
                </span>
              </div>
            )}

            {(editChannel === 'email' || editChannel === 'both') && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Assunto do E-mail</Label>
                  <Input
                    value={editEmailSubject}
                    onChange={(e) => setEditEmailSubject(e.target.value)}
                    placeholder="Assunto da mensagem..."
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Corpo do E-mail</Label>
                  <Textarea
                    value={editEmailBody}
                    onChange={(e) => setEditEmailBody(e.target.value)}
                    rows={4}
                    placeholder="Olá {{familia}},\n\nÉ um prazer receber vocês..."
                    className="text-xs resize-none font-mono bg-slate-50"
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditModalOpen(false)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSaveConfig}
              disabled={savingConfig}
              className="text-xs h-9 bg-[#0F2942] hover:bg-[#0A1E30] text-white font-semibold"
            >
              {savingConfig ? 'Salvando…' : 'Salvar Configuração'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Test Trigger Modal */}
      <Dialog open={testModalOpen} onOpenChange={setTestModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Play className="w-5 h-5 text-teal-600" />
              Disparar Teste: {testTriggerConfig?.title}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome da Família / Destinatário
              </Label>
              <Input
                value={testRecipientName}
                onChange={(e) => setTestRecipientName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Contato (WhatsApp ou E-mail)
              </Label>
              <Input
                value={testRecipientContact}
                onChange={(e) => setTestRecipientContact(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Canal</Label>
              <Select
                value={testChannel}
                onValueChange={(val: 'whatsapp' | 'email') => setTestChannel(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="email">E-mail</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTestModalOpen(false)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleRunTest}
              disabled={testingTrigger}
              className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              {testingTrigger ? 'Enviando…' : 'Executar Disparo'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Criar Automação */}
      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-5 h-5 text-teal-600" />
              Criar Nova Automação de Conversa
            </DialogTitle>
          </DialogHeader>

          <div className="py-2 text-xs text-slate-600 space-y-3">
            <p>
              As 6 principais réguas educacionais já estão provisionadas no seu sistema (Confirmação
              de Visita, Lembretes, Pós-Visita, Aniversários, Documentos Pendentes e Indicações).
            </p>
            <p className="text-slate-500">
              Para personalizar as mensagens ou canais de envio de cada fluxo, utilize o botão{' '}
              <strong>"Editar"</strong> na listagem ao lado.
            </p>
          </div>

          <DialogFooter className="pt-2">
            <Button
              onClick={() => setCreateModalOpen(false)}
              className="text-xs h-9 bg-[#0F2942] hover:bg-[#0A1E30] text-white font-semibold"
            >
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Automations
