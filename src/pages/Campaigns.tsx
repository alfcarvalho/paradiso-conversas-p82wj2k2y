import React, { useState, useEffect, useMemo } from 'react'
import {
  Send,
  Plus,
  Search,
  Pencil,
  Trash2,
  Play,
  Pause,
  CheckCircle2,
  XCircle,
  Users,
  MessageSquareText,
  Filter,
  BarChart3,
  CalendarClock,
  Loader2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  TestTube2,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { campaignsService, segmentsService, templatesService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import { normalizarTexto } from '@/lib/texto'
import type { Campaign, CampaignStatus, MessageTemplate, Segment } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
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
  DialogDescription,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

const STATUS_MAP: Record<
  CampaignStatus,
  { label: string; cls: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  draft: { label: 'Rascunho', cls: 'bg-slate-100 text-slate-600 border-slate-200', Icon: Pencil },
  scheduled: {
    label: 'Agendada',
    cls: 'bg-violet-50 text-violet-700 border-violet-200',
    Icon: CalendarClock,
  },
  sending: { label: 'Enviando', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: Loader2 },
  sent: {
    label: 'Enviada',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CheckCircle2,
  },
  paused: { label: 'Pausada', cls: 'bg-cyan-50 text-cyan-700 border-cyan-200', Icon: Pause },
  failed: { label: 'Falhou', cls: 'bg-red-50 text-red-700 border-red-200', Icon: XCircle },
}

export const Campaigns: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lista, setLista] = useState<Campaign[]>([])
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [segments, setSegments] = useState<Segment[]>([])
  const [busca, setBusca] = useState('')
  const [pagina, setPagina] = useState(1)
  const porPagina = 15

  // form
  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState<Campaign | null>(null)
  const [nome, setNome] = useState('')
  const [templateSel, setTemplateSel] = useState('')
  const [segmentSel, setSegmentSel] = useState('')
  const [agendar, setAgendar] = useState('')
  const [valores, setValores] = useState<string[]>([])
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)

  const [disparando, setDisparando] = useState<Campaign | null>(null)
  const [simulando, setSimulando] = useState(false)
  const [simulacao, setSimulacao] = useState<{ total: number; msg: string } | null>(null)
  const [confirmarExclusao, setConfirmarExclusao] = useState<Campaign | null>(null)

  const carregar = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [camps, tpls, segs] = await Promise.all([
        campaignsService.getByTeam(team.id),
        templatesService.getByTeam(team.id).catch(() => []),
        segmentsService.getByTeam(team.id).catch(() => []),
      ])
      setLista(camps)
      setTemplates(tpls)
      setSegments(segs)
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao carregar campanhas' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [team?.id])

  const templateAtual = useMemo(
    () => templates.find((t) => t.id === templateSel),
    [templates, templateSel],
  )

  const qtdVariaveis = useMemo(() => {
    if (!templateAtual?.body) return 0
    return (templateAtual.body.match(/\{\{\d+\}\}/g) || []).length
  }, [templateAtual])

  useEffect(() => {
    setValores((prev) => {
      const novo = Array(qtdVariaveis).fill('')
      for (let i = 0; i < Math.min(prev.length, novo.length); i++) novo[i] = prev[i]
      return novo
    })
  }, [qtdVariaveis])

  const abrirNova = () => {
    setEditando(null)
    setNome('')
    setTemplateSel(templates.find((t) => t.status === 'approved')?.id || '')
    setSegmentSel(segments[0]?.id || '')
    setAgendar('')
    setValores([])
    setObs('')
    setSimulacao(null)
    setModal(true)
  }

  const abrirEdicao = (c: Campaign) => {
    setEditando(c)
    setNome(c.name)
    setTemplateSel(c.template || '')
    setSegmentSel(c.segment || '')
    setAgendar(c.scheduled_at ? c.scheduled_at.substring(0, 16) : '')
    setValores(c.variable_values?.values || [])
    setObs(c.notes || '')
    setSimulacao(null)
    setModal(true)
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !nome.trim()) return
    setSalvando(true)
    try {
      const payload: Partial<Campaign> = {
        team: team.id,
        name: nome.trim(),
        template: templateSel || undefined,
        segment: segmentSel || undefined,
        status: agendar ? 'scheduled' : editando?.status || 'draft',
        scheduled_at: agendar ? new Date(agendar).toISOString() : '',
        variable_values: { values: valores },
        notes: obs,
        created_by_name: user?.name || user?.email || '',
      }
      if (editando) {
        await campaignsService.update(editando.id, payload)
        toast({ title: 'Campanha atualizada' })
      } else {
        await campaignsService.create(payload)
        toast({ title: 'Campanha criada' })
      }
      setModal(false)
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({ variant: 'destructive', title: 'Erro ao salvar', description: msg.substring(0, 140) })
    } finally {
      setSalvando(false)
    }
  }

  const abrirDisparo = async (c: Campaign) => {
    setDisparando(c)
    setSimulacao(null)
    if (!team) return
    setSimulando(true)
    try {
      const res = await campaignsService.dryRun(team.id, c.id)
      setSimulacao({ total: res.total_recipients, msg: res.message })
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      setSimulacao({
        total: 0,
        msg: msg.includes('CREDENTIALS')
          ? 'Faltam as credenciais da Meta (token e phone_number_id). Configure em Configurações.'
          : msg.substring(0, 200),
      })
    } finally {
      setSimulando(false)
    }
  }

  const confirmarDisparo = async () => {
    if (!team || !disparando) return
    setSimulando(true)
    try {
      const res = await campaignsService.start(team.id, disparando.id)
      toast({
        title: `Campanha disparada`,
        description: `${res.sent} enviadas · ${res.failed} falharam de ${res.total_recipients}.`,
      })
      setDisparando(null)
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Não foi possível disparar',
        description: msg.substring(0, 180),
      })
    } finally {
      setSimulando(false)
    }
  }

  const excluir = async () => {
    if (!confirmarExclusao) return
    try {
      await campaignsService.delete(confirmarExclusao.id)
      toast({ title: 'Campanha excluída' })
      setConfirmarExclusao(null)
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  const filtradas = useMemo(() => {
    // SEM ACENTO (regra geral): nome ignorando acentos/caixa (src/lib/texto.ts).
    const t = normalizarTexto(busca)
    return t ? lista.filter((c) => normalizarTexto(c.name).includes(t)) : lista
  }, [lista, busca])

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtradas.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)

  const totalEnviadas = lista.reduce((a, c) => a + (c.sent_count || 0), 0)
  const totalFalhas = lista.reduce((a, c) => a + (c.failed_count || 0), 0)

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Send className="w-5 h-5 text-violet-600" />
            <span>Campanhas de WhatsApp</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Dispare uma mensagem template para uma segmentação de contatos
          </p>
        </div>
        <Button
          onClick={abrirNova}
          size="sm"
          className="h-8.5 text-xs bg-violet-600 hover:bg-violet-700 text-white font-semibold rounded-xl"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          Criar nova campanha
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            Campanhas
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{lista.length}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/20 shadow-xs">
          <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
            Enviadas
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">
            {totalEnviadas.toLocaleString('pt-BR')}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-red-200/80 bg-red-50/20 shadow-xs">
          <div className="text-[10px] font-bold text-red-800 uppercase tracking-wider">Falhas</div>
          <div className="text-2xl font-black text-red-800 mt-1">
            {totalFalhas.toLocaleString('pt-BR')}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-violet-200/80 bg-violet-50/20 shadow-xs">
          <div className="text-[10px] font-bold text-violet-800 uppercase tracking-wider">
            Segmentações
          </div>
          <div className="text-2xl font-black text-violet-800 mt-1">{segments.length}</div>
        </div>
      </div>

      {lista.length === 0 && !loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs py-14 px-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-100 to-cyan-100 mx-auto flex items-center justify-center mb-4">
            <BarChart3 className="w-8 h-8 text-violet-500" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            Aumente seus resultados com campanhas
          </h2>
          <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto">
            Programe disparos, conecte os leads aos responsáveis e acompanhe a entrega mensagem por
            mensagem.
          </p>
          <Button
            onClick={abrirNova}
            size="sm"
            className="mt-5 h-9 text-xs bg-violet-600 hover:bg-violet-700 text-white font-semibold rounded-xl"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Criar nova campanha
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Campanhas ({filtradas.length})
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value)
                  setPagina(1)
                }}
                placeholder="Buscar campanhas"
                className="pl-8 h-8 w-52 text-xs bg-white"
              />
            </div>
          </div>

          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Status</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Campanha</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Público</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-center">
                  Enviadas
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-center">
                  Falhas
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Criada</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-right w-[130px]">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                    Carregando campanhas…
                  </TableCell>
                </TableRow>
              ) : visiveis.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-xs text-slate-400">
                    Nenhuma campanha encontrada.
                  </TableCell>
                </TableRow>
              ) : (
                visiveis.map((c) => {
                  const st = STATUS_MAP[(c.status as CampaignStatus) || 'draft']
                  return (
                    <TableRow key={c.id} className="hover:bg-slate-50/60">
                      <TableCell className="py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}
                        >
                          <st.Icon className="w-2.5 h-2.5" />
                          {st.label}
                        </span>
                      </TableCell>
                      <TableCell className="py-2.5">
                        <div className="text-xs font-semibold text-slate-800">{c.name}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {c.expand?.template?.name || 'sem template'}
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5">
                        <div className="text-[11px] text-slate-600 flex items-center gap-1">
                          <Filter className="w-3 h-3 text-slate-400" />
                          {c.expand?.segment?.name || '—'}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {(c.total_recipients || 0).toLocaleString('pt-BR')} contatos
                        </div>
                      </TableCell>
                      <TableCell className="py-2.5 text-center">
                        <span className="text-xs font-bold text-emerald-700">
                          {(c.sent_count || 0).toLocaleString('pt-BR')}
                        </span>
                      </TableCell>
                      <TableCell className="py-2.5 text-center">
                        <span
                          className={`text-xs font-bold ${(c.failed_count || 0) > 0 ? 'text-red-600' : 'text-slate-300'}`}
                        >
                          {(c.failed_count || 0).toLocaleString('pt-BR')}
                        </span>
                      </TableCell>
                      <TableCell className="py-2.5 text-[11px] text-slate-500">
                        {c.created ? formatDateBR(c.created) : '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            onClick={() => abrirDisparo(c)}
                            className="p-1.5 rounded-lg hover:bg-violet-50 text-slate-400 hover:text-violet-600"
                            title="Disparar"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => abrirEdicao(c)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-cyan-600"
                            title="Editar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setConfirmarExclusao(c)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600"
                            title="Excluir"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>

          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {filtradas.length} campanhas · página {paginaAtual} de {totalPaginas}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={paginaAtual === 1}
                className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 text-slate-600"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                disabled={paginaAtual === totalPaginas}
                className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 text-slate-600"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------- modal criar/editar -------- */}
      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editando ? 'Editar campanha' : 'Nova campanha'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Escolha o template e a segmentação. O disparo só acontece quando você confirmar.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={salvar} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Nome da campanha *</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5 text-emerald-600" />
                Template
              </Label>
              <Select value={templateSel} onValueChange={setTemplateSel}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione um template" />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs">
                      {t.name} {t.status !== 'approved' ? '(não aprovado)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {templateAtual && (
                <div className="bg-[#E5DDD5] rounded-lg p-2 mt-1">
                  <div className="bg-white rounded-md p-2 text-[10px] text-slate-700 whitespace-pre-wrap">
                    {templateAtual.body}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-cyan-600" />
                Segmentação
              </Label>
              <Select value={segmentSel} onValueChange={setSegmentSel}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione a segmentação" />
                </SelectTrigger>
                <SelectContent>
                  {segments.map((s) => (
                    <SelectItem key={s.id} value={s.id} className="text-xs">
                      {s.name} — {(s.contacts_count || 0).toLocaleString('pt-BR')} contatos
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {segments.length === 0 && (
                <p className="text-[10px] text-amber-700">
                  Nenhuma segmentação cadastrada. Crie uma em Segmentações primeiro.
                </p>
              )}
            </div>

            {qtdVariaveis > 0 && (
              <div className="space-y-2 border border-slate-200 rounded-xl p-3">
                <Label className="text-xs font-semibold">Variáveis do template</Label>
                {valores.map((v, i) => (
                  <Input
                    key={i}
                    value={v}
                    onChange={(e) =>
                      setValores((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={`{{${i + 1}}}`}
                    className="h-8 text-xs"
                  />
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Agendar (opcional)</Label>
              <Input
                type="datetime-local"
                value={agendar}
                onChange={(e) => setAgendar(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Observações</Label>
              <Textarea
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                className="text-xs min-h-[60px]"
                placeholder="Objetivo da campanha, responsável…"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setModal(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando || !nome.trim()}
                className="bg-violet-600 hover:bg-violet-700 text-white"
              >
                {salvando ? 'Salvando…' : 'Salvar campanha'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* -------- modal disparo -------- */}
      <Dialog open={!!disparando} onOpenChange={(o) => !o && setDisparando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Play className="w-4 h-4 text-violet-600" />
              Disparar campanha
            </DialogTitle>
            <DialogDescription className="text-xs">{disparando?.name}</DialogDescription>
          </DialogHeader>

          {simulando ? (
            <div className="flex items-center gap-2 py-6 justify-center text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Calculando o público…
            </div>
          ) : simulacao ? (
            <div className="space-y-3">
              <div className="bg-violet-50 border border-violet-200 rounded-xl p-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-violet-800">
                    {simulacao.total.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-[11px] text-violet-700 font-medium">
                    contatos serão atingidos
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">{simulacao.msg}</p>
              {simulacao.total > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span className="text-[11px] text-amber-800">
                    Isso envia mensagem real pelo WhatsApp Oficial e gera custo por conversa.
                    Confirme apenas se for isso mesmo.
                  </span>
                </div>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDisparando(null)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={confirmarDisparo}
              disabled={simulando || !simulacao || simulacao.total === 0}
              className="bg-violet-600 hover:bg-violet-700 text-white"
            >
              <Play className="w-3.5 h-3.5 mr-1.5" />
              Disparar agora
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------- modal excluir -------- */}
      <Dialog open={!!confirmarExclusao} onOpenChange={(o) => !o && setConfirmarExclusao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Excluir campanha?</DialogTitle>
            <DialogDescription className="text-xs">
              <strong>{confirmarExclusao?.name}</strong> será removida junto com o histórico de
              destinatários. Mensagens já enviadas não podem ser desfeitas.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmarExclusao(null)}>
              Cancelar
            </Button>
            <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white" onClick={excluir}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Campaigns
