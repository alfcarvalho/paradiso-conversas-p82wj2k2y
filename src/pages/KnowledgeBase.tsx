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
} from 'lucide-react'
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

        <Button
          onClick={handleSave}
          disabled={saving}
          className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Salvando…' : 'Salvar Conhecimento'}</span>
        </Button>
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
    </div>
  )
}

export default KnowledgeBase
