/**
 * Seção "Família" da ficha do aluno (/alunos) — Run A + unificação da ficha.
 *
 * - "Pais (contatos)": autocomplete em contacts, grava students.parents — o
 *   hook pb_hooks grava o aluno em contacts.children de cada pai (bidirecional).
 *   Somente relações reais de contatos vinculados — NENHUMA referência às
 *   bases de apoio da importação da planilha (decisão do usuário: dados de
 *   apoio ficam no banco, para cruzamento em hooks/migrations, e nunca
 *   aparecem no frontend).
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
  expand?: {
    parents?: { id: string; canonical_name?: string; name?: string; children?: string[] }[]
  }
}

interface PainelRelacoesAlunoProps {
  alunoId: string
  /** Opcional: sem teamId não dispara a busca de pais. */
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

        {/* Bases de apoio (importação da planilha) ficam no banco, para o
            cruzamento em hooks/migrations — nunca renderizadas no frontend. */}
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
