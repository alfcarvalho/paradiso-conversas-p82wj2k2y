/**
 * FichaContato — a ÚNICA ficha de contato do sistema.
 *
import { PainelRelacoesContato } from '@/components/PainelRelacoesContato'
import type { ContatoFichaBase } from '@/components/PainelRelacoesContato'
import { TagsPessoa } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { TagsAlunosSecao } from '@/components/TagsAlunosSecao'
import { idsPorEscopo } from '@/components/tagsEscopo'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
import { PainelRelacoesContato } from '@/components/PainelRelacoesContato'
import type { ContatoFichaBase } from '@/components/PainelRelacoesContato'
import { TagsPessoa } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { TagsAlunosSecao } from '@/components/TagsAlunosSecao'
import { idsPorEscopo } from '@/components/tagsEscopo'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
 * em /contatos (Sheet). Estrutura e ordem SEMPRE iguais:
 *   1. Cabeçalho: nome no topo + telefone (nunca um botão antes do nome);
 *   2. Dados gerais editáveis (FormDadosContato — todos os usuários editam);
 *   3. Relações de família (PainelRelacoesContato — SEMPRE editáveis: sem
 *      registro canônico ainda, vincular cônjuge/filho cria o registro na
 *      sequência, sem "salve primeiro");
 *   4. Tags (TagsPessoa — só admin edita) + seção própria "Tags dos alunos".
 *
 * Cada tela decide apenas o CONTAINER (Sheet, lateral da conversa etc.).
*
* Cabeçalho de filhos UNIFICADO (Run 25): a linha sob o nome lê SEMPRE
* `contacts.children` (expand) — a MESMA lista do campo principal
* "Filhos (alunos)" do PainelRelacoesContato. Nada de deal: a prop `detalhe`
* (nome do filho vindo do deal) foi ELIMINADA — era ela que divergia do
* campo editável.
*
* Exclusão lógica de contato (Run 24b/25): bloco no rodapé com `podeExcluir`
* (admin, em /contatos) e Dialog de confirmação — grava `deleted: true`
* (nunca apaga o registro; histórico preservado). Com registro canônico o
* botão fica ativo; sem registro (contato não casado) fica DESABILITADO com
* tooltip pedindo para salvar os dados primeiro. /conversas não passa
* podeExcluir (decisão de produto: exclusão só na tela de Contatos).
*
 * Opção B do usuário (pós-Run 9): a seção de Tags mostra SOMENTE as tags do
 * próprio contato (escopo contact/both). As tags de escopo student dos FILHOS
 * aparecem em SEÇÃO PRÓPRIA, rotulada por filho ("Tags dos alunos — Antônio:
 * …"), com chips visualmente distintas (borda tracejada) — nunca parecem tags
 * do próprio contato. A MESMA seção (TagsAlunosSecao, mesma fonte —
 * useGruposTagsFilhos) é renderizada na conversa (lista/cabeçalho de
 * /conversas) para garantir a paridade ficha ↔ conversa.
 */
import React, { useEffect, useRef, useState } from 'react'
import { ExternalLink, Trash2, UserRound } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { FormDadosContato } from '@/components/FormDadosContato'
import type { DadosContato } from '@/components/FormDadosContato'
import { PainelRelacoesContato } from '@/components/PainelRelacoesContato'
import type { ContatoFichaBase } from '@/components/PainelRelacoesContato'
import { TagsPessoa } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { TagsAlunosSecao } from '@/components/TagsAlunosSecao'
import { idsPorEscopo } from '@/components/tagsEscopo'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'

