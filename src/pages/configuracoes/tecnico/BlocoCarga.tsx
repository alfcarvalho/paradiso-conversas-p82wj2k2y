// ============================================================================
// BLOCO 5 — CARGA DE CONTATOS (Painel técnico)
// ============================================================================
// Envolve o card técnico CardCargaContacts, migrado de Settings.tsx sem
// alteração de lógica (regra da rodada).
// ============================================================================

import { CardCargaContacts } from '@/components/CardCargaContacts'

export default function BlocoCarga() {
  return (
    <section aria-labelledby="bloco-carga-titulo" className="space-y-3">
      <h2 id="bloco-carga-titulo" className="text-base font-bold text-slate-900">
        Carga de contatos
      </h2>
      <p className="text-xs text-slate-500">
        Ferramenta de importação de planilha. Operação rara; exige backup verificado antes.
      </p>
      <div className="space-y-4">
        <CardCargaContacts />
      </div>
    </section>
  )
}
