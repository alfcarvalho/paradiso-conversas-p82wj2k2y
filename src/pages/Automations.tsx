import React, { useState, useEffect } from 'react'
import {
  Zap,
  MessageSquare,
  Mail,
  CheckCircle2,
  AlertCircle,
  Clock,
  Send,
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
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { automationsService, dealService } from '@/services/crm'
import type { AutomationConfig, AutomationLog, TriggerKey, Deal } from '@/types/crm'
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
  const { team } = useAuth()
  const { toast } = useToast()

  const [configs, setConfigs] = useState<AutomationConfig[]>([])
  const [logs, setLogs] = useState<AutomationLog[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)

  // Edit Modal State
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

  const loadData = async () => {
    if (!team?.id) return
    setLoading(true)
    try {
      const [cfgs, lgs, dls] = await Promise.all([
        automationsService.getConfigsByTeam(team.id),
        automationsService.getLogsByTeam(team.id, 40),
        dealService.getDealsByTeam(team.id).catch(() => [] as Deal[]),
      ])
      setConfigs(cfgs)
      setLogs(lgs)
      setDeals(dls)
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

  const handleToggle = async (config: AutomationConfig, enabled: boolean) => {
    try {
      const updated = await automationsService.updateConfig(config.id, { enabled })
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
      const res = await automationsService.testTrigger({
        team_id: team.id,
        trigger_key: testTriggerConfig.trigger_key,
        deal_id: deals.length > 0 ? deals[0].id : null,
        recipient_name: testRecipientName,
        recipient_contact: testRecipientContact,
        channel: testChannel,
      })

      toast({
        title: 'Disparo de teste realizado!',
        description: `Gatilho executado com sucesso no canal ${testChannel.toUpperCase()}.`,
      })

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

  const getTriggerIcon = (key: TriggerKey | string) => {
    switch (key) {
      case 'visit_confirmation':
        return CalendarCheck
      case 'visit_reminder':
        return Clock
      case 'post_visit':
        return MessageSquare
      case 'student_birthday':
        return Cake
      case 'pending_document':
        return FileWarning
      case 'referral_thanks':
        return HeartHandshake
      default:
        return Zap
    }
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Disparos & Automações Escolares
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure réguas de relacionamento automáticas por WhatsApp e E-mail para confirmações,
            pós-visitas e aniversários.
          </p>
        </div>

        <Button
          onClick={loadData}
          variant="outline"
          className="h-9 text-xs border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Atualizar Logs</span>
        </Button>
      </div>

      {/* Triggers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {configs.map((cfg) => {
          const Icon = getTriggerIcon(cfg.trigger_key)
          return (
            <div
              key={cfg.id}
              className={`p-5 rounded-2xl border transition-all flex flex-col justify-between space-y-4 ${
                cfg.enabled
                  ? 'bg-white border-slate-200/80 shadow-xs'
                  : 'bg-slate-50/70 border-slate-200/60 opacity-80'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        cfg.enabled
                          ? 'bg-teal-50 text-teal-700 border border-teal-200'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 leading-snug">{cfg.title}</h3>
                      <span className="text-[10px] text-teal-600 font-semibold block">
                        {cfg.delay_rule || 'Gatilho de evento'}
                      </span>
                    </div>
                  </div>

                  <Switch checked={cfg.enabled} onCheckedChange={(val) => handleToggle(cfg, val)} />
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">{cfg.description}</p>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-medium">Canal de Envio:</span>
                  <span className="font-bold text-slate-700 capitalize flex items-center gap-1">
                    {cfg.channel === 'whatsapp' && (
                      <>
                        <MessageSquare className="w-3 h-3 text-emerald-600" /> WhatsApp
                      </>
                    )}
                    {cfg.channel === 'email' && (
                      <>
                        <Mail className="w-3 h-3 text-sky-600" /> E-mail
                      </>
                    )}
                    {cfg.channel === 'both' && (
                      <>
                        <Zap className="w-3 h-3 text-teal-600" /> WhatsApp + E-mail
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenEdit(cfg)}
                    className="flex-1 h-8 text-[11px] border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="w-3 h-3 mr-1" />
                    Personalizar
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleOpenTest(cfg)}
                    className="h-8 text-[11px] bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                  >
                    <Play className="w-3 h-3 mr-1" />
                    Testar
                  </Button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Logs Table (Disparos Recentes) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-teal-600" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Histórico & Log de Disparos Automáticos ({logs.length})
            </h2>
          </div>
        </div>

        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Gatilho</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Destinatário
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Canal</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Status</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Data / Hora</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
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
                  <TableCell className="py-3">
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
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                        lg.channel === 'whatsapp'
                          ? 'bg-emerald-100 text-emerald-800'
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
                      {lg.status === 'pendente' && <Clock className="w-3.5 h-3.5" />}
                      <span className="capitalize">{lg.status}</span>
                    </span>
                  </TableCell>
                  <TableCell className="py-3 text-xs text-slate-500">
                    {lg.sent_at ? new Date(lg.sent_at).toLocaleString('pt-BR') : '-'}
                  </TableCell>
                  <TableCell className="py-3 text-xs text-slate-600 max-w-xs truncate">
                    {lg.message_preview || '-'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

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
              className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-semibold"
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
    </div>
  )
}

export default Automations
