import { AlertCircle, Check, CheckCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

interface TiqueStatusProps {
  status?: string
  /** Motivo da falha (campo `falha` gravado pelo webhook em `statuses: failed`). */
  falha?: string
}

/**
 * Tiques de uma bolha enviada (padrão WhatsApp):
 * marca de erro quando a Meta recusou a mensagem (falha), 1 cinza = enviada,
 * 2 cinzas = entregue, 2 azuis = lida.
 * Sem status conhecido e sem falha, mostra 1 tique cinza.
 */
export function TiqueStatus({ status, falha }: TiqueStatusProps) {
  if (falha) {
    return (
      <span title={`Falha no envio: ${falha}`} className="inline-flex shrink-0">
        <AlertCircle
          aria-label={`Falha no envio: ${falha}`}
          className="inline-block h-3.5 w-3.5 text-red-400"
        />
      </span>
    )
  }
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
