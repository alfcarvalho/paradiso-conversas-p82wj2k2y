// Modal "Transferir": muda o responsável da conversa para outro operador.
//
// Lista os membros do time (menos o usuário atual); ao escolher, grava
// assigned_to na conversa e, se ela tem deal vinculado, troca também o owner do
// deal. Registra a entrada "Transferiu para {nome}" no feed interno da conversa.

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { TeamMember } from '@/types/crm'
import { mensagemDeErro } from './conversasUtils'

interface TransferirModalProps {
  aberto: boolean
  membros: TeamMember[]
  idAtual: string
  onFechar: () => void
  onTransferir: (userId: string, nome: string) => Promise<void>
}

export function TransferirModal({
  aberto,
  membros,
  idAtual,
  onFechar,
  onTransferir,
}: TransferirModalProps) {
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [transferindo, setTransferindo] = useState(false)
  const [erro, setErro] = useState('')

  const nomeEscolhido = membros.find((m) => m.user === escolhido)?.expand?.user?.name || ''
  const semOutros = membros.filter((m) => m.user !== idAtual).length === 0

  const fechar = () => {
    if (transferindo) return
    setEscolhido(null)
    setErro('')
    onFechar()
  }

  const confirmar = async () => {
    if (!escolhido || transferindo) return
    setTransferindo(true)
    setErro('')
    try {
      await onTransferir(escolhido, nomeEscolhido)
      setEscolhido(null)
      onFechar()
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível transferir a conversa.'))
    } finally {
      setTransferindo(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Transferir conversa</DialogTitle>
          <DialogDescription>
            Escolha o operador que passa a responder esta conversa.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {semOutros ? (
            <p className="py-4 text-center text-sm text-slate-500">
              Nenhum outro operador no time.
            </p>
          ) : (
            membros
              .filter((m) => m.user !== idAtual)
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEscolhido(m.user)}
                  className={cn(
                    'w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                    escolhido === m.user
                      ? 'border-teal-500 bg-teal-50 text-teal-900'
                      : 'border-slate-200 hover:bg-slate-50',
                  )}
                >
                  <span className="block font-medium">{m.expand?.user?.name || 'Sem nome'}</span>
                  {m.expand?.user?.email ? (
                    <span className="block text-xs text-slate-500">{m.expand?.user.email}</span>
                  ) : null}
                </button>
              ))
          )}
        </div>
        {erro ? <p className="text-sm text-red-600">{erro}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={fechar} disabled={transferindo}>
            Cancelar
          </Button>
          <Button type="button" onClick={confirmar} disabled={!escolhido || transferindo}>
            {transferindo ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Transferir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
