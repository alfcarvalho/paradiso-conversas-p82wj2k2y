import React, { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { CheckCircle2, AlertTriangle, User, Lock, Mail, ArrowRight, Shield } from 'lucide-react'
import { invitationService } from '@/services/crm'
import { useAuth } from '@/context/AuthContext'
import { VinculoMark } from '@/components/VinculoBrand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROLE_INFO, type Invitation, type UserRole } from '@/types/crm'

export const AcceptInvite: React.FC = () => {
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const { refreshAuth } = useAuth()

  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [loading, setLoading] = useState(true)
  const [invalid, setInvalid] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Form states
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setInvalid(true)
      setLoading(false)
      return
    }

    invitationService
      .getByToken(token)
      .then((inv) => {
        if (inv.status !== 'pending' || new Date(inv.expires_at) < new Date()) {
          setInvalid(true)
        } else {
          setInvitation(inv)
        }
      })
      .catch(() => {
        setInvalid(true)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (!invitation) return
    if (!name.trim()) {
      setFormError('Por favor informe seu nome completo.')
      return
    }
    if (password.length < 8) {
      setFormError('A senha deve ter pelo menos 8 caracteres.')
      return
    }
    if (password !== confirmPassword) {
      setFormError('As senhas não conferem.')
      return
    }

    setSubmitting(true)
    try {
      // BUG CORRIGIDO: o primeiro argumento precisa ser o TOKEN do convite.
      // A tela passava `invitation.id` (ID do registro), e o hook
      // /backend/v1/invites/accept procura o convite por `token` — não achava,
      // devolvia 404 e o catch mostrava a mensagem genérica.
      await invitationService.acceptInvitation(token || '', name.trim(), invitation.email, password)
      await refreshAuth()
      navigate('/conversas')
    } catch (err: any) {
      setFormError(err?.message || 'Não foi possível aceitar o convite. Tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B1F33] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-[430px] w-full shadow-2xl space-y-4 animate-pulse">
          <div className="w-12 h-12 bg-slate-200 rounded-xl mx-auto" />
          <div className="h-6 bg-slate-200 rounded w-3/4 mx-auto" />
          <div className="h-4 bg-slate-200 rounded w-1/2 mx-auto" />
          <div className="space-y-3 pt-4">
            <div className="h-10 bg-slate-100 rounded" />
            <div className="h-10 bg-slate-100 rounded" />
            <div className="h-11 bg-slate-200 rounded" />
          </div>
        </div>
      </div>
    )
  }

  if (invalid || !invitation) {
    return (
      <div className="min-h-screen bg-[#0B1F33] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-[430px] w-full shadow-2xl text-center space-y-4">
          <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto text-amber-600 shadow-sm">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Convite inválido ou expirado</h2>
          <p className="text-sm text-slate-500 leading-relaxed">
            Este link de convite não é mais válido ou já foi utilizado. Peça ao administrador da sua
            equipe para gerar um novo convite.
          </p>
          <div className="pt-4">
            <Link to="/entrar">
              <Button
                variant="outline"
                className="w-full h-11 border-slate-200 hover:bg-slate-50 text-slate-700"
              >
                Ir para o login
              </Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const teamName = invitation.expand?.team?.name || 'sua nova equipe'
  const inviterName = invitation.expand?.invited_by?.name || 'Um administrador'
  // Usa o mesmo rótulo dos perfis do sistema (Direção, Secretaria, etc).
  // Antes mostrava "Membro" para todo mundo que não era admin — inclusive
  // quem foi convidado como Secretaria, o que confundia.
  const roleLabel = ROLE_INFO[invitation.role as UserRole]?.label || 'Membro'

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0B1F33] via-[#0A1A2F] to-[#081726] flex items-center justify-center p-4 antialiased">
      <div className="bg-white rounded-2xl p-8 max-w-[430px] w-full shadow-2xl border border-slate-100 relative">
        {/* Top Logo */}
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-sm">
            <VinculoMark size={26} />
          </div>
          <span className="text-lg font-bold text-slate-900 tracking-tight">Paradiso</span>
        </div>

        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-xs font-semibold mb-3 border border-teal-100">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Você foi convidado!
          </div>
          <h1 className="text-xl font-bold text-slate-900">Junte-se a {teamName}</h1>
          <p className="text-xs text-slate-500 mt-1">
            <strong className="text-slate-700 font-medium">{inviterName}</strong> convidou você para
            o time comercial como{' '}
            <span className="font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded text-[11px]">
              {roleLabel}
            </span>
          </p>
        </div>

        {formError && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Seu nome completo</Label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Carlos Silva"
                required
                className="pl-9 h-10 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Seu e-mail</Label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="email"
                value={invitation.email}
                readOnly
                disabled
                className="pl-9 h-10 text-sm bg-slate-100 text-slate-600 cursor-not-allowed"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Criar senha</Label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                required
                className="pl-9 h-10 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-700">Confirmar senha</Label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita sua senha"
                required
                className="pl-9 h-10 text-sm"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-lg shadow-md shadow-teal-700/20 mt-4 flex items-center justify-center gap-2"
          >
            {submitting ? (
              'Criando conta…'
            ) : (
              <>
                <span>Criar conta e entrar</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  )
}

export default AcceptInvite
