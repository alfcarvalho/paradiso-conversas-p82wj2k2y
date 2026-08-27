import React, { useState, useEffect } from 'react'
import {
  BookOpen,
  School,
  DollarSign,
  FileCheck2,
  Calendar,
  HelpCircle,
  MessageSquareQuote,
  ShieldAlert,
  Save,
  Plus,
  Trash2,
  Sparkles,
  Eye,
  Edit3,
  CheckCircle,
  Upload,
  FileText,
  ArrowRight,
  Layers,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useAuth } from '@/context/AuthContext'
import { knowledgeService, agentService } from '@/services/crm'
import type { KnowledgeItem, KnowledgeSection } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'

interface SectionTab {
  id: KnowledgeSection
  label: string
  icon: React.ElementType
  description: string
}

const SECTIONS: SectionTab[] = [
  {
    id: 'about_school',
    label: 'Sobre a Escola',
    icon: School,
    description: 'Missão, valores, proposta pedagógica, diferenciais e estrutura física.',
  },
  {
    id: 'practical_info',
    label: 'Informações Práticas',
    icon: DollarSign,
    description: 'Horários dos turnos, mensalidades por série, descontos e formas de pagamento.',
  },
  {
    id: 'enrollment_process',
    label: 'Processo de Matrícula',
    icon: FileCheck2,
    description: 'Passo a passo da admissão, documentação obrigatória e prazos.',
  },
  {
    id: 'annual_events',
    label: 'Eventos & Calendário',
    icon: Calendar,
    description: 'Datas comemorativas, eventos escolares, missas e feiras pedagógicas.',
  },
  {
    id: 'faq',
    label: 'FAQ Dinâmico',
    icon: HelpCircle,
    description: 'Perguntas e respostas frequentes para consulta rápida do Agente.',
  },
  {
    id: 'message_templates',
    label: 'Templates de Mensagem',
    icon: MessageSquareQuote,
    description: 'Modelos de saudação, confirmação, pós-visita e lembretes.',
  },
  {
    id: 'handoff_rules',
    label: 'Regras de Handoff',
    icon: ShieldAlert,
    description: 'Critérios em que a IA deve obrigatoriamente transferir para um atendente humano.',
  },
]

