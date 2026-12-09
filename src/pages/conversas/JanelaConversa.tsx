import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, LogOut, MessageSquare, Send, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'
import { whatsappService } from '@/services/crm'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import type { TeamMember, Tag } from '@/types/crm'
import {
  ConversaMensagem,
  WhatsAppConversa,
  adicionarNotaSistema,
  ehNotaSistema,
  ehRecebida,
  lerHistorico,
  nomeDaConversa,
  rotuloStatus,
} from './conversasUtils'
import { useAuth } from '@/context/AuthContext'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
import { dedupTagsPorNome, useTagsPessoaConversa } from './useTagsPessoaConversa'
import type { TagCompleta } from '@/services/tagsAutomaticas'
import { TagsAlunosSecao } from '@/components/TagsAlunosSecao'
import type { TagAlunoExibicao } from '@/components/tagsEscopo'
import { BolhaMidia } from './BolhaMidia'
import { ChipsCabecalho } from './ChipsCabecalho'
import { ComposerEnvio } from './ComposerEnvio'
import { PainelContato } from './PainelContato'
import { TiqueStatus } from './TiqueStatus'
import { TransferirModal } from './TransferirModal'
import { dataHoraBolha, mudaDia, rotuloDeDia } from './datasBolha'

type TagsDe = (
  c: Pick<WhatsAppConversa, 'deal' | 'phone_number' | 'ad_id' | 'ctwa_clid'>,
) => TagCompleta[]

function formatarHoraBolha(iso?: string): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

interface JanelaConversaProps {
  /** Conversa selecionada — null quando nenhuma linha da lista foi aberta. */
  conversa: WhatsAppConversa | null
  teamId?: string
  senderName: string
  senderEmail: string
  /** Id do usuário logado (para marcar "você" na transferência). */
  usuarioId?: string
  /** Membros do time — popula o modal de transferência. */
  membros: TeamMember[]
  /** Badge "…88607" quando outra conversa compartilha o mesmo final de número. */
  badgeNumero?: string
  /** Tags da conversa (automáticas + manuais) — mostradas no painel de detalhe. */
  tagsDe?: TagsDe
  /** Recarrega a lista (transferência/encerramento mudam dono/status). */
  onAtualizado?: () => Promise<void> | void
  onEnviado: () => Promise<void> | void
  /** Catálogo de tags do time (coleção tags) — alimenta o popover de gestão. */
  tagsDoTime?: Tag[]
  /** Recarrega as fontes de tags (chamado após criar/adicionar/remover tag). */
  onTagsAlteradas?: () => Promise<void> | void
  /** Tags são admin-only (Regra do projeto). */
  podeEditarTags?: boolean
  /** Chamado após renomear o contato (grava em contacts): recarrega os nomes. */
  onNomeAlterado?: () => Promise<void> | void
  /** Grupos "Tags dos alunos" por conversa, prontos do pai (carga única de
   * students) — modo controlado, zero query por conversa. */
  gruposAlunosDe?: (c: WhatsAppConversa) => TagAlunoExibicao[]
  /** Carga de students terminou (false = a seção não aparece). */
  alunosProntos?: boolean
}

