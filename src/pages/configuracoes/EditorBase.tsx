// Editor de documentos de uma base de conhecimento (usado em /configuracoes/agente).
//
// CRUD de itens da coleção `knowledge_base_items` (P&R ou texto colado), com
// contagem de caracteres e o botão "Revisar com IA" — que chama o hook
// /backend/v1/whatsapp/ai-review e mostra SÓ sugestões: quem aplica é o
// operador, a IA nunca edita o texto.

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Sparkles, Loader2, Plus, Pencil, Trash2, Copy } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { knowledgeService } from '@/services/crm'
import type { KnowledgeBaseItemEntry, AiReviewSuggestion } from '@/types/crm'
import { cn } from '@/lib/utils'

interface Props {
  base: { id: string; title: string }
  vinculado: boolean
  teamId: string
}

const ROTULO_TIPO: Record<string, string> = {
  desatualizado: 'Desatualizado',
  contradicao: 'Contradição',
  tom: 'Tom',
  claridade: 'Clareza',
}

const COR_TIPO: Record<string, string> = {
  desatualizado: 'bg-amber-50 text-amber-700 border-amber-200',
  contradicao: 'bg-rose-50 text-rose-700 border-rose-200',
  tom: 'bg-sky-50 text-sky-700 border-sky-200',
  claridade: 'bg-slate-100 text-slate-600 border-slate-200',
}

