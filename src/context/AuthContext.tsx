import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'
import { authService, activityService } from '@/services/crm'
import type { User, Team, TeamMember } from '@/types/crm'

interface AuthContextType {
  user: User | null
  team: Team | null
  membership: TeamMember | null
  role: 'admin' | 'member' | null
  pendingFollowupCount: number
  isLoading: boolean
  refreshAuth: () => Promise<void>
  refreshFollowupsCount: () => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  team: null,
  membership: null,
  role: null,
  pendingFollowupCount: 0,
  isLoading: true,
  refreshAuth: async () => {},
  refreshFollowupsCount: async () => {},
  logout: () => {},
})

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [team, setTeam] = useState<Team | null>(null)
  const [membership, setMembership] = useState<TeamMember | null>(null)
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
        setPendingFollowupCount(0)
        setIsLoading(false)
        return
      }

      const currentUser = pb.authStore.record as unknown as User
      setUser(currentUser)

      // Load user's team memberships
      const memberships = await authService.getUserMemberships(currentUser.id)
      if (memberships.length > 0) {
        const activeMem = memberships[0]
        setMembership(activeMem)
        if (activeMem.expand?.team) {
          setTeam(activeMem.expand.team)
        } else {
          // fetch team directly
          const t = await pb
            .collection('teams')
            .getOne<Team>(activeMem.team)
            .catch(() => null)
          setTeam(t)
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
    setPendingFollowupCount(0)
  }

  const role = membership?.role || null

  return (
    <AuthContext.Provider
      value={{
        user,
        team,
        membership,
        role,
        pendingFollowupCount,
        isLoading,
        refreshAuth,
        refreshFollowupsCount,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
