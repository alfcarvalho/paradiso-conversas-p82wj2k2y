import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'
import { authService, activityService } from '@/services/crm'
import type { User, Team, TeamMember, UserRole } from '@/types/crm'

interface AuthContextType {
  user: User | null
  team: Team | null
  membership: TeamMember | null
  userTeams: Team[]
  role: UserRole | null
  pendingFollowupCount: number
  isLoading: boolean
  loading: boolean
  isAuthenticated: boolean
  // Permissions Matrix Helpers
  canEditPipeline: boolean
  canMovePipeline: boolean
  canViewAllWhatsApp: boolean
  canViewAssignedWhatsApp: boolean
  canTakeoverWhatsApp: boolean
  canEditEnrollments: boolean
  canViewEnrollments: boolean
  canEditFinance: boolean
  canViewReports: boolean
  canManageSettingsAndTeam: boolean
  canManageKnowledgeBase: boolean
  canConfigureAutomations: boolean
  // Áreas do sistema (navegação simplificada em 4 blocos)
  canViewConversations: boolean
  canViewCRM: boolean
  canViewMarketing: boolean
  canViewDirection: boolean
  refreshAuth: () => Promise<void>
  refreshFollowupsCount: () => Promise<void>
  switchTeam: (teamId: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  team: null,
  membership: null,
  userTeams: [],
  role: null,
  pendingFollowupCount: 0,
  isLoading: true,
  loading: true,
  isAuthenticated: false,
  canEditPipeline: false,
  canMovePipeline: false,
  canViewAllWhatsApp: false,
  canViewAssignedWhatsApp: false,
  canTakeoverWhatsApp: false,
  canEditEnrollments: false,
  canViewEnrollments: false,
  canEditFinance: false,
  canViewReports: false,
  canManageSettingsAndTeam: false,
  canManageKnowledgeBase: false,
  canConfigureAutomations: false,
  canViewConversations: false,
  canViewCRM: false,
  canViewMarketing: false,
  canViewDirection: false,
  refreshAuth: async () => {},
  refreshFollowupsCount: async () => {},
  switchTeam: async () => {},
  logout: () => {},
})

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [team, setTeam] = useState<Team | null>(null)
  const [membership, setMembership] = useState<TeamMember | null>(null)
  const [userTeams, setUserTeams] = useState<Team[]>([])
  const [pendingFollowupCount, setPendingFollowupCount] = useState<number>(0)
  const [isLoading, setIsLoading] = useState<boolean>(true)

  const refreshFollowupsCount = useCallback(async () => {
    if (!pb.authStore.record) {
      setPendingFollowupCount(0)
      return
    }
    try {
      const followups = await activityService.getUserPendingFollowups(pb.authStore.record.id)
      setPendingFollowupCount(followups.length)
    } catch {
      // ignore
    }
  }, [])

  const refreshAuth = useCallback(async () => {
    try {
      if (!pb.authStore.isValid || !pb.authStore.record) {
        setUser(null)
        setTeam(null)
        setMembership(null)
        setUserTeams([])
        setPendingFollowupCount(0)
        setIsLoading(false)
        return
      }

      const currentUser = pb.authStore.record as unknown as User
      setUser(currentUser)

      // Load user's team memberships
      const memberships = await authService.getUserMemberships(currentUser.id)
      const teamsList: Team[] = []

      for (const m of memberships) {
        if (m.expand?.team) {
          teamsList.push(m.expand.team)
        } else {
          try {
            const t = await pb.collection('teams').getOne<Team>(m.team)
            teamsList.push(t)
          } catch {
            /* intentionally ignored */
          }
        }
      }

      setUserTeams(teamsList)

      if (memberships.length > 0) {
        const activeMem = memberships[0]
        setMembership(activeMem)
        if (activeMem.expand?.team) {
          setTeam(activeMem.expand.team)
        } else if (teamsList.length > 0) {
          setTeam(teamsList[0])
        }
      } else {
        setMembership(null)
        setTeam(null)
      }

      await refreshFollowupsCount()
    } catch (err) {
      console.error('Error refreshing auth:', err)
    } finally {
      setIsLoading(false)
    }
  }, [refreshFollowupsCount])

  const switchTeam = async (teamId: string) => {
    if (!user) return
    try {
      const targetTeam = userTeams.find((t) => t.id === teamId)
      if (targetTeam) {
        setTeam(targetTeam)
        const memberships = await authService.getUserMemberships(user.id)
        const mem = memberships.find((m) => m.team === teamId) || null
        setMembership(mem)
      }
    } catch {
      /* intentionally ignored */
    }
  }

  useEffect(() => {
    refreshAuth()

    const unsubscribe = pb.authStore.onChange(() => {
      refreshAuth()
    })

    return () => {
      unsubscribe()
    }
  }, [refreshAuth])

  const logout = () => {
    authService.logout()
    setUser(null)
    setTeam(null)
    setMembership(null)
    setUserTeams([])
    setPendingFollowupCount(0)
  }

  const role: UserRole | null = membership?.role || null
  const isAuthenticated = Boolean(user && pb.authStore.isValid)

  // Matriz de permissões RBAC:
  // Admin: Tudo
  // Secretaria: Pipeline (criar/editar/mover), matrículas/rematrícula (editar/visualizar), WhatsApp que atende, assumir conversa, relatórios, alunos
  // Financeiro: Pipeline (leitura), matrículas/rematrícula (visualizar), financeiro (editar), relatórios. SEM whatsapp
  // Coordenador: Dashboard/relatórios (completo), pipeline (leitura), ver TODAS as conversas WhatsApp (supervisão), matrículas (visualizar). NÃO edita pipeline
  const canEditPipeline = role === 'admin' || role === 'secretaria'
  const canMovePipeline = role === 'admin' || role === 'secretaria'
  const canViewAllWhatsApp = role === 'admin' || role === 'coordenador'
  const canViewAssignedWhatsApp =
    role === 'admin' || role === 'secretaria' || role === 'coordenador' || role === 'member'
  const canTakeoverWhatsApp = role === 'admin' || role === 'secretaria'
  const canEditEnrollments = role === 'admin' || role === 'secretaria'
  const canViewEnrollments = true // Admin, Secretaria, Financeiro, Coordenador
  const canEditFinance = role === 'admin' || role === 'financeiro'
  const canViewReports = true // Admin, Secretaria, Financeiro, Coordenador
  const canManageSettingsAndTeam = role === 'admin'
  const canManageKnowledgeBase = role === 'admin'
  const canConfigureAutomations = role === 'admin'

  // ---------------------------------------------------------------------
  // ÁREAS DO SISTEMA — navegação simplificada em 4 blocos
  //
  //  Conversas  : quem atende. É o único bloco da maioria das funcionárias.
  //  CRM        : funil de vendas, famílias, alunos, matrículas.
  //  Marketing  : captação, campanhas, conteúdo, relatórios de mídia.
  //  Direção    : visão geral, relatórios, financeiro, configurações.
  //
  // A Direção (admin) vê tudo. Secretaria vê Conversas + CRM.
  // Coordenação vê Conversas + CRM (leitura) + Direção (relatórios).
  // Financeiro vê Direção (financeiro) + CRM (leitura).
  // Atendente (member) vê apenas Conversas.
  // ---------------------------------------------------------------------
  // Financeiro TAMBÉM atende no WhatsApp: é ele quem responde cobrança,
  // negocia parcela e recebe as conversas que a secretaria transfere.
  // Antes ficava de fora e o setor financeiro não tinha como responder a
  // família que perguntava de boleto.
  const canViewConversations =
    role === 'admin' ||
    role === 'secretaria' ||
    role === 'financeiro' ||
    role === 'coordenador' ||
    role === 'member'

  const canViewCRM =
    role === 'admin' || role === 'secretaria' || role === 'coordenador' || role === 'financeiro'

  const canViewMarketing = role === 'admin' || role === 'secretaria' || role === 'coordenador'

  const canViewDirection = role === 'admin' || role === 'coordenador' || role === 'financeiro'

  return (
    <AuthContext.Provider
      value={{
        user,
        team,
        membership,
        userTeams,
        role,
        pendingFollowupCount,
        isLoading,
        loading: isLoading,
        isAuthenticated,
        canEditPipeline,
        canMovePipeline,
        canViewAllWhatsApp,
        canViewAssignedWhatsApp,
        canTakeoverWhatsApp,
        canEditEnrollments,
        canViewEnrollments,
        canEditFinance,
        canViewReports,
        canManageSettingsAndTeam,
        canManageKnowledgeBase,
        canConfigureAutomations,
        canViewConversations,
        canViewCRM,
        canViewMarketing,
        canViewDirection,
        refreshAuth,
        refreshFollowupsCount,
        switchTeam,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
