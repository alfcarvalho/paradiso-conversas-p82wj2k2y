// Run 23 — tela de login mínima: só o nome do sistema, os campos de login e o
// link "Esqueci minha senha" (PocketBase users/reset-password). Sem frases
// explicativas, sem linguagem comercial e sem o caminho de "criar escola".
//
// A identidade pública da escola (nome/logo) continua sendo lida para o
// cabeçalho — a rota /backend/v1/public/escola devolve só isso, sem login.

import React, { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { authService, getPocketBaseFileUrl } from '@/services/crm'
import { useAuth } from '@/context/AuthContext'
import { VinculoMark } from '@/components/VinculoBrand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'

export const Login: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [forgotLoading, setForgotLoading] = useState(false)

  const { refreshAuth, team } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { toast } = useToast()

  // Identidade da escola antes do login (a rota pública devolve só nome/logo).
  const [escola, setEscola] = useState<{ nome: string; logo: string }>({
    nome: 'Escola Paradiso',
    logo: '',
  })

  useEffect(() => {
    let cancelado = false
    authService
      .getIdentidadePublica()
      .then((d) => {
        if (!cancelado && d) {
          setEscola({
            nome: d.nome || 'Escola Paradiso',
            logo: d.logo || '',
          })
        }
      })
      .catch(() => {
        /* sem identidade pública: segue com o nome padrão */
      })
    return () => {
      cancelado = true
    }
  }, [])

  const from = (location.state as any)?.from?.pathname || '/conversas'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      await authService.login(email.trim(), password)
      await refreshAuth()
      navigate(from, { replace: true })
    } catch (err: any) {
      // Mensagem crua do servidor ("Failed to authenticate.") não diz o que
      // fazer: ou a senha está errada, ou o e-mail está errado.
      toast({
        variant: 'destructive',
        title: 'E-mail ou senha não conferem',
        description: 'Confira os dados e tente de novo.',
      })
    } finally {
      setLoading(false)
    }
  }

  /**
   * "Esqueci minha senha": manda o link de redefinição para o e-mail digitado.
   *
   * O PocketBase responde sucesso mesmo quando o e-mail não está cadastrado —
   * de propósito, para não revelar quem tem conta. A mensagem na tela nunca
   * confirma se o e-mail existe.
   */
  const handleForgotPassword = async () => {
    const alvo = email.trim()
    if (!alvo) {
      toast({
        variant: 'destructive',
        title: 'Digite seu e-mail',
        description: 'Preencha o campo de e-mail para receber o link de redefinição.',
      })
      return
    }
    setForgotLoading(true)
    try {
      await authService.requestPasswordReset(alvo)
      toast({
        title: 'Link enviado',
        description:
          'Se este e-mail estiver cadastrado, o link para criar nova senha chega em instantes.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Não foi possível enviar',
        description: 'Tente novamente em alguns minutos.',
      })
    } finally {
      setForgotLoading(false)
    }
  }

  const logoUrl =
    team?.logo && team?.id ? getPocketBaseFileUrl('teams', team.id, team.logo) : escola.logo || null
  const nomeEscola = team?.name || escola.nome || 'Escola Paradiso'

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center p-6 bg-slate-50">
      {/* Nome do sistema + logo da escola */}
      <div className="flex items-center gap-3 mb-8">
        {logoUrl ? (
          <img src={logoUrl} alt={nomeEscola} className="h-12 w-auto object-contain" />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-xs">
            <VinculoMark size={26} />
          </div>
        )}
        <span className="font-bold text-2xl text-slate-900 tracking-tight">{nomeEscola}</span>
      </div>

      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="login-email" className="text-xs font-semibold text-slate-700">
            E-mail
          </Label>
          <Input
            id="login-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="seu.email@colegio.com.br"
            required
            autoComplete="email"
            className="h-10 rounded-xl"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-senha" className="text-xs font-semibold text-slate-700">
            Senha
          </Label>
          <Input
            id="login-senha"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            minLength={6}
            autoComplete="current-password"
            className="h-10 rounded-xl"
          />
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="w-full h-10 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Entrando…
            </>
          ) : (
            'Entrar'
          )}
        </Button>

        <div className="text-center pt-1">
          <button
            type="button"
            onClick={handleForgotPassword}
            disabled={forgotLoading}
            className="text-xs text-slate-500 hover:text-teal-700 hover:underline font-medium disabled:opacity-60"
          >
            {forgotLoading ? 'Enviando…' : 'Esqueci minha senha'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default Login
