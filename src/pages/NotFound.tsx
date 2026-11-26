import { useLocation, Link } from 'react-router-dom'
import { useEffect } from 'react'
import { VinculoMark } from '@/components/VinculoBrand'

const NotFound = () => {
  const location = useLocation()

  useEffect(() => {
    console.error('404: rota inexistente:', location.pathname)
  }, [location.pathname])

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="text-center max-w-sm">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <VinculoMark size={34} />
          <span className="text-lg font-extrabold text-slate-900 tracking-tight">Paradiso</span>
        </div>
        <h1 className="text-4xl font-black text-slate-900 mb-2">404</h1>
        <p className="text-sm text-slate-600 mb-1">Esta página não existe.</p>
        <p className="text-xs text-slate-400 mb-6">
          O endereço <span className="font-mono text-slate-500">{location.pathname}</span> não foi
          encontrado. Talvez o link esteja antigo ou você não tenha acesso a esta área.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 underline"
        >
          Voltar para o início
        </Link>
      </div>
    </div>
  )
}

export default NotFound
