import React from 'react'
import { AlertTriangle, LogOut, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface BarrierState {
  hasError: boolean
  message: string
}

/**
 * Barreira local da tela /criar-escola.
 *
 * POR QUÊ: quando algo falha no render desta rota (ex.: useAuth sem usuário,
 * erro em componente filho), a exceção derruba a árvore do React e a pessoa vê
 * uma tela 100% branca — e fica presa, sem link e sem botão. Com a barreira, a
 * falha vira uma mensagem utilizável com "Tentar novamente" (remonta a rota) e
 * "Sair" (limpa a sessão e volta ao login).
 *
 * A barreira global (AppErrorBoundary) continua existindo para as demais rotas;
 * esta duplica o comportamento perto da rota para garantir recuperação aqui.
 */
export class CreateTeamErrorBoundary extends React.Component<
  { children: React.ReactNode; onLogout?: () => void },
  BarrierState
> {
  state: BarrierState = { hasError: false, message: '' }

  static getDerivedStateFromError(err: unknown): BarrierState {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : 'Erro inesperado ao renderizar a tela.',
    }
  }

  componentDidCatch(err: unknown) {
    console.error('CreateTeamErrorBoundary capturou:', err)
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' })
  }

  handleLogout = () => {
    this.props.onLogout?.()
    window.location.href = '/entrar'
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl text-center space-y-4">
          <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto text-amber-600 shadow-sm">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Algo deu errado nesta tela</h2>
          <p className="text-sm text-slate-500 leading-relaxed break-words">
            Não conseguimos abrir a criação da escola. {this.state.message}
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <Button
              className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              onClick={this.handleRetry}
            >
              <RotateCcw className="w-4 h-4 mr-2" />
              Tentar novamente
            </Button>
            <Button
              variant="outline"
              className="w-full h-11 border-slate-200 hover:bg-slate-50 text-slate-700"
              onClick={this.handleLogout}
            >
              <LogOut className="w-4 h-4 mr-2" />
              Sair
            </Button>
          </div>
        </div>
      </div>
    )
  }
}

export default CreateTeamErrorBoundary
