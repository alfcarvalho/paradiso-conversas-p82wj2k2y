import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { teamService } from '@/services/crm'
import { VinculoMark } from '@/components/VinculoBrand'
import { CreateTeamErrorBoundary } from '@/components/CreateTeamErrorBoundary'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'

const CreateTeamForm: React.FC = () => {
  const { user, logout, refreshAuth } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !user) return

    setLoading(true)
    try {
      await teamService.createTeamWithDefaults(user.id, name.trim(), description.trim())
      await refreshAuth()
      toast({
        title: 'Escola configurada!',
        description: 'Seu funil de captação escolar foi criado com sucesso.',
      })
      navigate('/conversas')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar',
        description: err.message || 'Não foi possível configurar a instituição.',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl border border-slate-100">
        <div className="text-center space-y-2 mb-8">
          <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center mx-auto shadow-lg shadow-slate-900/10">
            <VinculoMark size={34} />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Configure sua Escola
          </h1>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            Crie o ambiente de captação escolar para acompanhar as matrículas de novas famílias.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Nome da Escola / Instituição <span className="text-rose-500">*</span>
            </Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Escola Jardim das Acácias"
              required
              className="h-10 text-sm"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Descrição ou Unidade (opcional)
            </Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Unidade Centro - Captação e Matrículas"
              rows={3}
              className="text-xs resize-none"
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-xl shadow-md mt-4"
          >
            {loading ? 'Criando ambiente…' : 'Criar e Acessar Funil Escolar'}
          </Button>
        </form>
      </div>
    </div>
  )
}

/**
 * Tela /criar-escola.
 *
 * Envolvida por uma barreira de erro LOCAL: se algo falhar no render
 * (sessão perdida, erro em componente filho), a pessoa vê uma mensagem
 * utilizável com "Tentar novamente" e "Sair" — nunca uma tela branca.
 */
export const CreateTeam: React.FC = () => {
  const { logout } = useAuth()

  return (
    <CreateTeamErrorBoundary onLogout={logout}>
      <CreateTeamForm />
    </CreateTeamErrorBoundary>
  )
}

export default CreateTeam
