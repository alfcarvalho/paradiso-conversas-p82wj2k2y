import { Check, CheckCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

interface TiqueStatusProps {
  status?: string
}

/**
 * Tiques de uma bolha enviada (padrão WhatsApp):
 * 1 cinza = enviada · 2 cinzas = entregue · 2 azuis = lida.
 * Sem status conhecido, mostra 1 tique cinza.
 */
export function TiqueStatus({ status }: TiqueStatusProps) {
  const lida = status === 'read'
  const entregue = status === 'delivered'
  const Icone = lida || entregue ? CheckCheck : Check
  const rotulo = lida ? 'Lida' : entregue ? 'Entregue' : 'Enviada'
  return (
    <Icone
      aria-label={rotulo}
      className={cn('inline-block h-3.5 w-3.5 shrink-0', lida ? 'text-sky-300' : 'text-slate-300')}
    >
      <title>{rotulo}</title>
    </Icone>
  )
}
