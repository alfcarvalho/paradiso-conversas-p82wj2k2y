import React, { useEffect, useMemo, useState } from 'react'
import {
  Search,
  Users2,
  MessageCircle,
  MessageSquare,
  Phone,
  Mail,
  CheckSquare,
  Square,
  Loader2,
  Send,
  X,
  AlertCircle,
  UserRound,
  Info,
  ChevronDown,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
// FONTE (07/12): dealService removido do import ativo — a lista não lê mais
// deals (linha comentada preservada em carregar()).
// import { dealService, whatsappOfficialService, whatsappService } from '@/services/crm'
import { whatsappOfficialService, whatsappService } from '@/services/crm'
import { getInitials, formatRelativeTimeBR } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { carregarTagsDoTime } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { TagsLinhaContato } from '@/components/TagsLinhaContato'
import { FichaContato } from '@/components/FichaContato'
import type { DadosContato } from '@/components/FormDadosContato'
import {
  carregarContatos,
  encontrarContato,
  listarContatosParaLista,
  type ContatoMirror,
} from '@/services/contatosImport'
import { normalizarTexto, compararNome } from '@/lib/texto'
import { ultimos8 } from '@/lib/telefone'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'
import pb from '@/lib/pocketbase/client'
// import type { Deal, WhatsAppConversation } from '@/types/crm'
import type { WhatsAppConversation } from '@/types/crm'

/**
 * Tela de Contatos.
 *
 * Existe porque os nomes das famílias estavam espalhados entre `deals` (o
 * cadastro em si) e `whatsapp_conversations` (o histórico de conversa), e a
 * tela de Conversas só mostrava quem já tinha escrito. Aqui o contato é a
 * unidade: dá para buscar qualquer uma das ~2.500 pessoas, ver a situação dela
 * e iniciar uma conversa — com ou sem histórico anterior.
 *
 * FONTE DA LISTA (07/12): a lista é montada a partir de `contacts` (base
 * canônica) e NÃO mais de `deals`. Busca por nome/telefone/e-mail consulta
 * contacts; conversas continuam entrando como linhas extras para números
 * sem cadastro. deals não é lido nem escrito aqui.
 *
 * PERFORMANCE (Run 8B): a carga é completa mas ENXUTA — deals sem `expand` e
 * só com os campos que a lista usa (getDealsListaContatos); a chamada inútil a
 * wallets foi removida. A EXIBIÇÃO é progressiva: primeiras LIMITE_INICIAL
 * linhas + botão "Carregar mais"; busca, filtros e ordenação rodam sobre o
 * conjunto completo já em memória (nenhuma query por linha).
 */

/** Linhas visíveis na primeira leva (resto chega no botão "Carregar mais"). */
const LIMITE_INICIAL = 100
/** Quantas linhas cada clique em "Carregar mais" acrescenta. */
const PASSO_CARREGAR_MAIS = 200

interface ContatoRow {
  // FONTE (07/12): `deal` guarda o contato canônico (contacts). O nome do
  // campo foi mantido para não renomear nem quebrar o resto do arquivo.
  // A referência antiga a deals está comentada — deals deixou de ser a
  // fonte da lista (REGRAS §5 [META]); nada em deals foi apagado ou escrito.
  // deal: Deal
  contato: ContatoMirror
  conversa?: WhatsAppConversation
  nome: string
  telefone: string
  temConversa: boolean
  /** Id do registro na base canônica `contacts` (null = ainda sem registro). */
  contatoId: string | null
  /** Ids de tag aplicados no registro `contacts`. */
  tagsIds: string[]
}

/**
 * LEADS DO CRM (07/12): deal em modo SOMENTE LEITURA — cada linha do escopo
 * "Leads do CRM" é uma NEGOCIAÇÃO (contact_name/title/company). Estado exibido
 * como texto: negotiation_status é select confirmado no schema.json. Nenhum
 * campo de deals é editado aqui; a única ação é "Oficializar".
 */
interface DealCrm {
  id: string
  contact_name?: string
  title?: string
  company?: string
  contact_phone?: string
  contact_email?: string
  negotiation_status?: string
  outcome?: string
}

/** Normaliza telefone para os últimos 8 dígitos — mesma regra do webhook. */
const chaveTelefone = (tel?: string): string => {
  const d = (tel || '').replace(/\D/g, '')
  return d ? d.slice(-8) : ''
}

// Exibição usa o util canônico "(DD) 9XXXX-XXXX" (sem inventar DDD em
// registros de 8 dígitos). Dedup/casamento continuam em chaveTelefone.
const formatarTelefone = (tel?: string): string => formatarTelefoneExibicao(tel) || '—'

/** Rótulo do selo de origem da linha (contacts.origin; conversa sem cadastro). */
const rotuloOrigem = (c: ContatoRow): string => {
  if (!c.contatoId) return 'Sem cadastro'
  const o = c.contato?.origin || ''
  return o === 'whatsapp'
    ? 'WhatsApp'
    : o === 'import'
      ? 'Importação'
      : o === 'manual'
        ? 'Manual'
        : '—'
}

const SeloOrigem: React.FC<{ texto: string }> = ({ texto }) => (
  <span className="inline-flex items-center text-[9px] font-semibold px-1.5 py-px rounded-full border border-slate-200 bg-slate-50 text-slate-500">
    {texto}
  </span>
)

/** Só considera um telefone discável se tiver 10 ou 11 dígitos nacionais. */
const telefoneValido = (tel?: string): boolean => {
  const d = (tel || '').replace(/\D/g, '')
  const nacional = d.startsWith('55') ? d.slice(2) : d
  return nacional.length === 10 || nacional.length === 11
}

export const Contacts: React.FC = () => {
  const { team, role } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const ehAdmin = role === 'admin'
  // FONTE (07/12): o state guarda registros de contacts (ContatoMirror). O nome
  // da variável foi mantido para não renomear; a referência antiga a Deal está
  // comentada — deals deixou de ser a fonte da lista (REGRAS §5 [META]).
  // const [deals, setDeals] = useState<Deal[]>([])
  const [deals, setDeals] = useState<ContatoMirror[]>([])
  const [conversas, setConversas] = useState<WhatsAppConversation[]>([])
  const [carregando, setCarregando] = useState(true)

  // Base canônica de contatos (contacts) e tags do time — para o painel.
  // FONTE (07/12): o mapa basePorTelefone foi removido — com a lista vinda de
  // contacts, cada linha já carrega o próprio contatoId; linhas só de conversa
  // (sem cadastro em contacts) não têm mapa a consultar.
  const [contatosExcluidos, setContatosExcluidos] = useState<Set<string>>(new Set())
  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [painel, setPainel] = useState<ContatoRow | null>(null)
  // ESCOPOS (07/12): barra no topo da lista — Contatos (padrão), WhatsApp sem
  // cadastro (linhas só de conversa do segundo laço), Leads do CRM (deals) e
  // Todas. Cada escopo com contagem ao lado do nome.
  const [escopo, setEscopo] = useState<'contatos' | 'semCadastro' | 'leads' | 'todas'>('contatos')
  // LEADS DO CRM: deals lidos em modo leitura; o vínculo "já cadastrado" é
  // derivado de contacts.deal no carregamento (nenhum campo novo criado).
  const [dealsCrm, setDealsCrm] = useState<DealCrm[]>([])
  const [vinculoPorDeal, setVinculoPorDeal] = useState<
    Record<string, { id: string; nome: string }>
  >({})
  const [oficializando, setOficializando] = useState<string | null>(null)
  const [tagsOverride, setTagsOverride] = useState<Record<string, string[]>>({})
  // Registro canônico completo do painel (a FichaContato exige o `contato`):
  // carregado ao abrir o painel; null quando o contato ainda não está casado.
  const [contatoPainel, setContatoPainel] = useState<DadosContato | null>(null)

  useEffect(() => {
    setContatoPainel(null)
    const id = painel?.contatoId
    if (!id) return
    let ativo = true
    pb.collection('contacts')
      .getOne<DadosContato>(id)
      .then((r) => {
        if (ativo) setContatoPainel(r)
      })
      .catch(() => {
        if (ativo) setContatoPainel(null)
      })
    return () => {
      ativo = false
    }
  }, [painel?.contatoId])

  // Busca e filtros
  const [busca, setBusca] = useState('')
  const [filtroConversa, setFiltroConversa] = useState<'todos' | 'com' | 'sem'>('todos')
  const [filtroOrigem, setFiltroOrigem] = useState<string>('todas')
  const [filtroTelefone, setFiltroTelefone] = useState<'todos' | 'validos' | 'invalidos'>('todos')

  // Seleção múltipla
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())

  // Modal de nova conversa
  const [modalAberto, setModalAberto] = useState(false)
  const [contatoModal, setContatoModal] = useState<ContatoRow | null>(null)
  const [mensagemInicial, setMensagemInicial] = useState('')
  const [enviando, setEnviando] = useState(false)

  // ---------------- carga ----------------
  const carregar = async () => {
    if (!team) return
    setCarregando(true)
    try {
      // FONTE (07/12): a lista é montada a partir de contacts (carregarContatos
      // / listarContatosParaLista). O carregamento antigo de deals está
      // comentado — deals deixou de ser a fonte da lista (REGRAS §5 [META]);
      // nada em deals foi apagado ou escrito.
      // const dls = await dealService.getDealsListaContatos(team.id)
      // setDeals(dls)
      const [bases, convs] = await Promise.all([
        listarContatosParaLista(team.id),
        whatsappService.getConversationsByTeam(team.id),
      ])
      setDeals(bases)
      setConversas(convs)

      // LEADS DO CRM (07/12): deals lidos SOMENTE PARA LEITURA — nada em deals
      // é criado, alterado ou apagado nesta tela. E o vínculo contacts.deal →
      // deal vem da própria coleção contacts (campo relation confirmado no
      // schema), para exibir "já cadastrado" sem criar campo novo.
      pb.collection('deals')
        .getFullList<DealCrm>({ filter: `team = '${team.id}'`, sort: '-created' })
        .then(setDealsCrm)
        .catch(() => setDealsCrm([]))
      pb.collection('contacts')
        .getFullList<{ id: string; canonical_name?: string; deal?: string }>({
          filter: `team = '${team.id}' && deal != ''`,
          fields: 'id,canonical_name,deal',
        })
        .then((rs) => {
          const mapa: Record<string, { id: string; nome: string }> = {}
          for (const r of rs) {
            if (r.deal) mapa[r.deal] = { id: r.id, nome: (r.canonical_name || '').trim() }
          }
          setVinculoPorDeal(mapa)
        })
        .catch(() => setVinculoPorDeal({}))

      // Catálogo de tags do time + contatos excluídos (deleted=true) para
      // filtrar da lista — o painel usa tags para aplicar/remover no registro certo.
      Promise.all([
        carregarTagsDoTime(team.id),
        pb
          .collection('contacts')
          .getFullList<{ phones?: unknown }>({
            filter: `team = '${team.id}' && deleted = true`,
            fields: 'phones',
          })
          .catch(() => []),
      ])
        .then(([tags, excluidos]) => {
          const chavesExcluidas = new Set<string>()
          for (const exc of excluidos) {
            const arr = Array.isArray(exc.phones) ? exc.phones.map(String) : []
            for (const tel of arr) {
              const k = chaveTelefone(tel)
              const u = ultimos8(tel)
              if (k) chavesExcluidas.add(k)
              if (u) chavesExcluidas.add(u)
            }
          }
          setContatosExcluidos(chavesExcluidas)
          setTagsDoTime(tags)
        })
        .catch(() => {
          // Falha aqui não bloqueia a lista: o painel só fica sem tags.
        })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar contatos',
        description: 'Não foi possível ler a lista de famílias.',
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  // ---------------- índice de conversa por telefone ----------------
  const conversaPorTelefone = useMemo(() => {
    const mapa = new Map<string, WhatsAppConversation>()
    for (const c of conversas) {
      const k = chaveTelefone(c.phone_number)
      if (!k) continue
      const atual = mapa.get(k)
      // guarda a conversa mais recente
      if (!atual || (c.last_message_at || '') > (atual.last_message_at || '')) {
        mapa.set(k, c)
      }
    }
    return mapa
  }, [conversas])

  // ---------------- linhas unificadas ----------------
  const contatos = useMemo<ContatoRow[]>(() => {
    const linhas: ContatoRow[] = []
    const telefonesUsados = new Set<string>()

    // FONTE (07/12): cada linha nasce de um registro canônico de contacts
    // (era um deal). contacts já é único por pessoa; sem consolidação.
    for (const d of deals) {
      const primeiroTelefone = d.phones[0] || ''
      const k = chaveTelefone(primeiroTelefone)
      const u = ultimos8(primeiroTelefone)
      if ((k && contatosExcluidos.has(k)) || (u && contatosExcluidos.has(u))) {
        continue
      }
      if (k) telefonesUsados.add(k)
      const conversa = k ? conversaPorTelefone.get(k) : undefined
      const nome = d.canonical_name || 'Sem nome'
      linhas.push({
        contato: d,
        conversa,
        nome,
        telefone: primeiroTelefone || conversa?.phone_number || '',
        temConversa: Boolean(conversa),
        contatoId: d.id,
        tagsIds: d.tags || [],
      })
    }

    // Conversas que ainda não têm cadastro em contacts — UMA linha por telefone
    // (07/12, mesma régua chaveTelefone/últimos8): duas conversas do MESMO
    // número não criam duas linhas da mesma pessoa; fica a mais recente.
    const idxConversaPorChave = new Map<string, number>()
    for (const c of conversas) {
      const k = chaveTelefone(c.phone_number)
      const u = ultimos8(c.phone_number)
      if ((k && contatosExcluidos.has(k)) || (u && contatosExcluidos.has(u))) {
        continue
      }
      if (k && telefonesUsados.has(k)) continue
      const linha: ContatoRow = {
        contato: null as unknown as ContatoMirror,
        conversa: c,
        nome: (c.family_name || '').trim() || 'Sem nome',
        telefone: c.phone_number || '',
        temConversa: true,
        contatoId: null,
        tagsIds: [],
      }
      if (!k) {
        linhas.push(linha)
        continue
      }
      const idx = idxConversaPorChave.get(k)
      if (idx === undefined) {
        idxConversaPorChave.set(k, linhas.length)
        linhas.push(linha)
      } else if ((c.last_message_at || '') > (linhas[idx].conversa?.last_message_at || '')) {
        linhas[idx] = linha
      }
    }

    return linhas
  }, [deals, conversas, conversaPorTelefone, contatosExcluidos])

  // ---------------- leads do CRM (escopo) ----------------
  // LEADS: busca por contact_name/title/company (e telefone). Somente leitura.
  const leadsFiltrados = useMemo(() => {
    const q = normalizarTexto(busca)
    const digitos = busca.replace(/\D/g, '')
    return dealsCrm.filter((d) => {
      if (!q) return true
      const alvo = [d.contact_name, d.title, d.company]
        .filter(Boolean)
        .map((s) => normalizarTexto(String(s)))
        .join(' ')
      const porNome = alvo.includes(q)
      const porTelefone =
        digitos.length >= 3 &&
        String(d.contact_phone || '')
          .replace(/\D/g, '')
          .includes(digitos)
      return porNome || porTelefone
    })
  }, [dealsCrm, busca])

  const contagemEscopos = useMemo(
    () => ({
      contatos: contatos.filter((c) => c.contatoId).length,
      semCadastro: contatos.filter((c) => !c.contatoId).length,
      leads: dealsCrm.length,
      todas: contatos.length,
    }),
    [contatos, dealsCrm],
  )

  // ---------------- filtro ----------------
  // SEM ACENTO (regra geral): "Antônio" ≡ "Antonio" — nome comparado via
  // normalizarTexto (src/lib/texto.ts). O filtro roda sobre as linhas DO
  // ESCOPO escolhido na barra do topo (Contatos / WhatsApp sem cadastro /
  // Todas); o escopo Leads do CRM usa leadsFiltrados acima.
  const linhasDoEscopo = useMemo(() => {
    if (escopo === 'contatos') return contatos.filter((c) => c.contatoId)
    if (escopo === 'semCadastro') return contatos.filter((c) => !c.contatoId)
    return contatos
  }, [escopo, contatos])

  const filtrados = useMemo(() => {
    const q = normalizarTexto(busca)
    const digitos = busca.replace(/\D/g, '')

    const lista = linhasDoEscopo.filter((c) => {
      if (filtroConversa === 'com' && !c.temConversa) return false
      if (filtroConversa === 'sem' && c.temConversa) return false

      if (filtroOrigem !== 'todas' && (c.contato?.origin || 'outro') !== filtroOrigem) return false

      const valido = telefoneValido(c.telefone)
      if (filtroTelefone === 'validos' && !valido) return false
      if (filtroTelefone === 'invalidos' && valido) return false

      if (q) {
        // FONTE (07/12): busca por nome/e-mail consulta contacts (nome canônico
        // e e-mail). Campos que só existiam em deals (child_name, mother_name,
        // father_name) não têm equivalente e ficam de fora — sem inventar valor.
        const alvo = [c.nome, c.contato?.email]
          .filter(Boolean)
          .map((s) => normalizarTexto(s as string))
          .join(' ')
        const porNome = alvo.includes(q)
        const porTelefone =
          digitos.length >= 3 && (c.telefone || '').replace(/\D/g, '').includes(digitos)
        if (!porNome && !porTelefone) return false
      }

      return true
    })

    // ORDEM ALFABÉTICA: pelo nome, ignorando acentos e caixa (compararNome).
    return [...lista].sort((a, b) => compararNome(a.nome, b.nome))
  }, [linhasDoEscopo, busca, filtroConversa, filtroOrigem, filtroTelefone])

  // Carregamento PROGRESSIVO (Run 8B): primeiras LIMITE_INICIAL linhas visíveis
  // rápido, resto chega no botão "Carregar mais" — busca/filtros/ordenação
  // continuam rodando sobre o conjunto completo já em memória. O limite volta
  // ao inicial quando busca ou filtro mudam (o resultado filtrado é outro).
  const [limiteVisivel, setLimiteVisivel] = useState(LIMITE_INICIAL)
  useEffect(() => {
    setLimiteVisivel(LIMITE_INICIAL)
  }, [busca, filtroConversa, filtroOrigem, filtroTelefone, escopo])
  const visiveis = useMemo(() => filtrados.slice(0, limiteVisivel), [filtrados, limiteVisivel])
  const carregarMais = () => setLimiteVisivel((l) => l + PASSO_CARREGAR_MAIS)

  // ---------------- seleção ----------------
  const alternar = (id: string) => {
    setSelecionados((prev) => {
      const novo = new Set(prev)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  // "Selecionar os N da lista" atinge o conjunto COMPLETO filtrado (não só as
  // linhas visíveis — o disparo em massa é sobre a busca inteira).
  const visiveisSelecionados = useMemo(
    () => filtrados.filter((c, i) => selecionados.has(chaveLinha(c, i))),
    [filtrados, selecionados],
  )

  const selecionarTodosVisiveis = () => {
    setSelecionados((prev) => {
      const novo = new Set(prev)
      filtrados.forEach((c, i) => novo.add(chaveLinha(c, i)))
      return novo
    })
  }

  const limparSelecao = () => setSelecionados(new Set())

  // ---------------- abrir modal ----------------
  const abrirNovaConversa = (contato: ContatoRow) => {
    setContatoModal(contato)
    setMensagemInicial('')
    setModalAberto(true)
  }

  const abrirDisparoEmMassa = () => {
    setContatoModal(null)
    setMensagemInicial('')
    setModalAberto(true)
  }

  // ---------------- enviar ----------------
  const enviar = async () => {
    const texto = mensagemInicial.trim()
    if (!texto) {
      toast({ variant: 'destructive', title: 'Escreva a mensagem antes de enviar' })
      return
    }
    if (!team?.id) return

    const alvos = contatoModal ? [contatoModal] : visiveisSelecionados
    if (alvos.length === 0) {
      toast({ variant: 'destructive', title: 'Selecione pelo menos um contato' })
      return
    }

    const invalidos = alvos.filter((a) => !telefoneValido(a.telefone))
    if (invalidos.length === alvos.length) {
      toast({
        variant: 'destructive',
        title: 'Nenhum telefone válido',
        description: 'Os contatos selecionados não têm número de WhatsApp discável.',
      })
      return
    }

    setEnviando(true)
    let ok = 0
    let falhas = 0
    let primeiroErro = ''

    for (const alvo of alvos) {
      if (!telefoneValido(alvo.telefone)) {
        falhas++
        continue
      }
      try {
        // Envio SEMPRE pelo WhatsApp Oficial (Meta Cloud API). O antigo canal
        // "simulado" (simulateIncoming, base RD Station abandonada) foi removido
        // na varredura de bases legadas — não há mais caminho de teste interno.
        await whatsappOfficialService.sendMessage({
          phone: alvo.telefone,
          message: texto,
          team_id: team.id,
          name: alvo.nome,
        })
        ok++
      } catch (err) {
        falhas++
        if (!primeiroErro) primeiroErro = (err as Error).message
      }
    }

    setEnviando(false)
    setModalAberto(false)
    setSelecionados(new Set())
    await carregar()

    if (ok > 0 && falhas === 0) {
      toast({
        title: ok === 1 ? 'Mensagem enviada' : `${ok} mensagens enviadas`,
        description: 'A conversa já aparece na Central de Conversas.',
      })
    } else if (ok > 0) {
      toast({
        title: `${ok} enviadas, ${falhas} não`,
        description: primeiroErro || 'Alguns números não puderam receber.',
      })
    } else {
      toast({
        variant: 'destructive',
        title: 'Não foi possível enviar',
        description:
          primeiroErro ||
          'Confira se o WhatsApp Oficial está conectado (token e número nos Ajustes).',
      })
    }
  }

  const abrirConversa = (contato: ContatoRow) => {
    // Leva para a Central já com o telefone na busca
    navigate(`/conversas?telefone=${encodeURIComponent(contato.telefone)}`)
  }

  // ---------------- OFICIALIZAR (Leads do CRM) ----------------
  // Antes de criar, a invariante UM TELEFONE, UM CONTATO: busca em contacts
  // por telefone (últimos 8 dígitos, mesma normalização da lista) e, se houver
  // valor, por CPF — deals NÃO tem campo de CPF no schema (confirmado), então
  // a etapa de CPF não tem de onde tirar o número em um lead. Achou: NÃO cria
  // — abre o contato existente na ficha e avisa. Não achou: cria em contacts
  // com team, phones, canonical_name, origin ('manual' — a criação partiu de
  // ação humana na tela; origin nunca é reescrito depois) e contacts.deal =
  // id do deal de origem. O deal NUNCA é alterado nem apagado.
  const oficializar = async (deal: DealCrm) => {
    if (!team) return
    setOficializando(deal.id)
    try {
      // 1) Deal já tem contato apontando (contacts.deal = id do deal): NÃO cria.
      const vinc = vinculoPorDeal[deal.id]
      if (vinc) {
        toast({
          title: 'Já cadastrado',
          description: `Este lead já está vinculado ao contato “${vinc.nome || 'sem nome'}”.`,
        })
        const todos = await carregarContatos(team.id)
        const mirror = todos.find((t) => t.id === vinc.id)
        setPainel({
          contato: (mirror || {
            id: vinc.id,
            canonical_name: vinc.nome,
            phones: [],
            tags: [],
          }) as ContatoMirror,
          conversa: undefined,
          nome: vinc.nome || 'Sem nome',
          telefone: mirror?.phones?.[0] || String(deal.contact_phone || ''),
          temConversa: false,
          contatoId: vinc.id,
          tagsIds: mirror?.tags || [],
        })
        return
      }

      // 2) Busca por TELEFONE (últimos 8 dígitos).
      const telefone = String(deal.contact_phone || '')
      const todos = await carregarContatos(team.id)
      const casado = telefone ? encontrarContato(todos, telefone) : null
      if (casado) {
        toast({
          title: 'Já estava cadastrado',
          description: `Contato “${casado.canonical_name || 'sem nome'}” encontrado pelo telefone — nada foi criado.`,
        })
        setPainel({
          contato: casado,
          conversa: undefined,
          nome: casado.canonical_name || 'Sem nome',
          telefone: casado.phones[0] || telefone,
          temConversa: false,
          contatoId: casado.id,
          tagsIds: casado.tags || [],
        })
        return
      }

      // 3) Não achou: cria o contato canônico já vinculado ao lead. origin
      //    'manual' (07/12): entrada por ação na tela, não por conversa.
      const nome = String(deal.contact_name || deal.title || '').trim() || 'Sem nome'
      await pb.collection('contacts').create({
        team: team.id,
        canonical_name: nome,
        phones: telefone ? [telefone] : [],
        origin: 'manual',
        deal: deal.id,
      })
      toast({
        title: 'Contato criado',
        description: `“${nome}” cadastrado em Contatos com o vínculo do lead.`,
      })
      await carregar()
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Falha ao oficializar',
        description: (err as Error)?.message || 'Erro inesperado.',
      })
    } finally {
      setOficializando(null)
    }
  }

  const total = contatos.length
  const comConversa = contatos.filter((c) => c.temConversa).length
  const semConversa = total - comConversa
  const semNome = contatos.filter(
    (c) => c.nome === 'Sem nome' || /^Lead WhatsApp/.test(c.nome),
  ).length

  return (
    <div className="space-y-4 pb-12">
      {/* Cabeçalho */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E5E9F0] shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">Contatos</h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-[#c7ede6]">
                {total} pessoas
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Toda a base da escola num só lugar — com ou sem conversa iniciada
            </p>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            {selecionados.size > 0 && (
              <>
                <span className="text-[11px] font-semibold text-teal-800 bg-teal-50 px-2 py-1 rounded-md border border-[#c7ede6]">
                  {selecionados.size} selecionado(s)
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={limparSelecao}
                  className="h-8 text-xs border-[#E5E9F0]"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpar
                </Button>
                <Button
                  size="sm"
                  onClick={abrirDisparoEmMassa}
                  className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg"
                >
                  <Send className="w-3.5 h-3.5" />
                  Enviar mensagem
                </Button>
              </>
            )}
            {selecionados.size === 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={selecionarTodosVisiveis}
                disabled={filtrados.length === 0}
                className="h-8 text-xs border-[#E5E9F0]"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Selecionar os {filtrados.length} da lista
              </Button>
            )}
          </div>
        </div>

        {/* Busca e filtros */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E9F0]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, criança, e-mail ou telefone..."
              className="pl-9 h-9 text-xs bg-white border-[#E5E9F0] rounded-lg focus-visible:ring-1 focus-visible:ring-teal-500 placeholder:text-slate-400"
            />
          </div>

          <Select
            value={filtroConversa}
            onValueChange={(v) => setFiltroConversa(v as 'todos' | 'com' | 'sem')}
          >
            <SelectTrigger className="h-8.5 text-xs bg-white border-[#E5E9F0] rounded-lg w-44 font-normal text-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os contatos</SelectItem>
              <SelectItem value="com">Com conversa ({comConversa})</SelectItem>
              <SelectItem value="sem">Sem conversa ({semConversa})</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filtroTelefone} onValueChange={(v) => setFiltroTelefone(v as never)}>
            <SelectTrigger className="h-8.5 text-xs bg-white border-[#E5E9F0] rounded-lg w-44 font-normal text-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Qualquer telefone</SelectItem>
              <SelectItem value="validos">Telefone válido</SelectItem>
              <SelectItem value="invalidos">Telefone incompleto</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filtroOrigem} onValueChange={setFiltroOrigem}>
            <SelectTrigger className="h-8.5 text-xs bg-white border-[#E5E9F0] rounded-lg w-40 font-normal text-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Toda origem</SelectItem>
              <SelectItem value="site">Site</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
              <SelectItem value="instagram">Instagram</SelectItem>
              <SelectItem value="facebook">Facebook</SelectItem>
              <SelectItem value="indicacao">Indicação</SelectItem>
              <SelectItem value="outro">Outro</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Aviso sobre nomes */}
      {semNome > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-amber-900">
              {semNome} contato(s) sem nome — só o telefone
            </p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              São leads que chegaram pelo WhatsApp sem se identificar. Ao abrir o contato você pode
              preencher o nome.
            </p>
          </div>
        </div>
      )}

      {/* ESCOPOS (07/12) — barra no topo da lista, com contagem ao lado do nome */}
      <div
        className="bg-white p-2.5 rounded-2xl border border-[#E5E9F0] shadow-2xs flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Escopos da lista de contatos"
      >
        {(
          [
            ['contatos', 'Contatos', contagemEscopos.contatos],
            ['semCadastro', 'WhatsApp sem cadastro', contagemEscopos.semCadastro],
            ['leads', 'Leads do CRM', contagemEscopos.leads],
            ['todas', 'Todas', contagemEscopos.todas],
          ] as const
        ).map(([valor, rotulo, n]) => (
          <button
            key={valor}
            type="button"
            role="tab"
            aria-selected={escopo === valor}
            onClick={() => setEscopo(valor)}
            className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors ${
              escopo === valor
                ? 'bg-teal-600 text-white border-teal-600'
                : 'bg-white text-slate-600 border-[#E5E9F0] hover:border-teal-300 hover:text-teal-800'
            }`}
          >
            {rotulo}
            <span className={`ml-1.5 ${escopo === valor ? 'text-teal-100' : 'text-slate-400'}`}>
              {n}
            </span>
          </button>
        ))}
      </div>

      {/* Tabela */}
      <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-2xs overflow-hidden">
        {escopo === 'leads' ? (
          /* ESCOPO LEADS DO CRM — cada linha é uma NEGOCIAÇÃO (deal), campos
             somente leitura; nada de editar/salvar. Única ação: Oficializar. */
          leadsFiltrados.length === 0 ? (
            <div className="py-16 text-center">
              <Users2 className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-700">Nenhum lead encontrado</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Ajuste a busca acima.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E9F0]">
              {leadsFiltrados.map((d) => {
                const vinc = vinculoPorDeal[d.id]
                const estado = String(d.negotiation_status || '').replace('_', ' ')
                return (
                  <div key={d.id} className="px-4 py-3 flex items-center gap-3">
                    <SeloOrigem texto="CRM" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {d.contact_name || d.title || 'Sem nome'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {[d.title, d.company].filter(Boolean).join(' · ') || '—'}
                      </p>
                      {estado && <p className="text-[10px] text-slate-400">Negociação: {estado}</p>}
                      {vinc && (
                        <p className="text-[10px] font-semibold text-teal-700">
                          já cadastrado: {vinc.nome || 'sem nome'}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-600 font-mono shrink-0">
                      {formatarTelefone(d.contact_phone)}
                    </span>
                    <Button
                      size="sm"
                      onClick={() => oficializar(d)}
                      disabled={oficializando === d.id}
                      className="h-7 px-2 text-[11px] bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg"
                    >
                      {oficializando === d.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <UserRound className="w-3 h-3" />
                      )}
                      Oficializar
                    </Button>
                  </div>
                )
              })}
            </div>
          )
        ) : carregando ? (
          <div className="py-16 text-center">
            <Loader2 className="w-6 h-6 text-teal-600 animate-spin mx-auto mb-2" />
            <p className="text-xs text-slate-400">Carregando contatos…</p>
          </div>
        ) : filtrados.length === 0 ? (
          <div className="py-16 text-center">
            <Users2 className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-medium text-slate-700">Nenhum contato encontrado</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Ajuste a busca ou os filtros acima.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#E5E9F0]">
            {/* cabeçalho */}
            <div className="hidden md:grid grid-cols-[36px_1.6fr_1fr_1.5fr_150px] gap-3 px-4 py-2.5 bg-[#f8fafc] border-b border-[#E5E9F0] text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span />
              <span>Contato</span>
              <span>Telefone</span>
              <span>Tags</span>
              <span className="text-right">Ação</span>
            </div>

            {visiveis.map((c, i) => {
              const id = chaveLinha(c, i)
              const marcado = selecionados.has(id)
              const telOk = telefoneValido(c.telefone)
              const idsTagsLinha = tagsOverride[c.contatoId || ''] ?? c.tagsIds
              const nomeReal = c.nome !== 'Sem nome' && !/^Lead WhatsApp/.test(c.nome)

              return (
                <div
                  key={id}
                  className={`grid grid-cols-2 md:grid-cols-[36px_1.6fr_1fr_1.5fr_150px] gap-2 md:gap-3 px-4 py-3 items-center transition-colors ${
                    marcado ? 'bg-teal-50/50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  {/* checkbox */}
                  <button
                    type="button"
                    onClick={() => alternar(id)}
                    className="text-slate-400 hover:text-teal-700 justify-self-start"
                    aria-label="Selecionar contato"
                  >
                    {marcado ? (
                      <CheckSquare className="w-4 h-4 text-teal-700" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  {/* contato */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center font-bold text-[11px] shrink-0 shadow-2xs">
                      {getInitials(nomeReal ? c.nome : c.telefone || '?')}
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-900 block truncate">
                        {c.nome}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <SeloOrigem texto={rotuloOrigem(c)} />
                      </div>
                    </div>
                  </div>

                  {/* telefone */}
                  <div className="text-[11px] text-slate-600 font-mono">
                    {formatarTelefone(c.telefone)}
                    {!telOk && (
                      <span className="ml-1 text-[9px] text-amber-600 font-sans font-semibold">
                        incompleto
                      </span>
                    )}
                  </div>

                  {/* tags do registro canônico */}
                  <div className="min-w-0 py-0.5">
                    {c.contatoId ? (
                      <TagsLinhaContato
                        contatoId={c.contatoId}
                        idsAtuais={idsTagsLinha}
                        tagsDoTime={tagsDoTime}
                        podeEditar={ehAdmin}
                        onAlterado={(novosIds) => {
                          if (c.contatoId) {
                            setTagsOverride((prev) => ({ ...prev, [c.contatoId]: novosIds }))
                          }
                        }}
                      />
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] text-slate-400 italic"
                        title="Tags aparecem quando o contato for casado com a base canônica pelo telefone"
                      >
                        <Info className="w-3 h-3 shrink-0" />
                        sem base
                      </span>
                    )}
                  </div>

                  {/* ação */}
                  <div className="flex items-center gap-1.5 justify-start md:justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPainel(c)}
                      className="h-7 px-2 text-[11px] border-[#E5E9F0] text-slate-700 hover:text-teal-800 hover:border-teal-300"
                      title="Abrir ficha do contato"
                    >
                      <UserRound className="w-3 h-3" />
                      Ficha
                    </Button>
                    {c.temConversa && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => abrirConversa(c)}
                        className="h-7 px-1.5 text-[11px] text-teal-700 hover:bg-teal-50"
                        title="Abrir na Central de Conversas"
                      >
                        <MessageSquare className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Carregar mais (Run 8B): o resto da lista chega por demanda. */}
        {filtrados.length > visiveis.length && (
          <div className="px-4 py-3 border-t border-[#E5E9F0] bg-slate-50 flex flex-col items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              onClick={carregarMais}
              className="h-8 text-xs border-[#E5E9F0]"
            >
              <ChevronDown className="w-3.5 h-3.5" />
              Carregar mais ({visiveis.length} de {filtrados.length})
            </Button>
            <p className="text-[10px] text-slate-400">
              Use a busca para refinar e encontrar quem ainda não apareceu.
            </p>
          </div>
        )}
      </div>

      {/* PAINEL DO CONTATO — a MESMA FichaContato de /conversas; aqui só o
          container (Sheet) e o retorno para a lista. */}
      <Sheet open={Boolean(painel)} onOpenChange={(open) => !open && setPainel(null)}>
        <SheetContent className="w-full sm:max-w-md p-0 overflow-y-auto">
          <SheetHeader className="sr-only">
            <SheetTitle>Ficha de {painel?.nome || 'contato'}</SheetTitle>
            <SheetDescription>Dados gerais, relações de família e tags</SheetDescription>
          </SheetHeader>
          {painel && (
            <FichaContato
              nome={painel.nome}
              telefone={painel.telefone}
              contato={contatoPainel}
              contatoId={painel.contatoId}
              teamId={team?.id}
              refConversa={
                painel.conversa ? { type: 'conversa', id: painel.conversa.id } : undefined
              }
              tagsDoTime={tagsDoTime}
              idsTags={tagsOverride[painel.contatoId || ''] ?? painel.tagsIds}
              podeEditarTags={ehAdmin}
              // Exclusão lógica disponível para todos em /contatos (Run 25):
              // casado → ativo; não casado → desabilitado com tooltip na ficha.
              podeExcluir
              onExcluido={() => {
                setPainel(null)
                void carregar()
              }}
              onTagsAlterado={(novosIds) => {
                if (painel.contatoId) {
                  setTagsOverride((prev) => ({ ...prev, [painel.contatoId!]: novosIds }))
                }
              }}
              onSalvo={(atualizado) => {
                // Reflete o nome salvo no cabeçalho do painel e recarrega a lista
                // (quando a ficha criou o registro, o contatoId passa a valer).
                const novoNome = String(atualizado.canonical_name || '').trim()
                const novoId = atualizado.id && atualizado.id !== '__novo__' ? atualizado.id : null
                setContatoPainel(atualizado)
                setPainel((prev) =>
                  prev
                    ? { ...prev, nome: novoNome || prev.nome, contatoId: novoId ?? prev.contatoId }
                    : prev,
                )
                if (novoId && novoId !== painel.contatoId) {
                  setTagsOverride((prev) => ({ ...prev, [novoId!]: [] }))
                }
                void carregar()
              }}
              onContatoCriado={(novoId) => {
                // O painel de relações criou OU REUSOU o registro canônico
                // (contato não casado): adota o id — destrava tags/relações na
                // hora, sem reabrir o painel nem exigir editar+salvar.
                setPainel((prev) => (prev ? { ...prev, contatoId: novoId } : prev))
                setTagsOverride((prev) => ({ ...prev, [novoId]: [] }))
                // A ficha precisa do registro completo (a FichaContato exige o
                // `contato` — sem ele, tags continuariam travadas até salvar).
                pb.collection('contacts')
                  .getOne<DadosContato>(novoId)
                  .then((r) => setContatoPainel(r))
                  .catch(() => {})
                void carregar()
              }}
              onRelacaoAlterada={(id) => {
                // Relação gravada: recarrega o registro canônico p/ refletir
                // spouse/filhos no restante da ficha.
                pb.collection('contacts')
                  .getOne<DadosContato>(id)
                  .then((r) => setContatoPainel(r))
                  .catch(() => {})
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      {/* Modal */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-teal-600" />
              {contatoModal ? `Conversar com ${contatoModal.nome}` : 'Enviar mensagem'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {contatoModal
                ? contatoModal.temConversa
                  ? 'A mensagem entra no histórico que já existe com essa família.'
                  : 'Será criada uma conversa nova com esse contato.'
                : `${visiveisSelecionados.length} contato(s) selecionado(s) vão receber a mesma mensagem.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {contatoModal && (
              <div className="rounded-lg bg-slate-50 border border-[#E5E9F0] px-3 py-2 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                  <Phone className="w-3 h-3 text-slate-400" />
                  {formatarTelefone(contatoModal.telefone)}
                  {!telefoneValido(contatoModal.telefone) && (
                    <span className="text-[10px] text-amber-600 font-semibold">
                      — número incompleto, não dá para enviar
                    </span>
                  )}
                </div>
                {contatoModal.contato?.email && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <Mail className="w-3 h-3 text-slate-400" />
                    {contatoModal.contato.email}
                  </div>
                )}
              </div>
            )}

            {!contatoModal && visiveisSelecionados.length > 0 && (
              <div className="max-h-28 overflow-y-auto rounded-lg border border-[#E5E9F0] divide-y divide-[#E5E9F0]">
                {visiveisSelecionados.slice(0, 20).map((c, i) => (
                  <div
                    key={`${c.telefone}-${i}`}
                    className="px-3 py-1.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-[11px] text-slate-700 truncate">{c.nome}</span>
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">
                      {formatarTelefone(c.telefone)}
                    </span>
                  </div>
                ))}
                {visiveisSelecionados.length > 20 && (
                  <div className="px-3 py-1.5 text-[10px] text-slate-400">
                    + {visiveisSelecionados.length - 20} outros
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Mensagem</Label>
              <Textarea
                value={mensagemInicial}
                onChange={(e) => setMensagemInicial(e.target.value)}
                placeholder="Escreva a mensagem que a família vai receber..."
                rows={4}
                className="text-xs border-[#E5E9F0] resize-none"
              />
              <p className="text-[10px] text-slate-400">
                Fora da janela de 24h o WhatsApp exige um modelo aprovado. Se falhar, use Marketing
                → Campanhas.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setModalAberto(false)}
              className="h-8 text-xs border-[#E5E9F0]"
            >
              Cancelar
            </Button>
            <Button
              onClick={enviar}
              disabled={enviando || !mensagemInicial.trim()}
              className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg"
            >
              {enviando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {enviando ? 'Enviando…' : 'Enviar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Chave estável de linha para a seleção (id do contato ou telefone). */
function chaveLinha(c: ContatoRow, indice: number): string {
  return c.contato?.id || c.conversa?.id || c.telefone || `linha-${indice}`
}

export default Contacts
