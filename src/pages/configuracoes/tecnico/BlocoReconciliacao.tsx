// ============================================================================
// BLOCO 3 — RECONCILIAÇÃO DE PESSOAS (Painel técnico)
// ============================================================================
// Leitura MANUAL (botão "Ler números"), nunca automática. Usa lerContagens()
// (rota de servidor, somente leitura) para as seis coleções: total vem do
// servidor; para contacts e deals, quando semTime não é null, acrescenta
// "sem escola: N". Números são fotografia do instante do carimbo (UTC-3).
// ============================================================================

import { useState } from 'react'
import { lerContagens, type ContagensServidor } from '@/services/tecnico'

const FUSO = 'America/Sao_Paulo'

const NOMES = [
  'contacts',
  'deals',
  'students',
  'enrollments',
  'deal_children',
  'whatsapp_conversations',
]

export default function BlocoReconciliacao() {
  const [contagens, setContagens] = useState<ContagensServidor | null>(null)
  const [lendo, setLendo] = useState(false)
  const [lidoEm, setLidoEm] = useState<string | null>(null)

  const lerNumeros = async () => {
    setLendo(true)
    try {
      const r = await lerContagens()
      setContagens(r.ok ? r : null)
      setLidoEm(
        new Date().toLocaleString('pt-BR', {
          timeZone: FUSO,
          dateStyle: 'short',
          timeStyle: 'short',
        }),
      )
    } finally {
      setLendo(false)
    }
  }

  const carimbo = lidoEm
    ? `Leitura feita em ${lidoEm} (UTC-3)`
    : 'Números ainda não lidos nesta sessão'

  const porNome = (nome: string) => contagens?.colecoes.find((c) => c.nome === nome) ?? null
  const medidaDe = (nome: string) => porNome(nome)?.medida ?? null
  const numeroDe = (nome: string): number | null => porNome(nome)?.total ?? null

  return (
    <section aria-labelledby="bloco-reconciliacao-titulo" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bloco-reconciliacao-titulo" className="text-base font-bold text-slate-900">
          Reconciliação de pessoas
          <span className="sr-only"> — {carimbo}</span>
        </h2>
        <p className="text-xs text-slate-400">{carimbo}</p>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-500">
          Seis coleções e três linhas calculadas — leitura só no clique.
        </p>
        <button
          type="button"
          onClick={lerNumeros}
          disabled={lendo}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {lendo ? 'Lendo…' : 'Ler números'}
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {NOMES.map((nome) => {
          const c = porNome(nome)
          const total = c?.total ?? null
          const medida = medidaDe(nome)
          const semEscolaExibido =
            (nome === 'contacts' || nome === 'deals') && medida && medida.semTime !== null
          return (
            <div key={nome} className="flex items-start justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="text-sm text-slate-500 font-mono">{nome}</p>
                {semEscolaExibido && (
                  <p className="mt-0.5 text-xs text-amber-700">
                    sem escola: <span className="font-mono">{String(medida.semTime)}</span>
                  </p>
                )}
              </div>
              <span
                className={`font-mono text-sm text-right ${
                  !contagens || c === null || total === null ? 'text-slate-400' : 'text-slate-900'
                }`}
              >
                {!contagens ? '—' : total === null ? 'não medido' : String(total)}
              </span>
            </div>
          )
        })}
      </div>

      <p className="text-xs text-slate-500">
        Números são fotografia do instante do carimbo (UTC-3). Total da coleção inteira do banco,
        medido no servidor — sem escola não é outra escola, é cadastro incompleto.
      </p>
    </section>
  )
}
