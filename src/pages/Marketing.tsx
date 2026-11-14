import React, { useState, useEffect, useMemo } from 'react'
import {
  Megaphone,
  Plus,
  Search,
  Pencil,
  Trash2,
  CalendarDays,
  Users,
  Target,
  Image as ImageIcon,
  Link2,
  FileText,
  BarChart3,
  CheckCircle2,
  Clock,
  XCircle,
  Play,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import pb from '@/lib/pocketbase/client'
import { formatDateBR } from '@/lib/formatters'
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

export type MarketingTipo =
  | 'post_social'
  | 'anuncio'
  | 'landing_page'
  | 'formulario'
  | 'email'
  | 'automacao'
  | 'palavras_chave'
  | 'link_bio'

export type MarketingStatus = 'planejado' | 'em_producao' | 'publicado' | 'pausado' | 'encerrado'

interface MarketingItem {
  id: string
  team: string
  titulo: string
  tipo: MarketingTipo
  canal?: string
  status: MarketingStatus
  responsavel?: string
  inicio?: string
  fim?: string
  investimento?: number
  leads_gerados?: number
  url?: string
  observacoes?: string
  created?: string
  updated?: string
}

interface MetricRow {
  id: string
  source: 'facebook_page' | 'instagram' | 'meta_ads'
  reference_id?: string
  reference_name?: string
  metric: string
  value: number
  unit?: string
  period?: string
  captured_at?: string
}

const TIPOS: {
  id: MarketingTipo
  label: string
  Icon: React.ComponentType<{ className?: string }>
  cor: string
}[] = [
  {
    id: 'post_social',
    label: 'Post em redes sociais',
    Icon: ImageIcon,
    cor: 'text-pink-600 bg-pink-50',
  },
  { id: 'anuncio', label: 'Anúncio pago', Icon: Target, cor: 'text-violet-600 bg-violet-50' },
  { id: 'landing_page', label: 'Landing page', Icon: FileText, cor: 'text-cyan-600 bg-cyan-50' },
  { id: 'formulario', label: 'Formulário', Icon: FileText, cor: 'text-teal-600 bg-teal-50' },
  { id: 'email', label: 'E-mail marketing', Icon: Megaphone, cor: 'text-amber-600 bg-amber-50' },
  { id: 'automacao', label: 'Automação', Icon: Sparkles, cor: 'text-emerald-600 bg-emerald-50' },
  {
    id: 'palavras_chave',
    label: 'Palavras-chave / SEO',
    Icon: Search,
    cor: 'text-blue-600 bg-blue-50',
  },
  { id: 'link_bio', label: 'Link da bio', Icon: Link2, cor: 'text-slate-600 bg-slate-100' },
]

const STATUS: Record<
  MarketingStatus,
  { label: string; cls: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  planejado: {
    label: 'Planejado',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
    Icon: Clock,
  },
  em_producao: {
    label: 'Em produção',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
    Icon: Loader2,
  },
  publicado: {
    label: 'Publicado',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CheckCircle2,
  },
  pausado: { label: 'Pausado', cls: 'bg-cyan-50 text-cyan-700 border-cyan-200', Icon: Clock },
  encerrado: { label: 'Encerrado', cls: 'bg-red-50 text-red-700 border-red-200', Icon: XCircle },
}

const CANAIS = ['Instagram', 'Facebook', 'Google', 'WhatsApp', 'Site', 'E-mail', 'Indicação']

export const Marketing: React.FC = () => {
  const { team, user, canViewMarketing } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [itens, setItens] = useState<MarketingItem[]>([])
  const [busca, setBusca] = useState('')
  const [filtroTipo, setFiltroTipo] = useState<'todos' | MarketingTipo>('todos')
  const [pagina, setPagina] = useState(1)
  const porPagina = 12

  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState<MarketingItem | null>(null)
  const [titulo, setTitulo] = useState('')
  const [tipo, setTipo] = useState<MarketingTipo>('post_social')
  const [canal, setCanal] = useState('Instagram')
  const [status, setStatus] = useState<MarketingStatus>('planejado')
  const [responsavel, setResponsavel] = useState('')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [investimento, setInvestimento] = useState('')
  const [leads, setLeads] = useState('')
  const [url, setUrl] = useState('')
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmarExclusao, setConfirmarExclusao] = useState<MarketingItem | null>(null)

  // Métricas reais vindas do Facebook / Meta Ads
  const [metricas, setMetricas] = useState<MetricRow[]>([])
  const [capturadoEm, setCapturadoEm] = useState('')
  const [carregandoMetricas, setCarregandoMetricas] = useState(true)

  const carregarMetricas = async () => {
    if (!team) return
    setCarregandoMetricas(true)
    try {
      const res = await pb.send<{
        metrics: MetricRow[]
        captured_at: string
      }>('/backend/v1/marketing/current', {
        method: 'GET',
        query: { team_id: team.id, period: '28d' },
      })
      setMetricas(res.metrics || [])
      setCapturadoEm(res.captured_at || '')
    } catch {
      setMetricas([])
    } finally {
      setCarregandoMetricas(false)
    }
  }

  useEffect(() => {
    carregarMetricas()
  }, [team?.id])

  const metrica = (source: string, nome: string): number => {
    const m = metricas.find((x) => x.source === source && x.metric === nome)
    return m ? m.value : 0
  }

  // Anúncios = agrupa as métricas do Meta Ads por campanha (reference_id)
  const anuncios = useMemo(() => {
    const porCampanha: Record<
      string,
      {
        id: string
        nome: string
        spend: number
        impressions: number
        clicks: number
        conversations: number
        ctr: number
      }
    > = {}

    for (const m of metricas) {
      if (m.source !== 'meta_ads') continue
      const key = m.reference_id || m.reference_name || 'sem-id'
      if (!porCampanha[key]) {
        porCampanha[key] = {
          id: key,
          nome: m.reference_name || 'Campanha',
          spend: 0,
          impressions: 0,
          clicks: 0,
          conversations: 0,
          ctr: 0,
        }
      }
      const c = porCampanha[key]
      if (m.metric === 'spend') c.spend = m.value
      else if (m.metric === 'impressions') c.impressions = m.value
      else if (m.metric === 'clicks') c.clicks = m.value
      else if (m.metric === 'conversations') c.conversations = m.value
      else if (m.metric === 'ctr') c.ctr = m.value
    }

    return Object.values(porCampanha).sort((a, b) => b.spend - a.spend)
  }, [metricas])

  const carregar = async () => {
    if (!team) return
    setLoading(true)
    try {
      const res = await pb
        .collection('marketing_items')
        .getFullList<MarketingItem>({ filter: `team = '${team.id}'`, sort: '-created' })
      setItens(res)
    } catch {
      // coleção pode não existir ainda — mostra vazio em vez de quebrar
      setItens([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [team?.id])

  const abrirNovo = () => {
    setEditando(null)
    setTitulo('')
    setTipo('post_social')
    setCanal('Instagram')
    setStatus('planejado')
    setResponsavel(user?.name || '')
    setInicio('')
    setFim('')
    setInvestimento('')
    setLeads('')
    setUrl('')
    setObs('')
    setModal(true)
  }

  const abrirEdicao = (m: MarketingItem) => {
    setEditando(m)
    setTitulo(m.titulo)
    setTipo(m.tipo)
    setCanal(m.canal || 'Instagram')
    setStatus(m.status)
    setResponsavel(m.responsavel || '')
    setInicio(m.inicio ? m.inicio.substring(0, 10) : '')
    setFim(m.fim ? m.fim.substring(0, 10) : '')
    setInvestimento(m.investimento ? String(m.investimento) : '')
    setLeads(m.leads_gerados ? String(m.leads_gerados) : '')
    setUrl(m.url || '')
    setObs(m.observacoes || '')
    setModal(true)
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !titulo.trim()) return
    setSalvando(true)
    try {
      const payload = {
        team: team.id,
        titulo: titulo.trim(),
        tipo,
        canal,
        status,
        responsavel,
        inicio: inicio ? new Date(inicio).toISOString() : '',
        fim: fim ? new Date(fim).toISOString() : '',
        investimento: investimento ? Number(investimento.replace(',', '.')) : 0,
        leads_gerados: leads ? Number(leads) : 0,
        url,
        observacoes: obs,
      }
      if (editando) {
        await pb.collection('marketing_items').update(editando.id, payload)
        toast({ title: 'Ação atualizada' })
      } else {
        await pb.collection('marketing_items').create(payload)
        toast({ title: 'Ação criada' })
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

  const excluir = async () => {
    if (!confirmarExclusao) return
    try {
      await pb.collection('marketing_items').delete(confirmarExclusao.id)
      toast({ title: 'Ação excluída' })
      setConfirmarExclusao(null)
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  const avancarStatus = async (m: MarketingItem) => {
    const ordem: MarketingStatus[] = ['planejado', 'em_producao', 'publicado', 'encerrado']
    const i = ordem.indexOf(m.status)
    const proximo = ordem[Math.min(i + 1, ordem.length - 1)]
    try {
      await pb.collection('marketing_items').update(m.id, { status: proximo })
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao atualizar status' })
    }
  }

  const filtrados = useMemo(() => {
    let out = itens
    if (filtroTipo !== 'todos') out = out.filter((m) => m.tipo === filtroTipo)
    const q = busca.trim().toLowerCase()
    if (q)
      out = out.filter(
        (m) => m.titulo.toLowerCase().includes(q) || (m.canal || '').toLowerCase().includes(q),
      )
    return out
  }, [itens, busca, filtroTipo])

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtrados.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)

  const totalInvestido = itens.reduce((a, m) => a + (m.investimento || 0), 0)
  const totalLeads = itens.reduce((a, m) => a + (m.leads_gerados || 0), 0)
  const publicados = itens.filter((m) => m.status === 'publicado').length

  // CUSTO/LEAD e "Leads" passam a usar o CRM, não o campo digitado à mão.
  //
  // ACHADO (14/11/2026): o card mostrava "0 leads" com 7 ações publicadas
  // porque somava `marketing_items.leads_gerados` — um número que alguém
  // digitaria ao criar cada ação, e que ninguém preencheu. O CRM, no mesmo
  // período, recebia lead de família todos os dias. O número da tela era
  // sobre trabalho administrativo, não sobre mídia.
  //
  // Aqui contamos o que o CRM realmente gravou em 28 dias: negócio que veio
  // de conversa do WhatsApp (`last_inbound_at` preenchido) e, dentro desses,
  // quantos chegaram com identificador de anúncio.
  const [leadsCrm, setLeadsCrm] = useState<{ total: number; comAnuncio: number } | null>(null)

  useEffect(() => {
    if (!team?.id) return
    const desde =
      new Date(Date.now() - 28 * 24 * 60 * 60 * 1000)
        .toISOString()
        .replace('T', ' ')
        .substring(0, 19) + 'Z'
    const contar = (extra: string) =>
      pb
        .collection('deals')
        .getList(1, 1, { filter: `team = '${team.id}' && created >= '${desde}'${extra}` })
        .then((r) => r.totalItems)
        .catch(() => 0)
    Promise.all([contar(' && last_inbound_at != ""'), contar(' && ad_id != ""')])
      .then(([total, comAnuncio]) => setLeadsCrm({ total, comAnuncio }))
      .catch(() => setLeadsCrm(null))
  }, [team?.id])

  const leadsReais = leadsCrm ? leadsCrm.total : totalLeads
  const custoPorLead = leadsReais > 0 ? totalInvestido / leadsReais : 0

  const porTipo = useMemo(() => {
    const g: Record<string, number> = {}
    for (const m of itens) g[m.tipo] = (g[m.tipo] || 0) + 1
    return g
  }, [itens])

  if (!canViewMarketing) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
        <Megaphone className="w-10 h-10 text-slate-200 mx-auto mb-3" />
        <p className="text-sm font-bold text-slate-700">Sem acesso a Marketing</p>
        <p className="text-xs text-slate-400 mt-1">Fale com a direção para liberar esta área.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-pink-600" />
            <span>Marketing</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Tudo que atrai e converte famílias: redes, anúncios, páginas, e-mails e automações
          </p>
        </div>
        <Button
          onClick={abrirNovo}
          size="sm"
          className="h-8.5 text-xs bg-pink-600 hover:bg-pink-700 text-white font-semibold rounded-xl"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          Nova ação
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              Ações
            </span>
            <Megaphone className="w-3.5 h-3.5 text-slate-300" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{itens.length}</div>
          <p className="text-[10px] text-slate-400 mt-0.5">{publicados} publicadas</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-pink-200/80 bg-pink-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-pink-800 uppercase tracking-wider">
              Investido
            </span>
            <Target className="w-3.5 h-3.5 text-pink-400" />
          </div>
          <div className="text-2xl font-black text-pink-800 mt-1">
            {totalInvestido.toLocaleString('pt-BR', {
              style: 'currency',
              currency: 'BRL',
              maximumFractionDigits: 0,
            })}
          </div>
          <p className="text-[10px] text-pink-600 mt-0.5">em mídia e produção</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
              Leads
            </span>
            <Users className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">
            {leadsReais.toLocaleString('pt-BR')}
          </div>
          <p className="text-[10px] text-emerald-600 mt-0.5">
            {leadsCrm
              ? `no CRM em 28 dias${leadsCrm.comAnuncio > 0 ? ` · ${leadsCrm.comAnuncio} de anúncio` : ''}`
              : 'gerados pelas ações'}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-violet-200/80 bg-violet-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-violet-800 uppercase tracking-wider">
              Custo/lead
            </span>
            <BarChart3 className="w-3.5 h-3.5 text-violet-400" />
          </div>
          <div className="text-2xl font-black text-violet-800 mt-1">
            {custoPorLead > 0
              ? custoPorLead.toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                  maximumFractionDigits: 2,
                })
              : '—'}
          </div>
          <p className="text-[10px] text-violet-600 mt-0.5">investimento ÷ leads</p>
        </div>
      </div>

      {/* ---------- DADOS REAIS DO FACEBOOK / INSTAGRAM / META ADS ---------- */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              Desempenho nas redes (últimos 28 dias)
            </span>
            {capturadoEm && (
              <span className="text-[10px] text-slate-400">
                Sincronizado do Facebook em {formatDateBR(capturadoEm)}
              </span>
            )}
          </div>
          <button
            onClick={carregarMetricas}
            className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 flex items-center gap-1"
          >
            <Loader2 className={`w-3 h-3 ${carregandoMetricas ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        {carregandoMetricas ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Buscando dados do Facebook…
          </div>
        ) : metricas.length === 0 ? (
          <div className="py-10 px-6 text-center">
            <p className="text-xs text-slate-500">
              Nenhum dado sincronizado ainda. Peça ao Alfredo para sincronizar as métricas.
            </p>
          </div>
        ) : (
          <div className="p-4 space-y-4">
            {/* Cards Facebook + Instagram */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl border border-blue-200/70 bg-blue-50/30 p-3">
                <div className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">
                  Facebook · seguidores
                </div>
                <div className="text-xl font-black text-blue-900 mt-0.5">
                  {metrica('facebook_page', 'followers').toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="rounded-xl border border-blue-200/70 bg-blue-50/30 p-3">
                <div className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">
                  Facebook · visualizações
                </div>
                <div className="text-xl font-black text-blue-900 mt-0.5">
                  {metrica('facebook_page', 'media_views').toLocaleString('pt-BR')}
                </div>
                <div className="text-[10px] text-blue-600 mt-0.5">
                  {metrica('facebook_page', 'media_view_unique').toLocaleString('pt-BR')} pessoas
                </div>
              </div>
              <div className="rounded-xl border border-blue-200/70 bg-blue-50/30 p-3">
                <div className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">
                  Facebook · interações
                </div>
                <div className="text-xl font-black text-blue-900 mt-0.5">
                  {metrica('facebook_page', 'post_engagements').toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="rounded-xl border border-pink-200/70 bg-pink-50/30 p-3">
                <div className="text-[10px] font-bold text-pink-800 uppercase tracking-wider">
                  Instagram · alcance
                </div>
                <div className="text-xl font-black text-pink-900 mt-0.5">
                  {metrica('instagram', 'reach').toLocaleString('pt-BR')}
                </div>
                <div className="text-[10px] text-pink-600 mt-0.5">
                  {metrica('instagram', 'views').toLocaleString('pt-BR')} visualizações
                </div>
              </div>
            </div>

            {/* Anúncios reais do Meta Ads */}
            {anuncios.length > 0 && (
              <div>
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Anúncios no ar (Meta Ads)
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead className="text-[10px] font-bold text-slate-600 py-2">
                          Campanha
                        </TableHead>
                        <TableHead className="text-[10px] font-bold text-slate-600 py-2 text-right">
                          Gasto
                        </TableHead>
                        <TableHead className="text-[10px] font-bold text-slate-600 py-2 text-right">
                          Impressões
                        </TableHead>
                        <TableHead className="text-[10px] font-bold text-slate-600 py-2 text-right">
                          Cliques
                        </TableHead>
                        <TableHead className="text-[10px] font-bold text-slate-600 py-2 text-right">
                          Conversas
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {anuncios.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell className="py-2 text-[11px] font-medium text-slate-800">
                            {a.nome}
                          </TableCell>
                          <TableCell className="py-2 text-right text-[11px] font-semibold text-slate-800">
                            {a.spend.toLocaleString('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            })}
                          </TableCell>
                          <TableCell className="py-2 text-right text-[11px] text-slate-600">
                            {a.impressions.toLocaleString('pt-BR')}
                          </TableCell>
                          <TableCell className="py-2 text-right text-[11px] text-slate-600">
                            {a.clicks.toLocaleString('pt-BR')}
                          </TableCell>
                          <TableCell className="py-2 text-right text-[11px] font-bold text-emerald-700">
                            {a.conversations}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Filtros por tipo */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          <button
            onClick={() => {
              setFiltroTipo('todos')
              setPagina(1)
            }}
            className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all ${
              filtroTipo === 'todos'
                ? 'bg-slate-800 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            Todos ({itens.length})
          </button>
          {TIPOS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setFiltroTipo(t.id)
                setPagina(1)
              }}
              className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                filtroTipo === t.id
                  ? 'bg-pink-600 text-white'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/60'
              }`}
            >
              <t.Icon className="w-3 h-3" />
              <span>{t.label}</span>
              {porTipo[t.id] ? (
                <span
                  className={`text-[9px] px-1.5 rounded-full font-extrabold ${
                    filtroTipo === t.id ? 'bg-white/25' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {porTipo[t.id]}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* Lista */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Ações de marketing ({filtrados.length})
          </span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setPagina(1)
              }}
              placeholder="Buscar ação ou canal"
              className="pl-8 h-8 w-52 text-xs bg-white"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Carregando ações…</div>
        ) : visiveis.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Megaphone className="w-10 h-10 text-slate-200 mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-700">Nenhuma ação de marketing ainda</p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              Cadastre o que já existe hoje: posts, anúncios, páginas, e-mails e automações.
            </p>
            <Button
              onClick={abrirNovo}
              size="sm"
              className="mt-4 h-8.5 text-xs bg-pink-600 hover:bg-pink-700 text-white rounded-xl"
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Nova ação
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Tipo</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Ação</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Canal</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Status</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-center">
                  Leads
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-right">
                  Investido
                </TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-right w-[130px]">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((m) => {
                const t = TIPOS.find((x) => x.id === m.tipo) || TIPOS[0]
                const st = STATUS[m.status] || STATUS.planejado
                return (
                  <TableRow key={m.id} className="hover:bg-slate-50/60">
                    <TableCell className="py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold ${t.cor}`}
                      >
                        <t.Icon className="w-2.5 h-2.5" />
                        {t.label}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="text-xs font-semibold text-slate-800">{m.titulo}</div>
                      {m.responsavel && (
                        <div className="text-[10px] text-slate-400 mt-0.5">{m.responsavel}</div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 text-[11px] text-slate-600">
                      {m.canal || '—'}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.cls}`}
                      >
                        <st.Icon className="w-2.5 h-2.5" />
                        {st.label}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5 text-center text-xs font-bold text-emerald-700">
                      {m.leads_gerados || 0}
                    </TableCell>
                    <TableCell className="py-2.5 text-right text-[11px] text-slate-600">
                      {(m.investimento || 0).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                        maximumFractionDigits: 0,
                      })}
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <div className="flex items-center justify-end gap-0.5">
                        {m.url && (
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-cyan-600"
                            title="Abrir"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          onClick={() => avancarStatus(m)}
                          className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-600"
                          title="Avançar status"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => abrirEdicao(m)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-pink-600"
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmarExclusao(m)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}

        {filtrados.length > porPagina && (
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {filtrados.length} ações · página {paginaAtual} de {totalPaginas}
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
        )}
      </div>

      {/* Modal */}
      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editando ? 'Editar ação' : 'Nova ação de marketing'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Registre o que a escola já faz para atrair e converter famílias.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={salvar} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Título *</Label>
              <Input
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Tipo</Label>
                <Select value={tipo} onValueChange={(v) => setTipo(v as MarketingTipo)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS.map((t) => (
                      <SelectItem key={t.id} value={t.id} className="text-xs">
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Canal</Label>
                <Select value={canal} onValueChange={setCanal}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CANAIS.map((c) => (
                      <SelectItem key={c} value={c} className="text-xs">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as MarketingStatus)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS).map(([k, v]) => (
                      <SelectItem key={k} value={k} className="text-xs">
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Responsável</Label>
                <Input
                  value={responsavel}
                  onChange={(e) => setResponsavel(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Início</Label>
                <Input
                  type="date"
                  value={inicio}
                  onChange={(e) => setInicio(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Fim</Label>
                <Input
                  type="date"
                  value={fim}
                  onChange={(e) => setFim(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Investimento (R$)</Label>
                <Input
                  value={investimento}
                  onChange={(e) => setInvestimento(e.target.value)}
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Leads gerados</Label>
                <Input
                  value={leads}
                  onChange={(e) => setLeads(e.target.value)}
                  placeholder="0"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Link</Label>
              <Input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Observações</Label>
              <Textarea
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                className="text-xs min-h-[60px]"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setModal(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando || !titulo.trim()}
                className="bg-pink-600 hover:bg-pink-700 text-white"
              >
                {salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmarExclusao} onOpenChange={(o) => !o && setConfirmarExclusao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Excluir ação?</DialogTitle>
            <DialogDescription className="text-xs">
              <strong>{confirmarExclusao?.titulo}</strong> será removida do histórico de marketing.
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

export default Marketing
