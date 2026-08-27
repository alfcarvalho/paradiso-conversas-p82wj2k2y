import React, { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'

export const Index: React.FC = () => {
  const { user, team, isLoading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isLoading) return

    if (!user) {
      navigate('/entrar', { replace: true })
    } else if (!team) {
      navigate('/criar-equipe', { replace: true })
    } else {
      navigate('/painel', { replace: true })
    }
  }, [user, team, isLoading, navigate])

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B1F33]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-teal-500 to-teal-400 flex items-center justify-center shadow-lg shadow-teal-500/20 animate-pulse">
          <span className="text-white font-black text-2xl">N</span>
        </div>
        <p className="text-slate-400 text-xs font-medium tracking-wide">Carregando Nexo CRM…</p>
      </div>
    </div>
  )
}

export default Index
