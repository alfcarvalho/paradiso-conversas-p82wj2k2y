import React, { useState, useEffect, useRef } from 'react'
import {
  MessageSquare,
  Send,
  Bot,
  User,
  ShieldAlert,
  CheckCircle2,
  Phone,
  QrCode,
  Wifi,
  Sparkles,
  ArrowRight,
  UserCheck,
  AlertTriangle,
  Clock,
  RefreshCw,
  Plus,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { whatsappService } from '@/services/crm'
import type { WhatsAppConversation, WhatsAppMessage, WhatsAppConvStatus } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { getInitials } from '@/lib/formatters'

export const WhatsAppSimulator: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [conversations, setConversations] = useState<WhatsAppConversation[]>([])
  const [selectedConv, setSelectedConv] = useState<WhatsAppConversation | null>(null)
  const [messages, setMessages] = useState<WhatsAppMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)

  // New Chat Modal / Form
  const [newFamilyName, setNewFamilyName] = useState('Família Fernandes')
  const [newPhone, setNewPhone] = useState('(11) 98765-1122')

  const chatEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const loadConversations = async () => {
    if (!team?.id) return
    setFetching(true)
    try {
      const data = await whatsappService.getConversationsByTeam(team.id)
      setConversations(data)
      if (data.length > 0 && !selectedConv) {
        setSelectedConv(data[0])
        setMessages(data[0].messages_history || [])
      }
    } catch (err) {
      console.error('Error loading conversations:', err)
    } finally {
      setFetching(false)
    }
  }

  useEffect(() => {
    loadConversations()
  }, [team?.id])

  const handleSelectConv = (conv: WhatsAppConversation) => {
    setSelectedConv(conv)
    setMessages(conv.messages_history || [])
  }

  const handleSendMessage = async (customText?: string) => {
    const text = (customText || inputText).trim()
    if (!text || !team?.id || loading) return

    const phone = selectedConv?.phone_number || newPhone || '(11) 99999-0000'
    const family = selectedConv?.family_name || newFamilyName || 'Família'

    // Immediate local append for optimistic UI
    const optimisticMsg: WhatsAppMessage = {
      sender: 'family',
      text,
      timestamp: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, optimisticMsg])
    if (!customText) setInputText('')
    setLoading(true)

    try {
      const res = await whatsappService.simulateIncoming({
        team_id: team.id,
        phone_number: phone,
        family_name: family,
        message: text,
        conversation_id: selectedConv?.id || null,
      })

      if (res.messages) {
        setMessages(res.messages)
      }

      if (res.handoff) {
        toast({
          title: '🚨 Transbordo Humano Ativado (Handoff)',
          description: res.handoff_reason || 'Encaminhado para a equipe da coordenação.',
        })
      }

      loadConversations()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro no WhatsApp da escola',
        description: err.message,
      })
    } finally {
      setLoading(false)
    }
  }

  const handleCreateNewThread = () => {
    setSelectedConv(null)
    setMessages([])
    setInputText('')
  }

  const handleTakeoverByHuman = async () => {
    if (!selectedConv) return
    try {
      const updated = await whatsappService.updateConversation(selectedConv.id, {
        status: 'human_takeover',
        handoff_reason: 'Atendente humano assumiu o controle do atendimento',
      })
      setSelectedConv(updated)
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      toast({
        title: 'Controle assumido!',
        description: 'O bot foi pausado nesta conversa para atendimento humano.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao assumir conversa',
      })
    }
  }

  const handleReactivateBot = async () => {
    if (!selectedConv) return
    try {
      const updated = await whatsappService.updateConversation(selectedConv.id, {
        status: 'bot_active',
        handoff_reason: '',
      })
      setSelectedConv(updated)
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      toast({
        title: 'Agente IA reativado!',
        description: 'O bot continuará atendendo esta família.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao reativar bot',
      })
    }
  }

  const testPrompts = [
    {
      label: '💛 1. Família Cadastrada (Início)',
      text: 'Olá, boa tarde!',
    },
    {
      label: '📋 Opção 2 (Planos 2026)',
      text: '2',
    },
    {
      label: '🔄 Opção 3 (Rematrícula 2027)',
      text: '3',
    },
    {
      label: '👤 Opção 1 (Handoff Atendente)',
      text: '1',
    },
    {
      label: '🌟 Lead Novo (Cadastro + Rodízio)',
      text: 'Olá, gostaria de conhecer a escola! Meu filho se chama Davi, tem 5 anos e estamos buscando o Infantil 5.',
    },
    {
      label: '🎥 5. Tour Virtual & Vídeos',
      text: 'Vocês têm algum vídeo ou tour virtual para eu conhecer a escola antes de ir presencialmente?',
    },
    {
      label: '📅 Agendar Visita',
      text: 'Quarta-feira às 14h seria ótimo para nós!',
    },
  ]

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <MessageSquare className="w-4 h-4" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Agente no WhatsApp da Escola (Atendimento & Handoff)
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Simulador e central de conversas conectadas ao WhatsApp Business da escola. Respostas
            acolhedoras e transbordo humano seguro.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <Wifi className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
            <span>Sessão Ativa (WhatsApp Business)</span>
          </div>

          <Button
            size="sm"
            onClick={handleCreateNewThread}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova Conversa</span>
          </Button>
        </div>
      </div>

      {/* Main WhatsApp Window (List + Chat Screen) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[680px]">
        {/* Left: Conversations Sidebar (4 cols) */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-800">Conversas Recentes</span>
              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-slate-200 text-slate-700">
                {conversations.length}
              </span>
            </div>
            <button
              onClick={loadConversations}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {fetching ? (
              <div className="p-8 text-center text-xs text-slate-400">Carregando conversas…</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <p>Nenhuma conversa ativa no WhatsApp ainda.</p>
                <p className="text-[11px] text-teal-600 font-semibold">
                  Clique em "+ Nova Conversa" ou teste um dos gatilhos rápidos ao lado.
                </p>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = selectedConv?.id === conv.id
                const isHuman = conv.status === 'human_takeover'

                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConv(conv)}
                    className={`p-3.5 cursor-pointer transition-colors flex items-start gap-3 ${
                      isSelected ? 'bg-teal-50/70 border-l-4 border-teal-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0 border border-emerald-200">
                      {getInitials(conv.family_name || 'Família')}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {conv.family_name || 'Família'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {conv.last_message_at
                            ? new Date(conv.last_message_at).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {conv.last_message || 'Nenhuma mensagem trocada'}
                      </p>

                      <div className="flex items-center gap-2 mt-1.5">
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full uppercase ${
                            isHuman
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isHuman ? 'Humano no Controle' : 'Bot IA Ativo'}
                        </span>
                        {conv.message_count ? (
                          <span className="text-[10px] text-slate-400">
                            {conv.message_count} msgs
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Right: Active Chat Window (8 cols) */}
        <div className="lg:col-span-8 bg-slate-900 rounded-2xl border border-slate-800 shadow-xl flex flex-col overflow-hidden">
          {/* Chat Header */}
          <div className="p-4 bg-slate-950 text-white flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 text-slate-950 font-bold text-sm flex items-center justify-center shadow-xs">
                {getInitials(selectedConv?.family_name || newFamilyName)}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-white">
                    {selectedConv?.family_name || newFamilyName}
                  </h3>
                  <span className="text-[10px] text-slate-400">
                    {selectedConv?.phone_number || newPhone}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px]">
                  {selectedConv?.status === 'human_takeover' ? (
                    <span className="text-rose-400 font-semibold flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" />
                      Handoff Ativo ({selectedConv.handoff_reason || 'Atendimento Humano'})
                    </span>
                  ) : (
                    <span className="text-emerald-400 font-semibold flex items-center gap-1">
                      <Bot className="w-3 h-3" />
                      Agente IA Autônomo Respondendo
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Actions for takeover / re-activate */}
            <div className="flex items-center gap-2">
              {selectedConv?.status === 'human_takeover' ? (
                <Button
                  size="sm"
                  onClick={handleReactivateBot}
                  className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  <Bot className="w-3 h-3 mr-1" />
                  Devolver para o Bot
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleTakeoverByHuman}
                  className="h-8 text-xs border-slate-700 text-slate-200 hover:bg-slate-800"
                >
                  <UserCheck className="w-3 h-3 mr-1" />
                  Assumir Conversa (Humano)
                </Button>
              )}
            </div>
          </div>

          {/* Chat Messages Body (WhatsApp Styled) */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-900/90 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-800 text-teal-400 flex items-center justify-center">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Inicie a conversa simulada</h4>
                  <p className="text-xs text-slate-400 max-w-sm mt-1">
                    Digite uma mensagem da família abaixo ou clique em um dos cenários prontos de
                    teste para ver o agente responder com tom acolhedor e verificar as regras de
                    handoff.
                  </p>
                </div>
              </div>
            ) : (
              messages.map((m, idx) => {
                const isFamily = m.sender === 'family'
                const isBot = m.sender === 'bot'

                return (
                  <div
                    key={idx}
                    className={`flex flex-col ${isFamily ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-end gap-2 max-w-[85%]">
                      {!isFamily && (
                        <div className="w-6 h-6 rounded-full bg-teal-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mb-1">
                          {isBot ? 'IA' : 'H'}
                        </div>
                      )}

                      <div
                        className={`p-3.5 rounded-2xl leading-relaxed whitespace-pre-wrap shadow-xs ${
                          isFamily
                            ? 'bg-emerald-800 text-white rounded-br-xs'
                            : 'bg-slate-800 text-slate-100 rounded-bl-xs border border-slate-700/80'
                        }`}
                      >
                        <div>{m.text}</div>
                        <span className="text-[9px] text-slate-400 mt-1 block text-right">
                          {new Date(m.timestamp).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {loading && (
              <div className="flex items-center gap-2 text-slate-400 bg-slate-800/80 p-2.5 rounded-xl border border-slate-700 w-fit">
                <div className="w-3.5 h-3.5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                <span className="text-[11px]">Agente escolar digitando…</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Simulation Scenarios Bar */}
          <div className="p-2.5 bg-slate-950 border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {testPrompts.map((tp, idx) => (
              <button
                key={idx}
                disabled={loading}
                onClick={() => handleSendMessage(tp.text)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-emerald-950 hover:text-emerald-300 text-[10px] font-medium text-slate-300 transition-colors border border-slate-700"
              >
                {tp.label}
              </button>
            ))}
          </div>

          {/* Message Input Field */}
          <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center gap-2">
            <Input
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSendMessage()
                }
              }}
              placeholder="Digite a mensagem como se fosse a família..."
              className="h-10 text-xs rounded-xl bg-slate-800 border-slate-700 text-white placeholder:text-slate-500"
              disabled={loading}
            />
            <Button
              disabled={loading || !inputText.trim()}
              onClick={() => handleSendMessage()}
              size="icon"
              className="h-10 w-10 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-xs"
            >
              <Send className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default WhatsAppSimulator
