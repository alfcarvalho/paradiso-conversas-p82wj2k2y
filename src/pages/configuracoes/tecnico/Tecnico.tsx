import BlocoIdentificacao from '@/pages/configuracoes/tecnico/BlocoIdentificacao'
import BlocoColecoes from '@/pages/configuracoes/tecnico/BlocoColecoes'
import BlocoReconciliacao from '@/pages/configuracoes/tecnico/BlocoReconciliacao'
import BlocoInvisiveis from '@/pages/configuracoes/tecnico/BlocoInvisiveis'
import BlocoCarga from '@/pages/configuracoes/tecnico/BlocoCarga'
import BlocoBackup from '@/pages/configuracoes/tecnico/BlocoBackup'
import BlocoPublicacao from '@/pages/configuracoes/tecnico/BlocoPublicacao'

export default function Tecnico() {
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
        <p className="text-xs text-slate-500 font-mono">
          {new Date().toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            dateStyle: 'short',
            timeStyle: 'short',
          })}{' '}
          (UTC-3)
        </p>
      </header>

      <BlocoIdentificacao />

      <BlocoColecoes />

      <BlocoReconciliacao />

      <BlocoInvisiveis />

      <BlocoCarga />

      <BlocoBackup />

      <BlocoPublicacao />

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        O card de saúde compara uma constante digitada à mão com a versão do backend. Por isso ele
        não é evidência de publicação dessincronizada.
      </div>
    </div>
  )
}
