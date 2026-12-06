// ============================================================================
// BLOCO 2 — COLEÇÕES (Painel técnico)
// ============================================================================
// Mesmo padrão visual do Bloco 1 (BlocoIdentificacao). NÃO carrega automatica-
// mente: a contagem roda só no clique de "Ler contagens". Coleção RESERVA,
// LIXO ou INDEFINIDO com registros fica destacada em âmbar (base parada com
// dados — candidata a triagem antes de qualquer remoção).
// Carimbo de leitura em UTC-3 (REGRAS §10).
// ============================================================================

import { useState } from 'react'
import { contarColecoes } from '@/services/tecnico'
import { COLECOES, type EstadoColecao } from '@/pages/configuracoes/tecnico/catalogoColecoes'

const FUSO = 'America/Sao_Paulo'

const classeSelo: Record<EstadoColecao, string> = {
  ATIVO: 'border-teal-200 bg-teal-50 text-teal-700',
  RESERVA: 'border-slate-200 bg-slate-100 text-slate-600',
  LIXO: 'border-red-200 bg-red-50 text-red-700',
  INDEFINIDO: 'border-amber-200 bg-amber-50 text-amber-800',
}

const classeAlerta = 'bg-amber-50 border-amber-200'

export default function BlocoColecoes() {
  const [contagens, setContagens] = useState<Record<string, number | null>>({})
  const [erros, setErros] = useState<Record<string, string>>({})
  const [lendo, setLendo] = useState(false)
  const [lidoEm, setLidoEm] = useState<string | null>(null)
  const [resumo, setResumo] = useState<string | null>(null)

  const lerContagens = async () => {
    setLendo(true)
    try {
      const resultados = await contarColecoes(COLECOES.map((c) => c.nome))
      const totais: Record<string, number | null> = {}
      const errs: Record<string, string> = {}
      for (const r of resultados) {
        totais[r.nome] = r.total
        if (r.erro) errs[r.nome] = r.erro
      }
      setContagens(totais)
      setErros(errs)

      const comRegistros = resultados.filter((r) => (r.total ?? 0) > 0).length
      const reservaComDados = resultados.filter((r) => {
        const estado = COLECOES.find((c) => c.nome === r.nome)?.estado
        return estado === 'RESERVA' && (r.total ?? 0) > 0
      }).length
      const lixoComDados = resultados.filter((r) => {
        const estado = COLECOES.find((c) => c.nome === r.nome)?.estado
        return estado === 'LIXO' && (r.total ?? 0) > 0
      }).length
      setResumo(
        `${resultados.length} coleções · ${comRegistros} com registros · ${reservaComDados} RESERVA com registros · ${lixoComDados} LIXO com registros`,
      )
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
    ? `Contagens lidas em ${lidoEm} (UTC-3)`
    : 'Contagens ainda não lidas nesta sessão'

  return (
    <section aria-labelledby="bloco-colecoes-titulo" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bloco-colecoes-titulo" className="text-base font-bold text-slate-900">
          Coleções
          <span className="sr-only"> — {carimbo}</span>
        </h2>
        <p className="text-xs text-slate-400">{carimbo}</p>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-500">
          {COLECOES.length} coleções catalogadas (ATIVO, RESERVA, LIXO e INDEFINIDO)
        </p>
        <button
          type="button"
          onClick={lerContagens}
          disabled={lendo}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {lendo ? 'Lendo…' : 'Ler contagens'}
        </button>
      </div>

      {resumo && (
        <p className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
          {resumo}
        </p>
      )}

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {COLECOES.map((c) => {
          const lido = Object.prototype.hasOwnProperty.call(contagens, c.nome)
          const total = contagens[c.nome]
          const erro = erros[c.nome]
          const comRegistros = (total ?? 0) > 0
          const alertar = comRegistros && c.estado !== 'ATIVO'
          return (
            <div
              key={c.nome}
              className={`flex items-start justify-between gap-4 p-4 border ${
                alertar ? classeAlerta : 'border-transparent'
              } ${alertar ? '' : ''}`}
            >
              <div className="min-w-0">
                <p className="font-mono text-sm text-slate-900 break-all">{c.nome}</p>
                {c.nota && <p className="mt-0.5 text-xs text-slate-400">{c.nota}</p>}
                {lido && erro && <p className="mt-0.5 text-xs text-red-600">sem acesso: {erro}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-3 pt-0.5">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${classeSelo[c.estado]}`}
                >
                  {c.estado}
                </span>
                <span className="font-mono text-sm text-slate-900 min-w-[5rem] text-right">
                  {!lido
                    ? '—'
                    : comRegistros && erro
                      ? '—'
                      : total === 0
                        ? '0'
                        : (total ?? 'sem acesso')}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
