import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, ArrowRight, Sparkles, AlertCircle } from 'lucide-react'
import { teamService } from '@/services/crm'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'

export const CreateTeam: React.FC = () => {
  const { user, refreshAuth } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) {
      navigate('/entrar')
      return
    }
    if (!name.trim()) {
      setError('Por favor informe o nome da sua equipe.')
      return
    }

    setLoading(true)
    setError(null)
    try {
      await teamService.createTeamWithDefaults(user.id, name.trim(), description.trim())
      await refreshAuth()
      navigate('/painel')
    } catch (err: any) {
      setError(err.message || 'Erro ao criar a equipe.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0B1F33] via-[#0A1A2F] to-[#081726] flex items-center justify-center p-4 antialiased">
      <div className="bg-white rounded-2xl p-8 max-w-[460px] w-full shadow-2xl border border-slate-100">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-teal-600 to-teal-400 flex items-center justify-center shadow-md">
            <span className="text-white font-black text-xl">N</span>
          </div>
          <span className="text-xl font-bold text-slate-900 tracking-tight">Nexo CRM</span>
        </div>

        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-700 text-xs font-semibold mb-3 border border-teal-100">
            <Sparkles className="w-3.5 h-3.5" />
            Configuração inicial
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Crie sua equipe comercial</h1>
          <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
            Configuraremos automaticamente seu pipeline compartilhado e as automações de follow-up.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Nome da equipe / empresa <span className="text-rose-500">*</span>
            </Label>
            <div className="relative">
              <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Comercial Enterprise, Nexo Vendas"
                required
                className="pl-9 h-11 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700">
              Descrição ou foco do time{' '}
              <span className="text-slate-400 font-normal">(opcional)</span>
            </Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Operação de vendas B2B e expansão de clientes..."
              rows={3}
              className="text-sm resize-none"
            />
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-lg shadow-md shadow-teal-700/20 mt-4 flex items-center justify-center gap-2"
          >
            {loading ? (
              'Criando equipe…'
            ) : (
              <>
                <span>Criar equipe e começar</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>
      </div>
    </div>
  )
}

export default CreateTeam
