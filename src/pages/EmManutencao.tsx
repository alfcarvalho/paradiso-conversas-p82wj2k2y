import { Construction } from 'lucide-react'

/**
 * Página "Em manutenção" — CRM fechado temporariamente (decisão: comunicação
 * é a função principal). Reversível: as coleções e o código das telas não
 * foram apagados — basta voltar as rotas em src/App.tsx.
 */
export function EmManutencao({ titulo = 'Seção' }: { titulo?: string }) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
        <Construction className="h-8 w-8" />
      </span>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{titulo} — em manutenção</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Esta seção do CRM está fechada para reorganização e volta em breve. Nada foi apagado: os
          dados das famílias continuam salvos e a base de contatos segue ativa no atendimento.
        </p>
      </div>
      <p className="text-xs text-slate-400">
        Enquanto isso, o atendimento continua em{' '}
        <span className="font-semibold text-teal-700">Conversas</span>.
      </p>
    </div>
  )
}
