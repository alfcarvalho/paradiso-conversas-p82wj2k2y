import React, { useState, useEffect, useMemo } from 'react'
import {
  Wallet,
  Plus,
  Search,
  Pencil,
  Trash2,
  Users,
  Eye,
  Download,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { walletsService, tagsService, teamService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import { normalizarTexto } from '@/lib/texto'
import type { Wallet as WalletType, WalletBusinessDay, TeamMember } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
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

const DIAS: { key: string; label: string }[] = [
  { key: 'segunda', label: 'Segunda' },
  { key: 'terca', label: 'Terça' },
  { key: 'quarta', label: 'Quarta' },
  { key: 'quinta', label: 'Quinta' },
  { key: 'sexta', label: 'Sexta' },
  { key: 'sabado', label: 'Sábado' },
  { key: 'domingo', label: 'Domingo' },
]

const expedientePadrao = (): Record<string, WalletBusinessDay> => {
  const base: Record<string, WalletBusinessDay> = {}
  for (const d of DIAS) {
    base[d.key] = {
      enabled: d.key !== 'sabado' && d.key !== 'domingo',
      open: '00:00',
      close: '23:59',
      all_day: d.key !== 'sabado' && d.key !== 'domingo',
    }
  }
  return base
}

export const Wallets: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lista, setLista] = useState<WalletType[]>([])
  const [membros, setMembros] = useState<TeamMember[]>([])
  const [busca, setBusca] = useState('')
  const [porPagina, setPorPagina] = useState(30)
  const [pagina, setPagina] = useState(1)
  const [selecionados, setSelecionados] = useState<string[]>([])

  // Form
  const [nome, setNome] = useState('')
  const [responsavel, setResponsavel] = useState('')
  const [funcionarios, setFuncionarios] = useState('')
  const [codigo, setCodigo] = useState('')
  const [expediente, setExpediente] =
    useState<Record<string, WalletBusinessDay>>(expedientePadrao())
  const [salvando, setSalvando] = useState(false)
  const [editando, setEditando] = useState<WalletType | null>(null)

  const [detalhe, setDetalhe] = useState<WalletType | null>(null)
  const [confirmarExclusao, setConfirmarExclusao] = useState<WalletType | null>(null)
  const [recontando, setRecontando] = useState(false)

  const carregar = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [dados, ms] = await Promise.all([
        walletsService.getByTeam(team.id),
        teamService.getMembers(team.id).catch(() => [] as TeamMember[]),
      ])
      setLista(dados)
      setMembros(ms)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar carteiras',
        description: 'Não foi possível carregar a lista.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [team?.id])

  const resetForm = () => {
    setNome('')
    setResponsavel('')
    setFuncionarios('')
    setCodigo('')
    setExpediente(expedientePadrao())
    setEditando(null)
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !nome.trim()) return

    const proxCodigo = codigo || String(lista.length + 1)
    setSalvando(true)
    try {
      if (editando) {
        await walletsService.update(editando.id, {
          name: nome.trim(),
          responsible: responsavel.trim(),
          employees: funcionarios.trim(),
          code: proxCodigo,
          business_hours: expediente,
        } as Partial<WalletType>)
        toast({ title: 'Carteira atualizada' })
      } else {
        await walletsService.create({
          team: team.id,
          name: nome.trim(),
          responsible: responsavel.trim(),
          employees: funcionarios.trim(),
          code: proxCodigo,
          business_hours: expediente,
          waiting_queue: 0,
          clients_count: 0,
        } as Partial<WalletType>)
        toast({ title: 'Carteira cadastrada' })
      }
      resetForm()
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível salvar',
        description: msg.includes('UNIQUE')
          ? 'Já existe uma carteira com esse nome.'
          : msg.substring(0, 160),
      })
    } finally {
      setSalvando(false)
    }
  }

  const abrirEdicao = (w: WalletType) => {
    setEditando(w)
    setNome(w.name)
    setResponsavel(w.responsible || '')
    setFuncionarios(w.employees || '')
    setCodigo(w.code || '')
    setExpediente({ ...expedientePadrao(), ...(w.business_hours || {}) })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleExcluir = async () => {
    if (!confirmarExclusao) return
    try {
      await walletsService.delete(confirmarExclusao.id)
      toast({ title: 'Carteira excluída' })
      setConfirmarExclusao(null)
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  const handleExcluirEmLote = async () => {
    let ok = 0
    for (const id of selecionados) {
      try {
        await walletsService.delete(id)
        ok++
      } catch {
        /* segue */
      }
    }
    toast({ title: `${ok} carteira(s) excluída(s)` })
    setSelecionados([])
    await carregar()
  }

  const handleRecontar = async () => {
    if (!team) return
    setRecontando(true)
    try {
      await tagsService.recount(team.id)
      await carregar()
      toast({ title: 'Contagem de clientes atualizada' })
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao recontar' })
    } finally {
      setRecontando(false)
    }
  }

  const exportarCsv = () => {
    const linhas = [
      ['Nome', 'Responsável', 'Clientes', 'Código', 'Criação'],
      ...lista.map((w) => [
        w.name,
        w.responsible || '',
        String(w.clients_count || 0),
        w.code || '',
        w.created ? formatDateBR(w.created) : '',
      ]),
    ]
    const csv = linhas
      .map((l) => l.map((c) => `"${(c || '').replace(/"/g, '""')}"`).join(';'))
      .join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'carteiras.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const setDia = (dia: string, patch: Partial<WalletBusinessDay>) => {
    setExpediente((e) => ({ ...e, [dia]: { ...e[dia], ...patch } }))
  }

  const filtrada = useMemo(() => {
    // SEM ACENTO (regra geral): nome ignorando acentos/caixa (src/lib/texto.ts).
    const q = normalizarTexto(busca)
    if (!q) return lista
    return lista.filter(
      (w) =>
        normalizarTexto(w.name).includes(q) ||
        normalizarTexto(w.responsible || '').includes(q) ||
        normalizarTexto(w.code || '').includes(q),
    )
  }, [lista, busca])

  const totalPaginas = Math.max(1, Math.ceil(filtrada.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtrada.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)
  const todosDaPagina = visiveis.length > 0 && visiveis.every((w) => selecionados.includes(w.id))
  const totalClientes = lista.reduce((acc, w) => acc + (w.clients_count || 0), 0)

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Wallet className="w-5 h-5 text-teal-600" />
            <span>Carteiras</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Carteira de clientes — agrupa contatos por responsável, com expediente e fila de espera
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={handleRecontar}
            disabled={recontando}
            variant="outline"
            size="sm"
            className="h-8.5 text-xs rounded-xl"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${recontando ? 'animate-spin' : ''}`} />
            Recontar
          </Button>
          <Button
            onClick={exportarCsv}
            variant="outline"
            size="sm"
            className="h-8.5 text-xs rounded-xl"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Exportar
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Carteiras
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-slate-900">{lista.length}</div>
            <p className="text-[11px] text-slate-400 mt-0.5">Cadastradas</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-teal-200/80 bg-teal-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-teal-800 uppercase tracking-wider">
              Clientes
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-teal-800">
              {totalClientes.toLocaleString('pt-BR')}
            </div>
            <p className="text-[11px] text-teal-600 mt-0.5">Contatos vinculados</p>
          </div>
        </div>

        <div className="bg-white p-4.5 rounded-2xl border border-amber-200/80 bg-amber-50/20 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
              Fila de espera
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-black text-amber-800">
              {lista.reduce((a, w) => a + (w.waiting_queue || 0), 0)}
            </div>
            <p className="text-[11px] text-amber-600 mt-0.5">Aguardando atendimento</p>
          </div>
        </div>
      </div>

      {selecionados.length > 0 && (
        <div className="bg-teal-50 border border-teal-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-teal-900">
            {selecionados.length} carteira(s) selecionada(s)
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => setSelecionados([])}
            >
              Limpar
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs bg-red-600 hover:bg-red-700 text-white"
              onClick={handleExcluirEmLote}
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />
              Excluir
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5">
        {/* ==== Form ==== */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <Wallet className="w-4 h-4 text-teal-600" />
            <h2 className="text-sm font-bold text-slate-900">
              {editando ? 'Editar Carteira' : 'Nova Carteira'}
            </h2>
          </div>

          <form onSubmit={handleSalvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome da Carteira</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Pais matriculados"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Responsável</Label>
              <Select value={responsavel} onValueChange={setResponsavel}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ESCOLA PARADISO">ESCOLA PARADISO</SelectItem>
                  {membros.map((m) => {
                    const nome2 = m.expand?.user?.name || m.expand?.user?.email || m.user
                    return (
                      <SelectItem key={m.id} value={nome2}>
                        {nome2}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Funcionários</Label>
              <Select value={funcionarios} onValueChange={setFuncionarios}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {membros.map((m) => {
                    const nome2 = m.expand?.user?.name || m.expand?.user?.email || m.user
                    return (
                      <SelectItem key={m.id} value={nome2}>
                        {nome2}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Código da Carteira</Label>
              <Input
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                placeholder="Ex.: 1"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-2 pt-1">
              <Label className="text-xs font-semibold text-slate-700">Expediente Carteira</Label>
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {DIAS.map((d) => {
                  const dia = expediente[d.key] || {
                    enabled: false,
                    open: '00:00',
                    close: '23:59',
                    all_day: false,
                  }
                  return (
                    <div key={d.key} className="px-2.5 py-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700">
                          <Checkbox
                            checked={dia.enabled}
                            onCheckedChange={(v) => setDia(d.key, { enabled: Boolean(v) })}
                          />
                          {d.label}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-slate-400">24 horas</span>
                          <Switch
                            checked={Boolean(dia.all_day)}
                            onCheckedChange={(v) =>
                              setDia(d.key, { all_day: v, enabled: v ? true : dia.enabled })
                            }
                            className="scale-75"
                          />
                        </div>
                      </div>
                      {dia.enabled && (
                        <div className="flex items-center gap-1.5 pl-6">
                          <input
                            type="time"
                            value={dia.open}
                            disabled={Boolean(dia.all_day)}
                            onChange={(e) => setDia(d.key, { open: e.target.value })}
                            className="h-7 rounded-lg border border-slate-200 px-1.5 text-[11px] text-slate-700 disabled:bg-slate-50 disabled:text-slate-400 w-[86px]"
                          />
                          <span className="text-[11px] text-slate-400">às</span>
                          <input
                            type="time"
                            value={dia.close}
                            disabled={Boolean(dia.all_day)}
                            onChange={(e) => setDia(d.key, { close: e.target.value })}
                            className="h-7 rounded-lg border border-slate-200 px-1.5 text-[11px] text-slate-700 disabled:bg-slate-50 disabled:text-slate-400 w-[86px]"
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-[11px] font-bold">
              FILA DE ESPERA ({editando?.waiting_queue || 0})
            </div>

            <div className="flex gap-2 pt-1">
              <Button
                type="submit"
                disabled={salvando || !nome.trim()}
                className="flex-1 h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl"
              >
                {salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Cadastrar'}
              </Button>
              {editando && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetForm}
                  className="h-9 text-xs rounded-xl"
                >
                  Cancelar
                </Button>
              )}
            </div>
          </form>
        </div>

        {/* ==== Lista ==== */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-teal-600" />
              Carteiras ({filtrada.length})
            </span>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  value={busca}
                  onChange={(e) => {
                    setBusca(e.target.value)
                    setPagina(1)
                  }}
                  placeholder="Buscar"
                  className="pl-8 h-8 w-44 text-xs bg-white"
                />
              </div>
              <Select
                value={String(porPagina)}
                onValueChange={(v) => {
                  setPorPagina(Number(v))
                  setPagina(1)
                }}
              >
                <SelectTrigger className="h-8 w-[110px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 por pág.</SelectItem>
                  <SelectItem value="30">30 por pág.</SelectItem>
                  <SelectItem value="50">50 por pág.</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="w-[40px] py-3">
                    <Checkbox
                      checked={todosDaPagina}
                      onCheckedChange={() =>
                        setSelecionados((s) =>
                          todosDaPagina
                            ? s.filter((id) => !visiveis.some((w) => w.id === id))
                            : Array.from(new Set([...s, ...visiveis.map((w) => w.id)])),
                        )
                      }
                    />
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">Nome</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">
                    Responsável
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3 text-center">
                    Clientes
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3 text-center">
                    Code
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3 text-right w-[140px]">
                    Opções
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-xs text-slate-400">
                      Carregando carteiras…
                    </TableCell>
                  </TableRow>
                ) : visiveis.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12 text-xs text-slate-400">
                      {busca ? 'Nenhuma carteira encontrada.' : 'Nenhuma carteira cadastrada.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  visiveis.map((w) => (
                    <TableRow key={w.id} className="hover:bg-slate-50/60">
                      <TableCell className="py-2.5">
                        <Checkbox
                          checked={selecionados.includes(w.id)}
                          onCheckedChange={(v) =>
                            setSelecionados((s) => (v ? [...s, w.id] : s.filter((x) => x !== w.id)))
                          }
                        />
                      </TableCell>
                      <TableCell className="py-2.5">
                        <span className="text-xs font-semibold text-slate-800">{w.name}</span>
                      </TableCell>
                      <TableCell className="py-2.5 text-xs text-slate-600">
                        {w.responsible || '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-center">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                          <Users className="w-3 h-3 text-slate-400" />
                          {(w.clients_count || 0).toLocaleString('pt-BR')}
                        </span>
                      </TableCell>
                      <TableCell className="py-2.5 text-center text-xs text-slate-500">
                        {w.code || '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setDetalhe(w)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-teal-600"
                            title="Ver"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => abrirEdicao(w)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-teal-600"
                            title="Editar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setConfirmarExclusao(w)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600"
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
          </div>

          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              {filtrada.length} {filtrada.length === 1 ? 'item encontrado' : 'itens encontrados'} ·{' '}
              {totalPaginas} {totalPaginas === 1 ? 'página' : 'páginas'}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={paginaAtual === 1}
                className="p-1.5 rounded-lg hover:bg-slate-200 disabled:opacity-30 text-slate-600"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  onClick={() => setPagina(p)}
                  className={`min-w-7 h-7 px-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                    p === paginaAtual
                      ? 'bg-teal-600 text-white'
                      : 'hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {p}
                </button>
              ))}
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

      {/* Modal detalhe */}
      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Wallet className="w-4 h-4 text-teal-600" />
              {detalhe?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Código {detalhe?.code || '—'} · Responsável {detalhe?.responsible || '—'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Clientes</div>
                <div className="text-lg font-black text-slate-900">
                  {(detalhe?.clients_count || 0).toLocaleString('pt-BR')}
                </div>
              </div>
              <div className="bg-slate-50 rounded-xl p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase">Fila de espera</div>
                <div className="text-lg font-black text-slate-900">
                  {detalhe?.waiting_queue || 0}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold text-slate-500 uppercase mb-1.5">
                Expediente
              </div>
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {DIAS.map((d) => {
                  const dia = detalhe?.business_hours?.[d.key]
                  return (
                    <div
                      key={d.key}
                      className="flex items-center justify-between px-3 py-1.5 text-[11px]"
                    >
                      <span className="font-semibold text-slate-700">{d.label}</span>
                      <span className="text-slate-500">
                        {!dia || !dia.enabled
                          ? 'Fechado'
                          : dia.all_day
                            ? '24 horas'
                            : `${dia.open} às ${dia.close}`}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDetalhe(null)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal excluir */}
      <Dialog open={!!confirmarExclusao} onOpenChange={(o) => !o && setConfirmarExclusao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Excluir carteira?</DialogTitle>
            <DialogDescription className="text-xs">
              A carteira <strong>{confirmarExclusao?.name}</strong> será removida. Os contatos
              continuam existindo, apenas sem carteira.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmarExclusao(null)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={handleExcluir}
            >
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Wallets