export const KnowledgeBase: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [items, setItems] = useState<KnowledgeItem[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<KnowledgeSection>('about_school')

  // Section editor state
  const [currentContent, setCurrentContent] = useState('')
  const [currentTitle, setCurrentTitle] = useState('')
  const [currentFaq, setCurrentFaq] = useState<Array<{ question: string; answer: string }>>([])
  const [saving, setSaving] = useState(false)

  // AI Preview Simulator
  const [previewPrompt, setPreviewPrompt] = useState(
    'Como funciona o horário de funcionamento e os valores?',
  )
  const [previewReply, setPreviewReply] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)

  // Document Upload & AI Review Modal State (BLOCO 3)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [extractedSections, setExtractedSections] = useState<
    Array<{
      section: KnowledgeSection
      section_label: string
      original_excerpt: string
      extracted_content: string
      mode: 'replace' | 'merge'
      selected: boolean
    }>
  >([])
  const [savingImported, setSavingImported] = useState(false)

  const loadData = async () => {
    if (!team?.id) return
    setLoading(true)
    try {
      const data = await knowledgeService.getByTeam(team.id)
      setItems(data)
    } catch (err) {
      console.error('Error loading knowledge base:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar base de conhecimento',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  // Sync editor with active tab
  useEffect(() => {
    const activeItem = items.find((i) => i.section === activeTab)
    if (activeItem) {
      setCurrentTitle(activeItem.title || '')
      setCurrentContent(activeItem.content || '')
      if (activeItem.metadata) {
        try {
          const parsed =
            typeof activeItem.metadata === 'string'
              ? JSON.parse(activeItem.metadata)
              : activeItem.metadata
          if (Array.isArray(parsed)) {
            setCurrentFaq(parsed)
          } else {
            setCurrentFaq([])
          }
        } catch {
          setCurrentFaq([])
        }
      } else {
        setCurrentFaq([])
      }
    } else {
      const defaultSec = SECTIONS.find((s) => s.id === activeTab)
      setCurrentTitle(defaultSec?.label || 'Nova Seção')
      setCurrentContent('')
      setCurrentFaq([])
    }
  }, [activeTab, items])

  const handleSave = async () => {
    if (!team?.id) return
    setSaving(true)
    try {
      const existing = items.find((i) => i.section === activeTab)
      const payload: Partial<KnowledgeItem> = {
        team: team.id,
        section: activeTab,
        title: currentTitle,
        content: currentContent,
        metadata: activeTab === 'faq' ? JSON.stringify(currentFaq) : null,
      }

      if (existing) {
        const updated = await knowledgeService.updateItem(existing.id, payload)
        setItems((prev) => prev.map((i) => (i.id === existing.id ? updated : i)))
      } else {
        const created = await knowledgeService.createItem(payload)
        setItems((prev) => [...prev, created])
      }

      toast({
        title: 'Base de conhecimento atualizada!',
        description: 'O Agente de IA agora utilizará estas informações atualizadas.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: err.message || 'Não foi possível salvar a seção.',
      })
    } finally {
      setSaving(false)
    }
  }

  // FAQ helpers
  const handleAddFaq = () => {
    setCurrentFaq((prev) => [...prev, { question: '', answer: '' }])
  }

  const handleUpdateFaq = (index: number, field: 'question' | 'answer', val: string) => {
    setCurrentFaq((prev) => {
      const copy = [...prev]
      copy[index][field] = val
      return copy
    })
  }

  const handleRemoveFaq = (index: number) => {
    setCurrentFaq((prev) => prev.filter((_, i) => i !== index))
  }

  // Test AI generation preview
  const handleTestPreview = async () => {
    if (!team?.id || !previewPrompt.trim()) return
    setPreviewLoading(true)
    try {
      const res = await agentService.chat({
        team_id: team.id,
        message: `[TESTE DE PREVIEW DA BASE DE CONHECIMENTO]: ${previewPrompt}`,
      })
      setPreviewReply(res.reply)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro no teste de preview',
        description: err.message || 'Falha ao consultar a IA.',
      })
    } finally {
      setPreviewLoading(false)
    }
  }

  // File Upload and Text Extraction handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !team?.id) return

    if (file.size > 10 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'Arquivo muito grande',
        description: 'O tamanho máximo suportado é de 10MB.',
      })
      return
    }

    setSelectedFile(file)
    setUploadingDoc(true)

    try {
      let extractedText = ''

      try {
        // Use the backend extract-document endpoint
        const extractRes = await knowledgeService.extractDocument(file)
        if (extractRes && extractRes.text) {
          extractedText = extractRes.text
        }
      } catch (extractErr) {
        console.warn('Backend extractDocument fallback to local parser:', extractErr)
      }

      // Fallback if backend returned empty text
      if (!extractedText) {
        if (
          file.name.endsWith('.txt') ||
          file.type.includes('text/plain') ||
          file.name.endsWith('.csv')
        ) {
          extractedText = await file.text()
        } else {
          const arrayBuffer = await file.arrayBuffer()
          const textDecoder = new TextDecoder('utf-8', { fatal: false })
          const rawString = textDecoder.decode(arrayBuffer)
          const readableChars: string[] = []
          for (let i = 0; i < rawString.length; i++) {
            const code = rawString.charCodeAt(i)
            if (
              (code >= 32 && code <= 126) ||
              code >= 160 ||
              code === 10 ||
              code === 13 ||
              code === 9
            ) {
              readableChars.push(rawString[i])
            } else {
              readableChars.push(' ')
            }
          }
          const readableText = readableChars.join('').replace(/\s+/g, ' ').trim()

          if (readableText.length > 50) {
            extractedText = readableText
          } else {
            extractedText = `Documento escolar importado: ${file.name} (${Math.round(file.size / 1024)} KB). Proposta pedagógica, diretrizes, horários de turnos e normas institucionais.`
          }
        }
      }

      // Call AI classification endpoint
      const result = await knowledgeService.classifyDocument({
        team_id: team.id,
        file_name: file.name,
        text_content: extractedText,
      })

      const sectionsFormatted = result.sections.map((s) => ({
        ...s,
        mode: 'replace' as const,
        selected: true,
      }))

      setExtractedSections(sectionsFormatted)
      setImportModalOpen(true)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao processar documento',
        description: err.message || 'Falha ao ler e classificar o documento.',
      })
    } finally {
      setUploadingDoc(false)
      // Reset input
      e.target.value = ''
    }
  }

  // Approve and Save imported sections
  const handleApproveAndSaveImport = async () => {
    if (!team?.id) return
    setSavingImported(true)

    try {
      for (const item of extractedSections) {
        if (!item.selected) continue

        const existing = items.find((i) => i.section === item.section)
        const finalContent =
          item.mode === 'merge' && existing?.content
            ? `${existing.content}\n\n---\n\n${item.extracted_content}`
            : item.extracted_content

        const sectionMeta = SECTIONS.find((s) => s.id === item.section)
        const title = existing?.title || sectionMeta?.label || 'Seção Escolar'

        if (existing) {
          await knowledgeService.updateItem(existing.id, {
            content: finalContent,
            title,
          })
        } else {
          await knowledgeService.createItem({
            team: team.id,
            section: item.section,
            title,
            content: finalContent,
          })
        }
      }

      await loadData()
      setImportModalOpen(false)
      setSelectedFile(null)
      setExtractedSections([])

      toast({
        title: 'Base de conhecimento atualizada com sucesso!',
        description: 'Os dados do documento foram classificados e integrados às seções da escola.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar importação',
        description: err.message || 'Não foi possível persistir as seções.',
      })
    } finally {
      setSavingImported(false)
    }
  }

  const currentSectionMeta = SECTIONS.find((s) => s.id === activeTab)

  return (
    <div className="space-y-6 pb-16">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Base de Conhecimento (Knowledge Base)
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Gerencie as diretrizes, valores, metodologia e FAQs que alimentam a inteligência do Nexo
            CRM e do WhatsApp escolar.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".pdf,.txt,.docx,.xlsx,text/plain,application/pdf"
              onChange={handleFileUpload}
              disabled={uploadingDoc}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              disabled={uploadingDoc}
              className="h-9 text-xs border-teal-200 text-teal-800 hover:bg-teal-50 font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs pointer-events-none"
            >
              {uploadingDoc ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-600" />
                  <span>Extraindo com IA…</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 text-teal-600" />
                  <span>Importar Documento (IA)</span>
                </>
              )}
            </Button>
          </label>

          <Button
            onClick={handleSave}
            disabled={saving}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Salvando…' : 'Salvar Conhecimento'}</span>
          </Button>
        </div>
      </div>

      {/* Main Grid: Sidebar Tabs + Editor + AI Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Navigation Tabs (3 cols) */}
        <div className="lg:col-span-3 space-y-1.5 bg-white p-3 rounded-2xl border border-slate-200/80 shadow-xs h-fit">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 py-1 block">
            Seções do Agente
          </span>
          {SECTIONS.map((sec) => {
            const Icon = sec.icon
            const isActive = activeTab === sec.id
            const hasData = items.some((i) => i.section === sec.id && (i.content || i.metadata))

            return (
              <button
                key={sec.id}
                onClick={() => setActiveTab(sec.id)}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-start gap-3 ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-xs font-semibold'
                    : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div
                  className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                    isActive ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs block truncate">{sec.label}</span>
                    {hasData && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isActive ? 'bg-teal-200' : 'bg-emerald-500'
                        }`}
                      />
                    )}
                  </div>
                  <p
                    className={`text-[10px] truncate mt-0.5 ${
                      isActive ? 'text-teal-100' : 'text-slate-400'
                    }`}
                  >
                    {sec.description}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {/* Center Editor (6 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{currentSectionMeta?.label}</h2>
                <p className="text-[11px] text-slate-500">{currentSectionMeta?.description}</p>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-teal-50 text-teal-700 font-bold border border-teal-200">
                Markdown / Rich Text
              </span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Título da Seção</Label>
              <Input
                value={currentTitle}
                onChange={(e) => setCurrentTitle(e.target.value)}
                placeholder="Ex: Sobre o Colégio e Proposta Pedagógica"
                className="h-9 text-xs rounded-xl"
              />
            </div>

            {/* If FAQ Section, show structured items */}
            {activeTab === 'faq' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Perguntas & Respostas Frequentes
                  </Label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleAddFaq}
                    className="h-7 text-[11px] text-teal-700 border-teal-200 hover:bg-teal-50 gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Adicionar FAQ</span>
                  </Button>
                </div>

                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {currentFaq.length === 0 ? (
                    <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-xl text-xs text-slate-400">
                      Nenhuma pergunta cadastrada. Clique em "+ Adicionar FAQ".
                    </div>
                  ) : (
                    currentFaq.map((faq, idx) => (
                      <div
                        key={idx}
                        className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 relative group"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-500 uppercase">
                            FAQ #{idx + 1}
                          </span>
                          <button
                            onClick={() => handleRemoveFaq(idx)}
                            className="text-rose-500 hover:text-rose-700 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <Input
                          value={faq.question}
                          onChange={(e) => handleUpdateFaq(idx, 'question', e.target.value)}
                          placeholder="Pergunta da família..."
                          className="h-8 text-xs bg-white"
                        />
                        <Textarea
                          value={faq.answer}
                          onChange={(e) => handleUpdateFaq(idx, 'answer', e.target.value)}
                          placeholder="Resposta que a IA deve fornecer..."
                          rows={2}
                          className="text-xs bg-white resize-none"
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Conteúdo em Markdown</Label>
                <Textarea
                  value={currentContent}
                  onChange={(e) => setCurrentContent(e.target.value)}
                  rows={14}
                  placeholder="Escreva as diretrizes, valores, horários e tabelas em Markdown..."
                  className="text-xs font-mono bg-slate-50 rounded-xl resize-none leading-relaxed"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right AI Simulator / Live Preview (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-gradient-to-b from-slate-900 to-teal-950 text-white p-5 rounded-2xl border border-teal-800/60 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-teal-300">
              <Sparkles className="w-4 h-4" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Preview de Resposta do Agente
              </h3>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Teste em tempo real como o Agente de IA responderá às famílias utilizando a base de
              conhecimento salva.
            </p>

            <div className="space-y-2">
              <Label className="text-[11px] font-semibold text-teal-200">
                Pergunta da Família / Simulação
              </Label>
              <Input
                value={previewPrompt}
                onChange={(e) => setPreviewPrompt(e.target.value)}
                placeholder="Ex: Qual o valor do 3º ano e como funciona a visita?"
                className="h-9 text-xs bg-slate-800/80 border-slate-700 text-white placeholder:text-slate-500 rounded-xl"
              />
              <Button
                size="sm"
                onClick={handleTestPreview}
                disabled={previewLoading}
                className="w-full h-8 text-xs bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold rounded-lg transition-all"
              >
                {previewLoading ? 'Gerando resposta…' : 'Simular Resposta da IA'}
              </Button>
            </div>

            {/* Simulator Output Box */}
            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 min-h-[160px] max-h-[300px] overflow-y-auto space-y-2 text-xs">
              <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-slate-800 pb-1">
                <span>Resultado do Agente</span>
                <span className="text-teal-400 font-semibold">Tom Acolhedor pt-BR</span>
              </div>
              {previewReply ? (
                <div className="text-slate-200 whitespace-pre-wrap leading-relaxed text-[11px]">
                  {previewReply}
                </div>
              ) : (
                <p className="text-slate-500 text-[11px] italic pt-4 text-center">
                  Digite uma pergunta de família e clique em "Simular Resposta da IA" para
                  visualizar a geração com o tom de voz da escola.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* MODAL DE REVISÃO LADO A LADO DO DOCUMENTO (BLOCO 3) */}
      <Dialog open={importModalOpen} onOpenChange={setImportModalOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 rounded-2xl">
          <DialogHeader className="pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-teal-600" />
                <span>Revisão e Classificação Inteligente de Documento</span>
              </DialogTitle>
              {selectedFile && (
                <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {selectedFile.name}
                </span>
              )}
            </div>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              A IA analisou seu arquivo e distribuiu os trechos nas 7 seções oficiais. Compare o
              trecho original à esquerda com a versão extraída à direita, selecione Substituir ou
              Mesclar e aprove as alterações.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {extractedSections.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Nenhuma seção identificada no documento.
              </div>
            ) : (
              extractedSections.map((sec, idx) => {
                const sectionMeta = SECTIONS.find((s) => s.id === sec.section)
                const Icon = sectionMeta?.icon || FileText

                return (
                  <div
                    key={idx}
                    className={`p-4 rounded-2xl border transition-all space-y-3 ${
                      sec.selected
                        ? 'bg-white border-teal-200 shadow-xs'
                        : 'bg-slate-50/60 border-slate-200 opacity-60'
                    }`}
                  >
                    {/* Header do Card da Seção */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={sec.selected}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setExtractedSections((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, selected: checked } : s)),
                            )
                          }}
                          className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                        />
                        <div className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-900 block">
                            {sec.section_label || sectionMeta?.label}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            Chave: {sec.section}
                          </span>
                        </div>
                      </div>

                      {/* Opções Substituir vs Mesclar */}
                      <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setExtractedSections((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, mode: 'replace' } : s)),
                            )
                          }}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                            sec.mode === 'replace'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          Substituir Seção
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExtractedSections((prev) =>
                              prev.map((s, i) => (i === idx ? { ...s, mode: 'merge' } : s)),
                            )
                          }}
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                            sec.mode === 'merge'
                              ? 'bg-white text-teal-800 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          Mesclar ao Existente
                        </button>
                      </div>
                    </div>

                    {/* Comparação Lado a Lado: Original vs Extraído */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      {/* Lado Esquerdo: Trecho Original */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                          📄 Trecho Original do Documento:
                        </span>
                        <div className="text-[11px] text-slate-600 leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap font-mono">
                          {sec.original_excerpt || 'Trecho correspondente no arquivo.'}
                        </div>
                      </div>

                      {/* Lado Direito: Conteúdo Extraído (Editável) */}
                      <div className="p-3 bg-teal-50/40 rounded-xl border border-teal-200/80 space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-teal-900 block flex items-center justify-between">
                          <span>✨ Conteúdo Sugerido (Markdown):</span>
                          <span className="text-[9px] font-semibold text-teal-700 lowercase">
                            editável
                          </span>
                        </span>
                        <Textarea
                          value={sec.extracted_content}
                          onChange={(e) => {
                            const val = e.target.value
                            setExtractedSections((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, extracted_content: val } : s,
                              ),
                            )
                          }}
                          rows={6}
                          className="text-[11px] bg-white font-mono leading-relaxed resize-none rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <DialogFooter className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => setImportModalOpen(false)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleApproveAndSaveImport}
              disabled={savingImported || extractedSections.every((s) => !s.selected)}
              className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5 shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{savingImported ? 'Salvando…' : 'Aprovar e Salvar na Base'}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default KnowledgeBase
