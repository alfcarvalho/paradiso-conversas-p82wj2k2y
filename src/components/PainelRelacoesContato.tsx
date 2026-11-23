/**
 * Painel de RELAÇÕES DE FAMÍLIA de um contato (Run A + unificação da ficha).
 *
 * Usado pela FichaContato única (em /contatos e em /conversas). Editável por
 * TODOS os usuários (regra do usuário); tags seguem admin-only nos seus
 * próprios componentes (intocados aqui).
 *
 * O que faz:
 *  - "Cônjuge": autocomplete em contacts, grava contacts.spouse — o hook
 *    pb_hooks espelha o inverso (e limpa o ex-cônjuge).
 *  - "Filhos": autocomplete em students, grava contacts.children — o hook
 *    grava o contato em students.parents de cada filho.
 *  - Registro já relacionado vira link clicável para o registro dele.
 *  - SEMPRE visível e SEMPRE editável: quando o contato ainda não está casado
 *    (contatoId null), ao selecionar um cônjuge/filho o painel cria o registro
 *    canônico do contato na sequência (dados já preenchidos na ficha) e grava
 *    a relação — uma única ação do usuário, sem "salve primeiro".
 *  - Mantém idResolvido próprio: a prop contatoId continua null quando o
 *    registro acabou de ser criado OU reusado (deduplicação por telefone), e a
 *    relação gravada tem de aparecer NA HORA — sem depender de o pai re-resolver
 *    o id (editar+salvar).
 */
import { useEffect, useState } from 'react'
import { Baby, Heart, Loader2 } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { useToast } from '@/hooks/use-toast'
import { criarOuReusarContato } from '@/services/contatoFicha'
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

/** Dados da ficha necessários para criar o registro canônico na sequência. */
export interface ContatoFichaBase {
  nome: string
  telefone?: string
  refConversa?: { type: string; id: string }
}

interface PainelRelacoesProps {
  /** Id canônico (null = contato ainda não casado — painel cria ao vincular). */
  contatoId: string | null
  teamId: string
  /** Dados da ficha p/ criar o registro canônico quando contatoId é null. */
  ficha: ContatoFichaBase
  /** Após o painel criar OU reusar o registro canônico — o pai passa a usá-lo. */
  onContatoCriado?: (id: string) => void
  /** Após gravar uma relação — a ficha recarrega o registro canônico (id alvo). */
  onAlterado?: (id: string) => void
}

export function PainelRelacoesContato({
  contatoId,
  teamId,
  ficha,
  onContatoCriado,
  onAlterado,
}: PainelRelacoesProps) {
  const { toast } = useToast()
  const [contato, setContato] = useState<ContatoRelacoes | null>(null)
  const [carregando, setCarregando] = useState(Boolean(contatoId))
  // Estado PRÓPRIO do id canônico: inicializado da prop e adotado também quando
  // o painel cria/reusa o registro (a prop pode continuar null no pai).
  const [idResolvido, setIdResolvido] = useState<string | null>(contatoId)
  const [ocupado, setOcupado] = useState(false)
  const [buscaConjuge, setBuscaConjuge] = useState('')
  const [buscaFilho, setBuscaFilho] = useState('')

  const carregar = async (id: string) => {
    try {
      const r = await pb.collection('contacts').getOne<ContatoRelacoes>(id, {
        expand: 'spouse,children',
      })
      setContato(r)
    } catch {
      setContato(null)
    } finally {
      setCarregando(false)
    }
  }

  // A prop manda quando muda (troca de conversa/contato no pai); depois o estado
  // interno comanda — inclusive quando o próprio painel resolve o id.
  useEffect(() => {
    setIdResolvido(contatoId)
  }, [contatoId])

  useEffect(() => {
    if (!idResolvido) {
      setContato(null)
      setCarregando(false)
      return
    }
    setCarregando(true)
    carregar(idResolvido)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idResolvido])

  const { resultados: conjuges, buscando: buscandoConjuge } = useBuscarContatos(
    teamId,
    buscaConjuge,
    idResolvido,
  )
  const { resultados: alunos, buscando: buscandoAluno } = useBuscarAlunos(teamId, buscaFilho, '')

  /**
   * Resolve o id canônico: se o contato ainda não está casado (contatoId
   * null), CRIA o registro canônico com os dados já preenchidos na ficha —
   * deduplicado por telefone (criarOuReusarContato reusa registro existente
   * que case pelos últimos 8 dígitos). Em AMBOS os caminhos (criado OU reusado)
   * o painel adota o id na hora e avisa o pai — a relação gravada em seguida
   * aparece imediatamente, sem editar+salvar. Devolve o id ou null (com toast).
   */
  const garantirContato = async (): Promise<string | null> => {
    if (idResolvido) return idResolvido
    try {
      const r = await criarOuReusarContato({
        teamId,
        nome: ficha.nome,
        telefone: ficha.telefone,
        refConversa: ficha.refConversa ?? null,
      })
      if (r.reusado) {
        toast({ title: 'Contato já existia na base', description: 'A relação foi gravada nele.' })
      } else {
        toast({ title: 'Contato cadastrado', description: 'Registro criado com a relação.' })
      }
      // Em AMBOS os caminhos o id passa a valer no painel (e no pai) — a
      // relação gravada na sequência aparece imediatamente, sem editar+salvar.
      setIdResolvido(r.id)
      onContatoCriado?.(r.id)
      return r.id
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Erro ao cadastrar o contato',
        description: getErrorMessage(err),
      })
      return null
    }
  }

  const gravar = async (dados: Record<string, unknown>) => {
    setOcupado(true)
    try {
      const idAlvo = await garantirContato()
      if (!idAlvo) return false
      await pb.collection('contacts').update(idAlvo, dados)
      await carregar(idAlvo)
      onAlterado?.(idAlvo)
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

  const conjugeExpandido = contato?.expand?.spouse
  const nomeConjuge = conjugeExpandido
    ? (conjugeExpandido.canonical_name || conjugeExpandido.name || '').trim() || 'Sem nome'
    : ''
  const filhosExpandidos = Array.isArray(contato?.expand?.children)
    ? contato!.expand!.children!
    : []
  const idsFilhos = (contato?.children || []).filter(Boolean)

  return (
    <div className="space-y-4">
      {/* Cônjuge */}
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1.5">
          <Heart className="w-3.5 h-3.5 text-rose-500" />
          <TituloSecao>Cônjuge</TituloSecao>
        </div>
        {idResolvido && contato?.spouse && nomeConjuge ? (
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
            placeholder="Buscar contato pelo nome ou telefone…"
            resultados={conjuges}
            buscando={buscandoConjuge}
            onTermoMudou={setBuscaConjuge}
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
      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-1.5">
          <Baby className="w-3.5 h-3.5 text-teal-600" />
          <TituloSecao>Filhos (alunos)</TituloSecao>
        </div>
        {idResolvido && filhosExpandidos.length > 0 && (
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
                    const restantes = idsFilhos.filter((x) => x !== idFilho)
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
          onTermoMudou={setBuscaFilho}
          onSelecionar={async (id, nome) => {
            const atuais = idsFilhos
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
