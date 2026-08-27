import React, { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
  PhoneCall,
  Mail,
  FileText,
  Briefcase,
  Layers,
  Check,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { activityService } from '@/services/crm'
import { formatRelativeTimeBR, formatDateBR, getInitials } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import type { Activity } from '@/types/crm'

export const Followups: React.FC = () => {
  const { user, refreshFollowupsCount } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()

  const [activities, setActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'pending' | 'completed'>('pending')

  const loadActivities = async () => {
    if (!user) return
    try {
      const list = await activityService.getUserPendingFollowups(user.id)
      // Also fetch completed activities
      const allUserActs = await activityService.getUserPendingFollowups(user.id)
      setActivities(list)
    } catch (err) {
      console.error('Error loading followups:', err)
    } finally {
      setLoading(false)
    }
  }

  const loadAll = async () => {
    if (!user) return
    try {
      const list = await activityService.getUserPendingFollowups(user.id)
      setActivities(list)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [user])

  // Separate pending vs completed
  const pendingActivities = useMemo(() => {
    return activities.filter((a) => !a.completed)
  }, [activities])

  const completedActivities = useMemo(() => {
    return activities.filter((a) => a.completed)
  }, [activities])

  // Group pending into time buckets: Overdue, Today, Next 7 days, Later
  const groupedPending = useMemo(() => {
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
    const endOf7Days = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000)

    const overdue: Activity[] = []
    const today: Activity[] = []
    const next7Days: Activity[] = []
    const later: Activity[] = []

    pendingActivities.forEach((act) => {
      if (!act.due_at) {
        later.push(act)
        return
      }
      const dueDate = new Date(act.due_at)
      if (dueDate < startOfToday) {
        overdue.push(act)
      } else if (dueDate <= endOfToday) {
        today.push(act)
      } else if (dueDate <= endOf7Days) {
        next7Days.push(act)
      } else {
        later.push(act)
      }
    })

    return { overdue, today, next7Days, later }
  }, [pendingActivities])

  const handleComplete = async (activityId: string) => {
    try {
      await activityService.completeActivity(activityId)
      toast({
        title: 'Follow-up concluído!',
        description: 'Atividade marcada como finalizada.',
      })
      // Move to completed locally
      setActivities((prev) =>
        prev.map((a) => (a.id === activityId ? { ...a, completed: true } : a)),
      )
      refreshFollowupsCount()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: 'Não foi possível concluir a atividade.',
      })
    }
  }

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'call':
        return <PhoneCall className="w-4 h-4 text-blue-500" />
      case 'email':
        return <Mail className="w-4 h-4 text-violet-500" />
      case 'meeting':
        return <Calendar className="w-4 h-4 text-amber-500" />
      case 'follow-up':
        return <Clock className="w-4 h-4 text-teal-500" />
      default:
        return <FileText className="w-4 h-4 text-slate-500" />
    }
  }

  const renderActivityCard = (act: Activity, isOverdue = false) => {
    return (
      <div
        key={act.id}
        className={`p-4 rounded-xl bg-white border border-slate-200/80 shadow-2xs hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isOverdue ? 'border-l-4 border-l-rose-500' : ''
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center flex-shrink-0 mt-0.5">
            {getActivityIcon(act.type)}
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-900 leading-snug">{act.title}</h4>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500">
              <button
                onClick={() => navigate(`/pipeline?deal=${act.deal}`)}
                className="font-semibold text-teal-700 hover:underline flex items-center gap-1 truncate"
              >
                <Briefcase className="w-3 h-3 text-teal-600 flex-shrink-0" />
                <span className="truncate">{act.expand?.deal?.title || 'Ver negócio'}</span>
              </button>
              {act.expand?.deal?.company && (
                <>
                  <span>•</span>
                  <span className="truncate">{act.expand?.deal?.company}</span>
                </>
              )}
            </div>
            {act.due_at && (
              <p
                className={`text-[11px] mt-1 font-medium ${
                  isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-400'
                }`}
              >
                {isOverdue ? 'Vencido: ' : 'Agendado: '}
                {formatRelativeTimeBR(act.due_at)} ({formatDateBR(act.due_at)})
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center flex-shrink-0">
          {!act.completed ? (
            <Button
              onClick={() => handleComplete(act.id)}
              className="h-8 px-3 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-lg shadow-2xs flex items-center gap-1.5"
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
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Follow-ups & Worklist</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sua lista pessoal de tarefas e acompanhamentos comerciais prioritários.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2">
          <Tabs
            value={activeTab}
            onValueChange={(val: any) => setActiveTab(val)}
            className="w-full sm:w-auto"
          >
            <TabsList className="bg-slate-100 p-1 rounded-xl">
              <TabsTrigger
                value="pending"
                className="text-xs rounded-lg font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs flex items-center gap-1.5"
              >
                <span>Pendentes</span>
                <span className="px-1.5 py-0.2 text-[10px] font-bold bg-teal-100 text-teal-800 rounded-full">
                  {pendingActivities.length}
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="completed"
                className="text-xs rounded-lg font-semibold data-[state=active]:bg-white data-[state=active]:shadow-xs flex items-center gap-1.5"
              >
                <span>Concluídas</span>
                <span className="px-1.5 py-0.2 text-[10px] font-bold bg-slate-200 text-slate-700 rounded-full">
                  {completedActivities.length}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* Main List */}
      {activeTab === 'pending' ? (
        pendingActivities.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center flex flex-col items-center justify-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Você está em dia!</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Nenhum follow-up pendente para a sua conta no momento.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Atrasadas */}
            {groupedPending.overdue.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-bold bg-rose-100 text-rose-800 rounded-md">
                    Atrasadas ({groupedPending.overdue.length})
                  </span>
                  <span className="text-xs text-rose-600 font-medium">
                    Atenção imediata necessária
                  </span>
                </div>
                <div className="space-y-2">
                  {groupedPending.overdue.map((a) => renderActivityCard(a, true))}
                </div>
              </div>
            )}

            {/* Hoje */}
            {groupedPending.today.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-bold bg-teal-100 text-teal-800 rounded-md">
                    Hoje ({groupedPending.today.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {groupedPending.today.map((a) => renderActivityCard(a, false))}
                </div>
              </div>
            )}

            {/* Próximos 7 dias */}
            {groupedPending.next7Days.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-bold bg-slate-100 text-slate-700 rounded-md">
                    Próximos 7 dias ({groupedPending.next7Days.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {groupedPending.next7Days.map((a) => renderActivityCard(a, false))}
                </div>
              </div>
            )}

            {/* Depois */}
            {groupedPending.later.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-bold bg-slate-100 text-slate-600 rounded-md">
                    Depois ({groupedPending.later.length})
                  </span>
                </div>
                <div className="space-y-2">
                  {groupedPending.later.map((a) => renderActivityCard(a, false))}
                </div>
              </div>
            )}
          </div>
        )
      ) : (
        /* Completed Tab */
        <div className="space-y-3">
          {completedActivities.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-400">
              Nenhuma atividade concluída recentemente.
            </div>
          ) : (
            completedActivities.map((act) => (
              <div
                key={act.id}
                className="p-3.5 rounded-xl bg-white border border-slate-200/60 opacity-80 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-800 line-through">{act.title}</span>
                    <p className="text-[11px] text-slate-400">
                      Negócio: {act.expand?.deal?.title || 'Oportunidade'}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400">
                  {formatRelativeTimeBR(act.completed_at || act.updated)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default Followups
