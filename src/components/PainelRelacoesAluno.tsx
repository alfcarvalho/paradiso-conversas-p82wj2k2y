/**
 * Seção "Família" da ficha do aluno (/alunos) — Run A + unificação da ficha.
 *
 * - "Pais (contatos)": autocomplete em contacts, grava students.parents — o
 *   hook pb_hooks grava o aluno em contacts.children de cada pai (bidirecional).
 *   Junto, as REFERÊNCIAS "da importação" (father_name, mother_name,
 *   father_phone, mother_phone, family_email do registro do aluno) — os dados
 *   crus que vieram da planilha, mostrados como linhas de referência com a
 *   etiqueta "da importação" quando não há contato vinculado àquele papel.
 * - "Irmãos": DERIVADO, somente leitura — filhos dos mesmos pais (união dos
 *   contacts.children dos pais do aluno, excluindo o próprio aluno).
 * Editável por TODOS os usuários (regra do usuário); tags seguem admin-only.
 */
import { useEffect, useState } from 'react'
import { Baby, Heart, Loader2, Users } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { useToast } from '@/hooks/use-toast'
import {
  BuscaRelacao,
  ItemSelecionado,
  RegistroLink,
  TituloSecao,
  useBuscarContatos,
} from '@/components/RelacoesFamilia'

interface AlunoRelacoes {
  id: string
  full_name?: string
  parents?: string[]
  /** Campos crus da importação — referência, não relação. */
  father_name?: string
  mother_name?: string
  father_phone?: string
  mother_phone?: string
  family_email?: string
  expand?: {
    parents?: { id: string; canonical_name?: string; name?: string; children?: string[] }[]
  }
}

/** Formatação leve de telefone para as linhas de referência (exibição só). */
const formatarTelefone = (tel?: string): string => {
  const d = (tel || '').replace(/\D/g, '')
  if (!d) return ''
  const nacional = d.startsWith('55') ? d.slice(2) : d
  if (nacional.length === 11)
    return `(${nacional.slice(0, 2)}) ${nacional.slice(2, 7)}-${nacional.slice(7)}`
  if (nacional.length === 10)
    return `(${nacional.slice(0, 2)}) ${nacional.slice(2, 6)}-${nacional.slice(6)}`
  return tel || ''
}

interface PainelRelacoesAlunoProps {
  alunoId: string
  /** Opcional: sem teamId não dispara a busca de pais (só mostra referências). */
  teamId?: string
}

