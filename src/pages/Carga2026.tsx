import { useMemo, useRef, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/context/AuthContext'
import pb from '@/lib/pocketbase/client'
import * as XLSX from 'xlsx'

/**
 * Carga 2026 — tela de execução ÚNICA (execução sob demanda, não é página de
 * produto). Lê o arquivo .xlsx localmente, extrai as abas de matrícula e
 * cancelamento e envia as linhas para o hook de importação no backend.
 * NENHUMA linha da planilha vive no código — o arquivo é lido no navegador.
 *
 * Detecção DINÂMICA de aba e de linha de cabeçalho: na planilha real a linha
 * de títulos da aba de matrícula está na SEGUNDA linha (a primeira é só um
 * agrupador mesclado) e há DUAS colunas com o mesmo título "Telefone" (mãe e
 * pai). Tudo resolvido por normalização + ordem das colunas — nunca pelo nome
 * exato da aba nem pelo título exato na primeira linha.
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
  nao_casados?: { nome: string; motivo: string }[]
  erro?: string
}

/**
 * ATENÇÃO (bug já visto): `parent_contact` é campo RELAÇÃO — filtrar
 * `parent_contact != ''` na API do PocketBase devolve 400. Nunca filtre
 * relação vazia assim; traga `parent_contact = null` (vazio) ou sem filtro
 * e verifique a relação aqui no frontend (verificarPosCarga).
 */
const contarAlunosAno = async (ano: number): Promise<number> => {
  try {
    const res = await pb.collection('students').getList(1, 1, {
      filter: `enrollment_year = ${ano}`,
    })
    return res.totalItems
  } catch {
    return -1
  }
}

const ALUNOS_2026_RELCAMPOS = 'id,full_name,status,grade,mother_phone,father_phone'

/** Sem acento, minúsculo, só letras/números — para casar nomes de aba/título. */
const norma = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

type Linha = unknown[]
type DefCampo<T> = { campo: keyof T & string; sinonimos: string[] }
type LeituraAba<T> = { linhas: T[]; aviso?: string }

/**
 * Acha a aba pelo nome normalizado — nunca pelo título exato. Prefere, nesta
 * ordem: nome igual à chave, nome que COMEÇA com a chave, nome que contém a
 * chave (evita casar "Não fizeram rematrícula" ao procurar "matric").
 */
function acharAba(wb: XLSX.WorkBook, chave: string): { nome: string; ws: XLSX.WorkSheet } | null {
  const passadas: ((n: string) => boolean)[] = [
    (n) => n === chave,
    (n) => n.startsWith(chave),
    (n) => n.includes(chave),
  ]
  for (const passa of passadas) {
    for (const nome of wb.SheetNames) {
      if (passa(norma(nome))) return { nome, ws: wb.Sheets[nome] }
    }
  }
  return null
}

/**
 * Lê uma aba a partir da linha de cabeçalho detectada dinamicamente (primeira
 * linha das 15 primeiras que contém o título de referência). O mapeamento
 * campo→coluna é computado UMA vez por aba (nunca dentro do loop de linhas):
 * cada campo casa a PRIMEIRA coluna livre cujo título (normalizado) é igual ou
 * contém um dos sinônimos — e a coluna é CONSUMIDA (some do pool). Por isso
 * duas colunas "Telefone" resolvem certo (a 1ª vai para a mãe, a 2ª para o
 * pai, pela ordem no arquivo) e TODAS as linhas usam o mesmo mapeamento.
 */
function lerAba<T>(
  ws: XLSX.WorkSheet,
  tituloReferencia: string,
  campos: DefCampo<T>[],
): LeituraAba<T> {
  // header:1 → matriz de linhas (array por linha), sem depender de títulos
  // únicos na primeira linha.
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
  const ref = norma(tituloReferencia)

  let linhaCab = -1
  for (let i = 0; i < Math.min(matriz.length, 15); i++) {
    if ((matriz[i] || []).some((c) => norma(c).includes(ref))) {
      linhaCab = i
      break
    }
  }
  if (linhaCab === -1) {
    return {
      linhas: [],
      aviso: `linha de cabeçalho com "${tituloReferencia}" não encontrada nas primeiras 15 linhas`,
    }
  }

  const titulos = (matriz[linhaCab] || []).map((t, i) => {
    const txt = String(t ?? '').trim()
    return txt || `coluna_${i + 1}` // coluna sem título → nome neutro
  })
  const cel = (arr: Linha, ci: number) => {
    const v = arr[ci]
    return v === undefined || v === null ? '' : String(v).trim()
  }

  // ---- mapeamento campo→coluna, UMA vez por aba (fora do loop de linhas) ----
  // Bug já cometido aqui: criar o Set de colunas usadas dentro (ou antes) do
  // loop de linhas consumindo colunas linha a linha — a 2ª linha já não tinha
  // nenhuma coluna livre e todas as linhas saíam com campos vazios.
  const mapaCampoColuna = new Map<string, number>()
  const disponiveis = new Set<number>(titulos.map((_, ci) => ci))
  for (const { campo, sinonimos } of campos) {
    let achou = -1
    for (const sin of sinonimos) {
      const alvo = norma(sin)
      for (let ci = 0; ci < titulos.length; ci++) {
        if (!disponiveis.has(ci)) continue
        const t = norma(titulos[ci])
        if (t === alvo || (alvo.length >= 4 && t.includes(alvo))) {
          achou = ci
          break
        }
      }
      if (achou >= 0) break
    }
    if (achou >= 0) {
      mapaCampoColuna.set(campo, achou)
      disponiveis.delete(achou) // consome a coluna (1ª/2ª "Telefone")
    }
  }

  // ---- cada linha só extrai valores das colunas já mapeadas ----
  const linhas: T[] = []
  for (let i = linhaCab + 1; i < matriz.length; i++) {
    const arr = matriz[i] || []
    if (arr.every((c) => norma(c) === '')) continue // linha totalmente vazia
    const linhaNova = {} as Record<string, string>
    for (const { campo } of campos) {
      const ci = mapaCampoColuna.get(campo)
      linhaNova[campo] = ci === undefined ? '' : cel(arr, ci)
    }
    linhas.push(linhaNova as unknown as T)
  }
  return { linhas }
}

const CAMPOS_MATRICULA: DefCampo<LinhaMatricula>[] = [
  { campo: 'nome', sinonimos: ['Nome Completo', 'Nome do Aluno', 'Aluno'] },
  { campo: 'turma', sinonimos: ['Turma', 'Dados Principais', 'Série'] },
  { campo: 'periodo', sinonimos: ['Período integral', 'Período', 'Turno'] },
  { campo: 'plano', sinonimos: ['Plano integral', 'Plano', 'Desconto'] },
  { campo: 'valor', sinonimos: ['Valor', 'Mensalidade'] },
  { campo: 'mae', sinonimos: ['Mãe', 'Nome da Mãe'] },
  { campo: 'tel_mae', sinonimos: ['Telefone'] }, // 1ª coluna "Telefone"
  { campo: 'pai', sinonimos: ['Pai', 'Nome do Pai'] },
  { campo: 'tel_pai', sinonimos: ['Telefone'] }, // 2ª coluna "Telefone"
]

const CAMPOS_CANCELAMENTO: DefCampo<LinhaCancelamento>[] = [
  { campo: 'nome', sinonimos: ['Nome Completo', 'Nome do Aluno', 'Aluno'] },
  { campo: 'turma', sinonimos: ['Turma'] },
  { campo: 'observacoes', sinonimos: ['Observações', 'Motivo'] },
  { campo: 'mae', sinonimos: ['Mãe', 'Nome da Mãe'] },
  { campo: 'tel_mae', sinonimos: ['Telefone'] }, // 1ª coluna "Telefone"
  { campo: 'pai', sinonimos: ['Pai', 'Nome do Pai'] },
  { campo: 'tel_pai', sinonimos: ['Telefone'] }, // 2ª coluna "Telefone"
]

export default function Carga2026() {
  const { toast } = useToast()
  const { user } = useAuth()
  const teamId = (user as unknown as { team?: string })?.team || ''
  const fileRef = useRef<HTMLInputElement>(null)
  const [arquivoNome, setArquivoNome] = useState('')
  const [resumo, setResumo] = useState<{ matriculas: number; cancelamentos: number } | null>(null)
  const [linhasProntas, setLinhasProntas] = useState<{
    matriculas: LinhaMatricula[]
    cancelamentos: LinhaCancelamento[]
  } | null>(null)
  const [resultado, setResultado] = useState<ResultadoImport | null>(null)
  const [errosLeitura, setErrosLeitura] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [alunosAnoTotal, setAlunosAnoTotal] = useState<number | null>(null)

  const podeEnviar = Boolean(teamId && linhasProntas && !loading)

  const lerArquivo = async (file: File) => {
    setResumo(null)
    setLinhasProntas(null)
    setResultado(null)
    setErrosLeitura([])
    setArquivoNome(file.name)
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array' })

      const erros: string[] = []

      // ------- Aba de matrícula (cabeçalho pode estar na 2ª linha) -------
      const abaM = acharAba(wb, 'matric')
      if (!abaM) {
        erros.push('Aba de matrícula não encontrada (procurei aba cujo nome contém "matric").')
      }
      const leituraM = abaM
        ? lerAba<LinhaMatricula>(abaM.ws, 'Nome Completo', CAMPOS_MATRICULA)
        : null
      if (abaM && leituraM?.aviso) erros.push(`Aba "${abaM.nome}": ${leituraM.aviso}`)

      // ------- Aba de cancelamento -------
      const abaC = acharAba(wb, 'cancel')
      if (!abaC) {
        erros.push('Aba de cancelamento não encontrada (procurei aba cujo nome contém "cancel").')
      }
      const leituraC = abaC
        ? lerAba<LinhaCancelamento>(abaC.ws, 'Nome Completo', CAMPOS_CANCELAMENTO)
        : null
      if (abaC && leituraC?.aviso) erros.push(`Aba "${abaC.nome}": ${leituraC.aviso}`)

      const matriculas = leituraM?.linhas || []
      const cancelamentos = leituraC?.linhas || []
      if (abaM && matriculas.length === 0 && !leituraM?.aviso) {
        erros.push(`Aba "${abaM.nome}" lida com 0 linhas de matrícula — verifique o arquivo.`)
      }
      if (abaC && cancelamentos.length === 0 && !leituraC?.aviso) {
        erros.push(`Aba "${abaC.nome}" lida com 0 linhas de cancelamento — verifique o arquivo.`)
      }

      if (erros.length > 0) {
        setErrosLeitura(erros)
        setLinhasProntas(null)
        setResumo(null)
        return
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
      // Pós-carga: confere no banco o total real de alunos 2026 (sem filtro
      // de relação vazio — `parent_contact != ''` dá 400; ver nota no topo).
      const total = await contarAlunosAno(2026)
      if (total >= 0) setAlunosAnoTotal(total)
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
    const linhas = [
      { label: 'Alunos 2026 criados', v: resultado.alunos_criados },
      { label: 'Alunos 2026 atualizados', v: resultado.alunos_atualizados },
      { label: 'Cancelamentos aplicados', v: resultado.cancelamentos_aplicados },
      { label: 'Contatos criados', v: resultado.contatos_criados },
      { label: 'Contatos enriquecidos', v: resultado.contatos_enriquecidos },
      { label: 'Contatos casados por telefone', v: resultado.contatos_casados_por_telefone },
    ]
    if (alunosAnoTotal !== null) {
      linhas.push({
        label: 'Total de alunos 2026 no banco (conferido após a carga)',
        v: alunosAnoTotal,
      })
    }
    return linhas
  }, [resultado, alunosAnoTotal])

  return (
    <div className="container mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Carga da base de matrículas 2026</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Execução única. Selecione o arquivo .xlsx enviado pela escola; as abas de
          <span className="font-medium"> matrícula </span>e
          <span className="font-medium"> cancelamento </span>
          são lidas aqui no navegador e a carga acontece no servidor, casando alunos por nome e
          responsáveis por telefone. Títulos e linhas de cabeçalho são detectados automaticamente
          (não precisa do arquivo com layout exato).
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
          {errosLeitura.length > 0 && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="mb-1 text-sm font-medium text-destructive">
                Problemas na leitura do arquivo:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
                {errosLeitura.map((er, i) => (
                  <li key={i}>{er}</li>
                ))}
              </ul>
            </div>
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
                <ul className="max-h-72 space-y-1 overflow-auto rounded border p-3 text-sm">
                  {resultado.nao_casados?.map((n, i) => (
                    <li key={i} className="text-muted-foreground">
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