export function EditorBase({ base, vinculado, teamId }: Props) {
  const { toast } = useToast()
  const [itens, setItens] = useState<KnowledgeBaseItemEntry[]>([])
  const [carregando, setCarregando] = useState(true)
  const [dialogoAberto, setDialogoAberto] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [titulo, setTitulo] = useState('')
  const [pergunta, setPergunta] = useState('')
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [excluindoId, setExcluindoId] = useState<string | null>(null)

  // Revisão com IA
  const [revisando, setRevisando] = useState(false)
  const [sugestoes, setSugestoes] = useState<AiReviewSuggestion[] | null>(null)

  useEffect(() => {
    let ativo = true
    setCarregando(true)
    setSugestoes(null)
    knowledgeService
      .getBaseItems(base.id)
      .then((lista) => {
        if (ativo) setItens(lista)
      })
      .catch(() => {
        if (ativo) setItens([])
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [base.id])

  const abrirNovo = () => {
    setEditandoId(null)
    setTitulo('')
    setPergunta('')
    setTexto('')
    setSugestoes(null)
    setDialogoAberto(true)
  }

  const abrirEdicao = (item: KnowledgeBaseItemEntry) => {
    setEditandoId(item.id)
    setTitulo(item.title || '')
    setPergunta(item.question || '')
    // Documento: o texto vive em `content`; P&R: em `answer`.
    setTexto(item.item_type === 'qa' ? item.answer || '' : item.content || '')
    setSugestoes(null)
    setDialogoAberto(true)
  }

  const salvar = async () => {
    const corpo = texto.trim()
    if (!corpo) {
      toast({
        title: 'Texto obrigatório',
        description: 'Escreva o conteúdo do documento antes de salvar.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      if (editandoId) {
        const alvo = itens.find((i) => i.id === editandoId)
        const ehQA = alvo?.item_type === 'qa'
        await knowledgeService.updateBaseItem(editandoId, {
          title: titulo.trim(),
          question: ehQA ? pergunta.trim() : undefined,
          answer: ehQA ? corpo : undefined,
          content: ehQA ? undefined : corpo,
        })
      } else {
        const ordemMax = itens.reduce((max, i) => Math.max(max, i.order || 0), 0)
        await knowledgeService.createBaseItem({
          team: teamId,
          knowledge_base: base.id,
          item_type: 'document',
          title: titulo.trim() || 'Documento sem título',
          content: corpo,
          order: ordemMax + 1,
        })
      }
      const lista = await knowledgeService.getBaseItems(base.id)
      setItens(lista)
      setDialogoAberto(false)
      toast({ title: 'Documento salvo', description: `Gravado na base "${base.title}".` })
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao salvar o documento.'
      toast({ title: 'Não salvou', description: msg, variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async (id: string) => {
    setExcluindoId(id)
    try {
      await knowledgeService.deleteBaseItem(id)
      setItens((atual) => atual.filter((i) => i.id !== id))
      toast({ title: 'Documento excluído' })
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao excluir o documento.'
      toast({ title: 'Não excluiu', description: msg, variant: 'destructive' })
    } finally {
      setExcluindoId(null)
    }
  }

  const revisarComIA = async () => {
    const corpo = texto.trim()
    if (!corpo) {
      toast({
        title: 'Nada para revisar',
        description: 'Escreva o texto do documento primeiro.',
        variant: 'destructive',
      })
      return
    }
    setRevisando(true)
    setSugestoes(null)
    try {
      const r = await knowledgeService.revisarComIA({ texto: corpo, titulo: titulo.trim() })
      setSugestoes(r.sugestoes || [])
      if ((r.sugestoes || []).length === 0) {
        toast({
          title: 'Nenhum problema encontrado',
          description: 'A IA não apontou ajustes no texto.',
        })
      }
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'A revisão por IA falhou. Tente novamente.'
      toast({ title: 'Revisão não concluída', description: msg, variant: 'destructive' })
    } finally {
      setRevisando(false)
    }
  }

  const copiarTexto = async () => {
    try {
      await navigator.clipboard.writeText(texto)
      toast({ title: 'Texto copiado' })
    } catch {
      toast({
        title: 'Não copiou',
        description: 'Seu navegador bloqueou a cópia.',
        variant: 'destructive',
      })
    }
  }

  const totalCaracteres = texto.length

  return (
    <Card className="border-slate-200">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <CardTitle className="text-base text-slate-900 truncate">{base.title}</CardTitle>
            {vinculado && (
              <Badge className="bg-teal-50 text-teal-700 border border-teal-200 shrink-0">
                Vinculada ao agente
              </Badge>
            )}
          </div>
          <Button
            size="sm"
            onClick={abrirNovo}
            className="bg-navy-800 hover:bg-navy-900 text-white"
          >
            <Plus className="w-4 h-4 mr-1" /> Novo documento
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          {carregando ? 'Carregando…' : `${itens.length} documento(s) nesta base`}
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {carregando && (
          <div className="flex items-center gap-2 text-sm text-slate-400 py-4 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Carregando documentos…
          </div>
        )}
        {!carregando && itens.length === 0 && (
          <p className="text-sm text-slate-400 py-4 text-center">
            Nenhum documento nesta base ainda.
          </p>
        )}
        {itens.map((item) => {
          const corpo = item.item_type === 'qa' ? item.answer || '' : item.content || ''
          const rotulo = item.item_type === 'qa' ? item.question || item.title : item.title
          return (
            <div
              key={item.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">
                  {rotulo || 'Sem título'}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {item.item_type === 'qa' ? 'P&R · ' : ''}
                  {corpo.length.toLocaleString('pt-BR')} caracteres
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button variant="ghost" size="sm" onClick={() => abrirEdicao(item)} title="Editar">
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => excluir(item.id)}
                  disabled={excluindoId === item.id}
                  title="Excluir"
                >
                  {excluindoId === item.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-500" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  )}
                </Button>
              </div>
            </div>
          )
        })}
      </CardContent>

      <Dialog open={dialogoAberto} onOpenChange={setDialogoAberto}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editandoId ? 'Editar documento' : 'Novo documento'} — {base.title}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="doc-titulo">Título</Label>
              <Input
                id="doc-titulo"
                value={titulo}
                onChange={(ev) => setTitulo(ev.target.value)}
                placeholder={
                  editandoId ? 'Título do documento' : 'Ex.: Valores de mensalidade 2027'
                }
              />
            </div>
            {editandoId && itens.find((i) => i.id === editandoId)?.item_type === 'qa' && (
              <div className="space-y-1.5">
                <Label htmlFor="doc-pergunta">Pergunta (P&R)</Label>
                <Input
                  id="doc-pergunta"
                  value={pergunta}
                  onChange={(ev) => setPergunta(ev.target.value)}
                  placeholder="Pergunta que a família faz"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="doc-texto">Texto</Label>
                <span className="text-xs text-slate-400">
                  {totalCaracteres.toLocaleString('pt-BR')} caracteres
                </span>
              </div>
              <Textarea
                id="doc-texto"
                value={texto}
                onChange={(ev) => setTexto(ev.target.value)}
                rows={12}
                className="font-mono text-xs"
                placeholder="Cole aqui o texto do documento…"
              />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={revisarComIA}
                disabled={revisando || !texto.trim()}
              >
                {revisando ? (
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 mr-1.5 text-teal-600" />
                )}
                Revisar com IA
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={copiarTexto}>
                <Copy className="w-3.5 h-3.5 mr-1.5 text-slate-500" /> Copiar texto
              </Button>
            </div>

            {sugestoes && sugestoes.length > 0 && (
              <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 space-y-2">
                <p className="text-xs font-semibold text-teal-800">
                  Sugestões da IA ({sugestoes.length}) — só você decide o que aplicar
                </p>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {sugestoes.map((s, i) => (
                    <div key={i} className="rounded-md border border-slate-200 bg-white p-2.5">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn('text-[10px]', COR_TIPO[s.tipo] || COR_TIPO.claridade)}
                        >
                          {ROTULO_TIPO[s.tipo] || s.tipo}
                        </Badge>
                        <span className="text-xs font-medium text-slate-800">{s.titulo}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{s.detalhe}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoAberto(false)} disabled={salvando}>
              Cancelar
            </Button>
            <Button
              onClick={salvar}
              disabled={salvando}
              className="bg-navy-800 hover:bg-navy-900 text-white"
            >
              {salvando ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
