import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  GraduationCap,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Users,
  CalendarCheck2,
  Bot,
  MessageSquare,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { authService } from '@/services/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'

export const Login: React.FC = () => {
  const { refreshAuth } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [isSignup, setIsSignup] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      if (isSignup) {
        if (password !== passwordConfirm) {
          throw new Error('As senhas não coincidem.')
        }
        if (password.length < 8) {
          throw new Error('A senha deve conter no mínimo 8 caracteres.')
        }
        await authService.register(email.trim(), password, passwordConfirm, name.trim())
        await refreshAuth()
        toast({
          title: 'Conta criada com sucesso!',
          description: 'Bem-vindo ao Nexo CRM de Captação e Matrículas.',
        })
      } else {
        await authService.login(email.trim(), password)
        await refreshAuth()
        toast({
          title: 'Acesso liberado!',
          description: 'Bem-vindo ao Nexo CRM Escolar.',
        })
      }
      navigate('/')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro de autenticação',
        description: err.message || 'Verifique seus dados e tente novamente.',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col lg:flex-row">
      {/* Left side: Brand Showcase (Split Screen) */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 p-12 flex-col justify-between relative overflow-hidden border-r border-slate-800">
        {/* Glow effect */}
        <div className="absolute top-1/4 -left-20 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-1/4 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center text-slate-950 shadow-lg shadow-teal-500/20 font-black">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
              <span>Nexo CRM</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
                IA & Automação
              </span>
            </h1>
            <p className="text-xs text-teal-300/80 font-medium">
              Captação, Matrículas e Fidelização Escolar
            </p>
          </div>
        </div>

        <div className="relative z-10 space-y-6 my-auto max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-teal-500/10 border border-teal-500/20 text-teal-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-teal-400" />
            <span>CRM Inteligente e Proativo para Escolas</span>
          </div>

          <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight leading-tight">
            Mais matrículas com menos esforço e atendimento de ponta.
          </h2>

          <p className="text-sm text-slate-300 leading-relaxed">
            Agente IA interno para sua equipe comercial, atendimento inteligente 24/7 no WhatsApp da
            escola, base de conhecimento dinâmica e réguas automáticas de pós-visita e fidelização.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-4">
            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-start gap-3">
              <div className="p-2 rounded-lg bg-teal-500/20 text-teal-300 shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-white block">Assistente Nexo</span>
                <span className="text-[11px] text-slate-400">
                  Resumos, preenchimento e alertas de contrato
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-start gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-300 shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-white block">WhatsApp IA</span>
                <span className="text-[11px] text-slate-400">
                  Atendimento acolhedor e agendamento de visitas
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-start gap-3">
              <div className="p-2 rounded-lg bg-cyan-500/20 text-cyan-300 shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-white block">Gatilhos Automáticos</span>
                <span className="text-[11px] text-slate-400">
                  Lembretes, pós-visita e aniversários no timing certo
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60 flex items-start gap-3">
              <div className="p-2 rounded-lg bg-violet-500/20 text-violet-300 shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-white block">Handoff Seguro</span>
                <span className="text-[11px] text-slate-400">
                  Transfere para humanos em negociações e dúvidas
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400 pt-6 border-t border-slate-800">
          <span>© Nexo CRM • Gestão Escolar</span>
          <span className="text-teal-400 font-medium">
            Ciclo Completo: Captação → Matrícula → Fidelização
          </span>
        </div>
      </div>

      {/* Right side: Login / Signup Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 bg-slate-900">
        <div className="w-full max-w-md bg-white rounded-3xl p-8 sm:p-10 shadow-2xl border border-slate-100">
          <div className="text-left space-y-2 mb-8">
            <div className="lg:hidden w-12 h-12 rounded-2xl bg-teal-600 flex items-center justify-center text-white mb-4 shadow-lg shadow-teal-900/30">
              <GraduationCap className="w-6 h-6" />
            </div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              {isSignup ? 'Criar conta na escola' : 'Acesse o Nexo CRM'}
            </h2>
            <p className="text-xs text-slate-500">
              {isSignup
                ? 'Cadastre seu usuário para coordenar captação e matrículas.'
                : 'Entre com seu e-mail e senha para acessar o sistema.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignup && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nome Completo</Label>
                <Input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Mariana Silva"
                  required
                  className="h-10 text-xs rounded-xl"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                E-mail corporativo / institucional
              </Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seuemail@colegio.com.br"
                required
                className="h-10 text-xs rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Senha</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="h-10 text-xs rounded-xl"
              />
            </div>

            {isSignup && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Confirmar Senha</Label>
                <Input
                  type="password"
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="h-10 text-xs rounded-xl"
                />
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs rounded-xl shadow-md mt-4 transition-all"
            >
              {loading ? (
                'Processando…'
              ) : isSignup ? (
                'Cadastrar e Iniciar'
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <span>Entrar no Sistema</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={() => setIsSignup(!isSignup)}
              className="text-xs text-teal-700 hover:text-teal-800 font-semibold transition-colors"
            >
              {isSignup
                ? 'Já possui acesso? Fazer login'
                : 'Primeira vez no colégio? Crie uma nova conta'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
