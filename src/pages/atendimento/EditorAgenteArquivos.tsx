// PASSO 3 — Editor do agente por arquivos (Run B parte 2a).
//
// Gestão das bases de conhecimento do agente por ARQUIVOS: para cada base,
// nome + toggle ativo/inativo (presença em knowledge_base_ids do agente),
// lista de documentos (título, caracteres, data), upload .docx/.pdf/.txt e
// download do original. A guarda de admin (AreaGuardAdmin) fica na rota
// /atendimento-automatico — este componente assume que quem chegou é admin.
//
// O conteúdo COMPLETO de cada base vive em knowledge_base_items
// (item_type='document'): o campo knowledge_base.content tem limite de 5000
// caracteres e guarda só o resumo. O motor do bot lê os dois (content da base
// + itens, truncados em 600 chars por item).

import { useCallback, useEffect, useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { aiAgentService, knowledgeService } from '@/services/crm'
import { agentKbService, contarCaracteres, type ArquivoBase } from '@/services/agentKb'
import type { AiAgent, KnowledgeItem } from '@/types/crm'
import { Loader2, Paperclip, Upload, Download, Trash2, FileText } from 'lucide-react'

interface Props {
  agente: AiAgent
  teamId: string
  /** Chamado quando o toggle muda (pai atualiza o estado do agente). */
  onAgenteAtualizado: (novo: AiAgent) => void
}

const ACEITOS = '.docx,.pdf,.txt'

function formatarData(iso: string): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  } catch {
    return '—'
  }
}

