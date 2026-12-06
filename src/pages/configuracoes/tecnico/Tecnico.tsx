import { useEffect, useState } from 'react'
import BlocoIdentificacao from '@/pages/configuracoes/tecnico/BlocoIdentificacao'

const FUSO = 'America/Sao_Paulo'

export default function Tecnico() {
  const [agora, setAgora] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Painel técnico</h1>
          <p className="text-xs text-slate-500">
            Esta tela reúne desenvolvimento, migração, carga, backup e diagnóstico. Não deve ser
            usada na rotina de secretaria.
          </p>
        </div>
        <p className="text-xs text-slate-500 font-mono" aria-live="polite">
          {agora.toLocaleString('pt-BR', {
            timeZone: FUSO,
            dateStyle: 'short',
            timeStyle: 'short',
          })}{' '}
          (UTC-3)
        </p>
      </header>

      <BlocoIdentificacao />

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        O card de saúde compara uma constante digitada à mão com a versão do backend. Por isso ele
        não é evidência de publicação dessincronizada.
      </div>
    </div>
  )
}
