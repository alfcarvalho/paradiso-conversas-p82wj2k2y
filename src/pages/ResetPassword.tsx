import React, { useState, useEffect } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import { Lock, ArrowRight, ShieldCheck, CheckCircle2, AlertTriangle } from 'lucide-react'
import { authService } from '@/services/crm'
import { VinculoMark } from '@/components/VinculoBrand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

/**
 * Tela de nova senha — destino do link enviado por e-mail em "Esqueci minha
 * senha". O PocketBase manda o endereço como /reset-password?token=...
 *
 * Sem esta página o link do e-mail abria a home e a funcionária ficava sem
 * conseguir redefinir: ela recebia o e-mail e batia num 404.
 */
export const ResetPassword: React.FC = () => {
  const [params] = useSearchParams()
  const token = params.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  const navigate = useNavigate()
  const { toast } = useToast()

  useEffect(() => {
    if (!token) {
      toast({
        variant: 'destructive',
        title: 'Link inválido',
        description: 'Este endereço não traz o código de redefinição. Peça um novo e-mail.',
      })
    }
  }, [token, toast])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (password.length < 8) {
      toast({
        variant: 'destructive',
        title: 'Senha curta',
        description: 'Use pelo menos 8 caracteres.',
      })
      return
    }
    if (password !== confirm) {
      toast({
        variant: 'destructive',
        title: 'As senhas não conferem',
        description: 'Digite a mesma senha nos dois campos.',
      })
      return
    }

    setLoading(true)
    try {
      await authService.confirmPasswordReset(token, password, confirm)
      setDone(true)
      toast({
        title: 'Senha alterada',
        description: 'Agora você pode entrar com a nova senha.',
      })
      setTimeout(() => navigate('/entrar', { replace: true }), 1800)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível alterar',
        description:
          'O link pode ter expirado (vale 1 hora) ou já foi usado. Peça um novo e-mail em "Esqueci minha senha".',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2.5 mb-8 justify-center">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-xs">
            <VinculoMark size={26} />
          </div>
          <span className="font-bold text-lg text-slate-900">Escola Paradiso</span>
        </div>

        <Card className="border-slate-200/80 shadow-md rounded-2xl bg-white">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-xl font-bold text-slate-900 tracking-tight">
              {done ? 'Senha alterada' : 'Criar nova senha'}
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              {done
                ? 'Redirecionando para a tela de acesso…'
                : 'Escolha uma senha com pelo menos 8 caracteres'}
            </CardDescription>
          </CardHeader>

          <CardContent>
            {!token && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 mb-4">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-800 leading-relaxed">
                  Faltou o código no link. Volte ao e-mail e clique no botão, ou peça um novo em{' '}
                  <Link to="/entrar" className="font-semibold underline">
                    Esqueci minha senha
                  </Link>
                  .
                </p>
              </div>
            )}

            {done ? (
              <div className="flex items-center gap-2.5 p-4 rounded-xl bg-teal-50 border border-teal-200">
                <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0" />
                <p className="text-xs text-teal-900 leading-relaxed font-medium">
                  Pronto! Sua senha foi atualizada e o link não funciona mais.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Nova senha</Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={8}
                      disabled={!token}
                      className="h-10 text-xs pl-9 rounded-xl"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Repita a senha</Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <Input
                      type="password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={8}
                      disabled={!token}
                      className="h-10 text-xs pl-9 rounded-xl"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading || !token}
                  className="w-full h-10 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-xs flex items-center justify-center gap-2 mt-2"
                >
                  <span>{loading ? 'Salvando…' : 'Salvar nova senha'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>

                <div className="text-center pt-2">
                  <Link
                    to="/entrar"
                    className="text-xs text-teal-600 hover:underline font-semibold"
                  >
                    Voltar para o acesso
                  </Link>
                </div>
              </form>
            )}

            <div className="flex items-center justify-center gap-1.5 pt-4 mt-4 border-t border-slate-100">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[10px] text-slate-400">
                Link válido por 1 hora e de uso único
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default ResetPassword