export function EditorAgenteArquivos({ agente, teamId, onAgenteAtualizado }: Props) {
  const { toast } = useToast()
  const [bases, setBases] = useState<KnowledgeItem[]>([])
  const [carregando, setCarregando] = useState(true)
  const [arquivos, setArquivos] = useState<Record<string, ArquivoBase[]>>({})
  const [carregandoBase, setCarregandoBase] = useState<string | null>(null)
  const [subindoBase, setSubindoBase] = useState<string | null>(null)
  const [excluindoId, setExcluindoId] = useState<string | null>(null)
  const [trocandoBase, setTrocandoBase] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const baseUploadRef = useRef<string | null>(null)

  const idsVinculados = new Set(agente.knowledge_base_ids || [])

  useEffect(() => {
    let ativo = true
    knowledgeService
      .getByTeam(teamId)
      .then((lista) => {
        if (ativo) setBases(lista)
      })
      .catch(() => {
        if (ativo) setBases([])
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [teamId])

  const carregarArquivos = useCallback(async (baseId: string) => {
    setCarregandoBase(baseId)
    try {
      const lista = await agentKbService.listarArquivos(baseId)
      setArquivos((atual) => ({ ...atual, [baseId]: lista }))
    } catch {
      setArquivos((atual) => ({ ...atual, [baseId]: [] }))
    } finally {
      setCarregandoBase(null)
    }
  }, [])

  const alternarVinculo = async (base: KnowledgeItem) => {
    const vinculado = idsVinculados.has(base.id)
    const novas = vinculado
      ? (agente.knowledge_base_ids || []).filter((id) => id !== base.id)
      : [...(agente.knowledge_base_ids || []), base.id]
    setTrocandoBase(base.id)
    try {
      const atualizado = await aiAgentService.update(agente.id, {
        knowledge_base_ids: novas,
      })
      onAgenteAtualizado(atualizado)
      toast({
        title: vinculado ? 'Base desvinculada' : 'Base vinculada',
        description: vinculado
          ? `"${base.title}" saiu das bases que o agente consulta.`
          : `"${base.title}" entrou nas bases que o agente consulta.`,
      })
    } catch {
      toast({
        title: 'Não alterou',
        description: 'Não foi possível atualizar o vínculo da base. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setTrocandoBase(null)
    }
  }

  const abrirSeletor = (baseId: string) => {
    baseUploadRef.current = baseId
    if (inputRef.current) {
      inputRef.current.value = ''
      inputRef.current.click()
    }
  }

  const aoSelecionarArquivo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const baseId = baseUploadRef.current
    const arquivo = event.target.files?.[0]
    if (!baseId || !arquivo) return
    setSubindoBase(baseId)
    try {
      const criado = await agentKbService.subirArquivo(baseId, arquivo, teamId)
      setArquivos((atual) => ({ ...atual, [baseId]: [...(atual[baseId] || []), criado] }))
      toast({
        title: 'Arquivo adicionado',
        description: `"${arquivo.name}" — ${contarCaracteres(criado.content).toLocaleString('pt-BR')} caracteres extraídos.`,
      })
    } catch (erro: unknown) {
      const msg = erro instanceof Error ? erro.message : 'Erro ao subir o arquivo.'
      toast({ title: 'Não subiu', description: msg, variant: 'destructive' })
    } finally {
      setSubindoBase(null)
      baseUploadRef.current = null
    }
  }

  const excluirArquivo = async (baseId: string, item: ArquivoBase) => {
    setExcluindoId(item.id)
    try {
      await agentKbService.removerArquivo(item.id)
      setArquivos((atual) => ({
        ...atual,
        [baseId]: (atual[baseId] || []).filter((a) => a.id !== item.id),
      }))
      toast({ title: 'Arquivo removido' })
    } catch {
      toast({ title: 'Não excluiu', description: 'Tente novamente.', variant: 'destructive' })
    } finally {
      setExcluindoId(null)
    }
  }

  return (
    <div className="space-y-4">
      {/* Input de arquivo único, compartilhado entre as bases. */}
      <input
        ref={inputRef}
        type="file"
        accept={ACEITOS}
        className="hidden"
        onChange={aoSelecionarArquivo}
      />

      {carregando && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" /> Carregando bases…
        </div>
      )}

      {!carregando && bases.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Nenhuma base de conhecimento cadastrada para esta escola.
        </div>
      )}

      {bases.map((base) => {
        const vinculado = idsVinculados.has(base.id)
        const lista = arquivos[base.id]
        const totalChars = (lista || []).reduce((s, a) => s + contarCaracteres(a.content), 0)
        return (
          <Card key={base.id} className={cn('border-slate-200', !vinculado && 'opacity-75')}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <CardTitle className="text-base text-slate-900 truncate">{base.title}</CardTitle>
                  {vinculado ? (
                    <Badge className="bg-teal-50 text-teal-700 border border-teal-200 shrink-0">
                      Ativa
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-slate-400 border-slate-200 shrink-0">
                      Inativa
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-slate-400">
                    {trocandoBase === base.id
                      ? 'Salvando…'
                      : vinculado
                        ? 'O agente consulta'
                        : 'Ignorada pelo agente'}
                  </span>
                  <Switch
                    checked={vinculado}
                    disabled={trocandoBase === base.id}
                    onCheckedChange={() => alternarVinculo(base)}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {/* Carrega os arquivos da base no primeiro render do card. */}
              <CarregarAoMontar baseId={base.id} carregar={carregarArquivos} />

              {carregandoBase === base.id && (
                <div className="flex items-center gap-2 text-sm text-slate-400 py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Carregando arquivos…
                </div>
              )}

              {lista && lista.length === 0 && (
                <p className="text-xs text-slate-400 py-1">
                  Nenhum arquivo nesta base — o agente usa só o resumo do cadastro.
                </p>
              )}

              {(lista || []).map((a) => {
                const url = agentKbService.urlDownload(a)
                return (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate flex items-center gap-1.5">
                        <Paperclip className="w-3 h-3 text-slate-400 shrink-0" />
                        {a.title || 'Sem título'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {contarCaracteres(a.content).toLocaleString('pt-BR')} caracteres ·{' '}
                        {formatarData(a.created)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {url && (
                        <Button asChild variant="ghost" size="sm" title="Baixar original">
                          <a href={url} target="_blank" rel="noreferrer">
                            <Download className="w-3.5 h-3.5 text-slate-500" />
                          </a>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Remover"
                        disabled={excluindoId === a.id}
                        onClick={() => excluirArquivo(base.id, a)}
                      >
                        {excluindoId === a.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-500" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        )}
                      </Button>
                    </div>
                  </div>
                )
              })}

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs text-slate-400">
                  {lista
                    ? `${lista.length} arquivo(s) · ${totalChars.toLocaleString('pt-BR')} caracteres`
                    : ''}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={subindoBase === base.id}
                  onClick={() => abrirSeletor(base.id)}
                  className="h-8 text-xs"
                >
                  {subindoBase === base.id ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 mr-1.5 text-slate-500" />
                  )}
                  Enviar arquivo (.docx/.pdf/.txt)
                </Button>
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

/** dispara carregarArquivos(baseId) uma vez por montagem do card. */
function CarregarAoMontar({
  baseId,
  carregar,
}: {
  baseId: string
  carregar: (baseId: string) => void
}) {
  const carregarEstavel = useRef(carregar)
  carregarEstavel.current = carregar
  useEffect(() => {
    carregarEstavel.current(baseId)
  }, [baseId])
  return null
}
