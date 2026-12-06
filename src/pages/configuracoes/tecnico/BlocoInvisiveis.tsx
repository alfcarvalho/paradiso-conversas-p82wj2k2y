// ============================================================================
// BLOCO 4 — REGISTROS INVISÍVEIS (Painel técnico)
// ============================================================================
// Leitura MANUAL (botão "Ler invisíveis"). Usa contarComFiltro de tecnico.ts.
// Validação obrigatória: se o filtro de phones devolver 0 ou total == total de
// contacts, a linha aparece como "não confiável" com o aviso do campo phones —
// NÃO inventar outro filtro sem reportar.
// Linhas com valor > 0 ganham fundo âmbar, exceto as de total.
// Carimbo de leitura em UTC-3 (REGRAS §10).
// ============================================================================

import { useState } from 'react'
import { contarComFiltro, contarHistorico } from '@/services/tecnico'

const FUSO = 'America/Sao_Paulo'

export default function BlocoInvisiveis() {
  const [totalContacts, setTotalContacts] = useState<number | null>(null)
  const [comTelefone, setComTelefone] = useState<number | null>(null)
  const [semTelefone, setSemTelefone] = useState<number | null>(null)
  const [excluidos, setExcluidos] = useState<number | null>(null)
  const [histTotal, setHistTotal] = useState<number | null>(null)
  const [histHoje, setHistHoje] = useState<number | null>(null)
  const [histFiltro, setHistFiltro] = useState<string>('')
  const [lendo, setLendo] = useState(false)
  const [lidoEm, setLidoEm] = useState<string | null>(null)

  const lerInvisiveis = async () => {
    setLendo(true)
    try {
      const [total, com, excl, hist] = await Promise.all([
        contarComFiltro('contacts', ''),
        contarComFiltro('contacts', 'phones != ""'),
        contarComFiltro('contacts', 'deleted = true'),
        contarHistorico(),
      ])
      setTotalContacts(total)
      setComTelefone(com)
      setExcluidos(excl)
      setSemTelefone(total !== null && com !== null ? total - com : null)
      setHistTotal(hist.total)
      setHistHoje(hist.hoje)
      setHistFiltro(hist.filtroUsado)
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
    : 'Registros invisíveis ainda não lidos nesta sessão'

  // Validação obrigatória (b): filtro de phones suspeito se 0 ou == total.
  const phonesSuspeito =
    comTelefone === 0 || (comTelefone !== null && comTelefone === totalContacts)

  const classeLinha = (v: number | null, ehTotal: boolean): string =>
    v !== null && !ehTotal && v > 0 ? 'bg-amber-50 border-amber-200' : 'border-transparent'

  return (
    <section aria-labelledby="bloco-invisiveis-titulo" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bloco-invisiveis-titulo" className="text-base font-bold text-slate-900">
          Registros invisíveis
          <span className="sr-only"> — {carimbo}</span>
        </h2>
        <p className="text-xs text-slate-400">{carimbo}</p>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-500">
          Registros que existem no banco e não aparecem na tela — leitura só no clique.
        </p>
        <button
          type="button"
          onClick={lerInvisiveis}
          disabled={lendo}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {lendo ? 'Lendo…' : 'Ler invisíveis'}
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {/* (a) — total de contacts (linha de total, sem âmbar) */}
        <div className="flex items-start justify-between gap-4 p-4">
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Contatos (total da coleção)</p>
            <p className="mt-0.5 text-xs text-slate-400">base das linhas abaixo</p>
          </div>
          <span className="font-mono text-sm text-slate-900 text-right">
            {totalContacts === null ? '—' : String(totalContacts)}
          </span>
        </div>

        {/* (a) — deleted = true */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(excluidos, false)}`}
        >
          <p className="text-sm text-slate-500">Contatos com deleted = true</p>
          <span className="font-mono text-sm text-slate-900 text-right">
            {excluidos === null ? '—' : String(excluidos)}
          </span>
        </div>

        {/* (b) — phones != "" com validação obrigatória */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(comTelefone, false)}`}
        >
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Contatos com telefone preenchido</p>
            {phonesSuspeito ? (
              <p className="mt-0.5 text-xs text-amber-700">
                campo phones não responde ao filtro aplicado — número exibido como não confiável
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-400">filtro: phones != ""</p>
            )}
          </div>
          <span className="font-mono text-sm text-right">
            {comTelefone === null
              ? '—'
              : phonesSuspeito
                ? `${comTelefone} (não confiável)`
                : String(comTelefone)}
          </span>
        </div>

        {/* (c) — sem telefone */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(semTelefone, false)}`}
        >
          <p className="text-sm text-slate-500">Contatos sem telefone</p>
          <span className="font-mono text-sm text-slate-900 text-right">
            {semTelefone === null ? '—' : String(semTelefone)}
          </span>
        </div>

        {/* (d) — histórico: total e hoje, com o filtro usado visível */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(histTotal, true)}`}
        >
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Histórico: total</p>
            <p className="mt-0.5 text-xs text-slate-400">sem filtro</p>
          </div>
          <span className="font-mono text-sm text-slate-900 text-right">
            {histTotal === null ? '—' : String(histTotal)}
          </span>
        </div>
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(histHoje, false)}`}
        >
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Histórico: hoje</p>
            {histFiltro && <p className="mt-0.5 text-xs text-slate-400">{histFiltro}</p>}
          </div>
          <span className="font-mono text-sm text-slate-900 text-right">
            {histHoje === null ? '—' : String(histHoje)}
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Registro invisível é registro que existe e não aparece na tela. Contato sem telefone e
        contato excluído entram nos dois casos.
      </p>
    </section>
  )
}
