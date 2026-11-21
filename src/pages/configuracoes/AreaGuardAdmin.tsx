import { Navigate } from 'react-router-dom'
import { ShieldAlert, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'

/**
 * Guarda de rota exclusivo de admin — usado em /configuracoes/agente.
 * Diferente do AreaGuard de áreas (que libera coordenador/direção), a
 * configuração do agente de WhatsApp é decisão da direção escolar: só o papel
 * 'admin' passa. Demais perfis veem uma mensagem clara de acesso restrito,
 * com botão para voltar — sem redirecionamento em silêncio.
 */
export function AreaGuardAdmin({ children }: { children: React.ReactNode }) {
  const { user, loading, team, role } = useAuth()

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
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm max-w-md w-full p-8 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-full bg-red-50 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7 text-red-500" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 tracking-tight">
            Acesso restrito a administradores
          </h1>
          <p className="text-sm text-slate-500">
            A calibração do agente de WhatsApp é uma configuração da direção escolar. Peça a um
            administrador da equipe para fazer os ajustes.
          </p>
          <Button asChild className="w-full rounded-xl">
            <a href="/minha-equipe">
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </a>
          </Button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
