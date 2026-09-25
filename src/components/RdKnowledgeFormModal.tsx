import React, { useState, useEffect } from 'react'
import {
  HelpCircle,
  Globe,
  FileText,
  Youtube,
  Mic,
  Plus,
  Trash2,
  Upload,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  FileCheck2,
  FileCode,
  Link2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { knowledgeService, getPocketBaseFileUrl } from '@/services/crm'
import type {
  KnowledgeItem,
  KnowledgeBaseItemEntry,
  KnowledgeSection,
  KnowledgeExtractionStatus,
} from '@/types/crm'

export interface RdKnowledgeFormModalProps {
  open: boolean
  onClose: () => void
  onSaved: () => void
  editingBase?: KnowledgeItem | null
  teamId: string
}

interface LocalQaItem {
  id?: string
  question: string
  answer: string
}

interface LocalPageItem {
  id?: string
  url: string
  title?: string
  content?: string
  status?: KnowledgeExtractionStatus
  errorMessage?: string
  isFetching?: boolean
}

interface LocalDocItem {
  id?: string
  name: string
  size?: number
  file?: File
  storedFileName?: string
  content?: string
  status?: KnowledgeExtractionStatus
  record?: KnowledgeBaseItemEntry
}

export const RdKnowledgeFormModal: React.FC<RdKnowledgeFormModalProps> = ({
  open,
  onClose,
  onSaved,
  editingBase,
  teamId,
}) => {
  const { toast } = useToast()

  // Base fields
  const [description, setDescription] = useState('')
  const [descriptionTouched, setDescriptionTouched] = useState(false)
  const [saving, setSaving] = useState(false)

  // Accordion open states
  const [accordionState, setAccordionState] = useState<{ [key: string]: boolean }>({
    qa: true,
    sites: false,
    pages: false,
    documents: false,
    youtube: false,
    audio: false,
  })

  // Dynamic Content Lists
  const [qaList, setQaList] = useState<LocalQaItem[]>([])
  const [pageList, setPageList] = useState<LocalPageItem[]>([])
  const [docList, setDocList] = useState<LocalDocItem[]>([])

  // IDs marked for deletion on save
  const [deletedItemIds, setDeletedItemIds] = useState<string[]>([])

  // Loading existing data for editing
  const [loadingInitial, setLoadingInitial] = useState(false)

  useEffect(() => {
    if (!open) return

    if (editingBase) {
      setDescription(editingBase.title || '')
      setDescriptionTouched(false)
      loadExistingItems(editingBase)
    } else {
      setDescription('')
      setDescriptionTouched(false)
      setQaList([
        {
          question: 'Como funciona a matrícula e quais os horários de atendimento?',
          answer:
            'Nossa secretaria atende de segunda a sexta, das 07h30 às 18h. As matrículas podem ser iniciadas presencialmente ou pelo link oficial.',
        },
      ])
      setPageList([])
      setDocList([])
      setDeletedItemIds([])
      setAccordionState({
        qa: true,
        sites: false,
        pages: false,
        documents: false,
        youtube: false,
        audio: false,
      })
    }
  }, [open, editingBase])

  const loadExistingItems = async (base: KnowledgeItem) => {
    setLoadingInitial(true)
    try {
      const items = await knowledgeService.getBaseItems(base.id)

      // Q&A
      const qas: LocalQaItem[] = []
      items
        .filter((i) => i.item_type === 'qa')
        .forEach((i) => {
          qas.push({
            id: i.id,
            question: i.question || i.title || '',
            answer: i.answer || i.content || '',
          })
        })

      // If no items in knowledge_base_items yet, check legacy metadata/content
      if (qas.length === 0 && base.metadata) {
        try {
          const parsed =
            typeof base.metadata === 'string' ? JSON.parse(base.metadata) : base.metadata
          if (Array.isArray(parsed)) {
            parsed.forEach((p: any) => {
              if (p.question || p.answer) {
                qas.push({
                  question: p.question || '',
                  answer: p.answer || '',
                })
              }
            })
          }
        } catch {
          /* intentionally ignored */
        }
      }
      setQaList(qas.length > 0 ? qas : [{ question: '', answer: '' }])

      // Pages
      const pages: LocalPageItem[] = []
      items
        .filter((i) => i.item_type === 'page')
        .forEach((i) => {
          pages.push({
            id: i.id,
            url: i.url || '',
            title: i.title || '',
            content: i.content || '',
            status: i.extraction_status || 'extracted',
          })
        })
      setPageList(pages)

      // Documents
      const docs: LocalDocItem[] = []
      items
        .filter((i) => i.item_type === 'document')
        .forEach((i) => {
          docs.push({
            id: i.id,
            name: i.title || (i.file ? i.file.split('_').slice(1).join('_') : 'Documento anexado'),
            storedFileName: i.file,
            content: i.content || '',
            status: i.extraction_status || (i.content ? 'extracted' : 'not_extracted'),
            record: i,
          })
        })
      setDocList(docs)
      setDeletedItemIds([])
    } catch (err) {
      console.warn('Erro ao carregar itens da base:', err)
    } finally {
      setLoadingInitial(false)
    }
  }

  const toggleAccordion = (key: string) => {
    setAccordionState((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  // Q&A Handlers
  const handleAddQa = () => {
    setQaList((prev) => [...prev, { question: '', answer: '' }])
    if (!accordionState.qa) {
      setAccordionState((prev) => ({ ...prev, qa: true }))
    }
  }

  const handleUpdateQa = (idx: number, field: 'question' | 'answer', value: string) => {
    setQaList((prev) => {
      const copy = [...prev]
      copy[idx] = { ...copy[idx], [field]: value }
      return copy
    })
  }

  const handleRemoveQa = (idx: number) => {
    const item = qaList[idx]
    if (item.id) {
      setDeletedItemIds((prev) => [...prev, item.id!])
    }
    setQaList((prev) => prev.filter((_, i) => i !== idx))
  }

  // Pages Handlers
  const handleAddPage = () => {
    setPageList((prev) => [
      ...prev,
      {
        url: '',
        title: '',
        content: '',
        status: 'pending',
      },
    ])
    if (!accordionState.pages) {
      setAccordionState((prev) => ({ ...prev, pages: true }))
    }
  }

  const handleUpdatePageUrl = (idx: number, url: string) => {
    setPageList((prev) => {
      const copy = [...prev]
      copy[idx] = { ...copy[idx], url }
      return copy
    })
  }

  const handleUpdatePageContent = (idx: number, content: string) => {
    setPageList((prev) => {
      const copy = [...prev]
      copy[idx] = { ...copy[idx], content, status: 'extracted' }
      return copy
    })
  }

  const handleFetchPageNow = async (idx: number) => {
    const item = pageList[idx]
    if (!item.url.trim()) return

    setPageList((prev) => {
      const copy = [...prev]
      copy[idx] = { ...copy[idx], isFetching: true, errorMessage: '' }
      return copy
    })

    try {
      const res = await knowledgeService.fetchPageContent(item.url.trim())
      setPageList((prev) => {
        const copy = [...prev]
        if (res.success && res.content) {
          copy[idx] = {
            ...copy[idx],
            isFetching: false,
            title: res.title || copy[idx].title || item.url,
            content: res.content,
            status: 'extracted',
            errorMessage: '',
          }
        } else {
          copy[idx] = {
            ...copy[idx],
            isFetching: false,
            title: res.title || copy[idx].title || item.url,
            status: 'not_extracted',
            errorMessage: res.error || 'Não foi possível ler a página automaticamente.',
          }
        }
        return copy
      })

      if (res.success) {
        toast({
          title: 'Conteúdo obtido com sucesso!',
          description: `Extraímos o texto da página "${res.title || item.url}".`,
        })
      } else {
        toast({
          variant: 'destructive',
          title: 'Aviso de leitura da página',
          description: res.error || 'Você pode colar o texto da página manualmente.',
        })
      }
    } catch (err: any) {
      setPageList((prev) => {
        const copy = [...prev]
        copy[idx] = {
          ...copy[idx],
          isFetching: false,
          status: 'not_extracted',
          errorMessage: err.message || 'Falha ao buscar a página.',
        }
        return copy
      })
    }
  }

  const handleRemovePage = (idx: number) => {
    const item = pageList[idx]
    if (item.id) {
      setDeletedItemIds((prev) => [...prev, item.id!])
    }
    setPageList((prev) => prev.filter((_, i) => i !== idx))
  }

  // Document Upload Handlers (Múltiplos arquivos)
  const handleFilesChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    const newDocs: LocalDocItem[] = []

    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      if (file.size > 15 * 1024 * 1024) {
        toast({
          variant: 'destructive',
          title: 'Arquivo muito grande',
          description: `O arquivo "${file.name}" ultrapassa 15MB.`,
        })
        continue
      }

      // Client-side extraction attempt for text / markdown / supported docs
      let extracted = ''
      let extractionStatus: KnowledgeExtractionStatus = 'not_extracted'

      try {
        const ext = file.name.split('.').pop()?.toLowerCase() || ''
        if (ext === 'txt' || ext === 'md') {
          extracted = await file.text()
          if (extracted.trim()) {
            extractionStatus = 'extracted'
          }
        } else {
          // Melhor esforço com documentExtractor existente (.docx, .pdf)
          const { extractTextFromFile } = await import('@/services/documentExtractor')
          extracted = await extractTextFromFile(file)
          if (extracted && extracted.trim().length > 20) {
            extractionStatus = 'extracted'
          }
        }
      } catch (err) {
        console.warn(`Não foi possível extrair texto de ${file.name}:`, err)
        extractionStatus = 'not_extracted'
      }

      newDocs.push({
        name: file.name,
        size: file.size,
        file: file,
        content: extracted,
        status: extractionStatus,
      })
    }

    setDocList((prev) => [...prev, ...newDocs])
    if (!accordionState.documents) {
      setAccordionState((prev) => ({ ...prev, documents: true }))
    }
    e.target.value = ''
  }

  const handleRemoveDoc = (idx: number) => {
    const item = docList[idx]
    if (item.id) {
      setDeletedItemIds((prev) => [...prev, item.id!])
    }
    setDocList((prev) => prev.filter((_, i) => i !== idx))
  }

  // Save All
  const handleSave = async () => {
    setDescriptionTouched(true)
    if (!description.trim()) {
      return
    }

    setSaving(true)
    let createdNewBaseId: string | null = null
    try {
      // 1. Criar ou Atualizar a base de conhecimento principal
      let baseId = editingBase?.id
      const basePayload: Partial<KnowledgeItem> = {
        team: teamId,
        section: editingBase?.section || ('about_school' as KnowledgeSection),
        title: description.trim(),
        order: editingBase?.order || 1,
      }

      // Consolidar resumo em content para retrocompatibilidade
      const summaryParts: string[] = []
      const validQas = qaList.filter((q) => q.question.trim() || q.answer.trim())
      if (validQas.length > 0) {
        summaryParts.push(
          `### Perguntas e Respostas\n` +
            validQas.map((q) => `• **${q.question}**: ${q.answer}`).join('\n\n'),
        )
      }
      const validPages = pageList.filter((p) => p.url.trim())
      if (validPages.length > 0) {
        summaryParts.push(
          `### Páginas Vinculadas\n` +
            validPages
              .map(
                (p) =>
                  `• [${p.title || p.url}](${p.url})\n${p.content ? p.content.substring(0, 400) + '...' : ''}`,
              )
              .join('\n\n'),
        )
      }
      const validDocs = docList.filter((d) => d.name)
      if (validDocs.length > 0) {
        summaryParts.push(
          `### Documentos Anexados\n` +
            validDocs
              .map(
                (d) =>
                  `• Arquivo: ${d.name} (${d.status === 'extracted' ? 'Texto extraído' : 'Anexo salvo'})`,
              )
              .join('\n'),
        )
      }

      if (summaryParts.length > 0) {
        basePayload.content = summaryParts.join('\n\n---\n\n')
      } else if (!basePayload.content) {
        basePayload.content = `Base de conhecimento: ${description.trim()}`
      }

      if (baseId) {
        await knowledgeService.updateItem(baseId, basePayload)
      } else {
        const created = await knowledgeService.createItem(basePayload)
        baseId = created.id
        createdNewBaseId = created.id
      }

      // 2. Excluir itens removidos
      for (const delId of deletedItemIds) {
        try {
          await knowledgeService.deleteBaseItem(delId)
        } catch {
          /* intentionally ignored */
        }
      }

      // 3. Salvar Perguntas e Respostas
      let orderIndex = 1
      for (const qa of validQas) {
        const payload: Partial<KnowledgeBaseItemEntry> = {
          team: teamId,
          knowledge_base: baseId,
          item_type: 'qa',
          title: qa.question.trim(),
          question: qa.question.trim(),
          answer: qa.answer.trim(),
          content: `P: ${qa.question.trim()}\nR: ${qa.answer.trim()}`,
          extraction_status: 'extracted',
          order: orderIndex++,
        }
        if (qa.id) {
          await knowledgeService.updateBaseItem(qa.id, payload)
        } else {
          await knowledgeService.createBaseItem(payload)
        }
      }

      // 4. Salvar Páginas
      for (const page of validPages) {
        let pageContent = page.content || ''
        let pageStatus: KnowledgeExtractionStatus = page.status || 'not_extracted'

        // Se a página não tiver conteúdo ainda e tiver URL válida, buscar agora
        if (!pageContent && page.url.trim()) {
          try {
            const fetchRes = await knowledgeService.fetchPageContent(page.url.trim())
            if (fetchRes.success && fetchRes.content) {
              pageContent = fetchRes.content
              pageStatus = 'extracted'
            }
          } catch {
            /* intentionally ignored */
          }
        }

        const payload: Partial<KnowledgeBaseItemEntry> = {
          team: teamId,
          knowledge_base: baseId,
          item_type: 'page',
          title: page.title || page.url.trim(),
          url: page.url.trim(),
          content: pageContent,
          extraction_status: pageStatus,
          order: orderIndex++,
        }
        if (page.id) {
          await knowledgeService.updateBaseItem(page.id, payload)
        } else {
          await knowledgeService.createBaseItem(payload)
        }
      }

      // 5. Salvar Documentos
      for (const doc of docList) {
        if (doc.file) {
          // Enviar via FormData com upload real
          const formData = new FormData()
          formData.append('team', teamId)
          formData.append('knowledge_base', baseId)
          formData.append('item_type', 'document')
          formData.append('title', doc.name)
          formData.append('file', doc.file)
          if (doc.content) {
            formData.append('content', doc.content)
          }
          formData.append('extraction_status', doc.status || 'not_extracted')
          formData.append('order', String(orderIndex++))

          await knowledgeService.createBaseItem(formData)
        } else if (doc.id) {
          // Atualização de documento existente
          await knowledgeService.updateBaseItem(doc.id, {
            title: doc.name,
            content: doc.content || '',
            extraction_status: doc.status || 'not_extracted',
          })
        }
      }

      toast({
        title: editingBase ? 'Base atualizada!' : 'Base de conhecimento criada!',
        description: 'Todos os conteúdos foram sincronizados com o Agente IA.',
      })
      onSaved()
      onClose()
    } catch (err: any) {
      // Se era uma criação de nova base e falhou nos itens, limpar a base criada para não deixar órfã duplicada
      if (createdNewBaseId) {
        try {
          await knowledgeService.deleteItem(createdNewBaseId)
        } catch {
          /* intentionally ignored */
        }
      }

      console.error('Erro ao salvar base de conhecimento:', err)
      const errorMsg =
        err?.response?.data?.file?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Não foi possível salvar o arquivo ou itens da base. Verifique os dados e tente novamente.'

      toast({
        variant: 'destructive',
        title: 'Erro ao salvar itens da base',
        description: `Falha ao persistir: ${errorMsg}`,
      })
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-4xl rounded-2xl border border-[#E5E9F0] shadow-xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Top Header - RD Standard: Título à esquerda, Cancelar e Salvar no topo direito */}
        <div className="px-6 py-5 border-b border-[#E5E9F0] flex items-center justify-between bg-white shrink-0">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Base de Conhecimento
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Use os conteúdos para treinar e potencializar a inteligência artificial.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
              className="h-9 px-4 text-xs font-semibold rounded-xl border-[#B9E6FE] bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0284C7] shadow-none"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="h-9 px-5 text-xs font-bold rounded-xl bg-[#0F2942] hover:bg-[#0A1E30] text-white shadow-xs"
            >
              {saving ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  <span>Salvando…</span>
                </>
              ) : (
                'Salvar'
              )}
            </Button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-white">
          {loadingInitial ? (
            <div className="py-16 text-center text-xs text-slate-400">
              <RefreshCw className="w-4 h-4 animate-spin text-teal-600 inline mr-2" />
              Carregando dados da base…
            </div>
          ) : (
            <>
              {/* Campo Descrição * Obrigatório */}
              <div className="space-y-1.5 max-w-md">
                <Label className="text-xs font-bold text-slate-800">
                  Descrição <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value)
                    if (descriptionTouched && e.target.value.trim()) {
                      setDescriptionTouched(false)
                    }
                  }}
                  onBlur={() => setDescriptionTouched(true)}
                  placeholder="Meu Blog"
                  className={`h-10 text-xs rounded-xl transition-colors ${
                    descriptionTouched && !description.trim()
                      ? 'border-rose-400 focus-visible:ring-rose-400 focus-visible:border-rose-500 bg-rose-50/20'
                      : 'border-[#E5E9F0] focus-visible:ring-teal-500'
                  }`}
                />
                {descriptionTouched && !description.trim() && (
                  <p className="text-[11px] font-semibold text-rose-500 pt-0.5">Obrigatório</p>
                )}
              </div>

              {/* Seções Recolhíveis (Accordion) no Padrão RD Conversas */}
              <div className="border-t border-[#E5E9F0] divide-y divide-[#E5E9F0]">
                {/* 1. Perguntas e Respostas */}
                <div className="py-3">
                  <button
                    type="button"
                    onClick={() => toggleAccordion('qa')}
                    className="w-full flex items-center justify-between text-left py-2 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 group-hover:text-slate-900 transition-colors">
                        <HelpCircle className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">
                          Perguntas e Respostas
                        </span>
                        <span className="text-xs text-slate-500 font-normal">
                          Responda as perguntas mais frequentes
                        </span>
                        {qaList.filter((q) => q.question.trim()).length > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                            {qaList.filter((q) => q.question.trim()).length} cadastrada(s)
                          </span>
                        )}
                      </div>
                    </div>
                    {accordionState.qa ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {accordionState.qa && (
                    <div className="pt-3 pl-9 space-y-3">
                      <div className="space-y-3">
                        {qaList.map((qa, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 bg-slate-50/70 rounded-xl border border-[#E5E9F0] space-y-2 relative"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Par #{idx + 1}
                              </span>
                              {qaList.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveQa(idx)}
                                  className="text-rose-500 hover:text-rose-700 p-1 text-xs"
                                  title="Remover pergunta"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[11px] font-semibold text-slate-700">
                                Pergunta
                              </Label>
                              <Input
                                value={qa.question}
                                onChange={(e) => handleUpdateQa(idx, 'question', e.target.value)}
                                placeholder="Ex: Qual o valor da mensalidade do 1º Ano?"
                                className="h-8 text-xs bg-white border-[#E5E9F0]"
                              />
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[11px] font-semibold text-slate-700">
                                Resposta
                              </Label>
                              <Textarea
                                value={qa.answer}
                                onChange={(e) => handleUpdateQa(idx, 'answer', e.target.value)}
                                placeholder="Ex: A mensalidade do 1º Ano no período matutino é de R$ 1.650,00 com 5% de desconto até o dia 5..."
                                rows={2}
                                className="text-xs bg-white border-[#E5E9F0] resize-none leading-relaxed"
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddQa}
                        className="h-8 px-3 text-xs font-semibold rounded-lg border-teal-200 text-teal-800 hover:bg-teal-50 gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar pergunta e resposta</span>
                      </Button>
                    </div>
                  )}
                </div>

                {/* 2. Sites e Blogs (Todas as páginas de um site) */}
                <div className="py-3">
                  <button
                    type="button"
                    onClick={() => toggleAccordion('sites')}
                    className="w-full flex items-center justify-between text-left py-2 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 group-hover:text-slate-900 transition-colors">
                        <Globe className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">Sites e Blogs</span>
                        <span className="text-xs text-slate-500 font-normal">
                          Todas as páginas de um site
                        </span>
                      </div>
                    </div>
                    {accordionState.sites ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {accordionState.sites && (
                    <div className="pt-2 pl-9 space-y-3">
                      <p className="text-xs text-slate-500">
                        Insira a URL principal do domínio escolar para indexar os links
                        institucionais.
                      </p>
                      <div className="flex items-center gap-2 max-w-lg">
                        <Input
                          placeholder="https://suaescola.com.br"
                          className="h-9 text-xs border-[#E5E9F0] rounded-xl"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 px-3 text-xs border-[#E5E9F0] text-slate-700 shrink-0 rounded-xl"
                        >
                          Escanear Site
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Páginas Individuais (Páginas da internet) */}
                <div className="py-3">
                  <button
                    type="button"
                    onClick={() => toggleAccordion('pages')}
                    className="w-full flex items-center justify-between text-left py-2 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 group-hover:text-slate-900 transition-colors">
                        <Link2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">
                          Páginas Individuais
                        </span>
                        <span className="text-xs text-slate-500 font-normal">
                          Páginas da internet
                        </span>
                        {pageList.filter((p) => p.url.trim()).length > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                            {pageList.filter((p) => p.url.trim()).length} página(s)
                          </span>
                        )}
                      </div>
                    </div>
                    {accordionState.pages ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {accordionState.pages && (
                    <div className="pt-3 pl-9 space-y-3">
                      <p className="text-xs text-slate-500">
                        Adicione links de páginas específicas (como propostas pedagógicas ou
                        circulares). Ao salvar, o sistema busca e converte o HTML em texto para o
                        Agente.
                      </p>

                      <div className="space-y-3">
                        {pageList.map((page, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 bg-slate-50/70 rounded-xl border border-[#E5E9F0] space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Página #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemovePage(idx)}
                                className="text-rose-500 hover:text-rose-700 p-1 text-xs"
                                title="Remover página"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center gap-2">
                              <Input
                                value={page.url}
                                onChange={(e) => handleUpdatePageUrl(idx, e.target.value)}
                                placeholder="https://exemplo.com.br/pedagogico"
                                className="h-8 text-xs bg-white border-[#E5E9F0]"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleFetchPageNow(idx)}
                                disabled={page.isFetching || !page.url.trim()}
                                className="h-8 px-2.5 text-xs text-slate-700 border-[#E5E9F0] shrink-0"
                              >
                                {page.isFetching ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  'Ler página'
                                )}
                              </Button>
                            </div>

                            {/* Status chip */}
                            <div className="flex items-center gap-2">
                              {page.status === 'extracted' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  ✓ Conteúdo extraído com sucesso
                                </span>
                              )}
                              {page.status === 'not_extracted' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                  <AlertCircle className="w-3 h-3" />
                                  Não foi possível ler a página (cole o texto abaixo)
                                </span>
                              )}
                            </div>

                            {/* Conteúdo manual ou extraído */}
                            <div className="space-y-1">
                              <Label className="text-[11px] font-semibold text-slate-700">
                                Conteúdo em Texto
                              </Label>
                              <Textarea
                                value={page.content || ''}
                                onChange={(e) => handleUpdatePageContent(idx, e.target.value)}
                                placeholder="Texto da página que o Agente utilizará para responder..."
                                rows={3}
                                className="text-xs bg-white border-[#E5E9F0] resize-none font-mono leading-relaxed"
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddPage}
                        className="h-8 px-3 text-xs font-semibold rounded-lg border-teal-200 text-teal-800 hover:bg-teal-50 gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar página individual</span>
                      </Button>
                    </div>
                  )}
                </div>

                {/* 4. Documentos (Texto de arquivo .pdf, .doc ou .txt) */}
                <div className="py-3">
                  <button
                    type="button"
                    onClick={() => toggleAccordion('documents')}
                    className="w-full flex items-center justify-between text-left py-2 group cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 group-hover:text-slate-900 transition-colors">
                        <FileText className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">Documentos</span>
                        <span className="text-xs text-slate-500 font-normal">
                          Texto de arquivo (.pdf, .doc ou .txt)
                        </span>
                        {docList.length > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-md bg-teal-50 text-teal-800 border border-teal-200">
                            {docList.length} arquivo(s)
                          </span>
                        )}
                      </div>
                    </div>
                    {accordionState.documents ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {accordionState.documents && (
                    <div className="pt-3 pl-9 space-y-3">
                      {/* Upload Box */}
                      <label className="border-2 border-dashed border-[#E5E9F0] hover:border-teal-400 bg-slate-50/50 hover:bg-teal-50/20 rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors block">
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.doc,.docx,.txt,.md,text/plain,application/pdf"
                          onChange={handleFilesChosen}
                          className="hidden"
                        />
                        <Upload className="w-5 h-5 text-teal-600" />
                        <span className="text-xs font-bold text-slate-800">
                          Clique para selecionar ou arraste múltiplos arquivos
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Formatos aceitos: .pdf, .doc, .docx, .txt, .md (até 15MB cada)
                        </span>
                      </label>

                      {/* Lista de Arquivos Anexados */}
                      {docList.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {docList.map((doc, idx) => (
                            <div
                              key={idx}
                              className="p-3 bg-white rounded-xl border border-[#E5E9F0] flex items-center justify-between gap-3 shadow-2xs"
                            >
                              <div className="flex items-center gap-2.5 overflow-hidden">
                                <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                                  <FileCode className="w-4 h-4" />
                                </div>
                                <div className="overflow-hidden">
                                  <span className="text-xs font-bold text-slate-800 block truncate">
                                    {doc.name}
                                  </span>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    {doc.status === 'extracted' ? (
                                      <span className="text-[10px] font-semibold text-emerald-600">
                                        ✓ Texto extraído
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-semibold text-amber-600">
                                        • Conteúdo não extraído (anexo salvo no servidor)
                                      </span>
                                    )}
                                    {doc.storedFileName && doc.record && (
                                      <a
                                        href={getPocketBaseFileUrl(
                                          'knowledge_base_items',
                                          doc.record.id,
                                          doc.storedFileName,
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[10px] text-teal-600 hover:underline flex items-center gap-0.5"
                                      >
                                        <span>Baixar</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleRemoveDoc(idx)}
                                className="text-slate-400 hover:text-rose-600 p-1.5 transition-colors"
                                title="Remover arquivo"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 5. YouTube (Vídeo do YouTube) — Em breve */}
                <div className="py-3 opacity-60">
                  <div className="w-full flex items-center justify-between text-left py-2">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                        <Youtube className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-800">YouTube</span>
                        <span className="text-xs text-slate-500 font-normal">Vídeo do YouTube</span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          Em breve
                        </span>
                      </div>
                    </div>
                    <ChevronDown className="w-4 h-4 text-slate-300" />
                  </div>
                </div>

                {/* 6. Áudios (Arquivos de áudio ou gravações instantâneas) — Em breve */}
                <div className="py-3 opacity-60">
                  <div className="w-full flex items-center justify-between text-left py-2">
                    <div className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                        <Mic className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-800">Áudios</span>
                        <span className="text-xs text-slate-500 font-normal">
                          Arquivos de áudio ou gravações instantâneas
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          Em breve
                        </span>
                      </div>
                    </div>
                    <ChevronDown className="w-4 h-4 text-slate-300" />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
export default RdKnowledgeFormModal
