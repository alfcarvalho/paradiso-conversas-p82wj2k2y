// ============================================================================
// CARD DE IMPORTAÇÃO DA CARGA R4 (contacts) — em /configurações
// ============================================================================
// Duas etapas: ANALISAR (relatório, nada é escrito) e EXECUTAR (com o resumo
// na tela). O XLSX é lido no navegador com SheetJS — nenhuma linha do arquivo
// vive no projeto. familia_fundadora e faixa_fundadora não são importados
// nesta rodada (ficam para a R6) e o card avisa isso ao usuário.
// ============================================================================

import React, { useRef, useState } from 'react'
import { Upload, CheckCircle, AlertTriangle, Users, FileSpreadsheet, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'
import {
  cargaContactsService,
  lerXlsxContacts,
  type LinhaContacts,
  type RelatorioCarga,
} from '@/services/cargaContacts'

export const CardCargaContacts: React.FC = () => {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [linhas, setLinhas] = useState<LinhaContacts[] | null>(null)
  const [relatorio, setRelatorio] = useState<RelatorioCarga | null>(null)
  const [etapa, setEtapa] = useState<'escolher' | 'analisando' | 'pronto' | 'executando' | 'feito'>(
    'escolher',
  )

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

  const executar = async () => {
    if (!linhas) return
    setEtapa('executando')
    try {
      const rel = await cargaContactsService.executar(linhas)
      setRelatorio(rel)
      setEtapa('feito')
      toast({
        title: 'Carga executada',
        description: `${rel.atualizados} atualizados, ${rel.criados} criados.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Falha ao executar a carga',
        description: err?.message || 'Tente novamente.',
      })
      setEtapa('pronto')
    }
  }

  const recomecar = () => {
    setArquivo(null)
    setLinhas(null)
    setRelatorio(null)
    setEtapa('escolher')
    if (inputRef.current) inputRef.current.value = ''
  }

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
              Importa a aba COL_contacts do arquivo de carga: casa por CPF, depois telefone, depois
              nome. Casou atualiza; não casou cria; sem par fica listado, intocado.
            </p>
          </div>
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
                : 'Executando a carga — gravando alterações e historico…'}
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
                    ? 'Campos escritos: categorias, vinculo_familiar, cpf, email, email_2, sexo, nivel_cadastro e notes — com historico campo a campo (origem "R4 carga v7"). familia_fundadora e faixa_fundadora ficam para a R6.'
                    : ''}
                </p>
              )}
            </div>

            {/* CRIADOS */}
            {relatorio.criados_lista.length > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-700 mb-1">
                  Serão criados ({relatorio.criados_lista.length}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-100">
                  {relatorio.criados_lista.map((c, i) => (
                    <p key={i} className="px-3 py-1.5 text-xs text-slate-700">
                      <span className="text-slate-400 font-mono mr-2">
                        {c.id_provisorio || '—'}
                      </span>
                      {c.nome}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* SEM PAR */}
            {relatorio.sem_par_lista.length > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-700 mb-1">
                  Contatos do banco sem par no arquivo — listados, intocado ({relatorio.sem_par}):
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-100">
                  {relatorio.sem_par_lista.map((s) => (
                    <p key={s.id} className="px-3 py-1.5 text-xs text-slate-700 truncate">
                      {s.nome}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* DIVERGÊNCIAS DE DOMÍNIO */}
            {relatorio.divergencias.length > 0 && (
              <div>
                <p className="text-xs font-bold text-red-800 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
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

            {/* AÇÃO FINAL — só executar com o resumo na tela */}
            {etapa === 'pronto' && (
              <div className="pt-1">
                <Button
                  onClick={executar}
                  className="h-9 px-4 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-lg"
                >
                  <CheckCircle className="w-4 h-4 mr-2" />
                  Confirmar e executar a carga
                </Button>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  A execução grava as alterações com historico campo a campo. Nada é excluído ou
                  arquivado.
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
