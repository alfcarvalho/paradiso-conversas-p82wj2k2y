// ============================================================================
// CARD DE IMPORTAÇÃO DA CARGA R4 (contacts) — em /configurações
// ============================================================================
// Duas etapas: ANALISAR (relatório, nada é escrito) e EXECUTAR (com o resumo
// na tela). O XLSX é lido no navegador com SheetJS — nenhuma linha do arquivo
// vive no projeto. familia_fundadora e faixa_fundadora não são importados
// nesta rodada (ficam para a R6) e o card avisa isso ao usuário.
//
// R4Q — PAINEL DE ESTADO, TRAVA DE VERSÃO E LOTES:
//   • Painel antes do Confirmar: versão do hook em execução (lida em tempo de
//     execução na rota /backend/v1/r4/contacts/estado), total de contacts,
//     criados hoje com origem "importacao" e registros de historico de hoje.
//   • O botão Confirmar SÓ habilita se a versão em execução for a correta.
//   • A execução vai em LOTES de 40 linhas (uma requisição por lote), com
//     contagem por lote, tempo e botão de retomada do lote que falhou.
// ============================================================================

import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Upload,
  CheckCircle,
  AlertTriangle,
  Users,
  FileSpreadsheet,
  Loader2,
  Ban,
  GitCompareArrows,
  ShieldCheck,
  Repeat,
  Phone,
  Activity,
  RotateCcw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import {
  cargaContactsService,
  lerXlsxContacts,
  type LinhaContacts,
  type RelatorioCarga,
  type EstadoR4,
} from '@/services/cargaContacts'

// R5D — TRAVA DE VERSÃO: aceita a versão reportada pelo /estado quando ela é
// R5C ou MAIS NOVA (nunca mais antiga que R5C). Comparação por pares
// (rodada, build): 'R5C 0.0.626' → { r: 'R5C', b: 626 }; a trava abre com
// { r === 'R5C' && b >= 626 } ou com rodada posterior (R5D, R6…).
const VERSAO_MINIMA = { r: 'R5C', b: 626 }
const ROTULO_ESPERADO = 'R5C 0.0.626'
const parseVersaoHook = (v?: string | null) => {
  const m = /([A-Z0-9]+)\s+0\.0\.(\d+)/.exec(String(v || ''))
  return m ? { r: m[1], b: parseInt(m[2], 10) } : null
}
const versaoSuficiente = (v?: string | null) => {
  const p = parseVersaoHook(v)
  if (!p) return false
  if (p.r === VERSAO_MINIMA.r) return p.b >= VERSAO_MINIMA.b
  // R5D — rodada diferente da mínima: o critério é o BUILD (monotônico global,
  // cresce a cada publicação), não uma lista de rodadas — 'R5D' não está na
  // lista antiga e indexOf devolvia -1, travando o botão de novo. Regra:
  // recusa qualquer build anterior ao da mínima (nunca versão mais antiga).
  const buildMinimo = VERSAO_MINIMA.b // 626
  return p.b >= buildMinimo
}
// R5B — LOTE DE 10 LINHAS (tarefa 1): a execução de 19:26 de 05/12 provou
// ~140ms POR OPERAÇÃO DE GRAVAÇÃO — lote 40 ≈ 400 operações ≈ 56s = teto do
// gateway (500 sem gravar). Lote 10 ≈ ~56 operações ≈ 8s, longe do teto;
// 316 linhas ⇒ ~32 lotes. Idempotência do hook (Tarefa 2) inalterada: lote
// reexecutado atualiza de novo, sem duplicar contato nem historico.
const TAMANHO_LOTE = 10

