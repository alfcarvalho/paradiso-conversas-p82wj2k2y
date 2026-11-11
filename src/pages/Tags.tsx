import React, { useState, useEffect, useMemo } from 'react'
import {
  Tags,
  Plus,
  Search,
  Pencil,
  Trash2,
  Users,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Check,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { tagsService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
import type { Tag } from '@/types/crm'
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

// Paleta fixa — as mesmas 12 cores do RD
const PALETA: { id: string; hex: string; nome: string }[] = [
  { id: 'laranja', hex: '#F97316', nome: 'Laranja' },
  { id: 'vermelho', hex: '#EF4444', nome: 'Vermelho' },
  { id: 'amarelo', hex: '#EAB308', nome: 'Amarelo' },
  { id: 'verde', hex: '#22C55E', nome: 'Verde' },
  { id: 'azul_claro', hex: '#38BDF8', nome: 'Azul claro' },
  { id: 'azul', hex: '#2563EB', nome: 'Azul' },
  { id: 'roxo', hex: '#8B5CF6', nome: 'Roxo' },
  { id: 'rosa', hex: '#EC4899', nome: 'Rosa' },
  { id: 'cinza', hex: '#64748B', nome: 'Cinza' },
]

const TagPill: React.FC<{ nome: string; cor?: string }> = ({ nome, cor }) => {
  const hex = cor || '#64748B'
  return (
    <span
      className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style={{
        backgroundColor: `${hex}1A`,
        color: hex,
        border: `1px solid ${hex}40`,
      }}
    >
      {nome}
    </span>
  )
}

export const TagsPage: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)
  const [lista, setLista] = useState<Tag[]>([])
  const [busca, setBusca] = useState('')
  const [porPagina, setPorPagina] = useState(20)
  const [pagina, setPagina] = useState(1)
  const [selecionados, setSelecionados] = useState<string[]>([])

  // Form (painel esquerdo)
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [cor, setCor] = useState('azul')
  const [salvando, setSalvando] = useState(false)
  const [editando, setEditando] = useState<Tag | null>(null)

  const [confirmarExclusao, setConfirmarExclusao] = useState<Tag | null>(null)
  const [recontando, setRecontando] = useState(false)

  const carregar = async () => {
    if (!team) return
    setLoading(true)
    try {
      const dados = await tagsService.getByTeam(team.id)
      setLista(dados)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar etiquetas',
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
    setDescricao('')
    setCor('azul')
    setEditando(null)
  }

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !nome.trim()) return

    const hex = PALETA.find((p) => p.id === cor)?.hex || '#2563EB'
    const quem = user?.name || user?.email || 'Usuário'

    setSalvando(true)
    try {
      if (editando) {
        await tagsService.update(editando.id, {
          name: nome.trim(),
          description: descricao.trim(),
          color: hex,
          updated_by_name: quem,
        })
        toast({ title: 'Etiqueta atualizada' })
      } else {
        await tagsService.create({
          team: team.id,
          name: nome.trim(),
          description: descricao.trim(),
          color: hex,
          created_by_name: quem,
          updated_by_name: quem,
          clients_count: 0,
        } as Partial<Tag>)
        toast({ title: 'Etiqueta cadastrada' })
      }
      resetForm()
      await carregar()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível salvar',
        description: msg.includes('UNIQUE')
          ? 'Já existe uma etiqueta com esse nome.'
          : msg.substring(0, 160),
      })
    } finally {
      setSalvando(false)
    }
  }

  const abrirEdicao = (t: Tag) => {
    setEditando(t)
    setNome(t.name)
    setDescricao(t.description || '')
    const encontrada = PALETA.find((p) => p.hex.toLowerCase() === (t.color || '').toLowerCase())
    setCor(encontrada?.id || 'azul')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleExcluir = async () => {
    if (!confirmarExclusao) return
    try {
      await tagsService.delete(confirmarExclusao.id)
      toast({ title: 'Etiqueta excluída' })
      setConfirmarExclusao(null)
      await carregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro ao excluir' })
    }
  }

  const handleExcluirEmLote = async () => {
    if (selecionados.length === 0) return
    let ok = 0
    for (const id of selecionados) {
      try {
        await tagsService.delete(id)
        ok++
      } catch {
        /* segue */
      }
    }
    toast({ title: `${ok} etiqueta(s) excluída(s)` })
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
      toast({
        variant: 'destructive',
        title: 'Erro ao recontar',
        description: 'Verifique se o contato já foi importado.',
      })
    } finally {
      setRecontando(false)
    }
  }

  const filtrada = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return lista
    return lista.filter(
      (t) => t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q),
    )
  }, [lista, busca])

  const totalPaginas = Math.max(1, Math.ceil(filtrada.length / porPagina))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const visiveis = filtrada.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina)

  const todosDaPagina = visiveis.length > 0 && visiveis.every((t) => selecionados.includes(t.id))

  const alternarTodos = () => {
    if (todosDaPagina) {
      setSelecionados((s) => s.filter((id) => !visiveis.some((t) => t.id === id)))
    } else {
      setSelecionados((s) => Array.from(new Set([...s, ...visiveis.map((t) => t.id)])))
    }
  }

  const comClientes = lista.filter((t) => (t.clients_count || 0) > 0).length

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Tags className="w-5 h-5 text-violet-500" />
            <span>Etiquetas dos Contatos</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Classifique contatos por turma, plano, carteira e situação — igual ao RD Conversas
          </p>
        </div>

        <Button
          onClick={handleRecontar}
          disabled={recontando}
          variant="outline"
          size="sm"
          className="h-8.5 text-xs rounded-xl"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${recontando ? 'animate-spin' : ''}`} />
          Recontar clientes
        </Button>
      </div>

      {selecionados.length > 0 && (
        <div className="bg-violet-50 border border-violet-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <span className="text-xs font-semibold text-violet-900">
            {selecionados.length} etiqueta(s) selecionada(s)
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
              Excluir selecionadas
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5">
        {/* ==== Painel esquerdo: nova etiqueta ==== */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 h-fit">
          <div className="flex items-center gap-2 mb-4">
            <Tags className="w-4 h-4 text-violet-500" />
            <h2 className="text-sm font-bold text-slate-900">
              {editando ? 'Editar Etiqueta' : 'Nova Etiqueta'}
            </h2>
          </div>

          <form onSubmit={handleSalvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: pais matriculados"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Descrição (opcional)</Label>
              <Textarea
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Para que serve esta etiqueta"
                className="text-xs min-h-[64px] resize-none"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">
                Selecionar a cor da etiqueta
              </Label>
              <div className="flex flex-wrap gap-2">
                {PALETA.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.nome}
                    onClick={() => setCor(p.id)}
                    className={`w-7 h-7 rounded-full transition-all flex items-center justify-center ${
                      cor === p.id ? 'ring-2 ring-offset-2 ring-slate-400' : 'hover:scale-110'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  >
                    {cor === p.id && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Prévia */}
            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Prévia
              </Label>
              <div>
                <TagPill
                  nome={nome || 'nome da etiqueta'}
                  cor={PALETA.find((p) => p.id === cor)?.hex}
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <Button
                type="submit"
                disabled={salvando || !nome.trim()}
                className="flex-1 h-9 text-xs bg-violet-600 hover:bg-violet-700 text-white font-semibold rounded-xl"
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

        {/* ==== Painel direito: lista ==== */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <Tags className="w-4 h-4 text-violet-500" />
                Etiquetas ({filtrada.length})
              </span>
              <span className="text-[11px] text-slate-400">
                {comClientes} em uso · {lista.length} cadastradas
              </span>
            </div>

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
                  <SelectItem value="20">20 por pág.</SelectItem>
                  <SelectItem value="50">50 por pág.</SelectItem>
                  <SelectItem value="100">100 por pág.</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50/80">
                <TableRow>
                  <TableHead className="w-[40px] py-3">
                    <Checkbox checked={todosDaPagina} onCheckedChange={alternarTodos} />
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">Nome</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">
                    Criada por
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">
                    Atualizada por
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3 text-center">
                    Clientes
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">
                    Atualização
                  </TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3">Criação</TableHead>
                  <TableHead className="text-xs font-bold text-slate-700 py-3 text-right w-[90px]">
                    Ações
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-xs text-slate-400">
                      Carregando etiquetas…
                    </TableCell>
                  </TableRow>
                ) : visiveis.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-12 text-xs text-slate-400">
                      {busca ? 'Nenhuma etiqueta encontrada na busca.' : 'Nenhuma etiqueta ainda.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  visiveis.map((t) => (
                    <TableRow key={t.id} className="hover:bg-slate-50/60">
                      <TableCell className="py-2.5">
                        <Checkbox
                          checked={selecionados.includes(t.id)}
                          onCheckedChange={(v) =>
                            setSelecionados((s) => (v ? [...s, t.id] : s.filter((x) => x !== t.id)))
                          }
                        />
                      </TableCell>
                      <TableCell className="py-2.5">
                        <TagPill nome={t.name} cor={t.color} />
                      </TableCell>
                      <TableCell className="py-2.5 text-xs text-slate-600">
                        {t.created_by_name || '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-xs text-slate-600">
                        {t.updated_by_name || '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-center">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                          <Users className="w-3 h-3 text-slate-400" />
                          {t.clients_count || 0}
                        </span>
                      </TableCell>
                      <TableCell className="py-2.5 text-xs text-slate-500">
                        {t.updated ? formatDateBR(t.updated) : '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-xs text-slate-500">
                        {t.created ? formatDateBR(t.created) : '—'}
                      </TableCell>
                      <TableCell className="py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => abrirEdicao(t)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-violet-600"
                            title="Editar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setConfirmarExclusao(t)}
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
              {Array.from({ length: totalPaginas }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPaginas || Math.abs(p - paginaAtual) <= 1)
                .map((p, idx, arr) => (
                  <React.Fragment key={p}>
                    {idx > 0 && p - arr[idx - 1] > 1 && (
                      <span className="text-[11px] text-slate-400 px-1">…</span>
                    )}
                    <button
                      onClick={() => setPagina(p)}
                      className={`min-w-7 h-7 px-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                        p === paginaAtual
                          ? 'bg-violet-600 text-white'
                          : 'hover:bg-slate-200 text-slate-600'
                      }`}
                    >
                      {p}
                    </button>
                  </React.Fragment>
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

      {/* Modal excluir */}
      <Dialog open={!!confirmarExclusao} onOpenChange={(o) => !o && setConfirmarExclusao(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Excluir etiqueta?</DialogTitle>
            <DialogDescription className="text-xs">
              A etiqueta <strong>{confirmarExclusao?.name}</strong> será removida de todos os
              contatos. Os contatos em si não são apagados.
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

export default TagsPage
