// ============================================================================
// BLOCO 6 — BACKUPS DO BANCO (Painel técnico)
// ============================================================================
// Envolve o card técnico CardBackups, migrado de Settings.tsx sem alteração
// de lógica (regra da rodada).
// ============================================================================

import { CardBackups } from '@/components/CardBackups'

export default function BlocoBackup() {
  return (
    <section aria-labelledby="bloco-backup-titulo" className="space-y-3">
      <h2 id="bloco-backup-titulo" className="text-base font-bold text-slate-900">
        Backups do banco
      </h2>
      <div className="space-y-4">
        <CardBackups />
      </div>
    </section>
  )
}
