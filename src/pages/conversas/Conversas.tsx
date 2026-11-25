import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { teamService, whatsappService } from '@/services/crm'
import { useToast } from '@/hooks/use-toast'
import type { TeamMember } from '@/types/crm'
import {
  AbaConversas,
  WhatsAppConversa,
  chaveTelefone,
  ehArquivada,
  finalDoNumero,
  nomeDaConversa,
  ordenarPorAtividade,
} from './conversasUtils'
import { chaveTelefone as chaveTelefoneLib, ultimos8 } from '@/lib/telefone'
import pb from '@/lib/pocketbase/client'
import { normalizarTexto } from '@/lib/texto'
import { ListaConversas } from './ListaConversas'
import { JanelaConversa } from './JanelaConversa'
import { enriquecerComContatos, useNomesContatos } from './useNomesContatos'
import { useTagsConversas } from './useTagsConversas'
import {
  gruposTagsDosFilhos,
  useAlunosDoTime,
  type TagAlunoExibicao,
} from '@/components/tagsEscopo'
import type { Tag } from '@/types/crm'
import type { TagCompleta } from '@/services/tagsAutomaticas'
import type { TagFiltro } from './ListaConversas'

const INTERVALO_POLLING_MS = 15000

/**
 * Inbox de WhatsApp (/conversas): lista à esquerda, janela da conversa à direita.
 * Conversas `closed` ficam na aba "Arquivadas". `?telefone=` pré-seleciona a conversa.
 * Auto-refresh: polling leve (15s) + recarga quando a janela volta ao foco —
 * mensagens novas da família aparecem sem recarregar a página.
 */
