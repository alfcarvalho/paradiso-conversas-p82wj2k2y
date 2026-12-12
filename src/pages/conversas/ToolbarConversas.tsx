// Barra de ferramentas da lista de conversas: busca, atualizar e nova conversa.
//
// - Busca filtra a lista em memória (nome de exibição + telefone), sem nova
//   chamada ao banco — a lista já vem completa do carregamento do pai.
// - Atualizar refaz a leitura das conversas (e do histórico da aberta) com
//   feedback visual; não substitui o auto-refresh de 15s.
// - Nova Conversa abre o modal de criação (só cria no CRM, nunca envia à Meta).

import { useState } from 'react'
import { Loader2, Plus, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NovaConversaModal } from './NovaConversaModal'

interface ToolbarConversasProps {
  busca: string
  onBusca: (valor: string) => void
  onAtualizar: () => Promise<void> | void
  onCriada: (id: string) => void
}

export function ToolbarConversas({ busca, onBusca, onAtualizar, onCriada }: ToolbarConversasProps) {
  const [atualizando, setAtualizando] = useState(false)
  const [modalAberto, setModalAberto] = useState(false)

  const handleAtualizar = async () => {
    if (atualizando) return
    setAtualizando(true)
    try {
      await onAtualizar()
    } finally {
      // Rotação mínima visível: mesmo com resposta rápida, o giro aparece.
      setTimeout(() => setAtualizando(false), 400)
    }
  }

  return (
    <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-2">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            name="busca-conversas"
            autoComplete="off"
            inputMode="search"
            value={busca}
            onChange={(e) => onBusca(e.target.value)}
            placeholder="Buscar contatos…"
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 w-8 shrink-0 p-0"
          title="Atualizar conversas"
          onClick={handleAtualizar}
          disabled={atualizando}
        >
          <RefreshCw className={atualizando ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 shrink-0 gap-1 px-2 text-xs"
          title="Nova conversa"
          onClick={() => setModalAberto(true)}
        >
          <Plus className="h-3.5 w-3.5" /> Nova
        </Button>
      </div>
      <NovaConversaModal
        aberto={modalAberto}
        onFechar={() => setModalAberto(false)}
        onCriada={onCriada}
      />
      {atualizando ? (
        <span className="sr-only" aria-live="polite">
          <Loader2 className="h-3 w-3 animate-spin" /> Atualizando…
        </span>
      ) : null}
    </div>
  )
}
