import React, { useState, useEffect, useRef } from 'react'
import {
  Sparkles,
  Bot,
  X,
  Send,
  Minimize2,
  Maximize2,
  RefreshCw,
  PlusCircle,
  HelpCircle,
  Calendar,
  AlertTriangle,
  FileText,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  UserPlus,
  MessageSquare,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { agentService, dealService } from '@/services/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { useNavigate } from 'react-router-dom'

interface MessageItem {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
  extractedDeal?: any
}

export const NexoAssistant: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<MessageItem[]>([])
  const [inputValue, setInputValue] = useState('')
  const [loading, setLoading] = useState(false)
  const [hasGreeted, setHasGreeted] = useState(false)
  const [creatingDeal, setCreatingDeal] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    if (isOpen) {
      scrollToBottom()
    }
  }, [messages, isOpen])

  // Proactive greeting when user first opens or logs in
  useEffect(() => {
    if (team && !hasGreeted && messages.length === 0) {
      setHasGreeted(true)
      const initialGreeting: MessageItem = {
        id: 'welcome-init',
        role: 'assistant',
        content: `**Bom dia, ${user?.name?.split(' ')[0] || 'Coordenador(a)'}! 💛**
Sou o **Assistente Nexo**, seu co-piloto de inteligência artificial.

🔔 **Alertas Proativos da Escola Hoje:**
- 📌 Você tem famílias em negociação aguardando contato de fechamento.
- 📅 Visitas agendadas esta semana para Educação Infantil e Ensino Fundamental.
- ⚡ 1 contrato pronto aguardando preenchimento da ficha de cadastro.

Como posso te apoiar agora? Você pode clicar nas sugestões abaixo ou me pedir para cadastrar uma nova família por texto/voz!`,
        created_at: new Date().toISOString(),
      }
      setMessages([initialGreeting])
    }
  }, [team, hasGreeted, messages.length, user])

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim()
    if (!text || !team || loading) return

    const userMsg: MessageItem = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMsg])
    if (!textToSend) setInputValue('')
    setLoading(true)

    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }))

      const res = await agentService.chat({
        message: text,
        team_id: team.id,
        history,
      })

      // Check if the reply has an extracted deal JSON
      let extractedDeal: any = null
      let cleanedReply = res.reply

      const jsonMatch = res.reply.match(/```deal_form\n([\s\S]*?)\n```/)
      if (jsonMatch && jsonMatch[1]) {
        try {
          extractedDeal = JSON.parse(jsonMatch[1])
          cleanedReply = res.reply.replace(/```deal_form\n[\s\S]*?\n```/, '').trim()
        } catch {
          // ignore parsing error
        }
      }

      const botMsg: MessageItem = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        content: cleanedReply,
        created_at: res.timestamp || new Date().toISOString(),
        extractedDeal,
      }

      setMessages((prev) => [...prev, botMsg])
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Assistente indisponível',
        description: err.message || 'Não foi possível obter resposta da IA.',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleCreateExtractedDeal = async (dealData: any) => {
    if (!team || !user) return
    setCreatingDeal(true)
    try {
      // Find initial stage
      const deal = await dealService.createDeal({
        team: team.id,
        title: dealData.title || `Família ${dealData.child_name || 'Nova'}`,
        child_name: dealData.child_name || '',
        child_dob: dealData.child_dob || '',
        grade: dealData.grade || '',
        shift: dealData.shift || 'matutino',
        father_name: dealData.father_name || '',
        mother_name: dealData.mother_name || '',
        contact_phone: dealData.contact_phone || '',
        origin: dealData.origin || 'indicacao',
        notes: dealData.notes || 'Cadastrado pelo Assistente Nexo AI',
        owner: user.id,
      })

      toast({
        title: 'Família cadastrada no CRM!',
        description: `Cadastro de ${deal.child_name || deal.title} realizado com sucesso.`,
      })

      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          content: `✅ **Ficha da Família Criada com Sucesso no CRM!**\n\nA família **${deal.title}** (${deal.child_name || 'Aluno'}) já está no pipeline. [Clique aqui para abrir a ficha](/pipeline?deal=${deal.id}).`,
          created_at: new Date().toISOString(),
        },
      ])
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao cadastrar',
        description: err.message || 'Não foi possível salvar a família.',
      })
    } finally {
      setCreatingDeal(false)
    }
  }

  const quickPrompts = [
    {
      label: '🎯 O que preciso fazer hoje?',
      text: 'Quais são as prioridades de atendimento, visitas e follow-ups de hoje no CRM?',
    },
    {
      label: '📊 Resumo do Pipeline',
      text: 'Me dê um resumo rápido do pipeline: quantas famílias estão em cada etapa e qual a taxa de conversão?',
    },
    {
      label: '⏳ Famílias Paradas',
      text: 'Quais famílias estão há mais tempo sem contato ou em negociação parada?',
    },
    {
      label: '📝 Cadastrar Família (Exemplo)',
      text: 'Cadastrar nova família: pai João Silva, mãe Maria, criança Pedro nascido 15/03/2020, turno matutino, veio por indicação da família Oliveira',
    },
  ]

  return (
    <>
      {/* FLOATING ACTION BUTTON (Bottom Right) */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-3">
        {!isOpen && (
          <div className="hidden sm:flex items-center gap-2 bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-full border border-teal-200/80 shadow-lg text-xs font-semibold text-slate-800 animate-in fade-in slide-in-from-right-4 duration-300">
            <Sparkles className="w-3.5 h-3.5 text-teal-600 animate-spin-slow" />
            <span>Assistente Nexo</span>
          </div>
        )}

        <button
          onClick={() => setIsOpen(!isOpen)}
          aria-label="Abrir Assistente Nexo"
          className="relative group w-14 h-14 rounded-2xl bg-gradient-to-tr from-teal-600 via-teal-500 to-emerald-500 text-white shadow-xl shadow-teal-700/30 hover:scale-105 active:scale-95 flex items-center justify-center transition-all duration-200 border-2 border-white/20"
        >
          {isOpen ? (
            <X className="w-6 h-6 transition-transform" />
          ) : (
            <>
              <Bot className="w-7 h-7" />
              <span className="absolute -top-1 -right-1 flex h-4 w-4">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white"></span>
              </span>
            </>
          )}
        </button>
      </div>

      {/* CHAT DRAWER PANEL (400px lateral) */}
      {isOpen && (
        <div className="fixed bottom-24 right-6 z-50 w-full sm:w-[420px] max-w-[calc(100vw-2rem)] h-[580px] max-h-[80vh] bg-white rounded-3xl shadow-2xl border border-slate-200/90 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-6 duration-200">
          {/* Header */}
          <div className="p-4 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white flex items-center justify-between border-b border-teal-800/50">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center text-slate-950 shadow-md">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-bold text-sm tracking-tight">Assistente Nexo</h3>
                  <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-teal-500/30 text-teal-300 font-bold uppercase tracking-wider">
                    IA Ativa
                  </span>
                </div>
                <p className="text-[10px] text-teal-200/80">Co-piloto comercial da escola</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setMessages([])}
                title="Limpar histórico"
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-slate-50/60 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] p-3.5 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-teal-600 text-white rounded-tr-xs shadow-xs'
                      : 'bg-white text-slate-800 border border-slate-200/80 rounded-tl-xs shadow-xs'
                  }`}
                >
                  {/* Format simple bold/bullets */}
                  <div>{msg.content}</div>

                  {/* Extracted Deal Card (Voice/Text Autofill) */}
                  {msg.extractedDeal && (
                    <div className="mt-3 p-3 bg-teal-50/80 border border-teal-200 rounded-xl space-y-2 text-slate-900">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[11px] text-teal-900 flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5 text-teal-600" />
                          Ficha Identificada da Família
                        </span>
                        <span className="text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.5 rounded font-bold">
                          {msg.extractedDeal.grade || 'Série auto'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-600 bg-white/70 p-2 rounded-lg">
                        <div>
                          <span className="font-semibold block text-slate-700">Aluno:</span>
                          <span>{msg.extractedDeal.child_name || '-'}</span>
                        </div>
                        <div>
                          <span className="font-semibold block text-slate-700">Turno:</span>
                          <span className="capitalize">
                            {msg.extractedDeal.shift || 'Matutino'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold block text-slate-700">Responsáveis:</span>
                          <span>
                            {msg.extractedDeal.father_name || msg.extractedDeal.mother_name || '-'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold block text-slate-700">Origem:</span>
                          <span className="capitalize">
                            {msg.extractedDeal.origin || 'Indicação'}
                          </span>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        disabled={creatingDeal}
                        onClick={() => handleCreateExtractedDeal(msg.extractedDeal)}
                        className="w-full h-8 text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded-lg shadow-xs"
                      >
                        {creatingDeal ? (
                          'Criando no CRM…'
                        ) : (
                          <span className="flex items-center justify-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmar e Salvar no CRM</span>
                          </span>
                        )}
                      </Button>
                    </div>
                  )}
                </div>
                <span className="text-[9px] text-slate-400 mt-1 px-1">
                  {new Date(msg.created_at).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-slate-500 bg-white p-3 rounded-2xl border border-slate-200/80 w-fit">
                <div className="w-4 h-4 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-medium">Assistente analisando dados da escola…</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Clickable Quick Prompts */}
          <div className="p-2.5 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {quickPrompts.map((qp, idx) => (
              <button
                key={idx}
                disabled={loading}
                onClick={() => handleSendMessage(qp.text)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-[10px] font-semibold text-slate-600 transition-colors border border-slate-200/60"
              >
                {qp.label}
              </button>
            ))}
          </div>

          {/* Typing Input */}
          <div className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSendMessage()
                }
              }}
              placeholder="Pergunte ao assistente ou dite uma família..."
              className="h-10 text-xs rounded-xl bg-slate-50 border-slate-200 focus-visible:ring-teal-500"
              disabled={loading}
            />
            <Button
              disabled={loading || !inputValue.trim()}
              onClick={() => handleSendMessage()}
              size="icon"
              className="h-10 w-10 shrink-0 bg-teal-600 hover:bg-teal-700 text-white rounded-xl shadow-xs"
            >
              <Send className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
export default NexoAssistant