export function Conversas() {
  const { team, user, role } = useAuth()
  const { toast } = useToast()
  const [searchParams] = useSearchParams()
  const [conversas, setConversas] = useState<WhatsAppConversa[]>([])
  const [carregando, setCarregando] = useState(true)
  const [aba, setAba] = useState<AbaConversas>('abertas')
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null)
  const [membros, setMembros] = useState<TeamMember[]>([])
  const [filtroStatus, setFiltroStatus] = useState<string>('todos')
  const [filtroAtendente, setFiltroAtendente] = useState<string>('todos')
  const [busca, setBusca] = useState('')
  /** Tags selecionadas no filtro (multi-seleção, OR): vazia = sem filtro. */
  const [filtroTags, setFiltroTags] = useState<string[]>([])
  const telefoneAplicado = useRef<string | null>(null)

  const teamId = team?.id
  const telefoneUrl = searchParams.get('telefone') || ''

  // Números de origem do WhatsApp do time (whatsapp_settings): principal e
  // família. Usados só para o indicador colorido de origem nas conversas.
  const [numerosOrigem, setNumerosOrigem] = useState({ principal: '', familia: '' })
  useEffect(() => {
    if (!teamId) return
    let vivo = true
    pb.collection('whatsapp_settings')
      .getFirstListItem<{ phone_number_id?: string; phone_number_id_familia?: string }>(
        `team="${teamId}"`,
      )
      .then((r) => {
        if (vivo)
          setNumerosOrigem({
            principal: r.phone_number_id || '',
            familia: r.phone_number_id_familia || '',
          })
      })
      .catch(() => {
        // Sem configuração legível: a lista segue sem indicador de origem.
      })
    return () => {
      vivo = false
    }
  }, [teamId])

  const carregar = useCallback(async () => {
    if (!teamId) return
    try {
      // Limite alto: a lista precisa das conversas abertas e arquivadas do time.
      const lista = await whatsappService.getConversationsByTeam(teamId, 300)
      setConversas(ordenarPorAtividade(lista))
    } catch {
      // Silencioso no polling: uma queda momentânea de rede não pode encher a
      // tela de toasts — o próximo ciclo tenta de novo.
      setCarregando(false)
    } finally {
      setCarregando(false)
    }
  }, [teamId, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  // Auto-refresh 1/2: polling leve. Para quando a aba está em segundo plano.
  useEffect(() => {
    if (!teamId) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') carregar()
    }, INTERVALO_POLLING_MS)
    return () => window.clearInterval(id)
  }, [carregar, teamId])

  // Auto-refresh 2/2: recarrega quando o usuário volta para a aba/janela.
  useEffect(() => {
    const aoFocar = () => {
      if (document.visibilityState === 'visible') carregar()
    }
    window.addEventListener('focus', aoFocar)
    document.addEventListener('visibilitychange', aoFocar)
    return () => {
      window.removeEventListener('focus', aoFocar)
      window.removeEventListener('visibilitychange', aoFocar)
    }
  }, [carregar])

  // Atendentes do time para o filtro por assigned_to.
  useEffect(() => {
    const buscarMembros = async () => {
      if (!teamId) return
      try {
        setMembros(await teamService.getMembers(teamId))
      } catch {
        setMembros([])
      }
    }
    buscarMembros()
  }, [teamId])

  // Pré-seleção pelo ?telefone= — aplicada uma vez por telefone, para não
  // desfazer a escolha da secretaria quando a lista recarrega.
  useEffect(() => {
    const chave = chaveTelefone(telefoneUrl)
    if (!chave || conversas.length === 0) return
    if (telefoneAplicado.current === telefoneUrl) return
    const alvo = conversas.find((c) => chaveTelefone(c.phone_number || '') === chave)
    if (!alvo) return
    telefoneAplicado.current = telefoneUrl
    setAba(ehArquivada(alvo) ? 'arquivadas' : 'abertas')
    setSelecionadaId(alvo.id)
  }, [telefoneUrl, conversas])

  // Nomes completos do CRM: casamento conversa ↔ contato pelo telefone, em
  // tempo de leitura (nada é gravado). Vale para lista, janela e painel.
  // Tags automáticas + manuais (RD): carregadas pelo useNomesContatos —
  // null enquanto a carga do pai corre.
  const {
    nomes: nomesContatos,
    pronto: nomesProntos,
    tagsPorChave,
    contatoIdPorChave,
    recarregar: recarregarNomes,
  } = useNomesContatos(teamId)
  const conversasComNome = useMemo(
    () => enriquecerComContatos(conversas, nomesContatos),
    [conversas, nomesContatos],
  )

  // Tags do CONTATO da conversa (FONTE CANÔNICA contacts.tags — Run 9): o
  // useNomesContatos já carregou contacts e devolve tagsPorChave; o hook de
  // tags só resolve os ids no catálogo do time. Nada de deals/students aqui.
  const {
    catalogo: catalogoTags,
    tagsDaConversa,
    recarregar: recarregarTags,
  } = useTagsConversas({
    teamId,
    tagsPorChave,
    recarregarContatos: recarregarNomes,
    podeEditar: role === 'admin',
  })

  // Carga ÚNICA de students por tela (mesmo cache do espelho da ficha —
  // tagsEscopo.alunosDoTime, 60s de TTL): alimenta a seção "Tags dos alunos"
  // da lista E do cabeçalho. NUNCA query por linha — o vínculo contato↔filho
  // é casado em memória (students.parents = contacts.id).
  const { alunos: alunosEspelho, pronto: alunosProntos } = useAlunosDoTime(teamId)

  // Chave de telefone → grupos "Tags dos alunos" do contato da conversa:
  // calculado UMA vez para todas as conversas (em memória sobre as duas
  // cargas únicas — contacts e students), consumido sincronicamente por
  // lista e cabeçalho. Contato sem filho com tag → lista vazia (sem seção).
  const gruposAlunosPorChave = useMemo(() => {
    const mapa = new Map<string, TagAlunoExibicao[]>()
    if (!alunosProntos || catalogoTags.length === 0) return mapa
    // Índice por contato: students cujos `parents` incluem o contato.
    for (const [chave, contatoId] of contatoIdPorChave) {
      mapa.set(chave, gruposTagsDosFilhos([contatoId], alunosEspelho, catalogoTags))
    }
    return mapa
  }, [alunosProntos, alunosEspelho, catalogoTags, contatoIdPorChave])

  /** Grupos prontos da conversa (chave de telefone) — p/ lista e cabeçalho. */
  const gruposAlunosDe = useCallback(
    (c: Pick<WhatsAppConversa, 'phone_number'>): TagAlunoExibicao[] => {
      const chave = chaveTelefoneLib(c.phone_number || '')
      if (!chave) return []
      return gruposAlunosPorChave.get(chave) ?? gruposAlunosPorChave.get(ultimos8(chave)) ?? []
    },
    [gruposAlunosPorChave],
  )

  // `tagsDe` sincrônico sobre as conversas já enriquecidas — MESMO conjunto
  // gravado em contacts.tags (o que /contatos mostra na ficha).
  const tagsDe = useCallback(
    (c: Pick<WhatsAppConversa, 'phone_number'>) =>
      tagsDaConversa(c).map(
        (t): TagCompleta => ({
          nome: t.name,
          cor: t.color || '#64748B',
          automatica: false,
        }),
      ),
    [tagsDaConversa],
  )
  // Filtro por tag: catálogo do time com contagem de conversas que o têm.
  const tagsDisponiveis = useMemo<TagFiltro[]>(() => {
    if (catalogoTags.length === 0) return []
    const contagem = new Map<string, number>()
    for (const c of conversasComNome) {
      for (const t of tagsDaConversa(c)) {
        contagem.set(t.name, (contagem.get(t.name) || 0) + 1)
      }
    }
    return catalogoTags.map((t) => ({
      nome: t.name,
      cor: t.color || '#64748B',
      automatica: false,
      total: contagem.get(t.name) || 0,
    }))
  }, [catalogoTags, conversasComNome, tagsDaConversa])

  // Busca local (sem chamada ao banco): casa o nome EFETIVO exibido — já
  // casado com a base de contatos — e os últimos dígitos do telefone,
  // case-insensitive.
  const passaNaBusca = (c: WhatsAppConversa) => {
    // SEM ACENTO (regra geral): nome comparado ignorando acentos/caixa
    // (normalizarTexto, src/lib/texto.ts).
    const t = normalizarTexto(busca)
    if (!t) return true
    const tSohDigitos = t.replace(/\D/g, '')
    if (tSohDigitos.length >= 3) {
      const digitos = (c.phone_number || '').replace(/\D/g, '')
      if (digitos.endsWith(tSohDigitos)) return true
    }
    return normalizarTexto(nomeDaConversa(c)).includes(t)
  }

  const abertas = conversasComNome.filter((c) => !ehArquivada(c))
  const arquivadas = conversasComNome.filter((c) => ehArquivada(c))
  const passamFiltros = (lista: WhatsAppConversa[]) =>
    lista.filter(
      (c) =>
        passaNaBusca(c) &&
        (filtroStatus === 'todos' || c.status === filtroStatus) &&
        (filtroAtendente === 'todos' || (c.assigned_to || '') === filtroAtendente) &&
        // Filtro por tag OR: conversa entra quando tem QUALQUER uma das tags.
        (filtroTags.length === 0 || tagsDe(c).some((t) => filtroTags.includes(t.nome))),
    )
  const visiveis = passamFiltros(aba === 'abertas' ? abertas : arquivadas)
  const selecionada = conversasComNome.find((c) => c.id === selecionadaId) ?? null

  // Badge "…88607": quando existe OUTRA conversa com o MESMO final de número
  // (mesma família com dois telefones — caso Carvalho: 99928-8607).
  // Compartilhado entre a lista e o cabeçalho da janela, para os dois baterem.
  const badgeNumero = useMemo(() => {
    if (!selecionada) return ''
    const final = finalDoNumero(selecionada.phone_number || '')
    if (!final) return ''
    const todas = aba === 'abertas' ? conversasComNome : [...abertas, ...arquivadas]
    const duplicado = todas.some(
      (c) => c.id !== selecionada.id && finalDoNumero(c.phone_number || '') === final,
    )
    return duplicado ? final : ''
  }, [selecionada, aba, abertas, arquivadas, conversasComNome])

  // Busca global: se o termo só acha conversa na outra aba, troca de aba.
  useEffect(() => {
    if (!busca.trim()) return
    const daAba = aba === 'abertas' ? abertas : arquivadas
    const daOutra = aba === 'abertas' ? arquivadas : abertas
    if (passamFiltros(daAba).length > 0) return
    if (passamFiltros(daOutra).length > 0) setAba(aba === 'abertas' ? 'arquivadas' : 'abertas')
  })

  // "+ Nova Conversa": abre a conversa criada (ou já existente) na janela.
  const aoCriarConversa = useCallback(
    (id: string) => {
      setSelecionadaId(id)
      setAba('abertas')
      const alvo = conversasComNome.find((c) => c.id === id)
      if (alvo) {
        toast({
          title: 'Conversa pronta',
          description: `Conversa com ${nomeDaConversa(alvo)} aberta. Nenhuma mensagem foi enviada.`,
        })
      }
      carregar()
    },
    [conversasComNome, carregar, toast],
  )

  // Botão "Atualizar conversas": refaz a leitura das conversas E das fontes de
  // tags — tags automáticas são recalculadas a cada carregamento, então a
  // atualização precisa cobrir as duas cargas.
  const aoAtualizar = useCallback(async () => {
    await Promise.all([carregar(), recarregarTags()])
  }, [carregar, recarregarTags])

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Conversas</h1>
        <p className="text-sm text-slate-500">Atendimento às famílias pelo WhatsApp da escola.</p>
      </div>

      <div className="flex flex-col md:flex-row h-[calc(100vh-11rem)] min-h-[520px] rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="w-full md:w-96 md:shrink-0 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col min-h-0">
          <ListaConversas
            visiveis={visiveis}
            totalAbertas={abertas.length}
            totalArquivadas={arquivadas.length}
            aba={aba}
            onAba={setAba}
            selecionadaId={selecionadaId}
            onSelecionar={setSelecionadaId}
            carregando={carregando || !nomesProntos}
            filtroStatus={filtroStatus}
            onFiltroStatus={setFiltroStatus}
            filtroAtendente={filtroAtendente}
            onFiltroAtendente={setFiltroAtendente}
            membros={membros}
            busca={busca}
            onBusca={setBusca}
            numerosOrigem={numerosOrigem}
            onAtualizar={aoAtualizar}
            onCriada={aoCriarConversa}
            tagsDe={tagsDe}
            tagsDisponiveis={tagsDisponiveis}
            filtroTags={filtroTags}
            onFiltroTags={setFiltroTags}
            gruposAlunosDe={gruposAlunosDe}
            alunosProntos={alunosProntos}
          />
        </div>
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          <JanelaConversa
            // MESMO gate da lista: sem nomes carregados, nada renderiza — o
            // nome da base aparece desde o primeiro paint (sem flash).
            conversa={nomesProntos ? selecionada : null}
            teamId={teamId}
            senderName={user?.name || ''}
            senderEmail={user?.email || ''}
            usuarioId={user?.id || ''}
            membros={membros}
            badgeNumero={badgeNumero}
            tagsDe={tagsDe}
            onAtualizado={carregar}
            onEnviado={carregar}
            // Registros reais da coleção tags (com id/name/color) — é deles que
            // o popover e o "×" precisam para gravar em contacts.tags (fonte
            // canônica). A lista tagsDisponiveis (com contadores) fica só
            // para o FILTRO da lista.
            tagsDoTime={catalogoTags as unknown as Tag[]}
            onTagsAlteradas={recarregarTags}
            podeEditarTags={role === 'admin'}
            gruposAlunosDe={gruposAlunosDe}
            alunosProntos={alunosProntos}
            // Renomear no painel grava em contacts: nomes são relidos aqui.
            onNomeAlterado={aoAtualizar}
          />
        </div>
      </div>
    </div>
  )
}
