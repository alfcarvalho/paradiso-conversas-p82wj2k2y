/**
 * PainelContato — painel de detalhe do contato (cabeçalho da janela de
 * conversa). Mostra nome canônico (`contacts`) e telefone, RELAÇÕES de
 * família, TAGS da família (admin-only edit) e agora também a EDIÇÃO dos
 * dados gerais do contato — TODOS os usuários editam dados; tags só admin.
 */
import React, { useEffect, useState } from 'react'
import { ExternalLink, Phone, User } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Chip, TagsPessoa, carregarTagsDoTime, useTagsDaFamilia } from '@/components/TagsPessoa'
import { PainelRelacoesContato } from '@/components/PainelRelacoesContato'
import { FormDadosContato } from '@/components/FormDadosContato'
import type { DadosContato } from '@/components/FormDadosContato'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { useAuth } from '@/context/AuthContext'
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

export function PainelContato({ conversa, teamId, tagsDe, onNomeAlterado }: PainelContatoProps) {
  const { role } = useAuth()
  const ehAdmin = role === 'admin'
  // Tags do time + resolução do contato canônico (por telefone) para a seção
  // "Tags da família" — carregados junto com o painel, sem recarregar a página.
  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [contato, setContato] = useState<DadosContato | null>(null)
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
        const achou = contatos.find((c) => {
          const phones = Array.isArray(c.phones) ? c.phones : []
          return phones.some((tel) => chaveContato(String(tel)) === chave)
        })
        setContato((achou as DadosContato) ?? null)
        setContatoId(achou?.id ?? null)
      } catch {
        if (!cancelado) {
          setContato(null)
          setContatoId(null)
        }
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

  /**
   * Após salvar a ficha: espelha o nome na conversa (o inbox usa os nomes da
   * conversa até o próximo carregamento) e atualiza o contato local.
   */
  const aposSalvar = async (atualizado: DadosContato) => {
    const novoNome = String(atualizado.canonical_name || '').trim()
    if (novoNome && !contatoId) {
      // A ficha criou o contato (não estava casado) — passa a valer.
      setContato(atualizado)
      setContatoId(atualizado.id)
    } else {
      setContato(atualizado)
    }
    if (novoNome) {
      try {
        await pb.collection('whatsapp_conversations').update(conversa.id, {
          family_name: novoNome,
          display_name: novoNome,
          name_edited: true,
        })
      } catch {
        /* nome da conversa é espelho — falha não invalida a ficha */
      }
      await onNomeAlterado?.()
    }
  }

  const tags = tagsDe ? tagsDe(conversa) : []

  return (
    <div className="space-y-3 p-4 text-sm">
      {/* Nome e telefone do contato (identificador da base canônica). */}
      <div className="flex items-center gap-2">
        <User className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{nomeAtual}</span>
      </div>
      <div className="flex items-center gap-2 text-slate-600">
        <Phone className="h-4 w-4 shrink-0 text-slate-400" />
        <span className="truncate">{conversa.phone_number}</span>
      </div>

      {/* Dados gerais do contato — TODOS os usuários editam (nome, telefone,
          endereço, e-mail, observações). Sem contato casado, a ficha cria um. */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
        <FormDadosContato
          compacto
          contato={
            contato || {
              id: '__novo__',
              canonical_name: nomeAtual !== conversa.phone_number ? nomeAtual : '',
              phones: conversa.phone_number ? [conversa.phone_number] : [],
            }
          }
          ehNovo={!contato}
          teamId={teamId}
          refConversa={{ type: 'conversa', id: conversa.id }}
          onSalvo={aposSalvar}
        />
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
          Contato ainda não casado com a base — salve a ficha para cadastrar.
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
