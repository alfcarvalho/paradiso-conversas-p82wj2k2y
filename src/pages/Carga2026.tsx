import { useMemo, useRef, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/AuthContext'
import pb from '@/lib/pocketbase/client'
import * as XLSX from 'xlsx'

/**
 * Carga 2026 — tela de execução ÚNICA (execução sob demanda, não é página
 * de produto). Lê o arquivo .xlsx localmente, extrai as abas "Matrícula" e
 * "Cancelamento" e envia as linhas para o hook de importação no backend.
 * NENHUMA linha da planilha vive no código — o arquivo é lido no navegador.
 */

type LinhaMatricula = {
  nome: string
  turma: string
  periodo: string
  plano: string
  valor: string
  mae: string
  tel_mae: string
  pai: string
  tel_pai: string
}

type LinhaCancelamento = {
  nome: string
  turma: string
  observacoes: string
 mae: string
 tel_mae: string
 pai: string
 tel_pai: string
}

type ResultadoImport = {
  ok: boolean
  dry_run?: boolean
  alunos_criados?: number
  alunos_atualizados?: number
  cancelamentos_aplicados?: number
  contatos_criados?: number
  contatos_enriquecidos?: number
  contatos_casados_por_telefone?: number
  exaluno_tag_aplicadas?: number
  exaluno_tag_removidas?: number
  nao_casados?: { nome: string; motivo: string }[]
  erro?: string
}

type Linha = Record<string, unknown>
const pegar = (linha: Linha, ...nomes: string[]) => {
  for (const n of nomes) {
    const v = linha[n]
    if (v !== undefined && v !== null && ('' + v).trim() !== '') return ('' + v).trim()
  }
  return ''
}

export default function Carga2026() {
  const { toast } = useToast()
  const { user } = useAuth()
  const teamId = (user as unknown as { team?: string })?.team || ''
  const fileRef = useRef<HTMLInputElement>(null)
  const [arquivoNome, setArquivoNome] = useState('')
  const [resumo, setResumo] = useState<{
    matriculas: number
    cancelamentos: number
  } | null>(null)
  const [linhasProntas, setLinhasProntas] = useState<{
    matriculas: LinhaMatricula[]
    cancelamentos: LinhaCancelamento[]
  } | null>(null)
  const [resultado, setResultado] = useState<ResultadoImport | null>(null)
  const [loading, setLoading] = useState(false)

  const podeEnviar = Boolean(teamId && linhasProntas && !loading)

  const lerArquivo = async (file: File) => {
    setResumo(null)
    setLinhasProntas(null)
    setResultado(null)
    setArquivoNome(file.name)
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' })

      // ------- Aba "Matrícula" (linha 1 = cabeçalho real) -------
      const wsM = wb.Sheets['Matrícula']
      const rowsM = wsM ? XLSX.utils.sheet_to_json<Linha>(wsM, { defval: '' }) : []
      const matriculas: LinhaMatricula[] = []
      for (const r of rowsM) {
        const nome = pegar(r, 'Nome Completo', 'column_2')
        if (!nome || nome === 'Nome Completo') continue // pula cabeçalho duplicado
        matriculas.push({
          nome,
          turma: pegar(r, 'Turma', 'Dados Principais'),
          periodo: pegar(r, 'Período integral'),
          plano: pegar(r, 'Plano integral'),
          valor: pegar(r, 'Valor'),
          mae: pegar(r, 'Mãe'),
          tel_mae: pegar(r, 'Telefone') || pegar(r, 'Telefone (mãe)'),
          pai: pegar(r, 'Pai'),
          tel_pai: pegar(r, 'Telefone_1') || pegar(r, 'Telefone (pai)'),
        })
      }

      // ------- Aba "Cancelamento" -------
      const wsC = wb.Sheets['Cancelamento']
      const rowsC = wsC ? XLSX.utils.sheet_to_json<Linha>(wsC, { defval: '' }) : []
      const cancelamentos: LinhaCancelamento[] = []
      for (const r of rowsC) {
        const nome = pegar(r, 'Nome Completo')
        if (!nome || nome === 'Nome Completo') continue
        cancelamentos.push({
          nome,
          turma: pegar(r, 'Turma'),
          observacoes: pegar(r, 'Observações'),
          mae: pegar(r, 'Mãe'),
          tel_mae: pegar(r, 'Telefone'),
          pai: pegar(r, 'Pai'),
          tel_pai: pegar(r, 'Telefone_1'),
        })
      }

      setLinhasProntas({ matriculas, cancelamentos })
      setResumo({ matriculas: matriculas.length, cancelamentos: cancelamentos.length })
    } catch (err) {
      toast({
        title: 'Erro ao ler arquivo',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      })
    }
  }

  const enviar = async (dryRun: boolean) => {
    if (!linhasProntas || !teamId) return
    setLoading(true)
    try {
      const res = await pb.send('/backend/v1/matriculas/import-2026', {
        method: 'POST',
        body: JSON.stringify({
          team_id: teamId,
          ano_letivo: 2026,
          dry_run: dryRun,
          matriculas: linhasProntas.matriculas,
          cancelamentos: linhasProntas.cancelamentos,
        }),
      })
      setResultado(res as ResultadoImport)
      toast({
        title: dryRun ? 'Teste concluído (nada gravado)' : 'Carga concluída',
        description: dryRun
          ? `${res.alunos_criados ?? 0} alunos seriam criados`
          : `${res.alunos_criados ?? 0} criados, ${res.alunos_atualizados ?? 0} atualizados`,
      })
    } catch (err) {
      toast({
        title: 'Erro na carga',
        description: err instanceof Error ? err.message : String(err),
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const resumoNaTela = useMemo(() => {
    if (!resultado) return null
    return [
      { label: 'Alunos 2026 criados', v: resultado.alunos_criados },
      { label: 'Alunos 2026 atualizados', v: resultado.alunos_atualizados },
      { label: 'Cancelamentos aplicados', v: resultado.cancelamentos_aplicados },
      { label: 'Contatos criados', v: resultado.contatos_criados },
      { label: 'Contatos enriquecidos', v: resultado.contatos_enriquecidos },
      { label: 'Contatos casados por telefone', v: resultado.contatos_casados_por_telefone },
      { label: 'Tag Ex-aluno aplicada', v: resultado.exaluno_tag_aplicadas },
      { label: 'Tag Ex-aluno removida', v: resultado.exaluno_tag_removidas },
    ]
  }, [resultado])

  return (
    <div className="container mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Carga da base de matrículas 2026</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Execução única. Selecione o arquivo .xlsx enviado pela escola; as abas
          <span className="font-medium"> Matrícula </span>e
          <span className="font-medium"> Cancelamento </span>são lidas aqui no navegador e a carga
          acontece no servidor, casando alunos por nome e responsáveis por telefone.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. Arquivo da planilha</CardTitle>
          <CardDescription>
            Use o arquivo original ("Controle Matrículas 2026"). O conteúdo não é armazenado no
            sistema — só é processado e gravado no banco.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={(ev) => {
              const f = ev.target.files?.[0]
              if (f) void lerArquivo(f)
            }}
          />
          {arquivoNome && (
            <p className="text-sm text-muted-foreground">
              Arquivo: <span className="font-medium">{arquivoNome}</span>
              {resumo && (
                <>
                  {' '}
                  — {resumo.matriculas} matrículas, {resumo.cancelamentos} cancelamentos
                </>
              )}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Executar</CardTitle>
          <CardDescription>
            Comece pelo teste (não grava nada). Confirme os números, depois execute a carga de
            verdade. Rodar duas vezes não duplica (casamento por nome + ano).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-3">
            <Button variant="outline" disabled={!podeEnviar} onClick={() => void enviar(true)}>
              {loading ? 'Processando…' : 'Testar (dry run)'}
            </Button>
            <Button disabled={!podeEnviar} onClick={() => void enviar(false)}>
              {loading ? 'Processando…' : 'Executar carga'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {resultado && (
        <Card>
          <CardHeader>
            <CardTitle>
              3. Resultado {resultado.dry_run ? '(teste — nada foi gravado)' : '(executado)'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {(resumoNaTela || []).map((r) => (
                <div key={r.label} className="rounded-lg border p-3">
                  <div className="text-2xl font-bold">{r.v ?? 0}</div>
                  <div className="text-xs text-muted-foreground">{r.label}</div>
                </div>
              ))}
            </div>
            {(resultado.nao_casados || []).length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">
                  Linhas não casadas ({resultado.nao_casados?.length}):
                </p>
                <ul className="space-y-1 max-h-72 overflow-auto rounded border p-3 text-sm">
                  {resultado.nao_casados?.map((n) => (
                    <li key={n.nome} className="text-muted-foreground">
                      <span className="font-medium text-foreground">{n.nome}</span> — {n.motivo}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
