// ============================================================================
// CARD "SAÚDE DA PUBLICAÇÃO" — /configurações (R5A, tarefa 4)
// ============================================================================
// Teste de fumaça pós-publicação: chama as rotas críticas do backend e mostra
// o status de cada uma, visível na tela (não só em log). Uma publicação com
// qualquer rota em erro é FALHA de publicação — o cabeçalho do card resume.
//
// Nenhuma rota aqui grava dados: criação de backup SÓ checa disponibilidade
// (o servidor responde 401/400 sem escrita — nunca criamos backup por aqui) e
// a análise da carga roda em modo analisar (sem payload = leitura do estado).
// ============================================================================

import { useEffect, useState } from 'react'
import { Activity, CheckCircle, XCircle, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import pb from '@/lib/pocketbase/client'
import { VERSAO_FRONTEND } from '@/lib/versao'

interface ResultadoRota {
  nome: string
  metodo: string
  rota: string
  status: number | 'erro'
  ok: boolean
  detalhe: string
  ms: number
}

/** GET autenticado via pb.send — retorna status ou 'erro' sem lançar. */
const pedir = async (
  nome: string,
  metodo: 'GET' | 'POST',
  rota: string,
  body?: unknown,
): Promise<ResultadoRota> => {
  const t0 = performance.now()
  try {
    const resp = await fetch(`${pb.baseUrl}${rota}`, {
      method: metodo,
      headers: {
        Authorization: pb.authStore.token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const ms = Math.round(performance.now() - t0)
    // Análise da carga sem linhas: o hook responde 200 (leitura do estado,
    // zero linhas processadas) — nunca grava. 4xx = rota viva mas recusando
    // o payload; tratamos 200 como OK e demais como falha reportada.
    let detalhe = ''
    if (resp.status !== 204) {
      try {
        const json = await resp.json()
        detalhe =
          json?.versao_hook ||
          json?.error ||
          json?.message ||
          (json?.backups ? `${json.backups.length} backup(s)` : '')
      } catch (_) {
        detalhe = ''
      }
    }
    // R4R — 403 numa COLEÇÃO do fumaça é regra de acesso (null = só
    // superuser no PocketBase), distinto de 400 (schema) e de rota ausente.
    // Só muda o TEXTO: qualquer status ≠ 200 segue marcando falha.
    if (resp.status === 403 && rota.startsWith('/api/collections/')) {
      detalhe = 'bloqueado por regra de acesso (403)'
    }
    return { nome, metodo, rota, status: resp.status, ok: resp.ok, detalhe, ms }
  } catch (err: any) {
    const ms = Math.round(performance.now() - t0)
    return {
      nome,
      metodo,
      rota,
      status: 'erro',
      ok: false,
      detalhe: err?.message || 'falha de rede',
      ms,
    }
  }
}

export const CardSaudePublicacao: React.FC = () => {
  const [resultados, setResultados] = useState<ResultadoRota[] | null>(null)
  const [rodando, setRodando] = useState(false)
  const [quando, setQuando] = useState('')
  const [versaoBackend, setVersaoBackend] = useState('')

  const rodar = async () => {
    setRodando(true)
    const finais: ResultadoRota[] = []
    // 1. Estado do servidor (R4) — GET (R5A corrigiu o método); devolve
    //    versao_hook/build_hash do backend para comparação com o frontend.
    const estado = await pedir('Estado do servidor (R4)', 'GET', '/backend/v1/r4/contacts/estado')
    if (estado.detalhe) setVersaoBackend(estado.detalhe)
    finais.push(estado)
    // 2. Criação de backup — SÓ disponibilidade da rota: POST sem corpo
    //    devolve 400/401 do próprio hook (nenhum backup é criado aqui).
    const backup = await pedir(
      'Criação de backup (disponibilidade)',
      'POST',
      '/backend/v1/backup/criar',
    )
    finais.push({
      ...backup,
      ok: backup.status === 400 || backup.status === 401 || backup.ok,
      detalhe:
        backup.ok || backup.status === 400 || backup.status === 401
          ? 'rota disponível' + (backup.detalhe ? ` (${backup.detalhe})` : '')
          : backup.detalhe || 'rota indisponível',
    })
    // 3. Análise da carga — modo analisar SEM linhas: leitura, nada grava.
    finais.push(
      await pedir('Análise da carga (sem gravar)', 'POST', '/backend/v1/r4/contacts/reconciliar', {
        linhas: [],
        modo: 'analisar',
      }),
    )
    // 4-7. Coleções críticas — leitura de 1 registro por coleção, com a MESMA
    //      consulta de listagem do painel Estado (sort=-created). Foi essa
    //      ordenação que devolveu 400 quando o campo "created" da coleção
    //      historico não existia (corrigido pela migration 0160) — uma
    //      listagem vazia mas com sort inválido quebra igual, então o teste
    //      precisa ordenar para reproduzir o caso. Somente leitura.
    //      (R4R) 403 numa coleção aparece como "bloqueado por regra de acesso
    //      (403)" — a migration 0161 liberou a leitura do historico para
    //      autenticados; 400 continua indicando problema de schema/campo.
    for (const colecao of ['historico', 'contacts', 'students', 'enrollments']) {
      const r = await pedir(
        `Coleção ${colecao}`,
        'GET',
        `/api/collections/${colecao}/records?perPage=1&sort=-created`,
      )
      finais.push(r)
    }
    setResultados(finais)
    setQuando(new Date().toLocaleString('pt-BR'))
    setRodando(false)
  }

  useEffect(() => {
    rodar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const falhas = resultados?.filter((r) => !r.ok).length ?? 0
  const prontos = resultados && !rodando
  const geral = !prontos ? 'rodando' : falhas === 0 ? 'verde' : 'falha'

  return (
    <Card className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              geral === 'falha' ? 'bg-red-600' : geral === 'verde' ? 'bg-teal-600' : 'bg-slate-400'
            }`}
          >
            <Activity className="w-5 h-5 text-white" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-slate-900">Saúde da publicação</p>
            <p className="text-xs text-slate-500">
              Teste de fumaça das rotas críticas após cada publicação. Qualquer rota em erro ={' '}
              <span className="font-semibold">FALHA de publicação</span>.
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Frontend: <span className="font-mono">{VERSAO_FRONTEND}</span>
              {versaoBackend && (
                <>
                  {' · Backend: '}
                  <span className="font-mono">{versaoBackend}</span>
                  {versaoBackend.startsWith(VERSAO_FRONTEND.split(' ')[0]) ? (
                    <span className="text-teal-600 font-semibold"> · mesmo prefixo de versão</span>
                  ) : (
                    <span className="text-slate-600 font-semibold">
                      {' '}
                      · as versões exibidas medem coisas diferentes (o frontend mostra a constante
                      declarada em código, não a do build publicado)
                    </span>
                  )}
                </>
              )}
            </p>
          </div>
          <Button
            onClick={rodar}
            disabled={rodando}
            variant="outline"
            aria-label="Reexecutar teste de fumaça"
            className="h-8 px-2.5 text-xs font-semibold rounded-lg disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rodando ? 'animate-spin' : ''}`} />
            <span className="ml-1.5 hidden sm:inline">Reexecutar</span>
          </Button>
        </div>

        <div className="mt-3">
          {rodando && (
            <p className="text-xs text-slate-500 py-2 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Testando as rotas críticas…
            </p>
          )}
          {prontos && (
            <div
              role="status"
              className={`rounded-xl border p-3 text-xs font-semibold ${
                geral === 'verde'
                  ? 'border-teal-200 bg-teal-50/60 text-teal-800'
                  : 'border-red-200 bg-red-50/60 text-red-800'
              }`}
            >
              {geral === 'verde'
                ? `PUBLICAÇÃO SAUDÁVEL — todas as ${resultados!.length} rotas responderam. Verificado em ${quando}.`
                : `PUBLICAÇÃO FALHA — ${falhas} de ${resultados!.length} rotas em erro. Verificado em ${quando}.`}
            </div>
          )}
          <ul className="mt-2 divide-y divide-slate-100">
            {resultados?.map((r) => (
              <li key={r.rota + r.metodo} className="flex items-start gap-3 py-2 px-1">
                {r.ok ? (
                  <CheckCircle className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" aria-hidden />
                ) : (
                  <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" aria-hidden />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-slate-800">
                    {r.nome}{' '}
                    <span className="font-normal text-slate-400">
                      ({r.metodo} {r.rota})
                    </span>
                  </p>
                  {r.detalhe && <p className="text-[11px] text-slate-500 break-all">{r.detalhe}</p>}
                </div>
                <span
                  className={`text-xs font-mono shrink-0 ${
                    r.ok ? 'text-teal-700' : 'text-red-600'
                  }`}
                >
                  {r.status} · {r.ms}ms
                </span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}
