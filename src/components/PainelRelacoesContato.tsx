/**
 * Painel de RELAÇÕES DE FAMÍLIA de um contato (Run A).
 *
 * Usado no painel do contato em /contatos (Sheet) e em /conversas
 * (PainelContato). Editável por TODOS os usuários (regra do usuário); tags
 * seguem admin-only nos seus próprios componentes (intocados aqui).
 *
 * O que faz:
 *  - "Cônjuge": autocomplete em contacts, grava contacts.spouse — o hook
 *    pb_hooks espelha o inverso (e limpa o ex-cônjuge).
 *  - "Filhos": autocomplete em students, grava contacts.children — o hook
 *    grava o contato em students.parents de cada filho.
 *  - Registro já relacionado vira link clicável para o registro dele.
 */
import { useEffect, useState } from 'react'
import { Baby, Heart, Loader2 } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { useToast } from '@/hooks/use-toast'
import {
  BuscaRelacao,
  ItemSelecionado,
  TituloSecao,
  useBuscarAlunos,
  useBuscarContatos,
} from '@/components/RelacoesFamilia'

interface ContatoRelacoes {
  id: string
  canonical_name?: string
  name?: string
  spouse?: string
  children?: string[]
  expand?: {
    spouse?: { canonical_name?: string; name?: string }
    children?: { full_name?: string }[]
  }
}

interface PainelRelacoesProps {
  contatoId: string
  teamId: string
  /** Recarrega o painel pai (opcional — reflete mudança em outros registros). */
  onAlterado?: () => void
}

export function PainelRelacoesContato({ contatoId, teamId, onAlterado }: PainelRelacoesProps) {
  const { toast } = useToast()
  const [contato, setContato] = useState<ContatoRelacoes | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [buscaConjuge, setBuscaConjuge] = useState('')
  const [buscaFilho, setBuscaFilho] = useState('')

  const carregar = async () => {
    try {
      const r = await pb.collection('contacts').getOne<ContatoRelacoes>(contatoId, {
        expand: 'spouse,children',
      })
      setContato(r)
    } catch {
      setContato(null)
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    setCarregando(true)
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contatoId])

  const { resultados: conjuges, buscando: buscandoConjuge } = useBuscarContatos(
    teamId,
    buscaConjuge,
    contatoId,
  )
  const { resultados: alunos, buscando: buscandoAluno } = useBuscarAlunos(teamId, buscaFilho, '')

  const gravar = async (dados: Record<string, unknown>) => {
    setOcupado(true)
    try {
      await pb.collection('contacts').update(contatoId, dados)
      await carregar()
      onAlterado?.()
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
        Carregando relações…
      </div>
    )
  }

  if (!contato) {
    return (
      <p className="px-1 py-2 text-[11px] text-slate-400 italic">
        Este contato ainda não tem registro na base canônica — as relações de família ficam
        disponíveis após o casamento de telefone.
      </p>
    )
  }

  const conjugeExpandido = contato.expand?.spouse
  const nomeConjuge = conjugeExpandido
    ? (conjugeExpandido.canonical_name || conjugeExpandido.name || '').trim() || 'Sem nome'
    : ''
  const filhosExpandidos = Array.isArray(contato.expand?.children) ? contato.expand!.children! : []

  return (
    <div className="space-y-4">
      {/* Cônjuge */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Heart className="w-3.5 h-3.5 text-rose-500" />
          <TituloSecao>Cônjuge</TituloSecao>
        </div>
        {contato.spouse && nomeConjuge ? (
          <ItemSelecionado
            id={contato.spouse}
            nome={nomeConjuge}
            destino="conversas"
            podeRemover={!ocupado}
            onRemover={async () => {
              const ok = await gravar({ spouse: null })
              if (ok) {
                toast({ title: 'Cônjuge removido' })
                setBuscaConjuge('')
              }
            }}
          />
        ) : (
          <BuscaRelacao
            placeholder="Buscar contato pelo nome…"
            resultados={conjuges}
            buscando={buscandoConjuge}
            onSelecionar={async (id, nome) => {
              const ok = await gravar({ spouse: id })
              if (ok) {
                toast({
                  title: 'Cônjuge vinculado',
                  description: `${nome} agora aparece como cônjuge nos dois contatos.`,
                })
                setBuscaConjuge('')
              }
            }}
          />
        )}
        <p className="text-[10px] text-slate-400">
          A relação é gravada nos dois lados — o outro contato passa a exibir este automaticamente.
        </p>
      </div>

      {/* Filhos */}
      <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Baby className="w-3.5 h-3.5 text-teal-600" />
          <TituloSecao>Filhos (alunos)</TituloSecao>
        </div>
        {filhosExpandidos.length > 0 && (
          <div className="space-y-1.5">
            {filhosExpandidos.map((f) => {
              const idFilho = (f as unknown as { id: string }).id
              const nomeFilho = (f as unknown as { full_name?: string }).full_name || 'Sem nome'
              return (
                <ItemSelecionado
                  key={idFilho}
                  id={idFilho}
                  nome={nomeFilho}
                  destino="alunos"
                  podeRemover={!ocupado}
                  onRemover={async () => {
                    const restantes = contato.children.filter((x) => x !== idFilho)
                    const ok = await gravar({ children: restantes })
                    if (ok) toast({ title: 'Filho removido' })
                  }}
                />
              )
            })}
          </div>
        )}
        <BuscaRelacao
          placeholder="Buscar aluno pelo nome…"
          resultados={alunos}
          buscando={buscandoAluno}
          onSelecionar={async (id, nome) => {
            const atuais = contato.children || []
            if (atuais.includes(id)) return
            const ok = await gravar({ children: [...atuais, id] })
            if (ok) {
              toast({
                title: 'Filho vinculado',
                description: `${nome} agora lista este contato como pai/mãe.`,
              })
              setBuscaFilho('')
            }
          }}
        />
        <p className="text-[10px] text-slate-400">
          O aluno vinculado passa a listar este contato entre os pais — e os irmãos derivam dos pais
          comuns na ficha do aluno.
        </p>
      </div>
    </div>
  )
}
