import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  AlertCircle,
  ArrowRight,
  TrendingUp,
  Users,
  ShieldCheck,
} from 'lucide-react'
import { authService } from '@/services/crm'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export const Login: React.FC = () => {
  const navigate = useNavigate()
  const { refreshAuth } = useAuth()

  const [email, setEmail] = useState('alfredo.assis@gmail.com')
  const [password, setPassword] = useState('Skip@Pass')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email || !password) {
      setError('Por favor preencha todos os campos.')
      return
    }

    setLoading(true)
    try {
      await authService.login(email.trim(), password)
      await refreshAuth()
      navigate('/')
    } catch (err: any) {
      setError('E-mail ou senha incorretos. Verifique suas credenciais.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex bg-white font-sans antialiased">
      {/* Brand Panel (Left, ~45% width, hidden on small screens) */}
      <div className="hidden lg:flex lg:w-[46%] bg-gradient-to-br from-[#0B1F33] via-[#0A1A2F] to-[#06121E] text-white p-12 flex-col justify-between relative overflow-hidden">
        {/* Animated Background Blobs */}
        <div className="absolute top-1/4 -left-20 w-96 h-96 bg-teal-600/20 rounded-full blur-3xl pointer-events-none animate-float-slow" />
        <div className="absolute bottom-1/4 right-0 w-80 h-80 bg-sky-600/15 rounded-full blur-3xl pointer-events-none animate-float-slow" />

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-500 to-teal-400 flex items-center justify-center shadow-lg shadow-teal-500/25">
            <span className="text-white font-black text-2xl tracking-tight">N</span>
          </div>
          <div>
            <span className="text-xl font-bold text-white tracking-tight">Nexo CRM</span>
            <span className="block text-[11px] text-teal-300 font-medium">
              Gestão comercial de alta conversão
            </span>
          </div>
        </div>

        {/* Hero Copy & Floating Mock Cards */}
        <div className="relative z-10 my-auto py-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-500/30 text-teal-300 text-xs font-semibold mb-6 backdrop-blur-sm">
            <TrendingUp className="w-3.5 h-3.5 text-teal-400" />
            CRM B2B em tempo real
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight mb-4">
            Seu time comercial em sintonia total.
          </h2>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-md mb-8">
            Pipeline unificado, follow-ups automáticos inteligentes e visibilidade instantânea para
            acelerar o fechamento de cada oportunidade.
          </p>

          {/* Mini Floating KPI Cards */}
          <div className="grid grid-cols-2 gap-4 max-w-md">
            <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10 shadow-lg transform -rotate-1 hover:rotate-0 transition-transform">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                <span>Taxa de Conversão</span>
                <span className="text-emerald-400 font-semibold">+18.4%</span>
              </div>
              <p className="text-2xl font-bold text-white">42.8%</p>
              <div className="w-full bg-white/10 h-1.5 rounded-full mt-2 overflow-hidden">
                <div className="bg-teal-400 h-full w-[65%]" />
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/10 shadow-lg transform rotate-2 hover:rotate-0 transition-transform">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                <span>Pipeline Aberto</span>
                <span className="text-teal-300 font-semibold">Hoje</span>
              </div>
              <p className="text-2xl font-bold text-white">R$ 584k</p>
              <div className="flex items-center gap-1.5 mt-2 text-[11px] text-slate-300">
                <Users className="w-3 h-3 text-teal-300" />
                <span>7 negócios ativos</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Security Badge */}
        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400 pt-4 border-t border-slate-800/80">
          <ShieldCheck className="w-4 h-4 text-teal-400" />
          <span>Acesso seguro com criptografia e controle por equipes</span>
        </div>
      </div>

      {/* Right Panel: Login Form */}
      <div className="flex-1 flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12">
        <div className="max-w-[380px] w-full mx-auto">
          {/* Mobile brand header */}
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-600 to-teal-400 flex items-center justify-center shadow-md">
              <span className="text-white font-black text-xl">N</span>
            </div>
            <div>
              <span className="text-lg font-bold text-slate-900">Nexo CRM</span>
              <p className="text-xs text-slate-500">Gestão comercial</p>
            </div>
          </div>

          <div className="mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Bem-vindo de volta
            </h1>
            <p className="text-sm text-slate-500 mt-1.5">
              Acesse com seu e-mail e senha corporativos
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-800 text-xs leading-relaxed animate-fade-in">
              <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-semibold text-slate-700">
                E-mail corporativo
              </Label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu.email@empresa.com.br"
                  required
                  className="pl-10 h-11 text-sm bg-slate-50/50 border-slate-200 focus:bg-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pass" className="text-xs font-semibold text-slate-700">
                Senha
              </Label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="pass"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="pl-10 pr-10 h-11 text-sm bg-slate-50/50 border-slate-200 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-hidden"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-lg shadow-md shadow-teal-700/20 transition-all flex items-center justify-center gap-2 mt-2"
            >
              {loading ? (
                'Entrando…'
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </form>

          {/* Helper notice */}
          <div className="mt-6 pt-5 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-500 leading-relaxed">
              Acesso apenas via convite de um administrador da equipe.
            </p>
          </div>

          {/* Demo Hint */}
          <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
            <p className="text-[11px] text-slate-500 font-medium">Ambiente de demonstração:</p>
            <p className="text-xs font-mono font-semibold text-slate-800 mt-0.5 select-all">
              alfredo.assis@gmail.com
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
