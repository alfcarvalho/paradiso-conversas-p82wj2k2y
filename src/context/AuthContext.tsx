import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'
import { authService, activityService } from '@/services/crm'
import type { User, Team, TeamMember, UserRole } from '@/types/crm'

/**
 * Id do time canônico da escola ("Escola Paradiso" real — Sede - Guará, com
 * slug/logo). Existem dois times com esse nome (um de teste, vazio) e pegar a
 * membership errada deixava o papel do usuário nulo, travando edições.
 */
const TIME_CANONICO_PARADISO = '3oa9s5vp8qv4wsu'

interface AuthContextType {
  user: User | null
  team: Team | null
  membership: TeamMember | null
  userTeams: Team[]
  role: UserRole | null
  /** Erro visível quando o papel não pôde ser resolvido (nunca trava em silêncio). */
  erroPapel: string | null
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
  /** Atualiza o nome do próprio usuário autenticado (coleção users). */
  setNome: (novoNome: string) => Promise<void>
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
  erroPapel: null,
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
  setNome: async () => {},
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
  const [erroPapel, setErroPapel] = useState<string | null>(null)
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
      // SESSÃO VÁLIDA = NADA VIRA NULO AQUI (run 4F). Este loop roda a cada
      // mudança no authStore (login, refresh, volta de aba). Zerar team/
      // membership/userTeams antes de recarregar deixava role = null por um
      // render e TODAS as flags de área falsas — e o AreaGuard quicava a
      // navegação de volta para /conversas. Por isso este refresh NÃO limpa
      // estado no começo: cada setState abaixo só substitui quando a nova
      // carga traz valor.
      if (!pb.authStore.isValid || !pb.authStore.record) {
        setUser(null)
        setTeam(null)
        setMembership(null)
        setUserTeams([])
        setPendingFollowupCount(0)
        setErroPapel(null)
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

      // Sticky: só substitui a lista se a nova carga veio com conteúdo. Uma
      // resposta vazia passageira (rede instável, request cancelado pelo
      // autoCancel do SDK) não pode apagar o time que já estava na tela.
      if (teamsList.length > 0) setUserTeams(teamsList)

      // Time canônico primeiro: a membership[0] pode apontar para o time de
      // teste duplicado, e o papel real (admin/secretaria) vem do canônico.
      if (memberships.length > 0) {
        const activeMem =
          memberships.find((m) => m.team === TIME_CANONICO_PARADISO) || memberships[0]
        setMembership(activeMem)

        let teamResolvido: Team | null = activeMem.expand?.team || null
        if (!teamResolvido) {
          try {
            teamResolvido = await pb.collection('teams').getOne<Team>(activeMem.team)
          } catch {
            teamResolvido = null
          }
        }
        if (!teamResolvido && teamsList.length > 0) teamResolvido = teamsList[0]
        if (teamResolvido) setTeam(teamResolvido)

        // Papel nunca fica nulo em silêncio: se a membership não trouxer role,
        // mostra erro visível (banner) em vez de travar edições sem aviso.
        if (activeMem.role) {
          setErroPapel(null)
        } else {
          console.error('Membership sem papel definido:', activeMem.id)
          setErroPapel('Seu vínculo com o time está sem papel definido.')
        }
      } else {
        // Vínculos sumiram na revalidação (e nunca houve um válido antes):
        // só então limpa. Com um time já resolvido em tela, mantém o último
        // estado válido (run 4F) — a navegação não pode quicar por uma
        // revalidação que voltou vazia.
        setMembership((atual) => atual ?? null)
        setTeam((atual) => atual ?? null)
        if (!membership && !team) {
          setErroPapel('Nenhum vínculo ativo com um time — peça acesso ao administrador.')
        }
      }

      await refreshFollowupsCount()
    } catch (err) {
      // Falha de rede na revalidação NÃO desloga nem zera o papel (run 4F):
      // mantém o último estado válido em tela (sticky) e avisa. Zerar aqui
      // derrubava todas as flags de área por um render e o AreaGuard quicava
      // a navegação de volta para /conversas.
      console.error('Error refreshing auth:', err)
      setErroPapel('Não foi possível verificar seu papel na equipe. Recarregue a página.')
    } finally {
      setIsLoading(false)
    }
  }, [refreshFollowupsCount])

  /**
   * Edita o nome do PRÓPRIO usuário logado (coleção users). A regra de API da
   * coleção users já restringe: só o próprio registro, e role/team não mudam
   * (@request.body.role:changed = false / team:changed = false). E-mail não é
   * tocado. Após gravar, revalida o auth (atualiza sidebar, assinaturas e a
   * variável 'operador' do seletor de templates).
   */
  const setNome = async (novoNome: string) => {
    const nome = (novoNome || '').trim()
    if (!user) throw new Error('Usuário não autenticado.')
    if (!nome) throw new Error('O nome não pode ficar vazio.')
    if (nome === (user.name || '').trim()) return // nada a fazer — idempotente
    await pb.collection('users').update(user.id, { name: nome })
    await refreshAuth()
  }

  const switchTeam = async (teamId: string) => {
    if (!user) return
    try {
      const targetTeam = userTeams.find((t) => t.id === teamId)
      if (targetTeam) {
        setTeam(targetTeam)
        const memberships = await authService.getUserMemberships(user.id)
        const mem = memberships.find((m) => m.team === teamId) || null
        setMembership(mem)
        if (mem?.role) {
          setErroPapel(null)
        } else {
          setErroPapel('Não foi possível definir seu papel neste time.')
        }
      }
    } catch {
      /* intentionally ignored */
    }
  }

  useEffect(() => {
    refreshAuth()

    const unsubscribe = pb.authStore.onChange(() => {
      // run 4F: só revalida quando há SESSÃO. O logout usa authService.logout
      // (que limpa o authStore e os estados acima); um evento de token
      // expirado/clear não pode disparar revalidação que zere o papel no
      // meio de uma navegação.
      if (pb.authStore.isValid && pb.authStore.record) {
        refreshAuth()
      }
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
    setErroPapel(null)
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
        erroPapel,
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
        setNome,
        refreshAuth,
        refreshFollowupsCount,
        switchTeam,
        logout,
      }}
    >
      {/* Erro de papel NUNCA silencioso: com times duplicados a resolução
          pode falhar — o usuário precisa saber por que a edição trava. */}
      {erroPapel && isAuthenticated && (
        <div className="fixed bottom-4 right-4 z-[100] max-w-sm rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 shadow-lg">
          <p className="font-bold">Não foi possível definir seu papel na equipe</p>
          <p className="mt-0.5">
            {erroPapel} Algumas ações (tags, matrículas) podem ficar bloqueadas — recarregue a
            página ou peça ao administrador para revisar seu vínculo.
          </p>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
