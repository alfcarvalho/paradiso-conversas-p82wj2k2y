import React, { useState, useEffect, useMemo } from 'react'
import {
  MessageSquareText,
  Plus,
  Search,
  Pencil,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Clock,
  XCircle,
  Send,
  FolderPlus,
  Eye,
  Smartphone,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { templatesService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import type {
  MessageTemplate,
  TemplateCategory,
  TemplateStatus,
  TemplateChannel,
  MetaCategory,
} from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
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
import pb from '@/lib/pocketbase/client'

const CANAIS: { id: TemplateChannel; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'gupshup', label: 'Gupshup' },
  { id: 'dialogflow', label: 'Dialogflow' },
  { id: 'messenger', label: 'Messenger' },
]

const StatusBadge: React.FC<{ status?: TemplateStatus }> = ({ status }) => {
  const map: Record<string, { label: string; cls: string; Icon: any }> = {
    approved: {
      label: 'Aprovado',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: CheckCircle2,
    },
    pending: {
      label: 'Em análise',
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
      Icon: Clock,
    },
    rejected: { label: 'Reprovado', cls: 'bg-red-50 text-red-700 border-red-200', Icon: XCircle },
    draft: { label: 'Rascunho', cls: 'bg-slate-100 text-slate-600 border-slate-200', Icon: Pencil },
    paused: {
      label: 'Pausado',
      cls: 'bg-violet-50 text-violet-700 border-violet-200',
      Icon: Clock,
    },
  }
  const s = map[status || 'draft'] || map.draft
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${s.cls}`}
    >
      <s.Icon className="w-2.5 h-2.5" />
      {s.label}
    </span>
  )
}

export const Templates: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [categorias, setCategorias] = useState<TemplateCategory[]>([])
  const [busca, setBusca] = useState('')
  const [pagina, setPagina] = useState(1)
  const porPagina = 20

  // categoria
  const [novaCategoria, setNovaCategoria] = useState('')
  const [salvandoCategoria, setSalvandoCategoria] = useState(false)

  // canais do formulário
  const [canais, setCanais] = useState<TemplateChannel[]>(['whatsapp'])

  // template form
  const [modalAberto, setModalAberto] = useState(false)
  const [editando, setEditando] = useState<MessageTemplate | null>(null)
  const [nome, setNome] = useState('')
  const [categoria, setCategoria] = useState('')
  const [status, setStatus] = useState<TemplateStatus>('pending')
  const [submetendo, setSubmetendo] = useState(false)
  const [metaCategoria, setMetaCategoria] = useState<MetaCategory>('UTILITY')
  const [idioma, setIdioma] = useState('pt_BR')
  const [metaNome, setMetaNome] = useState('')
  const [corpo, setCorpo] = useState('')
  const [rodape, setRodape] = useState('')
  const [cabecalho, setCabecalho] = useState('')
  const [salvando, setSalvando] = useState(false)

  const [testando, setTestando] = useState<MessageTemplate | null>(null)
  const [telefoneTeste, setTelefoneTeste] = useState('')
  const [valoresTeste, setValoresTeste] = useState<string[]>([])
  const [enviandoTeste, setEnviandoTeste] = useState(false)

  const [confirmarExclusao, setConfirmarExclusao] = useState<MessageTemplate | null>(null)
  const [sincronizando, setSincronizando] = useState(false)

  const carregar = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [tpls, cats] = await Promise.all([
        templatesService.getByTeam(team.id),
        templatesService.getCategories(team.id),
      ])
      setTemplates(tpls)
      setCategorias(cats)
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao carregar templates' })
    } finally {
      setLoading(false)
    }
  }

  // Sincronizar = perguntar à Meta o status REAL de cada template.
  // Antes este botão só relia o banco local e o status ficava congelado na
  // foto do cadastro (por isso um template aprovado continuava "em análise").
  const sincronizarComMeta = async () => {
    if (!team) return
    setSincronizando(true)
    try {
      const r = await templatesService.syncWithMeta(team.id)
      if (!r.ok) {
        toast({
          variant: 'destructive',
          title: 'A Meta não respondeu',
          description: (r.erro || 'Tente de novo em instantes.').substring(0, 160),
        })
        return
      }
      const criados = r.total_criados || 0
      const atualizados = r.total_atualizados || 0
      const partes: string[] = []
      if (atualizados > 0) partes.push(`${atualizados} status atualizado(s)`)
      if (criados > 0) partes.push(`${criados} trazido(s) da Meta`)
      toast({
        title: partes.length > 0 ? 'Sincronizado com a Meta' : 'Já estava tudo em dia',
        description:
          partes.length > 0
            ? partes.join(' · ')
            : `${r.lidos_da_meta || 0} template(s) conferido(s), nenhuma mudança.`,
      })
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Erro ao sincronizar',
        description: msg.substring(0, 160),
      })
    } finally {
      setSincronizando(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [team?.id])

  const criarCategoria = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !novaCategoria.trim()) return
    setSalvandoCategoria(true)
    try {
      await templatesService.createCategory({
        team: team.id,
        name: novaCategoria.trim(),
        created_by_name: user?.name || user?.email || '',
      } as Partial<TemplateCategory>)
      setNovaCategoria('')
      toast({ title: 'Categoria cadastrada' })
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: msg.includes('UNIQUE') ? 'Essa categoria já existe.' : msg.substring(0, 120),
      })
    } finally {
      setSalvandoCategoria(false)
    }
  }

  const abrirNovo = () => {
    setEditando(null)
    setNome('')
    setCategoria(categorias[0]?.id || '')
    setStatus('pending')
    setMetaCategoria('UTILITY')
    setIdioma('pt_BR')
    setMetaNome('')
    setCorpo('')
    setRodape('')
    setCabecalho('')
    setCanais(['whatsapp'])
    setModalAberto(true)
  }

  const abrirEdicao = (t: MessageTemplate) => {
    setEditando(t)
    setNome(t.name)
    setCategoria(t.category || '')
    setStatus((t.status as TemplateStatus) || 'pending')
    setMetaCategoria((t.meta_category as MetaCategory) || 'UTILITY')
    setIdioma(t.language || 'pt_BR')
    setMetaNome(t.meta_template_name || '')
    setCorpo(t.body || '')
    setRodape(t.footer || '')
    setCabecalho(t.header_text || '')
    setCanais([(t.channel as TemplateChannel) || 'whatsapp'])
    setModalAberto(true)
  }

  const salvarTemplate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !nome.trim()) return
    setSalvando(true)
    try {
      const payload: Partial<MessageTemplate> = {
        team: team.id,
        name: nome.trim(),
        category: categoria || undefined,
        channel: canais[0] || 'whatsapp',
        status,
        meta_category: metaCategoria,
        language: idioma,
        meta_template_name: metaNome.trim() || nome.trim(),
        header_type: cabecalho ? 'text' : 'none',
        header_text: cabecalho,
        body: corpo,
        footer: rodape,
        created_by_name: user?.name || user?.email || '',
      }
      if (editando) {
        await templatesService.update(editando.id, payload)
        toast({ title: 'Template atualizado' })
      } else {
        await templatesService.create(payload)
        toast({ title: 'Template cadastrado' })
      }
      setModalAberto(false)
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: msg.includes('UNIQUE')
          ? 'Já existe um template com esse nome.'
          : msg.substring(0, 140),
      })
    } finally {
      setSalvando(false)
    }
  }

  const submeterMeta = async () => {
    if (!team || !editando) return
    setSubmetendo(true)
    try {
      // Salva antes de submeter: a rota lê o template do banco.
      await templatesService.update(editando.id, {
        name: nome.trim(),
        meta_category: metaCategoria,
        language: idioma,
        meta_template_name: metaNome.trim() || nome.trim(),
        header_type: cabecalho ? 'text' : 'none',
        header_text: cabecalho,
        body: corpo,
        footer: rodape,
      })
      const res = await pb.send('/backend/v1/templates/meta/submeter', {
        method: 'POST',
        body: { template_id: editando.id, team_id: team.id },
      })
      if (res && res.ok) {
        setStatus('pending')
        toast({
          title: 'Submetido à Meta',
          description: `Template em análise (${res.status_meta || 'PENDING'}).`,
        })
      } else {
        toast({
          variant: 'destructive',
          title: 'A Meta recusou a submissão',
          description: (res && res.erro) || 'Erro desconhecido',
        })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Não foi possível submeter',
        description: msg.substring(0, 160),
      })
    } finally {
      setSubmetendo(false)
    }
  }

  const excluir = async () => {
    if (!confirmarExclusao) return
    try {
      await templatesService.delete(confirmarExclusao.id)
      toast({ title: 'Template excluído' })
      setConfirmarExclusao(null)
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  const abrirTeste = (t: MessageTemplate) => {
    setTestando(t)
    setTelefoneTeste('')
    const qtd = (t.body || '').match(/\{\{\d+\}\}/g)?.length || 0
    setValoresTeste(Array(qtd).fill(''))
  }

  const enviarTeste = async () => {
    if (!team || !testando || !telefoneTeste.trim()) return
    setEnviandoTeste(true)
    try {
      const res = await templatesService.testSend(team.id, testando.id, telefoneTeste, valoresTeste)
      if (res.success) {
        toast({
          title: 'Template enviado!',
          description: `Confira o WhatsApp ${telefoneTeste}.`,
        })
        setTestando(null)
      } else {
        toast({ variant: 'destructive', title: 'A Meta recusou o envio', description: res.error })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Não foi possível enviar',
        description:
          msg.includes('META_CREDENTIALS') || msg.includes('Credenciais')
            ? 'Faltam as credenciais da Meta (token e phone_number_id).'
            : msg.substring(0, 160),
      })
    } finally {
      setEnviandoTeste(false)
    }
  }

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return q
      ? templates.filter(
          (t) => t.name.toLowerCase().includes(q) || (t.body || '').toLowerCase().includes(q),
        )
      : templates
  }, [templates, busca])

  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtrados.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)

  const porCategoria = useMemo(() => {
    const g: Record<string, MessageTemplate[]> = {}
    for (const t of visiveis) {
      const nome2 = categorias.find((c) => c.id === t.category)?.name || 'Sem categoria'
      if (!g[nome2]) g[nome2] = []
      g[nome2].push(t)
    }
    return g
  }, [visiveis, categorias])

  const aprovados = templates.filter((t) => t.status === 'approved').length

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <MessageSquareText className="w-5 h-5 text-emerald-600" />
            <span>Mensagens Template</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8.5 text-xs rounded-xl"
            onClick={sincronizarComMeta}
            disabled={sincronizando}
            title="Pergunta à Meta o status real de cada template"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${sincronizando ? 'animate-spin' : ''}`} />
            {sincronizando ? 'Sincronizando…' : 'Sincronizar'}
          </Button>
          <Button
            size="sm"
            onClick={abrirNovo}
            className="h-8.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Novo template
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5">
        {/* -------- esquerda: categoria + canais -------- */}
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <div className="flex items-center gap-2 mb-3">
              <FolderPlus className="w-4 h-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Nova Categoria</h2>
            </div>
            <form onSubmit={criarCategoria} className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Título</Label>
                <Input
                  value={novaCategoria}
                  onChange={(e) => setNovaCategoria(e.target.value)}
                  placeholder="Ex.: Avisos"
                  className="h-9 text-xs"
                />
              </div>
              <Button
                type="submit"
                disabled={salvandoCategoria || !novaCategoria.trim()}
                className="w-full h-8.5 text-xs bg-slate-700 hover:bg-slate-800 text-white rounded-xl"
              >
                Cadastrar
              </Button>
            </form>

            {categorias.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100 space-y-1">
                {categorias.map((c) => (
                  <div key={c.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 font-medium">{c.name}</span>
                    <span className="text-slate-400">
                      {templates.filter((t) => t.category === c.id).length}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Selecione Canais</h2>
            <div className="space-y-1.5">
              {CANAIS.map((c) => (
                <label
                  key={c.id}
                  className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Checkbox
                    checked={canais.includes(c.id)}
                    onCheckedChange={(v) =>
                      setCanais((prev) =>
                        v ? Array.from(new Set([...prev, c.id])) : prev.filter((x) => x !== c.id),
                      )
                    }
                  />
                  <span className="text-[11px] font-medium text-slate-700">{c.label}</span>
                  {c.id !== 'whatsapp' && (
                    <span className="ml-auto text-[9px] text-slate-400 font-semibold">
                      em breve
                    </span>
                  )}
                </label>
              ))}
            </div>
            <p className="text-[10px] text-slate-400 mt-2 leading-snug">
              Só o WhatsApp dispara de verdade. Os outros canais ficam registrados para histórico.
            </p>
          </div>
        </div>

        {/* -------- direita: lista -------- */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Templates aprovados ({filtrados.length})
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value)
                  setPagina(1)
                }}
                placeholder="Buscar templates"
                className="pl-8 h-8 w-48 text-xs bg-white"
              />
            </div>
          </div>

          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Status</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Template</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Categoria</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3">Criado</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3 text-right w-[130px]">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-10 text-xs text-slate-400">
                    Carregando templates…
                  </TableCell>
                </TableRow>
              ) : visiveis.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-12 text-xs text-slate-400">
                    Nenhum template cadastrado. Clique em "Novo template".
                  </TableCell>
                </TableRow>
              ) : (
                visiveis.map((t) => (
                  <TableRow key={t.id} className="hover:bg-slate-50/60">
                    <TableCell className="py-2.5">
                      <StatusBadge status={t.status} />
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="font-mono text-[11px] font-semibold text-slate-800">
                        {t.name}
                      </div>
                      {t.body && (
                        <div className="text-[10px] text-slate-400 line-clamp-1 mt-0.5 max-w-[380px]">
                          {t.body}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span className="text-[11px] text-slate-600">
                        {categorias.find((c) => c.id === t.category)?.name || '—'}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5 text-[11px] text-slate-500">
                      {t.created ? formatDateBR(t.created) : '—'}
                    </TableCell>
                    <TableCell className="py-2.5 text-right">
                      <div className="flex items-center justify-end gap-0.5">
                        <button
                          onClick={() => abrirTeste(t)}
                          className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-600"
                          title="Enviar teste"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => abrirEdicao(t)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-cyan-600"
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmarExclusao(t)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {filtrados.length} templates · página {paginaAtual} de {totalPaginas}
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
      </div>

      {/* -------- modal template -------- */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editando ? 'Editar template' : 'Novo template'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editando
                ? 'Salve e submeta à Meta: o status passa a "Em análise" até a aprovação.'
                : 'O template será criado na Meta ao submeter.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={salvarTemplate} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Nome interno *</Label>
                <Input
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Nome na Meta</Label>
                <Input
                  value={metaNome}
                  onChange={(e) => setMetaNome(e.target.value)}
                  placeholder="ESCOLAPARADISO00026"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Categoria</Label>
                <Select value={categoria} onValueChange={setCategoria}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {categorias.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as TemplateStatus)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="approved" className="text-xs">
                      Aprovado
                    </SelectItem>
                    <SelectItem value="pending" className="text-xs">
                      Em análise
                    </SelectItem>
                    <SelectItem value="rejected" className="text-xs">
                      Reprovado
                    </SelectItem>
                    <SelectItem value="draft" className="text-xs">
                      Rascunho
                    </SelectItem>
                    <SelectItem value="paused" className="text-xs">
                      Pausado
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Tipo Meta</Label>
                <Select
                  value={metaCategoria}
                  onValueChange={(v) => setMetaCategoria(v as MetaCategory)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UTILITY" className="text-xs">
                      Utilidade
                    </SelectItem>
                    <SelectItem value="MARKETING" className="text-xs">
                      Marketing
                    </SelectItem>
                    <SelectItem value="AUTHENTICATION" className="text-xs">
                      Autenticação
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Cabeçalho (opcional)</Label>
              <Input
                value={cabecalho}
                onChange={(e) => setCabecalho(e.target.value)}
                placeholder="Texto que aparece em negrito no topo"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Corpo da mensagem *{' '}
                <span className="text-slate-400 font-normal">
                  — use {'{{1}}'}, {'{{2}}'} para variáveis
                </span>
              </Label>
              <Textarea
                value={corpo}
                onChange={(e) => setCorpo(e.target.value)}
                placeholder="Prezadas famílias da Escola Paradiso. Comunicamos: {{1}}"
                className="text-xs min-h-[110px] font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Rodapé (opcional)</Label>
              <Input
                value={rodape}
                onChange={(e) => setRodape(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            {/* prévia estilo WhatsApp */}
            <div className="space-y-1.5">
              <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Smartphone className="w-3 h-3" />
                Prévia no WhatsApp
              </Label>
              <div className="bg-[#E5DDD5] rounded-xl p-3">
                <div className="bg-white rounded-lg rounded-tl-none p-2.5 max-w-[85%] shadow-sm">
                  {cabecalho && (
                    <div className="text-[11px] font-bold text-slate-900 mb-1">{cabecalho}</div>
                  )}
                  <div className="text-[11px] text-slate-700 whitespace-pre-wrap">
                    {corpo || 'Corpo da mensagem aparecerá aqui…'}
                  </div>
                  {rodape && <div className="text-[10px] text-slate-400 mt-1.5">{rodape}</div>}
                  <div className="text-[9px] text-slate-400 text-right mt-1">
                    {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalAberto(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={submeterMeta}
                disabled={submetendo || salvando || !nome.trim()}
                className="bg-slate-700 hover:bg-slate-800 text-white"
              >
                {submetendo ? 'Submetendo…' : 'Submeter à Meta'}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={salvando || !nome.trim()}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {salvando ? 'Salvando…' : 'Salvar template'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* -------- modal teste -------- */}
      <Dialog open={!!testando} onOpenChange={(o) => !o && setTestando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Send className="w-4 h-4 text-emerald-600" />
              Enviar teste
            </DialogTitle>
            <DialogDescription className="text-xs">
              Dispara <strong>{testando?.name}</strong> para um número. Usa a API oficial — pode
              gerar custo por mensagem.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Telefone (com DDD)</Label>
              <Input
                value={telefoneTeste}
                onChange={(e) => setTelefoneTeste(e.target.value)}
                placeholder="61998880026"
                className="h-9 text-xs"
              />
            </div>

            {valoresTeste.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Variáveis</Label>
                {valoresTeste.map((v, i) => (
                  <Input
                    key={i}
                    value={v}
                    onChange={(e) =>
                      setValoresTeste((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    placeholder={`{{${i + 1}}}`}
                    className="h-8 text-xs"
                  />
                ))}
              </div>
            )}

            {testando?.status !== 'approved' && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-800">
                Este template não está marcado como aprovado. A Meta pode recusar o envio.
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setTestando(null)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={enviarTeste}
              disabled={enviandoTeste || !telefoneTeste.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {enviandoTeste ? 'Enviando…' : 'Enviar teste'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* -------- modal excluir -------- */}
      <Dialog open={!!confirmarExclusao} onOpenChange={(o) => !o && setConfirmarExclusao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Excluir template?</DialogTitle>
            <DialogDescription className="text-xs">
              <strong>{confirmarExclusao?.name}</strong> será removido do sistema. O template na
              Meta não é apagado.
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

export default Templates
