// ============================================================================
// BLOCO 3 — RECONCILIAÇÃO DE PESSOAS (Painel técnico)
// ============================================================================
// Leitura MANUAL (botão "Ler números"), nunca automática. Usa contarColecoes()
// para as seis coleções e deriva três linhas calculadas. Números são
// fotografia do instante do carimbo (UTC-3).
// ============================================================================

import { useState } from 'react'
import { contarColecoes } from '@/services/tecnico'

const FUSO = 'America/Sao_Paulo'

const NOMES = [
  'contacts',
  'deals',
  'students',
  'enrollments',
  'deal_children',
  'whatsapp_conversations',
]

type Valor = number | null | 'sem acesso'

export default function BlocoReconciliacao() {
  const [contagens, setContagens] = useState<Record<string, Valor>>({})
  const [lendo, setLendo] = useState(false)
  const [lidoEm, setLidoEm] = useState<string | null>(null)

  const lerNumeros = async () => {
    setLendo(true)
    try {
      const resultados = await contarColecoes(NOMES)
      const totais: Record<string, Valor> = {}
      for (const r of resultados) totais[r.nome] = r.total === null ? 'sem acesso' : r.total
      setContagens(totais)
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

  const n = (v: Valor | undefined): number | null => (typeof v === 'number' ? v : null)

  const deals = n(contagens['deals'])
  const conversas = n(contagens['whatsapp_conversations'])
  const contacts = n(contagens['contacts'])

  const semPar =
    deals !== null && conversas !== null
      ? conversas - deals >= 0
        ? conversas - deals
        : null // negativa → "não se aplica"
      : undefined
  const totalContatos =
    deals !== null && semPar != null ? deals + semPar : semPar === null ? deals : undefined
  const diferenca = contacts !== null && deals !== null ? contacts - deals : undefined

  const linhas: { rotulo: string; valor: string; detalhe?: string }[] = [
    {
      rotulo: 'Conversas sem par em deals',
      valor: semPar === undefined ? '—' : semPar === null ? 'não se aplica' : String(semPar),
      detalhe: 'whatsapp_conversations − deals',
    },
    {
      rotulo: 'Total exibido por /contatos',
      valor: totalContatos === undefined ? '—' : String(totalContatos),
      detalhe: 'deals + conversas sem par',
    },
    {
      rotulo: 'Diferença para contacts',
      valor: diferenca === undefined ? '—' : String(diferenca),
      detalhe: 'contacts − deals',
    },
  ]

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
          const v = contagens[nome]
          const lido = Object.prototype.hasOwnProperty.call(contagens, nome)
          return (
            <div key={nome} className="flex items-start justify-between gap-4 p-4">
              <p className="text-sm text-slate-500 font-mono">{nome}</p>
              <span className="font-mono text-sm text-slate-900 text-right">
                {!lido ? '—' : v === 'sem acesso' ? 'sem acesso' : String(v)}
              </span>
            </div>
          )
        })}
        {linhas.map((l) => (
          <div key={l.rotulo} className="flex items-start justify-between gap-4 p-4">
            <div className="min-w-0">
              <p className="text-sm text-slate-500">{l.rotulo}</p>
              {l.detalhe && <p className="mt-0.5 text-xs text-slate-400">{l.detalhe}</p>}
            </div>
            <span className="font-mono text-sm text-slate-900 text-right">{l.valor}</span>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-500">
        Números são fotografia do instante do carimbo. /contatos cresce com conversas novas, então o
        total muda sozinho.
      </p>
    </section>
  )
}