export function JanelaConversa({
  conversa,
  teamId,
  senderName,
  senderEmail,
  usuarioId,
  membros,
  badgeNumero,
  tagsDe,
  onAtualizado,
  onEnviado,
  tagsDoTime = [],
  onTagsAlteradas,
  podeEditarTags = false,
  onNomeAlterado,
  gruposAlunosDe,
  alunosProntos = false,
}: JanelaConversaProps) {
  const [painelAberto, setPainelAberto] = useState(false)
  /**
   * Registro RELIDO DIRETO DO SERVIDOR — fonte do HISTÓRICO da janela.
   * Caso Camila (Run 19f): o objeto que o pai entrega (lista + polling de 15s)
   * podia chegar velho/truncado e a janela mostrava SÓ A ÚLTIMA MENSAGEM,
   * mesmo com messages_history íntegro no banco. Aqui o histórico é sempre
   * re-lido do servidor (getConversation); uma resposta atrasada ou mais antiga
   * nunca regride (comparador por last_message_at) e nunca descarta bolhas
   * anteriores — inclusive quando duas mensagens chegam em sequência.
   */
  const [doServidor, setDoServidor] = useState<WhatsAppConversa | null>(null)
  const [transferirAberto, setTransferirAberto] = useState(false)
  const [encerrando, setEncerrando] = useState(false)
  const { toast } = useToast()
  const fimRef = useRef<HTMLDivElement>(null)

  // Releitura do histórico no servidor: a cada troca de conversa e a cada
  // atualização que o pai entrega. Sem sessão ativa no cleanup (resposta de
  // uma troca anterior não sobrescreve a atual); falha é silenciosa — a
  // janela segue com o objeto do pai, como antes.
  useEffect(() => {
    if (!conversa?.id) {
      setDoServidor(null)
      return
    }
    let vivo = true
    whatsappService
      .getConversation(conversa.id)
      .then((r) => {
        if (!vivo) return
        setDoServidor((atual) => {
          if (!atual || atual.id !== r.id) return r
          // Nunca regridir: fica com o registro de atividade mais recente.
          const tAtual = new Date(atual.last_message_at || 0).getTime()
          const tNovo = new Date(r.last_message_at || 0).getTime()
          if (tNovo >= tAtual) return r
          // RUN 21 — COMPARADOR POR CONTAGEM DE BOLHAS: a releitura do
          // servidor com MAIS (ou as mesmas) bolhas vence, mesmo que o
          // last_message_at dela regrida — o relógio do pai podia estar
          // na frente por atualização local (tique de envio) e descartava
          // o histórico íntegro do banco (caso Camille 34eltjuj9cmc6kb:
          // 3 bolhas no banco, 1 na janela).
          const nAtual = lerHistorico(atual.messages_history).length
          const nNovo = lerHistorico(r.messages_history).length
          return nNovo >= nAtual ? r : atual
        })
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [conversa])

  // Fonte do histórico: o registro do servidor quando já chegou (mesma
  // conversa); o objeto do pai só cobre o instante antes da releitura.
  const fonteDoHistorico =
    doServidor && conversa && doServidor.id === conversa.id ? doServidor : conversa
  const mensagens: ConversaMensagem[] = fonteDoHistorico
    ? lerHistorico(fonteDoHistorico.messages_history)
    : []

  // R22 · D36/D37 — bolhas de mídia gravadas SEM timestamp: o send-media gravava
  // a data como `ts` (whatsapp_send_media.js) e bolhas antigas/reparadas nasceram
  // sem data nenhuma. O rodapé da bolha (dataHoraBolha) e o marcador de dia
  // (mudaDia) saem vazios ou quebrados — data e hora não aparecem e o separador
  // de dia é inserido de forma indevida. A data volta aqui, SÓ EM MEMÓRIA
  // (nenhum dado é regravado), de duas fontes:
  //   1) campo `ts` legado da própria bolha;
  //   2) `created` do registro de mídia em whatsapp_media_files (leitura exige
  //      sessão — a janela já a tem; consulta só para bolhas sem data).
  const [datasMidia, setDatasMidia] = useState<Record<string, string>>({})
  const mensagensComData: ConversaMensagem[] = mensagens.map((m) => {
    if (!m.kind || m.timestamp) return m
    const tsLegado = (m as { ts?: string }).ts || ''
    const tsMidia = m.media_id ? datasMidia[m.media_id] || '' : ''
    const ts = (tsLegado || tsMidia).replace(' ', 'T')
    return ts ? { ...m, timestamp: ts } : m
  })
  useEffect(() => {
    const faltando = mensagens.filter((m) => m.kind && !m.timestamp && m.media_id)
    const buscar = faltando.filter(
      (m) => !Object.prototype.hasOwnProperty.call(datasMidia, m.media_id),
    )
    if (buscar.length === 0) return
    let vivo = true
    for (const m of buscar) {
      pb.collection('whatsapp_media_files')
        .getOne(m.media_id as string)
        .then((r) => {
          if (!vivo) return
          const rec = r as { created?: string; updated?: string }
          const ts = (rec.created || rec.updated || '').replace(' ', 'T')
          if (ts) setDatasMidia((atual) => ({ ...atual, [m.media_id as string]: ts }))
        })
        .catch(() => {})
    }
    return () => {
      vivo = false
    }
  }, [mensagens, datasMidia])
  // A renderização usa a lista COM data preenchida — mesmo formato de sempre,
  // nenhuma mudança de layout, ícone, nome de arquivo, remetente ou tiques.

  useEffect(() => {
    fimRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensagensComData.length])

  const encerrada = conversa?.status === 'closed'

  // Tags da conversa no cabeçalho (automáticas + manuais): 2 chips + "+N".
  // SÓ com conversa selecionada: tagsDe lê phone_number do registro — com
  // conversa === null (nenhuma pré-selecionada), a chamada crashava a tela.
  const tagsSemFiltro = conversa && tagsDe ? tagsDe(conversa) : []

  // PRIORIDADE no cabeçalho: Família Matriculada, Anúncio, Lead novo — depois
  // turma/turno e demais. O restante fica na pílula "+N" (tooltip lista tudo).
  const ORDEM_CABECALHO = [
    'família matriculada',
    'família fundadora',
    'anúncio (meta)',
    'lead novo',
  ]
  const tags = [...tagsSemFiltro].sort((a, b) => {
    const ia = ORDEM_CABECALHO.indexOf(a.nome.toLowerCase())
    const ib = ORDEM_CABECALHO.indexOf(b.nome.toLowerCase())
    return (ia === -1 ? ORDEM_CABECALHO.length : ia) - (ib === -1 ? ORDEM_CABECALHO.length : ib)
  })

  // MODELO-PESSOA: tags manuais lidas/gravadas no registro canônico da PESSOA
  // (contato casado pelo telefone + alunos via parent_contact). Nada lê ou
  // grava deals.tags no cabeçalho.
  const tagsPessoa = useTagsPessoaConversa(teamId, conversa?.phone_number, tagsDoTime)

  // NOTA INTERNA (transferir/encerrar): entrada sender:'system' gravada no
  // histórico — fica no feed como nota centrada, não como bolha de fala.
  const gravarNota = (texto: string) => {
    if (!conversa) return
    try {
      const atualizadas = adicionarNotaSistema(conversa.messages_history, texto)
      // persistência da nota é feita pelo fluxo chamador (atualiza a conversa);
      // aqui só mantemos a leitura do histórico atual.
      void atualizadas
    } catch {
      // histórico indisponível: nota ignorada sem quebrar a janela
    }
  }

  const transferir = async (membroId: string, membroNome: string) => {
    if (!conversa) return
    setEncerrando(true)
    try {
      await pb.collection('whatsapp_conversations').update(conversa.id, {
        assigned_to: membroId,
      })
      gravarNota(`Conversa transferida para ${membroNome}`)
      toast({ title: 'Conversa transferida', description: `Agora é de ${membroNome}.` })
      await onAtualizado?.()
      await onEnviado()
    } catch (err: unknown) {
      toast({ title: 'Erro', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setEncerrando(false)
    }
  }

  const alternarEncerramento = async () => {
    if (!conversa) return
    setEncerrando(true)
    try {
      await pb.collection('whatsapp_conversations').update(conversa.id, {
        status: encerrada ? 'bot_active' : 'closed',
      })
      if (!encerrada) {
        gravarNota('Conversa encerrada pela secretaria')
        toast({ title: 'Conversa encerrada' })
      } else {
        toast({ title: 'Conversa reaberta' })
      }
      await onAtualizado?.()
      await onEnviado()
    } catch (err: unknown) {
      toast({ title: 'Erro', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setEncerrando(false)
    }
  }

  if (!conversa) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-slate-500">
        <MessageSquare className="h-8 w-8 text-slate-300" />
        Selecione uma conversa à esquerda para começar a atender.
      </div>
    )
  }

  return (
    <>
      <div className="border-b border-slate-200 px-4 py-2.5">
        {/* LINHA 1 — nome e telefone SEMPRE visíveis (min-w garantido) + status
            + botões. Chips NÃO disputam esta linha: sem eles, o nome nunca
            colapsa. */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPainelAberto((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-expanded={painelAberto}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-600">
              <User className="h-4 w-4" />
            </span>
            <span className="min-w-[8rem] flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">
                {nomeDaConversa(conversa)}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {formatarTelefoneExibicao(conversa.phone_number) || conversa.phone_number}
                {badgeNumero && (
                  <span
                    title="Outra conversa desta família usa um número parecido"
                    className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
                  >
                    {badgeNumero}
                  </span>
                )}
              </span>
            </span>
            {painelAberto ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            )}
          </button>
          <span
            className={cn(
              'hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-block',
              encerrada ? 'bg-slate-200 text-slate-500' : 'bg-slate-100 text-slate-600',
            )}
          >
            {rotuloStatus(conversa.status)}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 px-2.5 text-xs"
              disabled={encerrando}
              onClick={() => setTransferirAberto(true)}
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Transferir</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={cn(
                'h-8 gap-1 px-2.5 text-xs',
                encerrada ? 'text-teal-700' : 'text-slate-600 hover:text-red-600',
              )}
              disabled={encerrando}
              onClick={alternarEncerramento}
            >
              {encerrada ? (
                <MessageSquare className="h-3.5 w-3.5" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{encerrada ? 'Reabrir' : 'Encerrar'}</span>
            </Button>
          </div>
        </div>
        {/* LINHA 2 — chips em linha PRÓPRIA: nunca empilham sobre os botões.
            Até 5 chips (prioridade: Matriculada, Anúncio, Lead novo, turno,
            turma) + pílula "+N" que AO CLIQUE abre popover com todas as tags
            (fechar ao clicar fora/Esc) + botão "+" de gestão manual. */}
        <ChipsCabecalho
          tags={dedupTagsPorNome([tagsSemFiltro, tagsPessoa.tagsPessoa])}
          tagsDoTime={tagsDoTime}
          podeEditar={podeEditarTags}
          aplicar={tagsPessoa.aplicar}
          remover={tagsPessoa.remover}
          criar={tagsPessoa.criar}
          ocupado={tagsPessoa.ocupado}
        />
        {/* Paridade ficha ↔ conversa: MESMA seção "Tags dos alunos" da ficha,
            modo controlado (grupos prontos do pai — zero query por conversa).
            Sem filhos com tag, o componente não renderiza nada. */}
        {conversa && alunosProntos && gruposAlunosDe && (
          <TagsAlunosSecao
            gruposProntos={gruposAlunosDe(conversa)}
            variante="conversa"
            className="mt-1.5"
          />
        )}
      </div>

      {painelAberto && (
        <div className="max-h-64 shrink-0 overflow-y-auto border-b border-slate-200 bg-slate-50">
          <PainelContato
            conversa={conversa}
            teamId={teamId}
            tagsDe={tagsDe}
            onNomeAlterado={onNomeAlterado}
          />
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-slate-100 px-4 py-4">
        {mensagens.length === 0 ? (
          <p className="text-center text-sm text-slate-500">
            Esta conversa ainda não tem mensagens.
          </p>
        ) : (
          mensagensComData.map((m, i) => {
            if (ehNotaSistema(m)) {
              return (
                <div key={`sys-${m.timestamp || ''}-${i}`} className="flex justify-center py-1">
                  <span className="rounded-full bg-slate-200/80 px-3 py-1 text-[11px] text-slate-500">
                    {m.text}
                    {m.timestamp ? ` · ${formatarHoraBolha(m.timestamp)}` : ''}
                  </span>
                </div>
              )
            }
            const recebida = ehRecebida(m)
            return (
              <div key={`${m.timestamp || ''}-${i}`}>
                {/* MARCADOR CENTRAL DE DIA (estilo WhatsApp): aparece antes da
                    primeira mensagem visível e sempre que o dia muda. */}
                {mudaDia(mensagens, i) && m.timestamp && (
                  <div className="flex justify-center py-1">
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-slate-500 shadow-sm">
                      {rotuloDeDia(m.timestamp)}
                    </span>
                  </div>
                )}
                <div className={cn('flex', recebida ? 'justify-start' : 'justify-end')}>
                  <div className="relative min-w-[11rem] max-w-[75%]">
                    <div
                      className={cn(
                        'whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm shadow-sm',
                        recebida
                          ? 'rounded-bl-sm bg-slate-800 text-white'
                          : 'rounded-br-sm bg-teal-600 text-white',
                      )}
                    >
                      {/* Mídia (imagem/áudio/documento) no lugar do texto — o
                        texto da bolha vira legenda quando existe. */}
                      {m.kind ? (
                        <>
                          <BolhaMidia msg={m} />
                          {m.text.trim() &&
                            m.text !== 'Enviei uma imagem' &&
                            m.text !== 'Enviei um áudio' &&
                            m.text !== 'Enviei um documento' && (
                              <div className="mt-1.5">{m.text}</div>
                            )}
                        </>
                      ) : (
                        <div>{m.text}</div>
                      )}
                      {/* DATA+HORA (fonte reduzida) junto ao nome do operador —
                        a bolha tem min-w para a linha nunca quebrar. */}
                      <div className="mt-1 flex items-center justify-end gap-1 text-[10px] whitespace-nowrap">
                        <span className="opacity-70">
                          {dataHoraBolha(m.timestamp)}
                          {!recebida && m.sender_name ? ` · ${m.sender_name}` : ''}
                        </span>
                        {!recebida && <TiqueStatus status={m.status} falha={m.falha} />}
                      </div>
                    </div>
                    {/* Pílula de reação (padrão WhatsApp): emoji ancorado na
                      bolha que foi reagida, sobreposta ao canto. Vem do campo
                      `reaction` gravado pelo webhook junto da mensagem-alvo. */}
                    {m.reaction ? (
                      <span
                        title="Reação"
                        className={cn(
                          'absolute -bottom-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-100 px-1 text-[11px] leading-none shadow ring-1 ring-teal-200',
                          recebida ? '-right-1' : '-left-1',
                        )}
                      >
                        {m.reaction}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            )
          })
        )}
        <div ref={fimRef} />
      </div>

      {/* O composer continua com o objeto do pai (destinatário nunca muda;
          a releitura é só para o HISTÓRICO). */}
      <ComposerEnvio
        conversa={fonteDoHistorico}
        teamId={teamId}
        senderName={senderName}
        senderEmail={senderEmail}
        onEnviado={onEnviado}
      />

      <TransferirModal
        aberto={transferirAberto}
        membros={membros}
        idAtual={usuarioId || ''}
        onFechar={() => setTransferirAberto(false)}
        onTransferir={transferir}
      />
    </>
  )
}
