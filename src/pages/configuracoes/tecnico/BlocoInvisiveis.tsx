// ============================================================================
// BLOCO 4 — REGISTROS INVISÍVEIS (Painel técnico)
// ============================================================================
// Leitura MANUAL (botão "Ler invisíveis"), nunca automática. Usa lerContagens()
// (rota de servidor /backend/v1/tecnico/contagens, somente leitura): contatos
// total, sem telefone, com deleted e sem escola; histórico total e hoje, com a
// janela escrita em texto vindo do servidor. null aparece como "não medido",
// nunca zero. Linhas com valor > 0 ganham fundo âmbar, exceto as de total.
// Carimbo de leitura em UTC-3 (REGRAS §10).
// ============================================================================

import { useState } from 'react'
import { lerContagens, type ContagensServidor } from '@/services/tecnico'

const FUSO = 'America/Sao_Paulo'

export default function BlocoInvisiveis() {
  const [dados, setDados] = useState<ContagensServidor | null>(null)
  const [lendo, setLendo] = useState(false)
  const [lidoEm, setLidoEm] = useState<string | null>(null)

  const lerInvisiveis = async () => {
    setLendo(true)
    try {
      const r = await lerContagens()
      setDados(r.ok ? r : null)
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

  const contacts = dados?.colecoes.find((c) => c.nome === 'contacts') ?? null
  const totalContacts = contacts?.total ?? null
  const medidaContacts = contacts?.medida ?? null
  const extras = contacts?.extras ?? null
  const semTelefone = extras?.semTelefone ?? null
  const comDeleted = extras?.comDeleted ?? null
  const semEscola = medidaContacts?.semTime ?? null

  const historico = dados?.historico ?? null
  const histHoje = historico?.hoje ?? null
  const janela = historico?.janelaHoje ?? null

  const classeLinha = (v: number | null): string =>
    v !== null && v > 0 ? 'bg-amber-50 border-amber-200' : 'border-transparent'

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
          <span
            className={`font-mono text-sm text-right ${
              totalContacts === null ? 'text-slate-400' : 'text-slate-900'
            }`}
          >
            {!dados ? '—' : totalContacts === null ? 'não medido' : String(totalContacts)}
          </span>
        </div>

        {/* (a) — deleted = true */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(comDeleted)}`}
        >
          <p className="text-sm text-slate-500">Contatos com deleted = true</p>
          <span
            className={`font-mono text-sm text-right ${
              comDeleted === null ? 'text-slate-400' : 'text-slate-900'
            }`}
          >
            {!dados ? '—' : comDeleted === null ? 'não medido' : String(comDeleted)}
          </span>
        </div>

        {/* (b) — sem telefone, medido no servidor (campo phones é json) */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(semTelefone)}`}
        >
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Contatos sem telefone</p>
            <p className="mt-0.5 text-xs text-slate-400">
              contagem feita no servidor, registro a registro; campo phones é json
            </p>
          </div>
          <span
            className={`font-mono text-sm text-right ${
              semTelefone === null ? 'text-slate-400' : 'text-slate-900'
            }`}
          >
            {!dados ? '—' : semTelefone === null ? 'não medido' : String(semTelefone)}
          </span>
        </div>

        {/* (c) — sem escola (cadastro incompleto, nunca pertence a outra escola) */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(semEscola)}`}
        >
          <p className="text-sm text-slate-500">Contatos sem escola</p>
          <span
            className={`font-mono text-sm text-right ${
              semEscola === null ? 'text-slate-400' : 'text-slate-900'
            }`}
          >
            {!dados ? '—' : semEscola === null ? 'não medido' : String(semEscola)}
          </span>
        </div>

        {/* (d) — histórico: hoje, com a janela escrita em texto vindo do servidor */}
        <div
          className={`flex items-start justify-between gap-4 p-4 border ${classeLinha(histHoje)}`}
        >
          <div className="min-w-0">
            <p className="text-sm text-slate-500">Histórico: hoje</p>
            {janela ? (
              <p className="mt-0.5 text-xs text-slate-400">{janela}</p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-400">janela não informada pelo servidor</p>
            )}
          </div>
          <span
            className={`font-mono text-sm text-right ${
              histHoje === null ? 'text-slate-400' : 'text-slate-900'
            }`}
          >
            {!dados ? '—' : histHoje === null ? 'não medido' : String(histHoje)}
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Registro invisível é registro que existe e não aparece na tela. Contato sem telefone,
        contato excluído e contato sem escola entram nos dois casos — sem escola é cadastro
        incompleto, nunca pertence a outra escola.
      </p>
    </section>
  )
}
