import React, { useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, Pencil, Phone, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import pb from '@/lib/pocketbase/client'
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

      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <ChipTag key={t.nome} tag={t} />
          ))}
        </div>
      )}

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
