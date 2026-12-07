// ============================================================================
// BLOCO 2A — ESCOLAS (Painel técnico)
// ============================================================================
// Plano visual do resíduo de teste (docs/REGRAS.md §21). Recebe a resposta do
// hook de contagens via props e NÃO faz leitura própria.
// ============================================================================

import type { ContagensServidor } from '@/services/tecnico'

const FUSO = 'America/Sao_Paulo'

interface Props {
  dados: ContagensServidor
}

const CHAVES_ESCOLA: Array<{ chave: string; rotulo: string }> = [
  { chave: 'contacts', rotulo: 'contatos' },
  { chave: 'students', rotulo: 'alunos' },
  { chave: 'deals', rotulo: 'negociações' },
  { chave: 'enrollments', rotulo: 'matrículas' },
]

const numero = (v: number | null | undefined): string => {
  if (typeof v !== 'number' || Number.isNaN(v)) return 'não medido'
  return String(v)
}

export default function BlocoEscolas({ dados }: Props) {
  return (
    <section aria-labelledby="bloco-escolas-titulo" className="space-y-3">
      <h2 id="bloco-escolas-titulo" className="text-base font-bold text-slate-900">
        Escolas
      </h2>
      <p className="text-xs text-slate-500">
        O sistema opera como escola única. A outra escola é resíduo de teste.
      </p>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {dados.times.map((t) => {
          const ativo = dados.timeAtivo?.id === t.id
          const valores = CHAVES_ESCOLA.map((c) => t.contagens[c.chave])
          const medidas = valores.filter((v) => typeof v === 'number')
          const temDado = medidas.some((v) => (v as number) > 0)
          const todasZero = medidas.length === CHAVES_ESCOLA.length && !temDado
          return (
            <div
              key={t.id}
              className={`p-4 space-y-2 ${!ativo && temDado ? 'border-l-4 border-red-400' : ''}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-900">{t.nome || '(sem nome)'}</p>
                <span className="font-mono text-[11px] text-slate-400">{t.id}</span>
                {ativo && (
                  <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700">
                    escola ativa
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                criada em{' '}
                {t.criadoEm
                  ? new Date(t.criadoEm).toLocaleString('pt-BR', {
                      timeZone: FUSO,
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }) + ' (UTC-3)'
                  : 'não medido'}
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                {CHAVES_ESCOLA.map((c, i) => (
                  <span
                    key={c.chave}
                    className={valores[i] == null ? 'text-slate-400' : 'text-slate-700'}
                  >
                    {c.rotulo}: <span className="font-mono">{numero(valores[i])}</span>
                  </span>
                ))}
              </div>
              {!ativo && todasZero && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                  sem movimento — candidata a LIXO; não remover sem confirmação
                </p>
              )}
              {!ativo && temDado && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                  tem dados — REATRIBUIR, não excluir
                </p>
              )}
            </div>
          )
        })}
        {dados.times.length === 0 && (
          <div className="p-4 text-sm text-slate-500">Nenhum time devolvido pela rota.</div>
        )}
      </div>

      {dados.usuariosSemTime != null && (
        <p
          className={`rounded-lg border p-3 text-xs ${
            dados.usuariosSemTime > 0
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          Usuários sem vínculo com time: {dados.usuariosSemTime}
        </p>
      )}

      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
        Nada é apagado por esta tela. Exclusão exige rodada própria, com backup verificado e
        confirmação nominal.
      </div>
    </section>
  )
}
