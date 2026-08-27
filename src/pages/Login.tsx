import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GraduationCap, Sparkles, ArrowRight, CheckCircle2 } from 'lucide-react'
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
        await authService.register(email.trim(), password, passwordConfirm, name.trim())
        await refreshAuth()
        toast({
          title: 'Conta criada!',
          description: 'Bem-vindo ao Nexo CRM de Captação Escolar.',
        })
      } else {
        await authService.login(email.trim(), password)
        await refreshAuth()
        toast({
          title: 'Login efetuado com sucesso!',
        })
      }
      navigate('/painel')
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
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl border border-slate-100">
        <div className="text-center space-y-2 mb-8">
          <div className="w-14 h-14 rounded-2xl bg-teal-600 flex items-center justify-center text-white mx-auto shadow-lg shadow-teal-900/30">
            <GraduationCap className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Nexo CRM Escolar</h1>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            {isSignup
              ? 'Crie sua conta para gerenciar a captação de alunos e famílias.'
              : 'Acesse o funil de captação e matrículas da sua escola.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isSignup && (
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Seu Nome Completo</Label>
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Mariana Silva"
                required
                className="h-10 text-xs"
              />
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">E-mail</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seuemail@colegio.com.br"
              required
              className="h-10 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Senha</Label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="h-10 text-xs"
            />
          </div>

          {isSignup && (
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Confirmar Senha</Label>
              <Input
                type="password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                placeholder="••••••••"
                required
                className="h-10 text-xs"
              />
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
            className="w-full h-10 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-xl shadow-md mt-4"
          >
            {loading ? 'Processando…' : isSignup ? 'Criar Conta' : 'Entrar no Sistema'}
          </Button>
        </form>

        <div className="mt-6 pt-6 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => setIsSignup(!isSignup)}
            className="text-xs text-teal-700 hover:text-teal-800 font-semibold"
          >
            {isSignup
              ? 'Já possui uma conta? Faça login'
              : 'Primeira vez aqui? Crie uma nova conta'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default Login
