import React, { useState, useEffect } from 'react'
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Calendar,
  PhoneCall,
  Mail,
  User,
  Users,
  MessageSquare,
  FileText,
  Baby,
  Check,
  ChevronRight,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { activityService, stageService, teamService } from '@/services/crm'
import { formatDateBR, formatRelativeTimeBR } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import type { Activity, PipelineStage, TeamMember } from '@/types/crm'
import { whatsappOfficialService } from '@/services/crm'
import { MessageSquareShare } from 'lucide-react'

export const Followups: React.FC = () => {
  const { team, user, refreshFollowupsCount } = useAuth()
  const { toast } = useToast()

  const [activities, setActivities] = useState<Activity[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'pending' | 'completed' | 'all'>('pending')
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [sendingActId, setSendingActId] = useState<string | null>(null)

  const handleQuickWhatsAppFollowup = async (act: Activity) => {
    const phone = act.expand?.deal?.contact_phone?.replace(/\D/g, '')
    const contactName =
      act.expand?.deal?.contact_name ||
      act.expand?.deal?.mother_name ||
      act.expand?.deal?.father_name ||
      'Família'
    const studentName = act.expand?.deal?.child_name
      ? ` referente a(o) ${act.expand.deal.child_name}`
      : ''

    const rawMessage = `Olá, ${contactName}! Tudo bem? Aqui é do Colégio. Estamos entrando em contato para dar continuidade ao seu atendimento${studentName}: "${act.title}". Como podemos te ajudar hoje?`

    if (!phone) {
      toast({
        variant: 'destructive',
        title: 'Telefone não disponível',
        description: 'Esta família não possui número de WhatsApp cadastrado no card.',
      })
      return
    }

    setSendingActId(act.id)
    try {
      await whatsappOfficialService.sendMessage({
        phone,
        name: contactName,
        message: rawMessage,
      })

      toast({
        title: 'Follow-up enviado pelo WhatsApp Oficial! 💬',
        description: `Mensagem entregue com sucesso para ${contactName}.`,
      })
    } catch (err: any) {
      console.warn('Erro ao disparar follow-up via WhatsApp Oficial:', err)
      const errorMsg =
        err?.code === 'WHATSAPP_WINDOW_CLOSED'
          ? 'Janela de 24h fechada no WhatsApp.'
          : err?.code === 'META_CREDENTIALS_NOT_CONFIGURED'
            ? 'Credenciais do WhatsApp Oficial da Meta ainda não configuradas.'
            : err?.message || 'Falha ao conectar com WhatsApp Oficial.'

      toast({
        variant: 'destructive',
        title: 'WhatsApp Oficial: Abrindo WhatsApp Web',
        description: `${errorMsg} Abrindo via wa.me como contingência...`,
      })

      const encodedMsg = encodeURIComponent(rawMessage)
      window.open(`https://wa.me/55${phone}?text=${encodedMsg}`, '_blank')
    } finally {
      setSendingActId(null)
    }
  }

  const loadActivities = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [acts, stgs, mmbrs] = await Promise.all([
        activityService.getPendingFollowups(team.id),
        stageService.getStagesByTeam(team.id),
        teamService.getMembers(team.id),
      ])
      setActivities(acts)
      setStages(stgs)
      setMembers(mmbrs)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar follow-ups',
        description: 'Não foi possível buscar as atividades de captação.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadActivities()
  }, [team])

  const handleCompleteActivity = async (id: string) => {
    try {
      await activityService.completeActivity(id)
      toast({
        title: 'Follow-up concluído!',
        description: 'Atividade marcada como finalizada.',
      })
      setActivities((prev) =>
        prev.map((a) =>
          a.id === id ? { ...a, completed: true, completed_at: new Date().toISOString() } : a,
        ),
      )
      refreshFollowupsCount()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao concluir',
        description: 'Não foi possível marcar a atividade como concluída.',
      })
    }
  }

  const filtered = activities.filter((a) => {
    if (filter === 'pending') return !a.completed
    if (filter === 'completed') return a.completed
    return true
  })

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'call':
        return <PhoneCall className="w-4 h-4 text-blue-500" />
      case 'email':
        return <MessageSquare className="w-4 h-4 text-violet-500" />
      case 'meeting':
        return <Calendar className="w-4 h-4 text-amber-500" />
      case 'follow-up':
        return <Clock className="w-4 h-4 text-teal-500" />
      default:
        return <FileText className="w-4 h-4 text-slate-500" />
    }
  }

  const pendingCount = activities.filter((a) => !a.completed).length

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Follow-ups & Atividades de Captação</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">
              {pendingCount} pendentes
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Lista de tarefas, retornos e acompanhamentos com as famílias interessadas
          </p>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-2">
          <Button
            variant={filter === 'pending' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilter('pending')}
            className={`text-xs h-8 ${filter === 'pending' ? 'bg-teal-600 hover:bg-teal-700 text-white' : ''}`}
          >
            Pendentes ({pendingCount})
          </Button>
          <Button
            variant={filter === 'completed' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilter('completed')}
            className={`text-xs h-8 ${filter === 'completed' ? 'bg-teal-600 hover:bg-teal-700 text-white' : ''}`}
          >
            Concluídas
          </Button>
          <Button
            variant={filter === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilter('all')}
            className={`text-xs h-8 ${filter === 'all' ? 'bg-teal-600 hover:bg-teal-700 text-white' : ''}`}
          >
            Todas
          </Button>
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs divide-y divide-slate-100 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-400">Carregando follow-ups…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-xs font-medium text-slate-700">Nenhum follow-up no momento!</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {filter === 'pending'
                ? 'Todas as interações e acompanhamentos de famílias estão em dia.'
                : 'Nenhuma atividade encontrada com o filtro selecionado.'}
            </p>
          </div>
        ) : (
          filtered.map((act) => {
            const isOverdue = !act.completed && act.due_at && new Date(act.due_at) < new Date()

            return (
              <div
                key={act.id}
                className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                    {getActivityIcon(act.type)}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{act.title}</span>
                      {act.expand?.deal?.grade && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 bg-teal-50 text-teal-800 border border-teal-200 rounded">
                          {act.expand.deal.grade}
                        </span>
                      )}
                      {act.completed && (
                        <span className="text-[10px] font-semibold px-2 py-0.2 rounded-full bg-emerald-100 text-emerald-800">
                          Concluído
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                      <button
                        onClick={() => act.deal && setSelectedDealId(act.deal)}
                        className="font-semibold text-teal-700 hover:underline flex items-center gap-1 truncate"
                      >
                        <Users className="w-3 h-3 text-teal-600 shrink-0" />
                        <span>
                          {act.expand?.deal?.child_name
                            ? `${act.expand?.deal?.title} (${act.expand.deal.child_name})`
                            : act.expand?.deal?.title || 'Família'}
                        </span>
                      </button>

                      {act.expand?.deal?.contact_name && (
                        <span>Resp: {act.expand.deal.contact_name}</span>
                      )}

                      {act.expand?.deal?.contact_phone && (
                        <span className="font-mono text-slate-600">
                          {act.expand.deal.contact_phone}
                        </span>
                      )}

                      {act.expand?.created_by?.name && (
                        <span className="text-slate-400">Por {act.expand.created_by.name}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                  {act.due_at && (
                    <div
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 ${
                        isOverdue
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{formatDateBR(act.due_at)}</span>
                    </div>
                  )}

                  {act.expand?.deal?.contact_phone && !act.completed && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={sendingActId === act.id}
                      onClick={() => handleQuickWhatsAppFollowup(act)}
                      className="h-8 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200 flex items-center gap-1 shadow-2xs"
                      title="Enviar mensagem pelo WhatsApp Oficial da escola"
                    >
                      <MessageSquareShare className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="hidden md:inline">
                        {sendingActId === act.id ? 'Enviando...' : 'WhatsApp'}
                      </span>
                    </Button>
                  )}

                  {!act.completed ? (
                    <Button
                      size="sm"
                      onClick={() => handleCompleteActivity(act.id)}
                      className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold flex items-center gap-1 shadow-2xs"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Concluir</span>
                    </Button>
                  ) : (
                    <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      Finalizado
                    </span>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Drawer */}
      {selectedDealId && (
        <DealDetailDrawer
          dealId={selectedDealId}
          stages={stages}
          members={members}
          onClose={() => setSelectedDealId(null)}
          onDealUpdated={loadActivities}
        />
      )}
    </div>
  )
}

export default Followups
