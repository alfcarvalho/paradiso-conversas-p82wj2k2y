import React, { useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, Pencil, Phone, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import pb from '@/lib/pocketbase/client'
import { Chip, TagsPessoa, carregarTagsDoTime, useTagsDaFamilia } from '@/components/TagsPessoa'
import { PainelRelacoesContato } from '@/components/PainelRelacoesContato'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { chaveContato } from './useNomesContatos'
import { nomeDaConversa } from './conversasUtils'
import { ChipTag } from './ChipTag'
import type { WhatsAppConversa } from './conversasUtils'
import type { TagCompleta } from '@/services/tagsAutomaticas'

type TagsDe = (
  c: Pick<WhatsAppConversa, 'deal' | 'phone_number' | 'ad_id' | 'ctwa_clid'>,
) => TagCompleta[]

interface PainelContatoProps {
  conversa: WhatsAppConversa
  teamId?: string
  tagsDe?: TagsDe
  /** Chamado após o nome canônico mudar — recarrega nomes da lista/janela. */
  onNomeAlterado?: () => Promise<void> | void
}

/**
 * Painel de detalhe do contato (cabeçalho da janela da conversa). Mostra o nome
 * canônico (base `contacts`) e o telefone, e permite RENOMEAR — gravando em
 * `contacts.canonical_name`. Como o inbox resolve nomes por `contacts` no
 * carregamento, o nome persiste após F5.
 */
export function PainelContato({ conversa, teamId, tagsDe, onNomeAlterado }: PainelContatoProps) {
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState('')
  const [salvando, setSalvando] = useState(false)
  const { toast } = useToast()
  const { role } = useAuth()
  const ehAdmin = role === 'admin'
  // Tags do time + resolução do contato canônico (por telefone) para a seção
  // "Tags da família" — carregados junto com o painel, sem recarregar a página.
  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [contatoId, setContatoId] = useState<string | null>(null)
  const { filhos, tagsContato } = useTagsDaFamilia(contatoId, tagsDoTime)

  useEffect(() => {
    let cancelado = false
    if (!teamId) return
    ;(async () => {
      try {
        // Catálogo COMPLETO (sem filtro de escopo): o TagsPessoa filtra os
        // sugeridos pelo escopo, mas os chips dos filhos precisam de tags de
        // escopo student (ex.: "Matriculado 2027") que estão no mesmo catálogo.
        const [tags, contatos] = await Promise.all([
          carregarTagsDoTime(teamId),
          // Casamento por telefone: últimos 8 dígitos do phones (o campo é json
          // de strings — a API não consulta dentro do array no filtro).
          pb.collection('contacts').getFullList({ filter: `team = "${teamId}"` }),
        ])
        if (cancelado) return
        setTagsDoTime(tags)
        const chave = chaveContato(conversa.phone_number || '')
        const achou = contatos.find((contato) => {
          const phones = Array.isArray(contato.phones) ? contato.phones : []
          return phones.some((tel) => chaveContato(String(tel)) === chave)
        })
        setContatoId(achou?.id ?? null)
      } catch {
        if (!cancelado) setContatoId(null)
      }
    })()
    return () => {
      cancelado = true
    }
  }, [teamId, conversa.id, conversa.phone_number])

  // Nome canônico (contacts): chega já enriquecido na conversa como
  // `contato_nome` (casamento por telefone feito pelo useNomesContatos do pai)
  // e é o primeiro fallback de nomeDaConversa. Sem contato casado, cai no que
  // a conversa traz hoje (display_name/family_name/profile_name).
  const nomeAtual = (conversa.contato_nome || '').trim() || nomeDaConversa(conversa)

  useEffect(() => {
    setEditando(false)
    setSalvando(false)
  }, [conversa.id])

  /**
   * Grava o novo nome em `contacts.canonical_name` do contato casado por
   * telefone (últimos 8 dígitos). Cria o contato quando ele ainda não existe —
   * renomear também é cadastrar. O que hoje é atualizado (family_name /
   * display_name da conversa) continua sendo atualizado em conjunto.
   */
  const renomear = async () => {
    const novo = valor.trim()
    if (!novo || salvando) return
    setSalvando(true)
    try {
      const chave = chaveContato(conversa.phone_number || '')
      if (chave && teamId) {
        // Contato existente por telefone: getFullList do time + casamento pelos
        // últimos 8 dígitos do phones (o campo é json de strings — a API não
        // consulta dentro do array no filtro). O filtro `team` no servidor
        // evita baixar contatos de outra escola.
        const porTelefone = await pb.collection('contacts').getFullList({
          filter: `team = "${teamId}"`,
          sort: '-created',
          batch: 500,
        })
        const existente = porTelefone.find((contato) => {
          const phones = Array.isArray(contato.phones) ? contato.phones : []
          return phones.some((tel) => chaveContato(String(tel)) === chave)
        })
        if (existente) {
          await pb.collection('contacts').update(existente.id, { canonical_name: novo })
        } else {
          await pb.collection('contacts').create({
            team: teamId,
            canonical_name: novo,
            phones: [chave],
            origin: 'whatsapp',
            source_refs: [{ type: 'conversa', id: conversa.id }],
          })
        }
      }
      // Continua atualizando o que hoje é atualizado (conversa).
      await pb.collection('whatsapp_conversations').update(conversa.id, {
        family_name: novo,
        display_name: novo,
        name_edited: true,
      })
      toast({ title: 'Contato renomeado', description: `Agora é “${novo}”.` })
      setEditando(false)
      await onNomeAlterado?.()
    } catch (err: unknown) {
      toast({
        title: 'Erro ao renomear',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  const tags = tagsDe ? tagsDe(conversa) : []

  return (
    <div className="space-y-3 p-4 text-sm">
      {/* Nome do contato — clicar no lápis abre a edição inline. */}
      <div className="flex items-center gap-2">
        <User className="h-4 w-4 shrink-0 text-slate-400" />
        {editando ? (
          <form
            className="flex min-w-0 flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void renomear()
            }}
          >
            <Input
              autoFocus
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="Nome do contato"
              className="h-8 text-sm"
              disabled={salvando}
            />
            <Button
              type="submit"
              size="sm"
              className="h-8 px-2.5"
              disabled={salvando || !valor.trim()}
            >
              {salvando ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              <span className="sr-only">Salvar nome</span>
            </Button>
          </form>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{nomeAtual}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-slate-400 hover:text-slate-600"
              onClick={() => {
                setValor(nomeAtual === conversa.phone_number ? '' : nomeAtual)
                setEditando(true)
              }}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span className="sr-only">Renomear contato</span>
            </Button>
          </>
        )}
      </div>

      {/* Telefone: único identificador do contato na base canônica. */}
      <div className="flex items-center gap-2 text-slate-600">
        <Phone className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="truncate">{conversa.phone_number}</span>
      </div>

      {/* Relações de família (cônjuge/filhos) — TODOS os usuários editam (Run A). */}
      {contatoId && teamId && <PainelRelacoesContato contatoId={contatoId} teamId={teamId} />}

      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <ChipTag key={t.nome} tag={t} />
          ))}
        </div>
      )}

      {/* Tags da família: as do próprio contato + as de cada filho (students
          via parent_contact), com etiqueta do filho ao lado do chip. */}
      {contatoId ? (
        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
            Tags da família
          </span>
          <TagsPessoa
            escopo="contact"
            colecao="contacts"
            registroId={contatoId}
            idsAtuais={tagsContato}
            tagsDoTime={tagsDoTime}
            podeEditar={ehAdmin}
          />
          {filhos.map((f) =>
            f.tags.length === 0 ? null : (
              <div key={f.aluno} className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                  {f.aluno}
                </span>
                {f.tags.map((t) => (
                  <Chip key={`${f.aluno}-${t.id}`} tag={t} />
                ))}
              </div>
            ),
          )}
          {filhos.length === 0 && ehAdmin && (
            <p className="text-[11px] text-slate-400 italic">
              Nenhum aluno vinculado a este contato (parent_contact).
            </p>
          )}
        </div>
      ) : ehAdmin ? (
        <p className="text-[11px] text-slate-400 italic">
          Contato ainda não casado com a base — renomeie para cadastrar.
        </p>
      ) : null}

      {conversa.deal && (
        <div className="flex items-center gap-2">
          <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
          <a
            href={`/negocios/${conversa.deal}`}
            className="truncate text-teal-700 hover:underline"
            onClick={(e) => e.preventDefault()}
          >
            Ver família na base (deal {conversa.deal})
          </a>
        </div>
      )}
    </div>
  )
}
