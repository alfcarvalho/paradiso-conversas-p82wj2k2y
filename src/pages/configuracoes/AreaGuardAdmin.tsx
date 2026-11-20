import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'

/**
 * Guarda de rota exclusivo de admin — usado em /configuracoes/agente.
 * Diferente do AreaGuard de áreas (que libera coordenador/direção), a
 * configuração do agente de WhatsApp é decisão da direção escolar: só o papel
 * 'admin' passa. Demais perfis voltam para a área que realmente usam.
 */
export function AreaGuardAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading, team, role, canViewDirection } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-teal-500 border-t-transparent animate-spin" />
          <span className="text-xs text-slate-400 font-medium tracking-wide">
            Carregando ambiente escolar…
          </span>
        </div>
      </div>
    )
  }

  if (!user) return <Navigate to="/entrar" replace />
  if (!team) return <Navigate to="/criar-escola" replace />
  if (role !== 'admin') {
    if (canViewDirection) return <Navigate to="/visao-geral" replace />
    return <Navigate to="/entrar" replace />
  }

  return <>{children}</>
}