export interface FichaContatoProps {
  /** Nome exibido no topo (o melhor disponível na tela). */
  nome: string
  /** Telefone formatado ou cru — exibido sob o nome. */
  telefone: string
  /** Registro canônico carregado (null = contato ainda não casado). */
  contato: DadosContato | null
  /** Id do registro canônico (null = não casado — ficha cria ao salvar). */
  contatoId: string | null
  /** Time atual (obrigatório para criar contato novo ao salvar a ficha). */
  teamId?: string
  /** Modo compacto (lateral da conversa). */
  compacto?: boolean
  /** Em /conversas: cria o contato já apontando para a conversa (source_refs). */
  refConversa?: { type: string; id: string }
  /** Catálogo de tags do time. */
  tagsDoTime: TagCatalogo[]
  /** Tags já aplicadas no registro canônico (ids). */
  idsTags?: string[]
  /** Tags admin-only (regra do usuário). */
  podeEditarTags: boolean
  /** Override local de tags pós-gravação (evita refetch). */
  onTagsAlterado?: (novosIds: string[]) => void
  /** Notifica o pai após salvar a ficha (recarrega lista/nomes). */
  onSalvo?: (atualizado: DadosContato) => Promise<void> | void
  /** O painel de relações criou OU reusou o registro canônico — o pai adota o id. */
  onContatoCriado?: (id: string) => void
  /** Uma relação de família foi gravada no registro — o pai recarrega a ficha. */
  onRelacaoAlterada?: (id: string) => void
  /** Deal de referência — link "Ver família na base". */
  dealId?: string | null
  /** Permite exclusão lógica do contato (ex.: admin na tela de Contatos). */
  podeExcluir?: boolean
  /** Notifica o pai quando o contato for excluído logicamente. */
  onExcluido?: (id: string) => void
}