export function PainelRelacoesAluno({ alunoId, teamId }: PainelRelacoesAlunoProps) {
  const { toast } = useToast()
  const [aluno, setAluno] = useState<AlunoRelacoes | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [buscaPai, setBuscaPai] = useState('')

  const carregar = async () => {
    try {
      const r = await pb.collection('students').getOne<AlunoRelacoes>(alunoId, {
        expand: 'parents.children',
      })
      setAluno(r)
    } catch {
      setAluno(null)
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    setCarregando(true)
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alunoId])

  const { resultados: contatos, buscando } = useBuscarContatos(teamId || '', buscaPai, '')

  const gravar = async (dados: Record<string, unknown>) => {
    setOcupado(true)
    try {
      await pb.collection('students').update(alunoId, dados)
      await carregar()
      return true
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar relação',
        description: getErrorMessage(err),
      })
      return false
    } finally {
      setOcupado(false)
    }
  }

  if (carregando) {
    return (
      <div className="flex items-center gap-2 px-1 py-2 text-xs text-slate-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Carregando família…
      </div>
    )
  }

  if (!aluno) return null

  const paisExpandidos = Array.isArray(aluno.expand?.parents) ? aluno.expand!.parents! : []
  const idsPais = (aluno.parents || []).filter(Boolean)

  // Irmãos = união dos children de cada pai, excluindo o próprio aluno (derivado).
  const idsIrmaos: string[] = []
  for (const pai of paisExpandidos) {
    for (const filho of pai.children || []) {
      if (filho && filho !== alunoId && !idsIrmaos.includes(filho)) idsIrmaos.push(filho)
    }
  }

  // Referências "da importação" — só aparecem quando o papel ainda não tem
  // contato vinculado (evita duplicar o que a relação já mostra).
  const temPaiVinculado = paisExpandidos.some((p) => {
    const nome = (p.canonical_name || p.name || '').trim()
    const nomeImport = (aluno.father_name || '').trim()
    return nomeImport && nome.toLowerCase().includes(nomeImport.toLowerCase())
  })
  const temMaeVinculada = paisExpandidos.some((p) => {
    const nome = (p.canonical_name || p.name || '').trim()
    const nomeImport = (aluno.mother_name || '').trim()
    return nomeImport && nome.toLowerCase().includes(nomeImport.toLowerCase())
  })
  const temEmailVinculado = paisExpandidos.some((p) => {
    const emailPai = (p as { email?: string }).email || ''
    return (
      emailPai && aluno.family_email && emailPai.toLowerCase() === aluno.family_email.toLowerCase()
    )
  })

  return (
    <div className="space-y-4">
      {/* Pais */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Heart className="w-3.5 h-3.5 text-rose-500" />
          <TituloSecao>Pais (contatos)</TituloSecao>
        </div>
        {paisExpandidos.length > 0 && (
          <div className="space-y-1.5">
            {paisExpandidos.map((p) => (
              <ItemSelecionado
                key={p.id}
                id={p.id}
                nome={(p.canonical_name || p.name || '').trim() || 'Sem nome'}
                destino="conversas"
                podeRemover={!ocupado}
                onRemover={async () => {
                  const restantes = idsPais.filter((x) => x !== p.id)
                  const ok = await gravar({ parents: restantes })
                  if (ok) toast({ title: 'Pai/mãe removido' })
                }}
              />
            ))}
          </div>
        )}
        {teamId ? (
          <BuscaRelacao
            placeholder="Buscar pai/mãe pelo nome ou telefone…"
            resultados={contatos}
            buscando={buscando}
            onTermoMudou={setBuscaPai}
            onSelecionar={async (id, nome) => {
              const atuais = idsPais
              if (atuais.includes(id)) return
              const ok = await gravar({ parents: [...atuais, id] })
              if (ok) {
                toast({
                  title: 'Pai/mãe vinculado',
                  description: `${nome} agora lista este aluno entre os filhos.`,
                })
                setBuscaPai('')
              }
            }}
          />
        ) : (
          <p className="text-[11px] italic text-slate-400">
            A busca de pais fica disponível quando o time está definido.
          </p>
        )}
        <p className="text-[10px] text-slate-400">
          A relação é gravada nos dois lados — o contato passa a listar este aluno entre os filhos.
        </p>

        {/* Referências "da importação" — os dados crus do registro do aluno,
            dentro da MESMA seção Pais (sem bloco de família separado). */}
        {(aluno.father_name ||
          aluno.mother_name ||
          aluno.father_phone ||
          aluno.mother_phone ||
          aluno.family_email) && (
          <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
              Da importação (planilha)
            </span>
            {aluno.father_name && !temPaiVinculado && (
              <ReferenciaImportacao rotulo="Pai" valor={aluno.father_name} />
            )}
            {aluno.father_phone && !temPaiVinculado && (
              <ReferenciaImportacao
                rotulo="Tel. pai"
                valor={formatarTelefone(aluno.father_phone)}
              />
            )}
            {aluno.mother_name && !temMaeVinculada && (
              <ReferenciaImportacao rotulo="Mãe" valor={aluno.mother_name} />
            )}
            {aluno.mother_phone && !temMaeVinculada && (
              <ReferenciaImportacao
                rotulo="Tel. mãe"
                valor={formatarTelefone(aluno.mother_phone)}
              />
            )}
            {aluno.family_email && !temEmailVinculado && (
              <ReferenciaImportacao rotulo="E-mail da família" valor={aluno.family_email} />
            )}
          </div>
        )}
      </div>

      {/* Irmãos (derivado, somente leitura) */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-indigo-500" />
          <div>
            <TituloSecao>Irmãos (pelos mesmos pais)</TituloSecao>
          </div>
        </div>
        {idsIrmaos.length === 0 ? (
          <p className="text-[11px] text-slate-400 italic">
            Nenhum irmão — aparece quando um pai/mãe tem outro aluno cadastrado.
          </p>
        ) : (
          <div className="space-y-1.5">
            {idsIrmaos.map((idIrmao) => (
              <div
                key={idIrmao}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5"
              >
                <Baby className="w-3 h-3 shrink-0 text-slate-400" />
                <IrmaoLink id={idIrmao} />
              </div>
            ))}
          </div>
        )}
        <p className="text-[10px] text-slate-400">
          Somente leitura — os irmãos derivam dos pais em comum (não é um campo gravado).
        </p>
      </div>
    </div>
  )
}

/** Linha de referência "da importação": rótulo + valor cru (não editável). */
function ReferenciaImportacao({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex items-baseline gap-2 text-[11px]">
      <span className="w-28 shrink-0 text-slate-400">{rotulo}:</span>
      <span className="text-slate-700 font-medium">{valor}</span>
      <span className="ml-auto shrink-0 rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] font-bold text-slate-400">
        da importação
      </span>
    </div>
  )
}

/** Nome do irmão resolvido do próprio id (fetch leve), com link para a ficha. */
function IrmaoLink({ id }: { id: string }) {
  const [nome, setNome] = useState('')
  useEffect(() => {
    let ativo = true
    pb.collection('students')
      .getOne(id, { fields: 'id,full_name' })
      .then((r) => {
        if (!ativo) return
        setNome(String((r as unknown as { full_name?: string }).full_name || 'Sem nome'))
      })
      .catch(() => ativo && setNome('Sem nome'))
    return () => {
      ativo = false
    }
  }, [id])
  return <RegistroLink id={id} nome={nome || '…'} destino="alunos" />
}
