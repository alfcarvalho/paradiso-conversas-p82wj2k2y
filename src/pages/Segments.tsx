import React, { useState, useEffect, useMemo } from 'react'
import {
  Filter,
  Plus,
  Search,
  Pencil,
  Trash2,
  Eye,
  Users,
  MessageCircle,
  Tag as TagIcon,
  Wallet as WalletIcon,
  CalendarDays,
  MapPin,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
  X,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { segmentsService, tagsService, walletsService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import { normalizarTexto } from '@/lib/texto'
import type { Segment, SegmentFilters, Tag, Wallet, SegmentContact } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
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

const UF_LIST = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
]

const CIDADES_DF = [
  'Guará',
  'Águas Claras',
  'Taguatinga',
  'Vicente Pires',
  'Cruzeiro',
  'Sudoeste',
  'Octogonal',
  'Park Sul',
  'Núcleo Bandeirante',
  'Candangolândia',
  'Samambaia',
  'Ceilândia',
  'Gama',
  'Planaltina',
  'Sobradinho',
  'Asa Sul',
  'Asa Norte',
  'Lago Sul',
]

const BASES_LEGAIS = [
  'Consentimento (art. 7º, I, LGPD)',
  'Execução de contrato (art. 7º, V, LGPD)',
  'Legítimo interesse (art. 7º, IX, LGPD)',
  'Obrigação legal (art. 7º, II, LGPD)',
]

export const Segments: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lista, setLista] = useState<Segment[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [carteiras, setCarteiras] = useState<Wallet[]>([])
  const [busca, setBusca] = useState('')
  const [pagina, setPagina] = useState(1)
  const porPagina = 12

  // form
  const [nome, setNome] = useState('')
  const [tagsSel, setTagsSel] = useState<string[]>([])
  const [carteirasSel, setCarteirasSel] = useState<string[]>([])
  const [ufsSel, setUfsSel] = useState<string[]>([])
  const [cidadesSel, setCidadesSel] = useState<string[]>([])
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [baseLegal, setBaseLegal] = useState(BASES_LEGAIS[0])
  const [editando, setEditando] = useState<Segment | null>(null)
  const [salvando, setSalvando] = useState(false)

  const [previa, setPrevia] = useState<{ count: number; amostra: SegmentContact[] } | null>(null)
  const [calculando, setCalculando] = useState(false)
  const [confirmarExclusao, setConfirmarExclusao] = useState<Segment | null>(null)

  const carregar = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [segs, tgs, wts] = await Promise.all([
        segmentsService.getByTeam(team.id),
        tagsService.getByTeam(team.id).catch(() => []),
        walletsService.getByTeam(team.id).catch(() => []),
      ])
      setLista(segs)
      setTags(tgs)
      setCarteiras(wts)
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao carregar segmentações' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [team?.id])

  const montarFiltros = (): SegmentFilters => ({
    tags: tagsSel,
    wallets: carteirasSel,
    states: ufsSel,
    cities: cidadesSel,
    created_from: de || undefined,
    created_to: ate || undefined,
  })

  const calcular = async () => {
    if (!team) return
    setCalculando(true)
    try {
      const res = await segmentsService.resolve(team.id, montarFiltros(), editando?.id, true)
      setPrevia({ count: res.count, amostra: res.sample || [] })
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível calcular a segmentação' })
    } finally {
      setCalculando(false)
    }
  }

  const resetForm = () => {
    setNome('')
    setTagsSel([])
    setCarteirasSel([])
    setUfsSel([])
    setCidadesSel([])
    setDe('')
    setAte('')
    setBaseLegal(BASES_LEGAIS[0])
    setEditando(null)
    setPrevia(null)
  }

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !nome.trim()) return
    setSalvando(true)
    try {
      const payload = {
        team: team.id,
        name: nome.trim(),
        filters: montarFiltros(),
        legal_basis: baseLegal,
        created_by_name: user?.name || user?.email || 'Usuário',
      }
      let salvo: Segment
      if (editando) {
        salvo = await segmentsService.update(editando.id, payload)
      } else {
        salvo = await segmentsService.create(payload as Partial<Segment>)
      }
      // recalcula a contagem já com o id da segmentação
      try {
        await segmentsService.resolve(team.id, montarFiltros(), salvo.id, false)
      } catch {
        /* segue */
      }
      toast({ title: editando ? 'Segmentação atualizada' : 'Segmentação criada' })
      resetForm()
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      toast({
        variant: 'destructive',
        title: 'Não foi possível salvar',
        description: msg.includes('UNIQUE')
          ? 'Já existe uma segmentação com esse nome.'
          : msg.substring(0, 140),
      })
    } finally {
      setSalvando(false)
    }
  }

  const abrirEdicao = (s: Segment) => {
    setEditando(s)
    setNome(s.name)
    const f = (s.filters || {}) as SegmentFilters
    setTagsSel(f.tags || [])
    setCarteirasSel(f.wallets || [])
    setUfsSel(f.states || [])
    setCidadesSel(f.cities || [])
    setDe(f.created_from || '')
    setAte(f.created_to || '')
    setBaseLegal(s.legal_basis || BASES_LEGAIS[0])
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const excluir = async () => {
    if (!confirmarExclusao) return
    try {
      await segmentsService.delete(confirmarExclusao.id)
      toast({ title: 'Segmentação excluída' })
      setConfirmarExclusao(null)
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  const alternar = (arr: string[], set: (v: string[]) => void, id: string) => {
    set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id])
  }

  const filtrada = useMemo(() => {
    // SEM ACENTO (regra geral): nome ignorando acentos/caixa (src/lib/texto.ts).
    const q = normalizarTexto(busca)
    return q ? lista.filter((s) => normalizarTexto(s.name).includes(q)) : lista
  }, [lista, busca])

  const totalPaginas = Math.max(1, Math.ceil(filtrada.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtrada.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Filter className="w-5 h-5 text-cyan-600" />
            <span>Segmentações</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Agrupe contatos por etiqueta, carteira, período e região para disparar campanhas
          </p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value)
              setPagina(1)
            }}
            placeholder="Buscar segmentações"
            className="pl-8 h-8.5 w-56 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5">
        {/* ---------- FORM ---------- */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <Filter className="w-4 h-4 text-cyan-600" />
            <h2 className="text-sm font-bold text-slate-900">
              {editando ? 'Editar Segmentação' : 'Nova Segmentação'}
            </h2>
          </div>

          <form onSubmit={salvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Título da segmentação <span className="text-red-500">*</span>
              </Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Pais matriculados 2026"
                className="h-9 text-xs"
                required
              />
            </div>

            {/* etiquetas */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <TagIcon className="w-3.5 h-3.5 text-violet-500" />
                Etiquetas
              </Label>
              <div className="border border-slate-200 rounded-xl max-h-40 overflow-y-auto p-2 space-y-1">
                {tags.length === 0 ? (
                  <span className="text-[11px] text-slate-400">Nenhuma etiqueta cadastrada.</span>
                ) : (
                  tags.map((t) => (
                    <label
                      key={t.id}
                      className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Checkbox
                        checked={tagsSel.includes(t.id)}
                        onCheckedChange={() => alternar(tagsSel, setTagsSel, t.id)}
                      />
                      <span
                        className="text-[11px] font-medium"
                        style={{ color: t.color || '#475569' }}
                      >
                        {t.name}
                      </span>
                      <span className="text-[10px] text-slate-400 ml-auto">
                        {t.clients_count || 0}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            {/* carteiras */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <WalletIcon className="w-3.5 h-3.5 text-teal-600" />
                Carteiras
              </Label>
              <div className="border border-slate-200 rounded-xl p-2 space-y-1">
                {carteiras.length === 0 ? (
                  <span className="text-[11px] text-slate-400">Nenhuma carteira cadastrada.</span>
                ) : (
                  carteiras.map((w) => (
                    <label
                      key={w.id}
                      className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Checkbox
                        checked={carteirasSel.includes(w.id)}
                        onCheckedChange={() => alternar(carteirasSel, setCarteirasSel, w.id)}
                      />
                      <span className="text-[11px] font-medium text-slate-700">{w.name}</span>
                      <span className="text-[10px] text-slate-400 ml-auto">
                        {(w.clients_count || 0).toLocaleString('pt-BR')}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            {/* período */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
                Período de cadastro
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={de}
                  onChange={(e) => setDe(e.target.value)}
                  className="h-8 text-[11px]"
                />
                <span className="text-[11px] text-slate-400">a</span>
                <Input
                  type="date"
                  value={ate}
                  onChange={(e) => setAte(e.target.value)}
                  className="h-8 text-[11px]"
                />
              </div>
            </div>

            {/* base legal */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Base legal para campanhas
                <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold">
                  NOVO
                </span>
              </Label>
              <Select value={baseLegal} onValueChange={setBaseLegal}>
                <SelectTrigger className="h-9 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BASES_LEGAIS.map((b) => (
                    <SelectItem key={b} value={b} className="text-[11px]">
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* estado */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                Estados
              </Label>
              <div className="border border-slate-200 rounded-xl p-2 flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                {UF_LIST.map((uf) => {
                  const on = ufsSel.includes(uf)
                  return (
                    <button
                      key={uf}
                      type="button"
                      onClick={() => alternar(ufsSel, setUfsSel, uf)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                        on
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {uf}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* cidades */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-500" />
                Cidades / regiões
              </Label>
              <div className="border border-slate-200 rounded-xl p-2 flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                {CIDADES_DF.map((c) => {
                  const on = cidadesSel.includes(c)
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => alternar(cidadesSel, setCidadesSel, c)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
                        on
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {c}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* prévia */}
            <div className="space-y-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={calcular}
                disabled={calculando}
                className="w-full h-9 text-xs rounded-xl"
              >
                {calculando ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Users className="w-3.5 h-3.5 mr-1.5" />
                )}
                Ver quantos contatos
              </Button>

              {previa && (
                <div className="bg-cyan-50 border border-cyan-200 rounded-xl px-3 py-2.5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xl font-black text-cyan-800">
                      {previa.count.toLocaleString('pt-BR')}
                    </span>
                    <span className="text-[11px] text-cyan-700 font-medium">
                      contatos nesta segmentação
                    </span>
                  </div>
                  {previa.amostra.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-cyan-200/70 space-y-0.5">
                      {previa.amostra.slice(0, 4).map((c) => (
                        <div key={c.id} className="text-[10px] text-cyan-900/70">
                          {c.name || c.phone}
                        </div>
                      ))}
                      {previa.count > 4 && (
                        <div className="text-[10px] text-cyan-700 font-semibold">
                          + {previa.count - 4} contatos
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={salvando || !nome.trim()}
                className="flex-1 h-9 text-xs bg-cyan-600 hover:bg-cyan-700 text-white font-semibold rounded-xl"
              >
                {salvando ? 'Salvando…' : editando ? 'Salvar' : 'Cadastrar'}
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

        {/* ---------- LISTA ---------- */}
        <div>
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-400">
              Carregando segmentações…
            </div>
          ) : visiveis.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center">
              <Filter className="w-10 h-10 text-slate-200 mx-auto mb-3" />
              <p className="text-sm font-bold text-slate-700">Nenhuma segmentação ainda</p>
              <p className="text-xs text-slate-400 mt-1">
                Monte os filtros ao lado e clique em Cadastrar
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {visiveis.map((s) => {
                const f = (s.filters || {}) as SegmentFilters
                const nTags = (f.tags || []).length
                const nCart = (f.wallets || []).length
                const nUf = (f.states || []).length
                return (
                  <div
                    key={s.id}
                    className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <MessageCircle className="w-4 h-4" />
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={() => abrirEdicao(s)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-cyan-600"
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            if (!team) return
                            try {
                              const res = await segmentsService.resolve(team.id, f, s.id, true)
                              toast({
                                title: `${s.name}: ${res.count} contatos`,
                                description:
                                  res.sample
                                    .slice(0, 3)
                                    .map((c) => c.name || c.phone)
                                    .join(' · ') || undefined,
                              })
                              await carregar()
                            } catch {
                              toast({ variant: 'destructive', title: 'Erro ao consultar' })
                            }
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600"
                          title="Ver contatos"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmarExclusao(s)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 mt-2.5 leading-snug line-clamp-2">
                      {s.name}
                    </h3>

                    <div className="flex flex-wrap gap-1 mt-2">
                      {nTags > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 text-[9px] font-bold">
                          {nTags} etiqueta{nTags > 1 ? 's' : ''}
                        </span>
                      )}
                      {nCart > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 text-[9px] font-bold">
                          {nCart} carteira{nCart > 1 ? 's' : ''}
                        </span>
                      )}
                      {nUf > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[9px] font-bold">
                          {nUf} UF
                        </span>
                      )}
                      {(f.cities || []).length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[9px] font-bold">
                          {(f.cities || []).length} cidade
                        </span>
                      )}
                    </div>

                    <div className="mt-auto pt-3 flex items-end justify-between">
                      <div>
                        <div className="text-lg font-black text-slate-900 leading-none">
                          {(s.contacts_count || 0).toLocaleString('pt-BR')}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">contatos</div>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {s.created ? formatDateBR(s.created) : ''}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {filtrada.length > porPagina && (
            <div className="flex items-center justify-between mt-4 px-1">
              <span className="text-[11px] text-slate-500">
                {filtrada.length} segmentações · página {paginaAtual} de {totalPaginas}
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
      </div>

      <Dialog open={!!confirmarExclusao} onOpenChange={(o) => !o && setConfirmarExclusao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Excluir segmentação?</DialogTitle>
            <DialogDescription className="text-xs">
              <strong>{confirmarExclusao?.name}</strong> será removida. As campanhas que já a usaram
              não são afetadas.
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

export default Segments
