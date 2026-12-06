// ============================================================================
// BLOCO 7 — PUBLICAÇÃO E SAÚDE (Painel técnico)
// ============================================================================
// Envolve o card técnico CardSaudePublicacao, migrado de Settings.tsx sem
// alteração de lógica (regra da rodada), com a nota sobre os dois números.
// ============================================================================

import { CardSaudePublicacao } from '@/components/CardSaudePublicacao'

export default function BlocoPublicacao() {
  return (
    <section aria-labelledby="bloco-publicacao-titulo" className="space-y-3">
      <h2 id="bloco-publicacao-titulo" className="text-base font-bold text-slate-900">
        Publicação e saúde
      </h2>
      <p className="text-xs text-slate-500">
        Os dois números deste card medem coisas diferentes: à esquerda, a versão do package.json no
        momento do build, que é sempre a do commit anterior; à direita, a versão do hook de
        contacts. Diferença entre eles não indica publicação dessincronizada.
      </p>
      <div className="space-y-4">
        <CardSaudePublicacao />
      </div>
    </section>
  )
}
