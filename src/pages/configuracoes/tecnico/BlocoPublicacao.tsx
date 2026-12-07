// ============================================================================
// BLOCO 7 — TESTE DE FUMAÇA (Painel técnico)
// ============================================================================
// Envolve o card técnico CardSaudePublicacao (src/components/), sem alterar
// sua lógica. 07/12: título renomeado de "Publicação e saúde" para "Teste de
// fumaça" (REGRAS §13); as linhas "Frontend: ... · Backend: ..." e a caixa
// âmbar que repetia a explicação das versões foram removidas.
// ============================================================================

import { CardSaudePublicacao } from '@/components/CardSaudePublicacao'

export default function BlocoPublicacao() {
  return (
    <section aria-labelledby="bloco-publicacao-titulo" className="space-y-3">
      <h2 id="bloco-publicacao-titulo" className="text-base font-bold text-slate-900">
        Teste de fumaça
      </h2>
      <div className="space-y-4">
        <CardSaudePublicacao />
      </div>
    </section>
  )
}
