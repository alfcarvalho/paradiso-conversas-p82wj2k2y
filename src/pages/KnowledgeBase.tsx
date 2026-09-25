import React, { useState, useEffect, useMemo } from 'react'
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
  Upload,
  FileText,
  CheckCircle2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Pencil,
  MoreVertical,
  Check,
  ChevronRight,
  ExternalLink,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/context/AuthContext'
import { knowledgeService, agentService } from '@/services/crm'
import type { KnowledgeItem, KnowledgeSection } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { formatDateBR } from '@/lib/formatters'

interface SectionMeta {
  id: KnowledgeSection
  label: string
  icon: React.ElementType
  description: string
}

const SECTIONS: SectionMeta[] = [
  {
    id: 'about_school',
    label: 'Sobre a Escola e Metodologia',
    icon: School,
    description:
      'Missão, valores, proposta pedagógica, diferenciais, estrutura física e tours virtuais.',
  },
  {
    id: 'practical_info',
    label: 'Informações Práticas e Mensalidades',
    icon: DollarSign,
    description: 'Horários dos turnos, mensalidades por série, descontos e formas de pagamento.',
  },
  {
    id: 'enrollment_process',
    label: 'Matrículas e Rematrículas 2026/2027',
    icon: FileCheck2,
    description: 'Passo a passo da admissão, documentação obrigatória, prazos e critérios.',
  },
  {
    id: 'annual_events',
    label: 'Eventos & Calendário Escolar',
    icon: Calendar,
    description: 'Datas comemorativas, eventos escolares, reuniões de pais e feiras pedagógicas.',
  },
  {
    id: 'faq',
    label: 'FAQ Dinâmico de Dúvidas Frequentes',
    icon: HelpCircle,
    description: 'Perguntas e respostas frequentes para consulta rápida do Agente.',
  },
  {
    id: 'message_templates',
    label: 'Templates e Modelos de Mensagem',
    icon: MessageSquareQuote,
    description: 'Modelos de saudação, confirmação de visita, pós-visita e lembretes.',
  },
  {
    id: 'handoff_rules',
    label: 'Regras de Handoff e Saída do Agente',
    icon: ShieldAlert,
    description: 'Critérios em que a IA deve obrigatoriamente transferir para um atendente humano.',
  },
]