export const CardCargaContacts: React.FC = () => {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [linhas, setLinhas] = useState<LinhaContacts[] | null>(null)
  const [relatorio, setRelatorio] = useState<RelatorioCarga | null>(null)
  const [etapa, setEtapa] = useState<'escolher' | 'analisando' | 'pronto' | 'executando' | 'feito'>(
    'escolher',
  )
  // R4Q — estado do hook em produção
  const [estado, setEstado] = useState<EstadoR4 | null>(null)
  const [estadoErro, setEstadoErro] = useState('')
  // R4Q — progresso da execução em lotes
  const [progresso, setProgresso] = useState<{
    lote: number
    totalLotes: number
    atualizados: number
    criados: number
    tempoMs: number
  } | null>(null)
  const [loteFalhou, setLoteFalhou] = useState<{ lote: number; erro: string } | null>(null)
  const cancelarRef = useRef(false)

  const carregarEstado = useCallback(async () => {
    setEstadoErro('')
    try {
      const est = await cargaContactsService.estado()
      setEstado(est)
    } catch (err: any) {
      setEstado(null)
      setEstadoErro(err?.message || 'Falha ao ler o estado do hook.')
    }
  }, [])

  // Painel de estado: carrega na montagem e a cada 30s enquanto o card existe.
  useEffect(() => {
    carregarEstado()
    const id = setInterval(carregarEstado, 30000)
    return () => clearInterval(id)
  }, [carregarEstado])

  // R4Q — trava de versão calculada no cliente: o hook devolve a versão em
  // execução lida em tempo de execução; o card compara com a esperada.
  // R5D — a comparação passa a ser "R5C 0.0.626 ou mais nova" (nunca mais
  // antiga), porque o hook correto pode ser publicado com build posterior.
  const versaoOk = versaoSuficiente(estado?.versao_hook)

  const escolherArquivo = async (f: File | null) => {
    setRelatorio(null)
    setLinhas(null)
    setEtapa('escolher')
    if (!f) return
    setArquivo(f)
    setEtapa('analisando')
    try {
      const lidas = await lerXlsxContacts(f)
      setLinhas(lidas)
      const rel = await cargaContactsService.analisar(lidas)
      setRelatorio(rel)
      setEtapa('pronto')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Falha ao analisar o arquivo',
        description: err?.message || 'Não foi possível ler a aba COL_contacts.',
      })
      setEtapa('escolher')
      setArquivo(null)
    }
  }

  // R4Q — execução em LOTES: uma requisição por lote (R5B: 10 linhas); se um
  // lote falhar, a execução para, o erro aparece e o botão de retomada refaz
  // APENAS o lote que falhou, da linha inicial à final do lote (idempotente no
  // servidor: rodar duas vezes não duplica). Os contadores do card (Tarefa 2)
  // acumulam só o que ESTA passada aplicou: a retomada zera atualizados/criados
  // e o hook re-reporta o lote inteiro — o que já foi gravado antes do erro é
  // regravado (idempotente), nunca somado duas vezes no progresso.
  const executar = async (aPartirDoLote = 1) => {
    if (!linhas) return
    setEtapa('executando')
    setLoteFalhou(null)
    cancelarRef.current = false
    const totalLotes = Math.max(1, Math.ceil(linhas.length / TAMANHO_LOTE))
    let atualizados = 0
    let criados = 0
    let ultimoRel: RelatorioCarga | null = null
    for (let lote = aPartirDoLote; lote <= totalLotes; lote++) {
      if (cancelarRef.current) break
      try {
        const rel = await cargaContactsService.executarLote(linhas, lote, TAMANHO_LOTE)
        // R5B — Tarefa 2: os contadores do card refletem ESTA passada (a partir
        // do lote retomado). O que os lotes anteriores já gravaram é idempotente
        // no hook e não entra de novo na soma — retomar do lote N refaz só o
        // lote N (janela [início..fim) do arquivo) e a corrida segue adiante.
        atualizados = (lote === aPartirDoLote ? 0 : atualizados) + (rel.atualizados || 0)
        criados = (lote === aPartirDoLote ? 0 : criados) + (rel.criados || 0)
        ultimoRel = rel
        setProgresso({
          lote,
          totalLotes,
          atualizados,
          criados,
          tempoMs: rel.tempo_lote_ms ?? 0,
        })
      } catch (err: any) {
        setLoteFalhou({ lote, erro: err?.message || 'Falha no lote.' })
        toast({
          variant: 'destructive',
          title: `Falha no lote ${lote} de ${totalLotes}`,
          description:
            (err?.message || 'Erro no lote') +
            ' — a execução parou. Use "Retomar do lote ' +
            lote +
            '" para refazer só este lote.',
        })
        setEtapa('pronto')
        return
      }
    }
    if (ultimoRel) setRelatorio({ ...ultimoRel, atualizados, criados })
    setEtapa('feito')
    toast({
      title: 'Carga executada em lotes',
      description: `${atualizados} atualizados, ${criados} criados (${totalLotes} lotes de ${TAMANHO_LOTE}).`,
    })
  }

  const recomecar = () => {
    setArquivo(null)
    setLinhas(null)
    setRelatorio(null)
    setProgresso(null)
    setLoteFalhou(null)
    setEtapa('escolher')
    if (inputRef.current) inputRef.current.value = ''
  }

  const execucaoTravada = relatorio?.casos_escola_trava === true
  const podeConfirmar = versaoOk && !execucaoTravada && etapa === 'pronto' && !!linhas

  return (
    <Card className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-slate-900">Carga de contatos (R4)</p>
            <p className="text-xs text-slate-500">
              Importa a aba COL_contacts do arquivo de carga: casa por CPF, depois telefone (pelo
              número assinante — últimos 8 dígitos, ignora DDI 55 e nono dígito), depois nome. Casou
              atualiza; não casou cria; sem par fica listado, intocado. Telefone repetido em pessoa
              diferente bloqueia a linha.
            </p>
          </div>
        </div>

        {/* R4Q — PAINEL DE ESTADO (antes do Confirmar) */}
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <p className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-slate-500" />
            Estado do servidor (lido em tempo de execução):
          </p>
          {estadoErro ? (
            <p className="text-xs text-red-700">
              {estadoErro}{' '}
              <button onClick={carregarEstado} className="underline font-semibold text-teal-700">
                tentar de novo
              </button>
            </p>
          ) : !estado ? (
            <p className="text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Lendo o estado do hook…
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p
                    className={
                      versaoOk
                        ? 'text-sm font-bold text-teal-700 font-mono'
                        : 'text-sm font-bold text-red-700 font-mono'
                    }
                  >
                    {estado.versao_hook}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    versão do hook em execução (mínima {ROTULO_ESPERADO})
                  </p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-slate-800">{estado.total_contatos}</p>
                  <p className="text-[11px] text-slate-500">contacts no banco</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-slate-800">
                    {estado.criados_importacao_hoje}
                  </p>
                  <p className="text-[11px] text-slate-500">criados hoje (origem importacao)</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-slate-800">{estado.historico_hoje}</p>
                  <p className="text-[11px] text-slate-500">histórico desde 00:00 (UTC-3)</p>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                build <span className="font-mono">{estado.build_hash}</span> · lido às{' '}
                {estado.data_servidor}
                {!versaoOk && (
                  <span className="ml-2 font-semibold text-red-700">
                    Versão ANTIGA em execução — publique o hook novo antes de executar.
                  </span>
                )}
              </p>
            </>
          )}
        </div>

        <div className="mt-3">
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls"
            className="sr-only"
            id="carga-contacts-arquivo"
            aria-label="Selecionar arquivo de carga (.xlsx)"
            onChange={(e) => escolherArquivo(e.target.files?.[0] || null)}
          />
          {etapa === 'escolher' && (
            <Button
              onClick={() => inputRef.current?.click()}
              className="h-9 px-4 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-lg"
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              Escolher arquivo de carga (.xlsx)
            </Button>
          )}
          {(etapa === 'analisando' || etapa === 'executando') && (
            <p className="text-xs text-slate-500 flex items-center gap-2 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {etapa === 'analisando'
                ? 'Lendo o arquivo e reconciliando com o banco…'
                : 'Executando a carga em lotes — gravando alterações e historico…'}
            </p>
          )}
          {arquivo && (etapa === 'pronto' || etapa === 'feito') && (
            <p className="text-xs text-slate-600">
              Arquivo: <span className="font-semibold">{arquivo.name}</span> · {linhas?.length ?? 0}{' '}
              linhas lidas da aba COL_contacts
              <button
                onClick={recomecar}
                className="ml-2 text-teal-700 hover:text-teal-800 underline font-semibold"
              >
                trocar arquivo
              </button>
            </p>
          )}
        </div>

        {relatorio && etapa !== 'escolher' && (
          <div className="mt-3 space-y-3">
            {/* RESUMO */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-xs font-bold text-slate-800 mb-1.5">
                {etapa === 'feito'
                  ? 'Carga executada — resultado final'
                  : 'Relatório da análise (nada foi gravado ainda)'}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                {typeof relatorio.total_contatos_banco === 'number' && (
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <p className="text-lg font-bold text-slate-800">
                      {relatorio.total_contatos_banco}
                    </p>
                    <p className="text-[11px] text-slate-500">contatos no banco</p>
                  </div>
                )}
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-slate-800">{relatorio.total_linhas}</p>
                  <p className="text-[11px] text-slate-500">linhas no arquivo</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-amber-700">{relatorio.atualizados}</p>
                  <p className="text-[11px] text-slate-500">a atualizar</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-teal-700">{relatorio.criados}</p>
                  <p className="text-[11px] text-slate-500">a criar</p>
                </div>
                <div className="rounded-lg bg-white border border-slate-200 p-2">
                  <p className="text-lg font-bold text-slate-800">{relatorio.sem_par}</p>
                  <p className="text-[11px] text-slate-500">sem par no arquivo</p>
                </div>
              </div>
              {etapa === 'feito' && (
                <p className="mt-2 text-[11px] text-slate-500">
                  {relatorio.modo === 'executar'
                    ? 'Campos escritos: categorias, vinculo_familiar, cpf, telefone (phones — dígitos completos), email, email_2, sexo, nivel_cadastro e notes — com historico campo a campo (origem "importacao"). familia_fundadora e faixa_fundadora ficam para a R6.'
                    : ''}
                </p>
              )}

              {/* R4o — CONTAGENS SEPARADAS POR CRITÉRIO DE CASAMENTO */}
              {relatorio.pares_por_criterio && (
                <p className="mt-2 text-[11px] text-slate-600">
                  <span className="font-semibold">Casamentos por critério:</span> CPF{' '}
                  {relatorio.pares_por_criterio.cpf} · telefone{' '}
                  <span className="font-semibold text-teal-700">
                    {relatorio.pares_por_criterio.telefone}
                  </span>{' '}
                  · nome {relatorio.pares_por_criterio.nome}
                  <span className="text-slate-400">
                    {' '}
                    — com a leitura de phones corrigida (R4o), linhas antes "sem par" passam a casar
                    por telefone; a divisão atualizados/sem par pode mudar, mas a lista de criação
                    deve continuar sendo exatamente os 5 nomes esperados.
                  </span>
                </p>
              )}

              {/* CONFERÊNCIA DA ESCOLA (R4h) — números de controle pedidos */}
              {relatorio.resumo &&
                ((relatorio.resumo.conferencia_previsao as string[] | undefined)?.length ?? 0) ===
                  0 && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2.5">
                    <p className="text-xs font-bold text-slate-800 mb-1.5">
                      Conferência da escola (R4h) — 316 linhas · 406 no banco · 189 com CPF · 0
                      bloqueios de telefone repetido · 5 a criar
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                        <p className="text-base font-bold text-slate-800">
                          {Number(relatorio.resumo.linhas_com_cpf ?? 0)}
                        </p>
                        <p className="text-[11px] text-slate-500">linhas com CPF (esperado 189)</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                        <p
                          className={
                            Number(relatorio.resumo.bloqueios_telefone_repetido ?? 0) === 0
                              ? 'text-base font-bold text-teal-700'
                              : 'text-base font-bold text-red-700'
                          }
                        >
                          {Number(relatorio.resumo.bloqueios_telefone_repetido ?? 0)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          bloqueios telefone repetido (esperado 0)
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                        <p
                          className={
                            Number(relatorio.resumo.emails_multi_arroba ?? 0) === 0
                              ? 'text-base font-bold text-teal-700'
                              : 'text-base font-bold text-red-700'
                          }
                        >
                          {Number(relatorio.resumo.emails_multi_arroba ?? 0)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          e-mails com &gt;1 @ na célula (esperado 0)
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                        <p
                          className={
                            relatorio.criados_lista.length === 5
                              ? 'text-base font-bold text-teal-700'
                              : 'text-base font-bold text-red-700'
                          }
                        >
                          {relatorio.criados_lista.length}
                        </p>
                        <p className="text-[11px] text-slate-500">a criar (esperado 5)</p>
                      </div>
                    </div>
                    {((relatorio.resumo.conferencia_previsao as string[] | undefined)?.length ??
                      0) === 0 && (
                      <p className="mt-1.5 text-[11px] text-teal-700 font-semibold">
                        Todos os números de conferência bateram com a previsão da escola.
                      </p>
                    )}
                  </div>
                )}
            </div>

            {/* R4Q — PROGRESSO DA EXECUÇÃO EM LOTES */}
            {(etapa === 'executando' || etapa === 'feito' || progresso) && (
              <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3">
                <p className="text-xs font-bold text-teal-900 mb-1.5 flex items-center gap-1.5">
                  <Loader2
                    className={etapa === 'executando' ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'}
                  />
                  Execução em lotes de {TAMANHO_LOTE} linhas
                  {linhas
                    ? ` (${Math.max(1, Math.ceil(linhas.length / TAMANHO_LOTE))} lotes para ${linhas.length} linhas)`
                    : ''}
                  :
                </p>
                {progresso ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-white border border-teal-200 p-2">
                      <p className="text-lg font-bold text-teal-800">
                        {progresso.lote}/{progresso.totalLotes}
                      </p>
                      <p className="text-[11px] text-slate-500">lote atual / total</p>
                    </div>
                    <div className="rounded-lg bg-white border border-teal-200 p-2">
                      <p className="text-lg font-bold text-slate-800">{progresso.atualizados}</p>
                      <p className="text-[11px] text-slate-500">atualizados no total</p>
                    </div>
                    <div className="rounded-lg bg-white border border-teal-200 p-2">
                      <p className="text-lg font-bold text-slate-800">{progresso.criados}</p>
                      <p className="text-[11px] text-slate-500">criados no total</p>
                    </div>
                    <div className="rounded-lg bg-white border border-teal-200 p-2">
                      <p className="text-lg font-bold text-slate-800">
                        {(progresso.tempoMs / 1000).toFixed(1)}s
                      </p>
                      <p className="text-[11px] text-slate-500">tempo do último lote</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-teal-800">
                    Nenhum lote gravado ainda — o progresso aparece aqui lote a lote.
                  </p>
                )}
                {loteFalhou && (
                  <div className="mt-2 rounded-lg border border-red-200 bg-red-50/60 p-2">
                    <p className="text-xs font-semibold text-red-800">
                      Lote {loteFalhou.lote} falhou: {loteFalhou.erro}
                    </p>
                    <p className="text-[11px] text-red-700">
                      Nada além deste lote foi gravado; o lote é idempotente (rodar duas vezes não
                      duplica contato nem historico).
                    </p>
                    <Button
                      onClick={() => executar(loteFalhou.lote)}
                      className="mt-2 h-8 px-3 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Retomar do lote {loteFalhou.lote}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* CRIADOS — R4o: SEMPRE impresso, mesmo com zero ("0 a criar") */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-1">
                Lista de criação ({relatorio.criados_lista.length} a criar):
              </p>
              {relatorio.criados_lista.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-1.5">
                  <p className="text-xs text-slate-600">
                    0 a criar — nenhuma linha caiu na criação; todo contato do arquivo casou com um
                    contato do banco.
                  </p>
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-100">
                  {relatorio.criados_lista.map((c, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-slate-700">
                      <span className="text-slate-400 font-mono mr-2">
                        {c.id_provisorio || (c as { linha?: string }).linha || '—'}
                      </span>
                      {c.nome || (c as { nome_arquivo?: string }).nome_arquivo || '(sem nome)'}
                      {c.motivos ? <span className="text-amber-700"> — {c.motivos}</span> : null}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* PARES QUE PASSAM A CASAR COM A REGRA NOVA (R4d) */}
            {(relatorio.regra_nova?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-bold text-teal-800 mb-1 flex items-center gap-1.5">
                  <GitCompareArrows className="w-3.5 h-3.5 text-teal-600" />
                  Passam a casar com a regra nova do telefone — últimos 8 dígitos, ignora DDI 55 e
                  nono dígito ({relatorio.regra_nova!.length}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-teal-200 bg-teal-50/40 divide-y divide-teal-100">
                  {relatorio.regra_nova!.map((p, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-teal-900">
                      <span className="text-teal-500 font-mono mr-2">{p.id_provisorio || '—'}</span>
                      <span className="font-semibold">{p.nome_arquivo}</span>
                      <span className="text-teal-700"> → casa com </span>
                      <span className="font-semibold">{p.nome_banco || '(sem nome)'}</span>
                      <span className="font-mono text-teal-600"> ({p.contato_id})</span>
                      <span className="text-teal-600"> — por {p.criterio}</span>
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* TELEMETRIA DE TELEFONE DO BANCO (R4e) */}
            {relatorio.formatos_telefone_banco && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <p className="text-xs font-bold text-slate-800 mb-1.5">
                  Telefones do banco — formato como estavam gravados (R4e):
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <p className="text-lg font-bold text-slate-800">
                      {relatorio.formatos_telefone_banco.so_digitos}
                    </p>
                    <p className="text-[11px] text-slate-500">só dígitos (ex.: 99186091)</p>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <p className="text-lg font-bold text-slate-800">
                      {relatorio.formatos_telefone_banco.formatado}
                    </p>
                    <p className="text-[11px] text-slate-500">formatado (ex.: (61) 98163-7062)</p>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-2">
                    <p className="text-lg font-bold text-slate-800">
                      {relatorio.formatos_telefone_banco.vazio}
                    </p>
                    <p className="text-[11px] text-slate-500">vazio</p>
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Ficaram vazios depois da limpeza (tinha algo gravado, mas sem dígito):{' '}
                  <span className="font-semibold">{relatorio.vazios_pos_limpeza ?? 0}</span>.
                  Comparação sempre pelos últimos 8 dígitos, ignorando DDI 55 e nono dígito.
                </p>
              </div>
            )}

            {/* PARES REPETIDOS — classificação, sem alterar a trava (R4e) */}
            {(relatorio.pares_repetidos?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-bold text-amber-800 mb-1 flex items-center gap-1.5">
                  <Repeat className="w-3.5 h-3.5 text-amber-500" />
                  Telefones repetidos no arquivo — classificação, trava mantida (
                  {relatorio.pares_repetidos!.length}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50/40 divide-y divide-amber-100">
                  {relatorio.pares_repetidos!.map((pr, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-amber-900">
                      <span className="font-mono text-amber-600 mr-2">{pr.chave}</span>
                      {pr.nomes.join(' / ')} —{' '}
                      <span className="font-semibold">
                        {pr.classificacao === 'mesma_pessoa_duas_linhas'
                          ? 'mesma pessoa em duas linhas (uma por filho)'
                          : pr.classificacao === 'duas_pessoas_mesmo_numero'
                            ? 'duas pessoas diferentes compartilhando o número'
                            : 'indeterminado'}
                      </span>
                      <span className="text-amber-600">
                        {' '}
                        (linhas {pr.linhas.map((l) => l.linha).join(', ')})
                      </span>
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* CASOS CONFIRMADOS PELA ESCOLA (CON100 / CON231 / CON256) */}
            {(relatorio.casos_escola?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
                  Casos confirmados pela escola (CON100 · CON231 · CON256):
                </p>
                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {relatorio.casos_escola!.map((c, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-slate-800">
                      <span className="font-mono text-slate-400 mr-2">{c.id_provisorio}</span>
                      <span className="font-semibold">{c.nome || '(sem nome)'}</span>
                      {c.rotulo_banco ? (
                        <>
                          {' '}
                          → {c.rotulo_banco}
                          <span className="font-mono text-slate-500"> ({c.contato_banco})</span>
                        </>
                      ) : null}{' '}
                      —{' '}
                      <span
                        className={
                          c.status === 'bloqueado'
                            ? 'font-semibold text-red-700'
                            : c.status === 'a_criar'
                              ? 'font-semibold text-red-700'
                              : 'font-semibold text-teal-700'
                        }
                      >
                        {c.status === 'a_atualizar'
                          ? 'a atualizar (nunca criar)'
                          : c.status === 'atualizado'
                            ? 'atualizado'
                            : c.status === 'a_criar'
                              ? 'caiu na criação — não executar'
                              : 'BLOQUEADO'}
                      </span>
                      {c.detalhe ? <span className="text-slate-600"> — {c.detalhe}</span> : null}
                    </p>
                  ))}
                </div>
                {(relatorio.casos_escola ?? []).some(
                  (c) => c.status === 'a_criar' || c.status === 'bloqueado',
                ) && (
                  <p className="mt-1.5 text-xs font-semibold text-red-700 flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5 text-red-500" />
                    Execução BLOQUEADA — um caso da escola caiu na criação ou em bloqueio (nunca é
                    para criar CON100/CON231/CON256). Corrija antes de executar.
                  </p>
                )}
              </div>
            )}

            {/* BLOQUEIOS DE TELEFONE REPETIDO */}
            {(relatorio.bloqueios?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-bold text-red-800 mb-1 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-red-500" />
                  Bloqueios — linha parada, NADA criado ({relatorio.bloqueios!.length}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-red-200 bg-red-50/40 divide-y divide-red-100">
                  {relatorio.bloqueios!.map((b, i) => (
                    <div key={i} className="px-3 py-1.5 text-xs text-red-900">
                      <p>
                        <span className="font-mono text-red-500 mr-2">
                          {b.id_provisorio || b.outra_linha || '—'}
                        </span>
                        <span className="font-semibold">{b.nome || '—'}</span>
                        {b.telefone ? <span className="font-mono"> · {b.telefone}</span> : null}
                      </p>
                      {b.nomes_conflitantes && b.nomes_conflitantes.length > 0 && (
                        <p className="text-red-700">
                          Conflito com: {b.nomes_conflitantes.join(' / ')}
                        </p>
                      )}
                      {b.classificacao && (
                        <p className="text-red-700">
                          Classificação:{' '}
                          {b.classificacao === 'mesma_pessoa_duas_linhas'
                            ? 'mesma pessoa em duas linhas (uma por filho)'
                            : b.classificacao === 'duas_pessoas_mesmo_numero'
                              ? 'duas pessoas diferentes compartilhando o número'
                              : b.classificacao === 'indeterminado'
                                ? 'indeterminado'
                                : b.classificacao}
                        </p>
                      )}
                      <p className="text-red-800/90">{b.detalhe}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* COLISÕES — BLOQUEANTE */}
            {(relatorio.colisoes?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-bold text-red-800 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  COLISÕES — duas linhas no mesmo contato do banco, BLOQUEANTE (
                  {relatorio.colisoes!.length}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-red-200 bg-red-50/40 divide-y divide-red-100">
                  {relatorio.colisoes!.map((c, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-red-900">
                      <span className="font-mono text-red-500 mr-2">{c.contato_id}</span>
                      <span className="font-semibold">{c.contato_nome || '(sem nome)'}</span> —{' '}
                      {c.detalhe}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* CONFERÊNCIA COM A PREVISÃO DA ESCOLA (R4e/R4o) */}
            {relatorio.resumo?.conferencia_previsao &&
              (relatorio.resumo.conferencia_previsao as string[]).length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                  <p className="text-xs font-bold text-amber-900 mb-1 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    Fora da previsão da escola (406 no banco · 316 linhas · 189 com CPF · 0
                    bloqueios de telefone repetido · 5 a criar):
                  </p>
                  {(relatorio.resumo.conferencia_previsao as string[]).map((c, i) => (
                    <p key={i} className="text-xs text-amber-900">
                      {c}
                    </p>
                  ))}
                  <p className="mt-1 text-[11px] text-amber-800">
                    Verifique acima onde a diferença está antes de executar.
                  </p>
                </div>
              )}

            {/* SEM PAR */}
            {(relatorio.sem_par_lista?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-700 mb-1">
                  Contatos do banco sem par no arquivo — listados, intocado ({relatorio.sem_par}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-100">
                  {relatorio.sem_par_lista.map((s) => (
                    <p key={s.id} className="px-3 py-1.5 text-xs text-slate-700 truncate">
                      {s.nome_exibicao || s.nome || '(sem nome)'}
                      {s.telefone ? (
                        <span className="text-slate-400 font-mono"> · {s.telefone}</span>
                      ) : null}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* DIVERGÊNCIAS DE DOMÍNIO */}
            {relatorio.divergencias.length > 0 && (
              <div>
                <p className="text-xs font-bold text-red-800 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  Divergências de domínio — valor de origem fora da lista vigente, NÃO acomodado (
                  {relatorio.divergencias.length}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-red-200 bg-red-50/40 divide-y divide-red-100">
                  {relatorio.divergencias.map((d, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-red-900">
                      <span className="font-mono text-red-500 mr-2">{d.id_provisorio || '—'}</span>
                      <span className="font-semibold">{d.nome}</span> — campo{' '}
                      <span className="font-mono">{d.campo}</span>: "{d.valor_origem}" (vigentes:{' '}
                      {d.valores_vigentes})
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* ERROS */}
            {relatorio.erros.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-3 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                <div className="text-xs text-red-900">
                  {relatorio.erros.map((er, i) => (
                    <p key={i}>{er}</p>
                  ))}
                </div>
              </div>
            )}

            {/* AÇÃO FINAL — só executar com o resumo na tela; R4o: trava quando
                um caso da escola caiu na criação ou em bloqueio; R4Q: trava
                também se a versão do hook em execução não for a correta */}
            {etapa === 'pronto' && (
              <div className="pt-1">
                {execucaoTravada && (
                  <p className="mb-2 rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-xs font-semibold text-red-800">
                    Execução BLOQUEADA — caso da escola caiu na criação ou em bloqueio:
                    <br />
                    {(relatorio.casos_escola_trava_motivos || []).map((m, i) => (
                      <span key={i} className="block font-normal">
                        {m}
                      </span>
                    ))}
                  </p>
                )}
                {!versaoOk && (
                  <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs font-semibold text-amber-800">
                    Versão do hook em execução ({estado?.versao_hook || 'desconhecida'}) é mais
                    antiga que a mínima ({ROTULO_ESPERADO}) — o botão fica travado até o hook novo
                    estar no ar.
                  </p>
                )}
                <Button
                  onClick={() => executar(1)}
                  disabled={!podeConfirmar}
                  aria-disabled={!podeConfirmar}
                  className="h-9 px-4 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <CheckCircle className="w-4 h-4 mr-2" />
                  Confirmar e executar a carga
                </Button>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {execucaoTravada
                    ? 'Botão travado — o servidor também recusa (409). NADA será gravado neste estado.'
                    : !versaoOk
                      ? 'Botão travado pela versão do hook — publique o hook novo antes de executar.'
                      : 'A execução vai em lotes de 10 linhas, com historico campo a campo. Nada é excluído ou arquivado; um lote que falhe pode ser retomado sozinho.'}
                </p>
              </div>
            )}
          </div>
        )}

        {etapa === 'feito' && (
          <div className="mt-3 flex items-center gap-2 text-xs text-teal-800">
            <CheckCircle className="w-4 h-4 text-teal-600" />
            Carga concluída. Use "trocar arquivo" para importar outra carga.
          </div>
        )}
      </CardContent>
    </Card>
  )
}
