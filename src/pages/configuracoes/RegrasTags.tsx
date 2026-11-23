import { useCallback, useEffect, useState } from 'react'
import { Loader2, RefreshCw, CheckCircle2, AlertCircle, Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { AreaGuardAdmin } from '@/pages/configuracoes/AreaGuardAdmin'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import {
  DESCRICAO_REGRA,
  CHAVES_REGRA,
  labelDaRegra,
  type ChaveRegra,
} from '@/services/tagsAutomaticas'

/**
 * /configuracoes/regras-tags — regras das tags automáticas de conversas.
 *
 * Lista cada regra em PORTUGUÊS CLARO (condição → ação), com toggle por time
 * (coleção tags_regras; desligada = a regra não aplica nem na gravação) e o
 * botão "Recalcular agora", que grava as automáticas na PESSOA (contacts.tags
 * do contato canônico + students.tags dos alunos vinculados) e reporta quantos
 * registros foram atualizados.
 *
 * Só admin (AreaGuardAdmin), como /configuracoes/agente.
 */

interface RegistroRegra {
  id: string
  regra: string
  ativa: boolean
}

export function RegrasTags() {
  const { team } = useAuth()
  const { toast } = useToast()
  const teamId = team?.id

  const [registros, setRegistros] = useState<Record<string, RegistroRegra>>({})
  const [carregando, setCarregando] = useState(true)
  const [salvando, setSalvando] = useState<ChaveRegra | null>(null)
  const [recalculando, setRecalculando] = useState(false)
  const [resultado, setResultado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    if (!teamId) return
    setCarregando(true)
    try {
      const rows = await pb.collection('tags_regras').getFullList({
        filter: `team = "${teamId}"`,
      })
      const mapa: Record<string, RegistroRegra> = {}
      for (const r of rows) mapa[r.regra] = { id: r.id, regra: r.regra, ativa: !!r.ativa }
      setRegistros(mapa)
    } catch {
      // Coleção pode ainda não existir na instância — regras ficam no padrão
      // (ligadas) e o toggle cria o registro no primeiro uso.
      setRegistros({})
    } finally {
      setCarregando(false)
    }
  }, [teamId])

  useEffect(() => {
    carregar()
  }, [carregar])

  const alternarRegra = async (chave: ChaveRegra, ativa: boolean) => {
    if (!teamId) return
    setSalvando(chave)
    try {
      const existente = registros[chave]
      if (existente) {
        await pb.collection('tags_regras').update(existente.id, { ativa })
      } else {
        const criado = await pb.collection('tags_regras').create({
          team: teamId,
          regra: chave,
          ativa,
        })
        setRegistros((m) => ({ ...m, [chave]: { id: criado.id, regra: chave, ativa } }))
      }
      setRegistros((m) => ({ ...m, [chave]: { ...(m[chave] || { id: '', regra: chave }), ativa } }))
    } catch (err) {
      toast({
        title: 'Erro ao salvar regra',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(null)
    }
  }

  const recalcularAgora = async () => {
    setRecalculando(true)
    setResultado(null)
    setErro(null)
    try {
      // Recalcula no FRONTEND (mesma fonte da verdade do inbox): carrega as
      // fontes, aplica as regras ligadas deste time e grava na PESSOA.
      const { carregarFontesTags, criarIndiceTags } = await import('@/services/tagsAutomaticas')
      const { recalcularTagsPessoaTodos } = await import('@/services/tagsPessoaWrite')
      const fontes = await carregarFontesTags(teamId as string)
      const indice = criarIndiceTags(fontes)
      const n = await recalcularTagsPessoaTodos(teamId as string, indice, [])
      setResultado(
        n > 0
          ? `${n} ${n === 1 ? 'registro atualizado' : 'registros atualizados'} com as tags automáticas.`
          : 'Nada a atualizar — todas as tags já estão corretas.',
      )
      toast({ title: 'Recálculo concluído', description: `${n} registro(s) atualizado(s).` })
    } catch (err) {
      const msg = getErrorMessage(err)
      setErro(msg)
      toast({ title: 'Erro ao recalcular', description: msg, variant: 'destructive' })
    } finally {
      setRecalculando(false)
    }
  }

  return (
    <AreaGuardAdmin>
      <div className="p-4 md:p-6 space-y-6 max-w-4xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Regras de tags automáticas</h1>
            <p className="text-sm text-slate-500">
              Como o Nexo marca automaticamente as conversas. Desligar uma regra faz deixa de valer
              no próximo recálculo.
            </p>
          </div>
          <Button
            onClick={recalcularAgora}
            disabled={recalculando || !teamId}
            className="gap-2 rounded-xl"
          >
            {recalculando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            Recalcular agora
          </Button>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-500">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
          <p>
            As tags automáticas aparecem no inbox com o selo de raio ⚡ e são gravadas na pessoa
            (contato e alunos da família) quando você clica em "Recalcular agora" — assim as mesmas
            chips aparecem em Conversas, Contatos e Alunos. Tags manuais (marcadas pela equipe)
            nunca são removidas pelo recálculo.
          </p>
        </div>

        {carregando ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" /> Carregando regras…
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {CHAVES_REGRA.map((chave) => {
              const ativa = registros[chave]?.ativa !== false
              return (
                <div key={chave} className="flex items-start justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {labelDaRegra(chave)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-500">{DESCRICAO_REGRA[chave]}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pt-0.5">
                    <span
                      className={
                        ativa
                          ? 'text-xs font-medium text-teal-700'
                          : 'text-xs font-medium text-slate-400'
                      }
                    >
                      {ativa ? 'Ativa' : 'Desligada'}
                    </span>
                    <Switch
                      checked={ativa}
                      disabled={salvando === chave}
                      onCheckedChange={(v) => alternarRegra(chave, v)}
                      aria-label={`Regra ${labelDaRegra(chave)}`}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {resultado && (
          <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-600" />
            {resultado}
          </div>
        )}
        {erro && (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
            {erro}
          </div>
        )}
      </div>
    </AreaGuardAdmin>
  )
}