export const KnowledgeBase: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [items, setItems] = useState<KnowledgeItem[]>([])
  const [loading, setLoading] = useState(true)
  const [searchFilter, setSearchFilter] = useState('')

  // View mode: 'list' (RD Station clean table) or 'editor' (detailed section view)
  const [activeSection, setActiveSection] = useState<KnowledgeSection | null>(null)
  const [editorModalOpen, setEditorModalOpen] = useState(false)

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

  // Document Upload & AI Review Modal State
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

  // New Knowledge Base Modal
  const [createBaseModalOpen, setCreateBaseModalOpen] = useState(false)
  const [newBaseTitle, setNewBaseTitle] = useState('')
  const [newBaseSection, setNewBaseSection] = useState<KnowledgeSection>('about_school')
  const [newBaseContent, setNewBaseContent] = useState('')
  const [creatingBase, setCreatingBase] = useState(false)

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

  // Open editor for a section
  const handleOpenEditor = (sectionId: KnowledgeSection) => {
    setActiveSection(sectionId)
    const existing = items.find((i) => i.section === sectionId)
    const sectionMeta = SECTIONS.find((s) => s.id === sectionId)

    if (existing) {
      setCurrentTitle(existing.title || sectionMeta?.label || 'Seção da Base')
      setCurrentContent(existing.content || '')
      if (existing.metadata) {
        try {
          const parsed =
            typeof existing.metadata === 'string'
              ? JSON.parse(existing.metadata)
              : existing.metadata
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
      setCurrentTitle(sectionMeta?.label || 'Nova Seção')
      setCurrentContent('')
      setCurrentFaq([])
    }

    setEditorModalOpen(true)
  }

  // Save current editing section
  const handleSaveSection = async () => {
    if (!team?.id || !activeSection) return
    setSaving(true)
    try {
      const existing = items.find((i) => i.section === activeSection)
      const payload: Partial<KnowledgeItem> = {
        team: team.id,
        section: activeSection,
        title: currentTitle,
        content: currentContent,
        metadata: activeSection === 'faq' ? JSON.stringify(currentFaq) : null,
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
        description: 'O Agente de IA já está sincronizado com as informações atualizadas.',
      })
      setEditorModalOpen(false)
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

  // Create new custom base item
  const handleCreateNewBase = async () => {
    if (!team?.id || !newBaseTitle.trim()) return
    setCreatingBase(true)
    try {
      const created = await knowledgeService.createItem({
        team: team.id,
        section: newBaseSection,
        title: newBaseTitle.trim(),
        content: newBaseContent.trim() || 'Conteúdo inicial da base.',
        order: items.length + 1,
      })

      setItems((prev) => [...prev, created])
      toast({
        title: 'Base criada com sucesso!',
        description: `"${created.title}" adicionada à base de conhecimento.`,
      })
      setCreateBaseModalOpen(false)
      setNewBaseTitle('')
      setNewBaseContent('')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar base',
        description: err.message,
      })
    } finally {
      setCreatingBase(false)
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
      const { extractTextFromFile } = await import('@/services/documentExtractor')
      const extractedText = (await extractTextFromFile(file)).trim()

      if (!extractedText || extractedText.length < 20) {
        toast({
          variant: 'destructive',
          title: 'Erro ao processar documento',
          description:
            'Não foi possível extrair texto deste arquivo. Verifique se o formato é compatível (.pdf, .docx, .xlsx, .txt).',
        })
        return
      }

      const result = await knowledgeService.classifyDocument({
        team_id: team.id,
        file_name: file.name,
        text_content: extractedText,
      })

      const sectionsFormatted = (result?.sections || []).map((s) => ({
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

  // Merge predefined sections with real database records to show complete RD table
  const unifiedKnowledgeRows = useMemo(() => {
    return SECTIONS.map((sec) => {
      const match = items.find((i) => i.section === sec.id)
      const hasContent = Boolean(
        (match?.content && match.content.trim().length > 0) ||
        (match?.metadata && match.metadata.length > 2),
      )
      return {
        sectionId: sec.id,
        title: match?.title || sec.label,
        description: sec.description,
        icon: sec.icon,
        recordId: match?.id,
        updated: match?.updated || match?.created,
        status: hasContent ? ('success' as const) : ('processing' as const),
      }
    }).filter((row) => {
      if (!searchFilter.trim()) return true
      const q = searchFilter.toLowerCase()
      return row.title.toLowerCase().includes(q) || row.description.toLowerCase().includes(q)
    })
  }, [items, searchFilter])

  // Format RD style date: "01/09/2026"
  const formatRdDateOnly = (isoDate?: string) => {
    if (!isoDate) return '01/09/2026'
    try {
      const d = new Date(isoDate)
      const day = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const year = d.getFullYear()
      return `${day}/${month}/${year}`
    } catch {
      return formatDateBR(isoDate)
    }
  }

  const currentSectionMeta = SECTIONS.find((s) => s.id === activeSection)

  return (
    <div className="space-y-6 pb-20 max-w-6xl mx-auto">
      {/* Top Header - RD Station Style: "Bases de conhecimento" + "+ Criar base" */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Bases de conhecimento
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gerencie o conteúdo institucional, pedagógico e financeiro que alimenta as respostas do
            Agente IA.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Import Document Button */}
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
              className="h-10 px-4 text-xs font-semibold rounded-xl border-[#E5E9F0] text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 pointer-events-none"
            >
              {uploadingDoc ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-600" />
                  <span>Processando IA…</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 text-teal-600" />
                  <span>Importar Arquivo</span>
                </>
              )}
            </Button>
          </label>

          {/* "+ Criar base" Primary Navy Button (Padrão RD) */}
          <Button
            onClick={() => setCreateBaseModalOpen(true)}
            className="h-10 px-5 text-xs font-bold bg-[#0F2942] hover:bg-[#0A1E30] text-white rounded-xl shadow-xs flex items-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Criar base</span>
          </Button>

          <Button
            onClick={loadData}
            variant="outline"
            title="Recarregar"
            className="h-10 w-10 p-0 rounded-xl border-[#E5E9F0] text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-teal-600' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Top Search Input (Padrão RD: "Buscar") */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          placeholder="Buscar"
          className="pl-10 h-10 text-xs rounded-xl border-[#E5E9F0] bg-white placeholder:text-slate-400 focus:border-teal-500"
        />
      </div>

      {/* Main Knowledge Base Table (Clean White Table: DESCRIÇÃO | ÚLTIMA ATUALIZAÇÃO | AÇÃO EDITAR) */}
      <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-xs overflow-hidden">
        <Table>
          <TableHeader className="bg-transparent border-b border-[#E5E9F0]">
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pl-6">
                Descrição
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 text-center w-48">
                Última Atualização
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-slate-500 py-3.5 pr-6 text-right w-36">
                Ações
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center py-12 text-xs text-slate-400">
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-600 inline mr-2" />
                  Carregando bases de conhecimento…
                </TableCell>
              </TableRow>
            ) : unifiedKnowledgeRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center py-12 text-xs text-slate-400">
                  Nenhuma base encontrada para o termo "{searchFilter}".
                </TableCell>
              </TableRow>
            ) : (
              unifiedKnowledgeRows.map((row) => (
                <TableRow
                  key={row.sectionId}
                  className="hover:bg-slate-50/50 transition-colors border-b border-[#E5E9F0]"
                >
                  {/* Descrição + Chip de Status (Sucesso / Processando) */}
                  <TableCell className="py-4 pl-6">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-bold text-slate-900">{row.title}</span>

                      {/* Chip de Status: Sucesso em verde / Processando em âmbar */}
                      {row.status === 'success' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-[#16A34A] text-white">
                          Sucesso
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-white">
                          Processando
                        </span>
                      )}
                    </div>
                  </TableCell>

                  {/* Data da Última Atualização */}
                  <TableCell className="py-4 text-center text-xs text-slate-600 font-medium">
                    {formatRdDateOnly(row.updated)}
                  </TableCell>

                  {/* Botão "Editar" Navy/Teal Suave (Padrão RD: botão azul claro/teal) */}
                  <TableCell className="py-4 pr-6 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleOpenEditor(row.sectionId)}
                        className="h-8 px-4 text-xs font-semibold bg-[#B9E6FE] hover:bg-[#A3DAF8] text-[#026AA2] border border-[#7CD4FD] rounded-lg shadow-none"
                      >
                        Editar
                      </Button>
                      <button
                        onClick={() => handleOpenEditor(row.sectionId)}
                        title="Opções"
                        className="text-slate-400 hover:text-slate-600 p-1"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        {/* Footer Paginação Estilo RD */}
        <div className="p-4 bg-white border-t border-[#E5E9F0] flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-3">
          <div className="flex items-center gap-2">
            <span>Exibindo</span>
            <span className="font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
              20
            </span>
            <span>de {unifiedKnowledgeRows.length}</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-slate-400 cursor-not-allowed">Anterior</span>
            <span className="w-6 h-6 rounded bg-slate-100 font-bold text-slate-800 flex items-center justify-center">
              1
            </span>
            <span className="text-slate-400 cursor-not-allowed">Próximo</span>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SEÇÃO INFERIOR: TESTE & SIMULADOR DE RESPOSTAS DO AGENTE  */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
        <div className="lg:col-span-12">
          <div className="bg-gradient-to-r from-[#0F2942] to-[#134E5E] text-white p-6 rounded-2xl border border-teal-800/40 shadow-sm flex flex-col md:flex-row gap-6 items-start justify-between">
            <div className="space-y-2 max-w-lg">
              <div className="flex items-center gap-2 text-teal-300">
                <Sparkles className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Simulador de Resposta do Agente IA
                </span>
              </div>
              <h3 className="text-lg font-bold text-white tracking-tight">
                Validar Tom de Voz & Conhecimento
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Faça uma pergunta simulando uma família interessada para conferir como o assistente
                interpreta os dados cadastrados nas bases acima.
              </p>

              <div className="space-y-2 pt-2">
                <Input
                  value={previewPrompt}
                  onChange={(e) => setPreviewPrompt(e.target.value)}
                  placeholder="Ex: Como funciona o horário de funcionamento e os valores?"
                  className="h-10 text-xs bg-slate-900/70 border-slate-700 text-white placeholder:text-slate-400 rounded-xl"
                />
                <Button
                  size="sm"
                  onClick={handleTestPreview}
                  disabled={previewLoading}
                  className="h-9 px-4 text-xs bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold rounded-xl transition-all"
                >
                  {previewLoading ? 'Gerando resposta…' : 'Simular Resposta'}
                </Button>
              </div>
            </div>

            {/* Caixa de Resposta da IA */}
            <div className="flex-1 w-full bg-slate-950/70 p-4 rounded-xl border border-slate-800/90 min-h-[140px] max-h-[220px] overflow-y-auto space-y-2">
              <div className="flex items-center justify-between text-[10px] text-slate-400 border-b border-slate-800 pb-1">
                <span>Tom de Voz: Acolhedor pt-BR</span>
                <span className="text-teal-400 font-semibold">Nexo Agente</span>
              </div>
              {previewReply ? (
                <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {previewReply}
                </p>
              ) : (
                <p className="text-xs text-slate-500 italic pt-6 text-center">
                  Digite uma pergunta ao lado e clique em "Simular Resposta" para conferir o
                  atendimento automatizado.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL DE EDIÇÃO DE SEÇÃO DA BASE                          */}
      {/* ========================================================= */}
      <Dialog open={editorModalOpen} onOpenChange={setEditorModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl p-6">
          <DialogHeader className="pb-3 border-b border-slate-100">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Pencil className="w-5 h-5 text-teal-600" />
              Editar Base: {currentSectionMeta?.label}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {currentSectionMeta?.description}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Título de Exibição</Label>
              <Input
                value={currentTitle}
                onChange={(e) => setCurrentTitle(e.target.value)}
                placeholder="Ex: Política de Descontos e Mensalidades"
                className="h-9 text-xs rounded-xl"
              />
            </div>

            {/* If FAQ, render FAQ builder */}
            {activeSection === 'faq' ? (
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

                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {currentFaq.length === 0 ? (
                    <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-xl text-xs text-slate-400">
                      Nenhuma pergunta cadastrada. Clique em "+ Adicionar FAQ".
                    </div>
                  ) : (
                    currentFaq.map((faq, idx) => (
                      <div
                        key={idx}
                        className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 relative"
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
                          placeholder="Pergunta frequente..."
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
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Conteúdo da Base (Markdown)
                  </Label>
                  <span className="text-[10px] text-slate-400">
                    Formato estruturado, tópicos ou tabelas
                  </span>
                </div>
                <Textarea
                  value={currentContent}
                  onChange={(e) => setCurrentContent(e.target.value)}
                  rows={12}
                  placeholder="Escreva as diretrizes, valores, horários e orientações pedagógicas..."
                  className="text-xs font-mono bg-slate-50 rounded-xl resize-none leading-relaxed"
                />
              </div>
            )}
          </div>

          <DialogFooter className="pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditorModalOpen(false)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSaveSection}
              disabled={saving}
              className="text-xs h-9 bg-[#0F2942] hover:bg-[#0A1E30] text-white font-semibold"
            >
              {saving ? 'Salvando…' : 'Salvar Alterações'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL CRIAR BASE ("+ Criar base")                         */}
      {/* ========================================================= */}
      <Dialog open={createBaseModalOpen} onOpenChange={setCreateBaseModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-5 h-5 text-teal-600" />
              Criar Nova Base de Conhecimento
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome / Descrição da Base
              </Label>
              <Input
                value={newBaseTitle}
                onChange={(e) => setNewBaseTitle(e.target.value)}
                placeholder="Ex: Política de Descontos Famílias Fundadoras"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Categoria Vinculada</Label>
              <select
                value={newBaseSection}
                onChange={(e) => setNewBaseSection(e.target.value as KnowledgeSection)}
                className="w-full h-9 px-3 rounded-md border border-slate-200 text-xs bg-white text-slate-800"
              >
                {SECTIONS.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Conteúdo Inicial</Label>
              <Textarea
                value={newBaseContent}
                onChange={(e) => setNewBaseContent(e.target.value)}
                placeholder="Insira as regras, orientações ou valores..."
                rows={4}
                className="text-xs resize-none"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateBaseModalOpen(false)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleCreateNewBase}
              disabled={creatingBase || !newBaseTitle.trim()}
              className="text-xs h-9 bg-[#0F2942] hover:bg-[#0A1E30] text-white font-semibold"
            >
              {creatingBase ? 'Criando…' : 'Salvar Base'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL DE IMPORTAÇÃO E CLASSIFICAÇÃO COM IA                */}
      {/* ========================================================= */}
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
              A IA analisou seu arquivo e distribuiu os trechos nas seções da base de conhecimento.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3">
            {extractedSections.map((sec, idx) => {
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
                      <span className="text-xs font-bold text-slate-900">
                        {sec.section_label || sectionMeta?.label}
                      </span>
                    </div>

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
                        Substituir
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
                        Mesclar
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Trecho Original:
                      </span>
                      <div className="text-[11px] text-slate-600 leading-relaxed max-h-40 overflow-y-auto whitespace-pre-wrap font-mono">
                        {sec.original_excerpt || 'Trecho correspondente no arquivo.'}
                      </div>
                    </div>

                    <div className="p-3 bg-teal-50/40 rounded-xl border border-teal-200/80 space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-teal-900 block">
                        Conteúdo Sugerido (Markdown):
                      </span>
                      <Textarea
                        value={sec.extracted_content}
                        onChange={(e) => {
                          const val = e.target.value
                          setExtractedSections((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, extracted_content: val } : s)),
                          )
                        }}
                        rows={5}
                        className="text-[11px] bg-white font-mono leading-relaxed resize-none rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )
            })}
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
