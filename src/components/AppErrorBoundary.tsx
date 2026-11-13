import React from 'react'
import { AlertTriangle, RotateCcw, Home } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface State {
  hasError: boolean
  message: string
}

/**
 * Barreira de erro global.
 *
 * Sem isto, qualquer exceção de render em uma rota derruba a árvore inteira do
 * React e o usuário vê uma tela 100% branca (foi o caso reportado em
 * /criar-escola). Com a barreira, a falha vira uma mensagem utilizável com
 * "Tentar novamente" (remonta a rota) e "Ir para o início".
 */
export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(err: unknown): State {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : 'Erro inesperado ao renderizar a tela.',
    }
  }

  componentDidCatch(err: unknown) {
    console.error('AppErrorBoundary capturou:', err)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-[430px] w-full shadow-2xl text-center space-y-4">
          <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto text-amber-600 shadow-sm">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Algo deu errado nesta tela</h2>
          <p className="text-sm text-slate-500 leading-relaxed break-words">{this.state.message}</p>
          <div className="pt-2 flex flex-col gap-2">
            <Button
              className="w-full h-11 bg-teal-600 hover:bg-teal-700 text-white"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              <RotateCcw className="w-4 h-4 mr-2" />
              Tentar novamente
            </Button>
            <Button
              variant="outline"
              className="w-full h-11 border-slate-200 hover:bg-slate-50 text-slate-700"
              onClick={() => {
                window.location.href = '/'
              }}
            >
              <Home className="w-4 h-4 mr-2" />
              Ir para o início
            </Button>
          </div>
        </div>
      </div>
    )
  }
}

export default AppErrorBoundary
