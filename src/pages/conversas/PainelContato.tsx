/**
 * PainelContato — painel de detalhe do contato na janela de conversa.
 *
 * Agora é só o CONTAINER: monta a FichaContato única (mesma ficha de
 * /contatos) com os dados resolvidos da conversa — nome canônico casado por
 * telefone, tags automáticas da conversa e tags da família (contato + filhos).
 * A estrutura interna (cabeçalho → dados gerais → relações → tags) vive na
 * FichaContato; nada aqui decide a ordem das seções.
 */
import React, { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { FichaContato } from '@/components/FichaContato'
import { Chip, carregarTagsDoTime, useTagsDaFamilia } from '@/components/TagsPessoa'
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
  // Catálogo do time + resolução do contato canônico (por telefone) — a ficha
  // em si vive em FichaContato; aqui só resolvemos o que ela precisa.
  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [contato, setContato] = useState<DadosContato | null>(null)
  const [contatoId, setContatoId] = useState<string | null>(null)
  const [idsTags, setIdsTags] = useState<string[]>([])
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
        setIdsTags(Array.isArray(achou?.tags) ? (achou!.tags as string[]) : [])
      } catch {
        if (!cancelado) {
          setContato(null)
          setContatoId(null)
          setIdsTags([])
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
   * conversa até o próximo carregamento) e atualiza o contato local — quando a
   * ficha criou o registro (não estava casado), o contatoId muda e a FichaContato
   * remonta com as relações já editáveis, sem reabrir o painel.
   */
  const aposSalvar = async (atualizado: DadosContato) => {
    const novoNome = String(atualizado.canonical_name || '').trim()
    if (!contatoId && atualizado.id && atualizado.id !== '__novo__') {
      // A ficha criou o contato — passa a valer (relações/tags destravam).
      setContato(atualizado)
      setContatoId(atualizado.id)
      setIdsTags(Array.isArray(atualizado.tags) ? (atualizado.tags as string[]) : [])
    } else {
      setContato(atualizado)
      setIdsTags(Array.isArray(atualizado.tags) ? (atualizado.tags as string[]) : [])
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
      {/* Tags automáticas da conversa (anúncio/lead novo) — da conversa, não
          da base canônica; ficam fora da FichaContato de propósito. */}
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <ChipTag key={t.nome} tag={t} />
          ))}
        </div>
      )}

      {/* A MESMA ficha de /contatos (FichaContato única). */}
      <FichaContato
        nome={nomeAtual}
        telefone={conversa.phone_number || ''}
        contato={contato}
        contatoId={contatoId}
        teamId={teamId}
        compacto
        refConversa={{ type: 'conversa', id: conversa.id }}
        tagsDoTime={tagsDoTime}
        idsTags={idsTags}
        podeEditarTags={ehAdmin}
        onTagsAlterado={setIdsTags}
        onSalvo={aposSalvar}
        onContatoCriado={(novoId) => {
          // O painel de relações criou OU REUSOU o registro canônico (contato
          // não casado): adota o id — destrava relações/tags na hora, sem
          // reabrir nada nem exigir editar+salvar.
          setContatoId(novoId)
        }}
        onRelacaoAlterada={(id) => {
          // Relação gravada: recarrega o registro canônico para refletir
          // spouse/filhos no restante da ficha (tags da família etc.).
          pb.collection('contacts')
            .getOne<DadosContato>(id)
            .then((r) => {
              setContato(r)
              setIdsTags(Array.isArray(r.tags) ? (r.tags as string[]) : [])
            })
            .catch(() => {})
        }}
        dealId={conversa.deal}
      />

      {/* Tags da família: as de cada filho (students via parent_contact), com
          etiqueta do filho ao lado do chip — específico do painel de conversa. */}
      {contatoId && filhos.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 block">
            Tags dos alunos da família
          </span>
          {filhos.map((f) =>
            f.tags.length === 0 ? null : (
              <div key={f.aluno} className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                  {f.aluno}
                </span>
                {f.tags.map((t) => (
                  <Chip key={`${f.aluno}-${t.id}`} tag={t} />
                ))}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  )
}