export function FichaContato({
  nome,
  telefone,
  contato,
  contatoId,
  teamId,
  compacto,
  refConversa,
  tagsDoTime,
  idsTags,
  podeEditarTags,
  onTagsAlterado,
  onSalvo,
  onContatoCriado,
  onRelacaoAlterada,
  dealId,
  podeExcluir,
  onExcluido,
}: FichaContatoProps) {
  const { toast } = useToast()
  const [modalExcluirAberto, setModalExcluirAberto] = useState(false)
  const [excluindo, setExcluindo] = useState(false)

  // Nomes dos filhos para o cabeçalho — MESMA FONTE do campo "Filhos (alunos)"
  // (PainelRelacoesContato): contacts.children expandido. Se o registro que
  // chegou já veio com expand, usa; senão busca com expand aqui mesmo.
  const [filhosCabecalho, setFilhosCabecalho] = useState<string[]>([])
  useEffect(() => {
    let cancelado = false
    type FilhoExpandido = { full_name?: string; canonical_name?: string } | string
    const doRegistro = (registro: DadosContato | null) => {
      const raw = (registro as { expand?: { children?: unknown } } | null)?.expand?.children
      const expandidos = Array.isArray(raw) ? (raw as FilhoExpandido[]) : []
      return expandidos.map((f) => {
        const filho = typeof f === 'string' ? { full_name: f } : (f ?? {})
        const nomeFilho = filho.full_name || filho.canonical_name || ''
        return nomeFilho.trim() || 'Sem nome'
      })
    }
    const doExpandLocal = doRegistro(contato)
    if (contatoId && doExpandLocal.length === 0) {
      pb.collection('contacts')
        .getOne<DadosContato>(contatoId, { expand: 'children' })
        .then((r) => {
          if (!cancelado) setFilhosCabecalho(doRegistro(r))
        })
        .catch(() => {
          if (!cancelado) setFilhosCabecalho([])
        })
      return () => {
        cancelado = true
      }
    }
    setFilhosCabecalho(doExpandLocal)
    return () => {
      cancelado = true
    }
  }, [contatoId, contato])

  const executarExclusao = async () => {
    if (!contatoId) return
    setExcluindo(true)
    try {
      await pb.collection('contacts').update(contatoId, { deleted: true })
      toast({
        title: 'Contato excluído',
        description: 'O contato foi removido da lista.',
      })
      setModalExcluirAberto(false)
      onExcluido?.(contatoId)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir contato',
        description: 'Não foi possível atualizar o registro.',
      })
    } finally {
      setExcluindo(false)
    }
  }

  // Exibição por escopo: SOMENTE tags próprias (contact+both). As tags de
  // escopo student dos FILHOS ficam na seção própria "Tags dos alunos" abaixo
  // (opção B) — nunca misturadas às chips do próprio contato.
  const idsComEscopo = idsPorEscopo(idsTags ?? [], tagsDoTime, 'contact')

  return (
    <div className={compacto ? 'space-y-3' : 'space-y-5'}>
      {/* 1. Cabeçalho — nome no topo, telefone abaixo (nunca botão antes). */}
      <div className="space-y-1">
        <div className="flex items-center gap-2 min-w-0">
          <UserRound className="h-4 w-4 shrink-0 text-slate-400" />
          <h3 className="min-w-0 truncate text-lg font-bold text-slate-900">
            {nome || 'Sem nome'}
          </h3>
        </div>
        <p className="truncate text-xs text-slate-500">
          {formatarTelefoneExibicao(telefone) || 'sem telefone'}
          {filhosCabecalho.length > 0 ? ` • ${filhosCabecalho.join(', ')}` : ''}
        </p>
      </div>

      {/* 2. Dados gerais editáveis — TODOS os usuários editam. Sem contato
          casado, salvar a ficha cria o registro canônico. */}
      <div
        className={
          compacto
            ? 'rounded-xl border border-slate-200 bg-slate-50 p-3'
            : 'rounded-2xl border border-slate-200/80 bg-slate-50 p-4'
        }
      >
        <FormDadosContato
          compacto={compacto}
          contato={
            contato || {
              id: '__novo__',
              canonical_name: nome !== telefone ? nome : '',
              phones: telefone ? [telefone] : [],
            }
          }
          ehNovo={!contato}
          teamId={teamId}
          refConversa={refConversa}
          onSalvo={onSalvo}
        />
      </div>

      {/* 3. Relações de família — SEMPRE visíveis e SEMPRE editáveis: sem
          registro canônico ainda, vincular cônjuge/filho cria o registro na
          sequência (uma única ação; dados da própria ficha). */}
      {teamId && (
        <PainelRelacoesContato
          contatoId={contatoId}
          teamId={teamId}
          ficha={{ nome, telefone, refConversa }}
          onContatoCriado={onContatoCriado}
          onAlterado={onRelacaoAlterada}
        />
      )}

      {/* 4. Tags — só admin edita (regra do usuário). */}
      <div
        className={
          compacto
            ? 'space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3'
            : 'space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 p-4'
        }
      >
        <span className="text-xs font-bold uppercase tracking-wider text-slate-800 block">
          Tags
        </span>
        {contatoId ? (
          <>
            <TagsPessoa
              escopo="contact"
              colecao="contacts"
              registroId={contatoId}
              idsAtuais={idsTags ?? []}
              // Exibição por escopo: SOMENTE tags próprias (contact+both). As
              // dos filhos ficam na seção própria logo abaixo (opção B).
              idsExibicao={idsComEscopo}
              tagsDoTime={tagsDoTime}
              podeEditar={podeEditarTags}
              onAlterado={onTagsAlterado}
            />
            {/* Seção própria "Tags dos alunos", rotulada POR FILHO — chips
                distintas das chips do contato; mesmo componente e mesma fonte
                usados na conversa (paridade ficha ↔ conversa). */}
            <TagsAlunosSecao
              idsContatos={contatoId}
              tagsDoTime={tagsDoTime}
              variante="ficha"
              className="mt-2"
            />
          </>
        ) : (
          <p className="text-[11px] italic text-slate-400">
            Este contato ainda não tem registro na base canônica — as tags ficam disponíveis após
            salvar os dados e cadastrar o contato.
          </p>
        )}
      </div>

      {/* 5. Ações destrutivas (exclusão lógica) — só admin (podeExcluir). Com
          registro canônico o botão é ativo; sem registro fica desabilitado
          com tooltip (Run 25b). */}
      {podeExcluir && (
        <div className="pt-2 border-t border-slate-200">
          {contatoId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setModalExcluirAberto(true)}
              className="w-full text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center gap-1.5 h-8 font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir contato
            </Button>
          ) : (
            <span
              title="Cadastre os dados e salve para poder excluir"
              className="block cursor-not-allowed"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled
                aria-disabled
                className="w-full text-xs text-rose-400 flex items-center justify-center gap-1.5 h-8 font-medium opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir contato
              </Button>
            </span>
          )}
        </div>
      )}

      {/* Referência do deal (quando existe). */}
      {dealId && (
        <div className="flex items-center gap-2 text-xs">
          <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
          <span className="truncate text-slate-600">Família no funil (deal {dealId})</span>
        </div>
      )}

      {/* Dialog de confirmação de exclusão lógica */}
      <Dialog open={modalExcluirAberto} onOpenChange={setModalExcluirAberto}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              Excluir contato?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 leading-relaxed pt-1">
              Tem certeza que deseja excluir <strong>{nome || 'este contato'}</strong>? Ele será
              removido da lista de contatos. O histórico de mensagens e relações permanecerá
              preservado no sistema.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={excluindo}
              onClick={() => setModalExcluirAberto(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={excluindo}
              onClick={executarExclusao}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
            >
              {excluindo ? 'Excluindo…' : 'Sim, excluir contato'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
