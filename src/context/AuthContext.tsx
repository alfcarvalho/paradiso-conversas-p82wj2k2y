import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'
import { authService, activityService } from '@/services/crm'
import type { User, Team, TeamMember } from '@/types/crm'

interface AuthContextType {
  user: User | null
  team: Team | null
  membership: TeamMember | null
  userTeams: Team[]
  role: 'admin' | 'member' | null
  pendingFollowupCount: number
  isLoading: boolean
  loading: boolean
  isAuthenticated: boolean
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

  const role = membership?.role || null
  const isAuthenticated = Boolean(user && pb.authStore.isValid)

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
