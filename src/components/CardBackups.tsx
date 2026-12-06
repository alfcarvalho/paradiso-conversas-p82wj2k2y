// ============================================================================
// CARD "BACKUPS DO BANCO" — /configurações (R4, entrega 2)
// ============================================================================
// Lista com rolagem de altura fixa, ordenada por data decrescente, com:
//   - Baixar (rota existente /backend/v1/backup/baixar/{nome}, intocada);
//   - Excluir por item e seleção múltipla (rota nova /backend/v1/backup/excluir);
//   - TRAVA DOS 5: os 5 backups mais recentes são permanentemente protegidos —
//     sem opção de excluir na UI e RECUSADOS pelo backend a cada requisição;
//   - exclusão exige confirmar o NOME do arquivo no aviso;
//   - cada exclusão gera registro em historico (feito no servidor).
//
// Nenhum backup é excluído por esta rodada — o mecanismo é construído, não
// exercido. O índice dos 5 protegidos vem do índice da lista decrescente.
// ============================================================================

import React, { useMemo, useRef, useState } from 'react'
import {
  RefreshCw,
  Save,
  Trash2,
  AlertTriangle,
  CheckCircle,
  Loader2,
  ShieldCheck,
  DatabaseBackup,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import {
  backupService,
  dataDoNomeBackup,
  dataLegivelBackup,
  tamanhoLegivel,
  type BackupArquivo,
} from '@/services/backupService'
import { excluirBackup } from '@/services/cargaContacts'
import pb from '@/lib/pocketbase/client'

interface AlvoExclusao {
  arquivos: string[]
}

export const CardBackups: React.FC = () => {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [backups, setBackups] = useState<BackupArquivo[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [baixando, setBaixando] = useState('')
  // R5A — botão de criar backup restaurado: some NUNCA mais. Erro de rede/404
  // vira mensagem visível, não desaparecimento silencioso do controle.
  const [criando, setCriando] = useState(false)
  const [erroCriacao, setErroCriacao] = useState('')
  const [selecao, setSelecao] = useState<Set<string>>(new Set())
  const [alvo, setAlvo] = useState<AlvoExclusao | null>(null)
  const [confirmacao, setConfirmacao] = useState('')
  const [excluindo, setExcluindo] = useState(false)
  const [erroConfirm, setErroConfirm] = useState('')

  const carregar = async () => {
    setCarregando(true)
    setErro('')
    try {
      const lista = await backupService.lista()
      setBackups(lista)
      setSelecao(new Set())
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível carregar a lista de backups.')
      setBackups([])
    } finally {
      setCarregando(false)
    }
  }

  React.useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const protegidos = useMemo(() => new Set(backups.slice(0, 5).map((b) => b.arquivo)), [backups])
  const selecionadosProtegidos = useMemo(
    () => Array.from(selecao).filter((a) => protegidos.has(a)),
    [selecao, protegidos],
  )
  const selecionadosExcluiveis = useMemo(
    () => Array.from(selecao).filter((a) => !protegidos.has(a)),
    [selecao, protegidos],
  )

  // ---------------------------------------------------------------- handlers
  const alternar = (arquivo: string) => {
    setSelecao((prev) => {
      const novo = new Set(prev)
      if (novo.has(arquivo)) novo.delete(arquivo)
      else novo.add(arquivo)
      return novo
    })
  }

  const pedirExclusao = (arquivos: string[]) => {
    setAlvo({ arquivos })
    setConfirmacao('')
    setErroConfirm('')
  }

  const pedirExclusaoMultipla = () => {
    const alvos = selecionadosExcluiveis
    if (!alvos.length) return
    pedirExclusao(alvos)
  }

  const handleBaixarBackup = async (arquivo: string) => {
    setBaixando(arquivo)
    try {
      await backupService.baixar(arquivo)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Falha ao baixar o backup',
        description: err?.message || 'Tente novamente.',
      })
    } finally {
      setBaixando('')
    }
  }

  // R5A — criar backup: botão sempre visível; falha vira mensagem clara
  // (nunca some por erro de rede/404). Não grava em dados: só o zip de backup.
  const criarBackup = async () => {
    setCriando(true)
    setErroCriacao('')
    try {
      const r = await backupService.gerar()
      toast({
        title: 'Backup criado',
        description: `${r.arquivo} (${tamanhoLegivel(r.tamanho_bytes)}) — disponível na lista.`,
      })
      await carregar()
    } catch (err: any) {
      const msg =
        err?.message ||
        'A rota de criação de backup não respondeu. Tente novamente ou gere o backup pelo painel do servidor.'
      setErroCriacao(msg)
      toast({
        variant: 'destructive',
        title: 'Falha ao criar backup',
        description: msg,
      })
    } finally {
      setCriando(false)
    }
  }

  const confirmarExclusao = async () => {
    if (!alvo) return
    setExcluindo(true)
    setErroConfirm('')
    const falhas: string[] = []
    for (const arquivo of alvo.arquivos) {
      try {
        await excluirBackup(arquivo)
      } catch (err: any) {
        falhas.push(`${arquivo}: ${err?.message || 'falha'}`)
      }
    }
    setExcluindo(false)
    setAlvo(null)
    setSelecao(new Set())
    if (falhas.length) {
      setErroConfirm(falhas.join(' · '))
      toast({
        variant: 'destructive',
        title: falhas.length === alvo.arquivos.length ? 'Nada excluído' : 'Exclusão parcial',
        description: falhas.join(' · '),
      })
    } else {
      toast({
        title: 'Backup(s) excluído(s)',
        description: `${alvo.arquivos.length} arquivo(s) — registrado em historico.`,
      })
      await carregar()
    }
  }

  // ------------------------------------------------------------------ render
  return (
    <Card className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
            <Save className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-slate-900">Backups do banco</p>
            <p className="text-xs text-slate-500 max-w-prose leading-relaxed">
              Os 5 mais recentes são permanentemente protegidos — a exclusão só é permitida a partir
              do sexto. Toda exclusão exige confirmar o nome do arquivo.
            </p>
          </div>
          <Button
            onClick={criarBackup}
            disabled={criando}
            aria-label="Criar backup do banco agora"
            className="h-8 px-3 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-lg disabled:opacity-50 shrink-0"
          >
            {criando ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <DatabaseBackup className="w-3.5 h-3.5" />
            )}
            <span className="ml-1.5 hidden sm:inline">{criando ? 'Criando…' : 'Criar backup'}</span>
          </Button>
          <Button
            onClick={carregar}
            disabled={carregando}
            variant="outline"
            aria-label="Atualizar lista de backups"
            className="h-8 px-2.5 text-xs font-semibold rounded-lg disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
            <span className="ml-1.5 hidden sm:inline">Atualizar</span>
          </Button>
        </div>

        {erroCriacao && (
          <div
            role="alert"
            className="mt-2 rounded-xl border border-red-200 bg-red-50/60 p-3 text-xs font-semibold text-red-800"
          >
            {erroCriacao}
          </div>
        )}

        <div className="mt-3">
          {carregando && (
            <p className="text-xs text-slate-500 py-2 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Carregando backups…
            </p>
          )}

          {!carregando && erro && (
            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-red-800">{erro}</p>
                <button
                  onClick={carregar}
                  className="text-xs font-bold text-red-700 hover:text-red-800 underline mt-1"
                >
                  Tentar novamente
                </button>
              </div>
            </div>
          )}

          {!carregando && !erro && backups.length === 0 && (
            <p className="text-xs text-slate-500 py-2">Nenhum backup encontrado no servidor.</p>
          )}

          {!carregando && !erro && backups.length > 0 && (
            <>
              {/* seleção múltipla — barra só quando há selecionáveis marcados */}
              {selecao.size > 0 && (
                <div className="mb-2 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                  <p className="text-xs font-semibold text-slate-700">
                    {selecao.size} selecionado(s)
                    {selecionadosProtegidos.length > 0 && (
                      <span className="text-slate-400 font-normal">
                        {' '}
                        · {selecionadosProtegidos.length} protegido(s) não excluível(is)
                      </span>
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      onClick={pedirExclusaoMultipla}
                      disabled={selecionadosExcluiveis.length === 0}
                      variant="outline"
                      className="h-8 px-3 text-xs font-semibold text-red-700 border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      Excluir selecionados ({selecionadosExcluiveis.length})
                    </Button>
                    <Button
                      onClick={() => setSelecao(new Set())}
                      variant="ghost"
                      className="h-8 px-2 text-xs text-slate-500 rounded-lg"
                    >
                      Limpar
                    </Button>
                  </div>
                </div>
              )}

              {/* LISTA com rolagem de altura fixa (regra 13.3) — não estica a página */}
              <div className="h-80 overflow-y-auto rounded-xl border border-slate-200/80">
                <ul className="divide-y divide-slate-100">
                  {backups.map((bk, i) => {
                    const protegido = i < 5
                    const marcado = selecao.has(bk.arquivo)
                    return (
                      <li
                        key={bk.arquivo}
                        className={`flex items-center gap-3 px-3 py-2.5 ${marcado ? 'bg-slate-50' : 'hover:bg-slate-50/60'}`}
                      >
                        {!protegido && (
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => alternar(bk.arquivo)}
                            aria-label={`Selecionar ${bk.arquivo} para exclusão`}
                            className="h-4 w-4 accent-teal-600 shrink-0"
                          />
                        )}
                        {protegido && (
                          <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" aria-hidden />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {dataDoNomeBackup(bk.arquivo)}
                            {bk.modificado ? (
                              <span className="font-normal text-slate-400">
                                {' '}
                                · {dataLegivelBackup(bk.modificado)}
                              </span>
                            ) : null}
                            {protegido && (
                              <span className="ml-2 text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded px-1.5 py-0.5">
                                protegido
                              </span>
                            )}
                            {i < 5 && (
                              <span className="ml-1 text-[10px] text-slate-400">
                                {i + 1}º mais recente
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate" title={bk.arquivo}>
                            {bk.arquivo} · {tamanhoLegivel(bk.tamanho_bytes)}
                          </p>
                        </div>
                        {!protegido && (
                          <Button
                            onClick={() => pedirExclusao([bk.arquivo])}
                            variant="outline"
                            aria-label={`Excluir ${bk.arquivo}`}
                            className="h-8 px-2.5 text-xs font-semibold text-red-700 border-red-200 hover:bg-red-50 rounded-lg shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                        <Button
                          onClick={() => handleBaixarBackup(bk.arquivo)}
                          disabled={baixando === bk.arquivo}
                          className="h-8 px-3 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-lg disabled:opacity-50 shrink-0"
                        >
                          {baixando === bk.arquivo ? 'Baixando…' : 'Baixar'}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </>
          )}
        </div>

        {/* Diálogo de confirmação por nome de arquivo */}
        <Dialog open={!!alvo} onOpenChange={(abrir) => !abrir && setAlvo(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Excluir backup</DialogTitle>
              <DialogDescription>
                {alvo && alvo.arquivos.length === 1 ? (
                  <>
                    Esta ação é permanente. Para confirmar, digite o nome do arquivo:{' '}
                    <span className="font-mono text-slate-700 break-all">{alvo.arquivos[0]}</span>
                  </>
                ) : (
                  <>
                    Esta ação é permanente para {alvo?.arquivos.length} arquivo(s). Para confirmar,
                    digite{' '}
                    <span className="font-mono text-slate-700">
                      EXCLUIR {alvo?.arquivos.length}
                    </span>
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="confirmar-exclusao-backup">Nome do arquivo (confirmação)</Label>
              <Input
                id="confirmar-exclusao-backup"
                value={confirmacao}
                onChange={(e) => setConfirmacao(e.target.value)}
                placeholder={
                  alvo && alvo.arquivos.length === 1
                    ? alvo.arquivos[0]
                    : `EXCLUIR ${alvo?.arquivos.length}`
                }
                className="font-mono text-xs"
              />
              {erroConfirm && <p className="text-xs text-red-700">{erroConfirm}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAlvo(null)} disabled={excluindo}>
                Cancelar
              </Button>
              <Button
                onClick={confirmarExclusao}
                disabled={
                  excluindo ||
                  (alvo &&
                    confirmacao.trim() !==
                      (alvo.arquivos.length === 1
                        ? alvo.arquivos[0]
                        : `EXCLUIR ${alvo.arquivos.length}`))
                }
                className="bg-red-600 hover:bg-red-700 text-white"
              >
                {excluindo ? 'Excluindo…' : 'Excluir'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
