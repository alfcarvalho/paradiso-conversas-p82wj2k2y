// ============================================================================
// BLOCO 2A — ESCOLAS (Painel técnico)
// ============================================================================
// Plano visual do resíduo de teste (docs/REGRAS.md §21). Recebe a resposta do
// hook de contagens via props e NÃO faz leitura própria.
//
// Medição por escola (07/12): vive em colecoes[].medida — { noTimeAtivo,
// outroTime, semTime } — lida por nome do time exibido. Coleções medidas:
// contacts, students, deals, enrollments (quatro do bloco). null nunca vira
// zero: aparece "não medido". "sem escola" é cadastro incompleto, nunca
// contagem de outra escola. O topo do bloco mostra o time ativo (nome e id)
// devolvido pela rota; timeAtivo null exibe o motivo em caixa âmbar, e
// medidaErro de cada coleção vira caixa vermelha abaixo do respectivo time.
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

      {dados.timeAtivo === null && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Time ativo não determinado: a rota não devolveu timeAtivo.
        </p>
      )}
      {dados.timeAtivo !== null && 'motivo' in dados.timeAtivo && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Time ativo não determinado: {dados.timeAtivo.motivo}
        </p>
      )}
      {dados.timeAtivo !== null && 'id' in dados.timeAtivo && (
        <p className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
          Time ativo: <span className="font-semibold">{dados.timeAtivo.nome || '(sem nome)'}</span>{' '}
          <span className="font-mono text-slate-400">{dados.timeAtivo.id}</span>
        </p>
      )}

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {dados.times.map((t) => {
          const ativo =
            dados.timeAtivo !== null && 'id' in dados.timeAtivo && dados.timeAtivo.id === t.id
          const medida = CHAVES_ESCOLA.map((c) => {
            const col = dados.colecoes.find((x) => x.nome === c.chave)
            // "sem escola" é cadastro incompleto, não pertence a outra escola.
            return {
              rotulo: c.rotulo,
              noTimeAtivo: col?.medida?.noTimeAtivo ?? null,
              outroTime: col?.medida?.outroTime ?? null,
              semTime: col?.medida?.semTime ?? null,
              medidaErro: col?.medidaErro ?? null,
            }
          })
          const medidas = medida.filter((m) => m.noTimeAtivo !== null || m.outroTime !== null)
          const temDado = medidas.some((m) => (m.outroTime ?? 0) > 0)
          const todasZero =
            medidas.length === CHAVES_ESCOLA.length &&
            !medidas.some((m) => (m.noTimeAtivo ?? 0) > 0) &&
            !temDado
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
                {medida.map((m) => (
                  <span
                    key={m.rotulo}
                    className={
                      m.noTimeAtivo === null && m.outroTime === null
                        ? 'text-slate-400'
                        : 'text-slate-700'
                    }
                  >
                    {m.rotulo}:{' '}
                    <span className="font-mono">
                      {numero(m.noTimeAtivo)} no time ativo · {numero(m.outroTime)} em outro time ·{' '}
                      {numero(m.semTime)} sem escola
                    </span>
                  </span>
                ))}
              </div>
              {(() => {
                // Diagnóstico (07/12): quando a medição de contacts não saiu, o
                // debug bruto da rota explica por quê — campo detectado, nº lidos,
                // amostra crua dos valores e, desde a rodada do CAMPO_TIME
                // (07/12, tarde), chaves do 1º registro, contagem direta pelo
                // campo declarado, presença no payload e diagnóstico textual.
                // Não contém dado de pessoa.
                const colContacts = dados.colecoes.find((x) => x.nome === 'contacts')
                if (colContacts?.medida !== null || !colContacts?.debug) return null
                const dep = colContacts.debug
                return (
                  <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-700">
                    {JSON.stringify(
                      {
                        ...dep,
                        chaves: dep.chaves ?? [],
                        direto: dep.direto ?? null,
                        campoNoPayload: dep.campoNoPayload ?? null,
                        diagnostico: dep.diagnostico ?? '',
                      },
                      null,
                      2,
                    )}
                  </pre>
                )
              })()}
              <p className="text-xs text-slate-500">
                Sem escola é cadastro incompleto, nunca pertence a outra escola.
              </p>
              {medida
                .filter((m) => m.medidaErro)
                .map((m) => (
                  <p
                    key={'erro-' + m.rotulo}
                    className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800"
                  >
                    {m.rotulo}: erro de medição — {m.medidaErro}
                  </p>
                ))}
              {!ativo && todasZero && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                  sem movimento — candidata a LIXO; não remover sem confirmação nominal
                </p>
              )}
              {!ativo && temDado && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                  tem dados — conferir antes de excluir; dado de pessoa pode ser reatribuição, não
                  exclusão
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
