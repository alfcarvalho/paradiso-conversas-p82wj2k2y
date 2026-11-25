import React, { useState, useEffect } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import {
  GraduationCap,
  Sparkles,
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react'
import { authService, getPocketBaseFileUrl } from '@/services/crm'
import { useAuth } from '@/context/AuthContext'
import { VinculoMark } from '@/components/VinculoBrand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const Login: React.FC = () => {
  const [isRegister, setIsRegister] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [forgotLoading, setForgotLoading] = useState(false)

  const { refreshAuth, team } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { toast } = useToast()

  /**
   * Identidade da escola ANTES do login.
   *
   * POR QUÊ: esta tela roda sem sessão, então não consegue ler a coleção
   * `teams` (a regra exige vínculo) — e `team` chega nulo. Sem isto, a tela de
   * entrada mostrava a marca genérica do sistema em vez da logo da escola, e
   * aparecia "Vínculo" como se fosse o nome da escola.
   *
   * Nome e logo são material de divulgação, não dado de família: a rota
   * /backend/v1/public/escola devolve só isso, sem exigir login.
   */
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
      if (isRegister) {
        if (!name.trim()) {
          toast({
            variant: 'destructive',
            title: 'Nome obrigatório',
            description: 'Por favor, informe seu nome completo.',
          })
          setLoading(false)
          return
        }
        await authService.register(email.trim(), password, password, name.trim())
        toast({
          title: 'Conta criada com sucesso!',
          description: 'Bem-vindo ao Vínculo.',
        })
      } else {
        await authService.login(email.trim(), password)
      }

      await refreshAuth()
      navigate(from, { replace: true })
    } catch (err: any) {
      console.error('Login error:', err)
      // A mensagem crua do servidor é "Failed to authenticate." em inglês, e
      // não diz o que fazer. Para quem só quer entrar, o que importa é: ou a
      // senha está errada, ou o e-mail está errado — e a saída é pedir a senha
      // nova para a direção.
      const status = err?.status || err?.response?.status
      const ehCredencial = status === 400 || /authenticat/i.test(err?.message || '')

      if (isRegister) {
        toast({
          variant: 'destructive',
          title: 'Erro ao cadastrar',
          description:
            err.message || 'Não foi possível criar a conta. Tente novamente em instantes.',
        })
      } else if (ehCredencial) {
        toast({
          variant: 'destructive',
          title: 'E-mail ou senha não conferem',
          description:
            'Confira se digitou o e-mail completo e a senha certa. Se a senha foi trocada ou esquecida, peça à direção para redefinir em Equipe → Redefinir senha.',
        })
      } else {
        toast({
          variant: 'destructive',
          title: 'Não foi possível entrar agora',
          description:
            'O sistema não respondeu. Tente de novo em alguns instantes; se continuar, avise a direção.',
        })
      }
    } finally {
      setLoading(false)
    }
  }

  /**
   * "Esqueci minha senha": manda o link de redefinição para o e-mail digitado.
   *
   * O PocketBase responde sucesso mesmo quando o e-mail não está cadastrado —
   * de propósito, para não revelar quem tem conta. Então a mensagem na tela
   * nunca confirma se o e-mail existe: ela fala em "se estiver cadastrado".
   */
  const handleForgotPassword = async () => {
    const alvo = email.trim()
    if (!alvo) {
      toast({
        variant: 'destructive',
        title: 'Digite seu e-mail',
        description: 'Preencha o campo de e-mail acima para receber o link de redefinição.',
      })
      return
    }
    setForgotLoading(true)
    try {
      await authService.requestPasswordReset(alvo)
      toast({
        title: 'Link enviado',
        description:
          'Se este e-mail estiver cadastrado, o link para criar nova senha chega em instantes. Confira também a caixa de spam.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Não foi possível enviar',
        description: 'Tente novamente em alguns minutos ou avise o administrador da escola.',
      })
    } finally {
      setForgotLoading(false)
    }
  }

  // Depois do login, `team` tem a logo; antes dele, a identidade pública.
  const logoUrl =
    team?.logo && team?.id ? getPocketBaseFileUrl('teams', team.id, team.logo) : escola.logo || null
  const nomeEscola = team?.name || escola.nome || 'Escola Paradiso'

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-slate-900">
      {/* LEFT BRANDING PANEL (Módulo 6: School Logo Support) */}
      {/* Lado institucional — cores tiradas da própria logo da escola:
          azul-marinho profundo, azul-claro e o branco do texto. */}
      <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-[#0C2238] via-[#123048] to-[#0A2C3E] text-white border-r border-[#1B3A5C] relative overflow-hidden">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-[#6FA8C9]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-10 right-10 w-80 h-80 bg-[#2E86AB]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            {logoUrl ? (
              <div className="rounded-2xl bg-white px-3 py-2 flex items-center justify-center shadow-lg">
                <img src={logoUrl} alt={nomeEscola} className="h-14 w-auto object-contain" />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center shadow-lg shadow-teal-900/40">
                <VinculoMark size={32} variant="branco" />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6 relative z-10 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0A2C3E]/70 border border-[#1B3A5C] text-[#9AD9E0] text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-[#8FBBD6]" />
            <span>Acesso restrito à equipe da escola</span>
          </div>

          <h2 className="text-3xl font-bold tracking-tight text-white leading-tight">
            Bem-vindo de volta ao painel da {nomeEscola}.
          </h2>

          <div className="space-y-3 text-sm text-slate-300">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Famílias, matrículas, conversas do WhatsApp e agenda de visitas</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Dados das famílias protegidos e acesso por perfil (LGPD)</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Cada funcionária vê só a área que usa</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400 border-t border-[#1B3A5C] pt-4 flex items-center justify-between">
          <span>
            © {new Date().getFullYear()} {nomeEscola}
          </span>
          <span>Uso interno · Dados protegidos (LGPD)</span>
        </div>
      </div>

      {/* RIGHT AUTH CARD */}
      <div className="flex items-center justify-center p-6 sm:p-12 bg-slate-50">
        <div className="w-full max-w-md">
          {/* Mobile Logo Header */}
          <div className="lg:hidden flex items-center justify-center mb-8">
            {logoUrl ? (
              <img src={logoUrl} alt={nomeEscola} className="h-16 w-auto object-contain" />
            ) : (
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-xs">
                  <VinculoMark size={26} />
                </div>
                <span className="font-bold text-lg text-slate-900">{nomeEscola}</span>
              </div>
            )}
          </div>

          <Card className="border-slate-200/80 shadow-md rounded-2xl bg-white">
            <CardHeader className="space-y-1 pb-4">
              <CardTitle className="text-xl font-bold text-slate-900 tracking-tight">
                {isRegister ? 'Criar Conta de Acesso' : 'Acessar o Painel da Escola'}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                {isRegister
                  ? 'Preencha seus dados para solicitar acesso ao painel'
                  : 'Entre com o e-mail e a senha que a direção liberou para você'}
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                {isRegister && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">Nome Completo</Label>
                    <Input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex: Maria Santos"
                      required={isRegister}
                      className="h-10 text-xs rounded-xl"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    E-mail Profissional
                  </Label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu.email@colegio.com.br"
                      required
                      className="h-10 text-xs pl-9 rounded-xl"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Senha</Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={6}
                      className="h-10 text-xs pl-9 rounded-xl"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-10 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-xs flex items-center justify-center gap-2 mt-2"
                >
                  <span>
                    {loading
                      ? 'Processando…'
                      : isRegister
                        ? 'Criar Minha Conta'
                        : 'Entrar no Sistema'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </Button>

                <div className="text-center pt-2 space-y-2">
                  <button
                    type="button"
                    onClick={() => setIsRegister(!isRegister)}
                    className="text-xs text-teal-600 hover:underline font-semibold block w-full"
                  >
                    {isRegister
                      ? 'Já possui uma conta? Entrar agora'
                      : 'Novo por aqui? Criar nova conta'}
                  </button>

                  {!isRegister && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={forgotLoading}
                      className="text-xs text-slate-500 hover:text-teal-700 hover:underline font-medium block w-full disabled:opacity-60"
                    >
                      {forgotLoading ? 'Enviando…' : 'Esqueci minha senha'}
                    </button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

export default Login
