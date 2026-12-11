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
import { listarContatosParaLista, type ContatoMirror } from '@/services/contatosImport'
import { normalizarTexto, compararNome } from '@/lib/texto'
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
 * campo de deals é editado aqui; sem botão de ação nesta rodada.
 */
interface DealCrm {
  id: string
  /** Criado em (ISO UTC) — ordena o grupo do mais antigo para o mais novo. */
  created?: string
  contact_name?: string
  title?: string
  company?: string
  contact_phone?: string
  contact_email?: string
  negotiation_status?: string
  outcome?: string
}

interface ContatoMirrorComDeal extends ContatoMirror {
  deal?: string
}

/**
 * CHAVE CANÔNICA DE TELEFONE (R12) — função ÚNICA de decisão nesta tela: o
 * selo "já cadastrado" e o contador de pendentes usam ela (a ação Oficializar
 * virou "Editar cadastro" na R40/D33 — a ficha é quem cria ao salvar).
 *
 * Regra: (1) manter só dígitos; (2) remover zeros à esquerda; (3) se começa
 * com '55' e o total tem 12 ou 13 dígitos, remover o '55'; (4) com 10 ou 11
 * dígitos, a chave é DDD + últimos 8 (sempre 10 dígitos) — assim 61981727328 e
 * 6181727328 produzem a MESMA chave 6181727328 (o nono dígito deixa de
 * separar a mesma pessoa); (5) com 8 ou 9 dígitos (sem DDD), a chave é
 * 'SEM_DDD:' + últimos 8 — número sem DDD NUNCA é agrupado com número com DDD;
 * (6) qualquer outro tamanho: chave null — linha sozinha, rotulada como
 * telefone inválido.
 *
 * PRINCÍPIO DA RODADA: a coleção deals tem dois usos legítimos — (a)
 * repositório de nomes e telefones (uso na tela de Contatos) e (b) lista de
 * negociações com estágio/funil (futura tela de CRM). Na tela de Contatos a
 * régua é PESSOA: uma linha por telefone canônico. Na futura tela de CRM a
 * régua é NEGOCIAÇÃO: uma linha por deal. A coleção não muda; muda como a tela
 * lê. Duplicação de telefone em deals NÃO é defeito — nunca apagar, mesclar ou
 * marcar como lixo.
 */
function chaveTelefone(telefone?: string | null): {
  chave: string | null
  tipo: 'DDD' | 'SEM_DDD' | null
} {
  let d = (telefone || '').replace(/\D/g, '')
  d = d.replace(/^0+/, '')
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  if (d.length === 10 || d.length === 11) {
    return { chave: d.slice(0, 2) + d.slice(-8), tipo: 'DDD' }
  }
  if (d.length === 8 || d.length === 9) {
    return { chave: 'SEM_DDD:' + d.slice(-8), tipo: 'SEM_DDD' }
  }
  return { chave: null, tipo: null }
}

/**
 * R12b — CASAMENTO DE TELEFONE EM DOIS NÍVEIS.
 *
 * Nível 1 — chave canônica idêntica (chaveTelefone: DDD + 8 últimos),
 * precedência absoluta. Nível 2 — SÓ quando o nível 1 não encontrou nada E um
 * dos lados tem menos de 10 dígitos (telefone incompleto no cadastro, 8 ou 9
 * dígitos): compara os 8 últimos dígitos e casa apenas com candidato ÚNICO;
 * dois ou mais candidatos voltam como AMBÍGUO — não casa e não escolhe no
 * chute. Nível 2 nunca roda quando os DOIS lados têm 10 ou 11 dígitos.
 * Telefone com menos de 8 dígitos não entra em nenhum nível. Não assume DDD
 * algum (há registros com DDD 61 e com DDD 38).
 *
 * MOTIVO do aviso do nível 2 (selo "telefone incompleto no cadastro"): o
 * contato do cadastro tem 8 dígitos e o sistema bloqueia envio para telefone
 * inválido (telefoneValido exige 10 ou 11 dígitos — usado no disparo em massa
 * e no modal de mensagem desta tela). Sem o aviso, o selo "já cadastrado"
 * esconde um contato que não consegue receber mensagem.
 */
type CasamentoTelefone =
  | { caso: 'encontrado'; nivel: 1 | 2; contato: ContatoMirror }
  | { caso: 'ambiguo'; candidatos: number }

function casamentoTelefone(
  contatos: ContatoMirror[],
  telefone: string | null | undefined,
): CasamentoTelefone | null {
  const { chave: k, tipo } = chaveTelefone(telefone)
  if (!k) return null
  // Nível 1 — chave canônica idêntica, contra QUALQUER telefone do contato.
  for (const c of contatos) {
    for (const tel of c.phones) {
      const { chave: kc } = chaveTelefone(tel)
      if (kc && kc === k) return { caso: 'encontrado', nivel: 1, contato: c }
    }
  }
  // Nível 2 — só entra se um dos lados é incompleto (SEM_DDD = 8 ou 9
  // dígitos). Se o telefone buscado é completo, só telefones de cadastro
  // incompletos participam: dois lados completos NUNCA casam aqui.
  const buscadoIncompleto = tipo === 'SEM_DDD'
  const fimBuscado = buscadoIncompleto ? k.slice(8) : k.slice(-8)
  const idsCandidatos = new Set<string>()
  for (const c of contatos) {
    for (const tel of c.phones) {
      const { chave: kc, tipo: tc } = chaveTelefone(tel)
      if (!kc) continue
      if (!buscadoIncompleto && tc !== 'SEM_DDD') continue
      const fimTel = tc === 'SEM_DDD' ? kc.slice(8) : kc.slice(-8)
      if (fimTel === fimBuscado) {
        idsCandidatos.add(c.id)
        break
      }
    }
  }
  if (idsCandidatos.size === 1) {
    const contato = contatos.find((c) => idsCandidatos.has(c.id))
    return contato ? { caso: 'encontrado', nivel: 2, contato } : null
  }
  if (idsCandidatos.size > 1) {
    return { caso: 'ambiguo', candidatos: idsCandidatos.size }
  }
  return null
}

/** Data de criação do deal exibida em UTC-3 (America/Sao_Paulo). */
const dataCriacaoUTC3 = (created?: string): string => {
  if (!created) return '—'
  const dt = new Date(created.includes('T') ? created : created.replace(' ', 'T'))
  if (Number.isNaN(dt.getTime())) return created
  return dt.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// Exibição usa o util canônico "(DD) 9XXXX-XXXX" (sem inventar DDD em
// registros de 8 dígitos). Dedup/casamento continuam em chaveTelefone.
const formatarTelefone = (tel?: string): string => formatarTelefoneExibicao(tel) || '—'

/**
 * R40 (D35) — RÓTULO DE FALLBACK para registro sem nome legível.
 *
 * Entradas inválidas de hoje: nome cru do WhatsApp com DDI ("Contato
 * +556199288607") e "Família" sem sobrenome depois. A regra aqui:
 *   - nome cru do WhatsApp / "Família" / "Lead WhatsApp…" NÃO é usado como
 *     nome — cai no fallback por telefone;
 *   - com telefone: "(61) 99288-6074" (formato do projeto, sem DDI);
 *   - sem nome e sem telefone: "Contato sem identificação" (neutro; a
 *     distinção entre linhas vem da coluna Telefone e do botão "Carregar
 *     mais" da busca — nada de número cru concatenado ao nome).
 */
const rotuloFallback = (nomeBanco: string, telefone: string): string => {
  const nome = (nomeBanco || '').trim()
  const nomeLegivel =
    nome &&
    !/^Contato \+/i.test(nome) && // cru do WhatsApp com DDI no nome
    !/^Lead WhatsApp/i.test(nome) && // rótulo automático antigo
    !/^Família\b(?!\s+\S)/i.test(nome) // "Família" sem sobrenome
  if (nomeLegivel) return nome
  const tel = formatarTelefoneExibicao(telefone)
  return tel || 'Contato sem identificação'
}

/** Linha exibida com rótulo de fallback (sem nome legível no banco). */
const ehRotuloFallback = (nome: string): boolean => /^Contato sem identificação$/.test(nome)

/** Rótulo do selo de origem da linha (contacts.origin; conversa sem cadastro). */
const rotuloOrigem = (c: ContatoRow): string => {
  if (!c.contatoId) return 'WhatsApp'
  return c.contato?.origin === 'whatsapp' ? 'WhatsApp' : 'Contatos'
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
  // ESCOPOS (07/12): barra no topo da lista, TRÊS opções — Contatos (padrão,
  // estado inicial), WhatsApp sem cadastro (linhas só de conversa do segundo
  // laço) e Leads do CRM (deals, somente leitura). Cada escopo com contagem.
  const [escopo, setEscopo] = useState<'contatos' | 'semCadastro' | 'leads'>('contatos')
  // LEADS DO CRM: deals lidos em modo leitura. R12: o selo "já cadastrado", a
  // ação "Editar cadastro" (D33) e o contador de pendentes usam SOMENTE a chave canônica
  // de telefone — contacts.deal NÃO é critério de "já cadastrado".
  const [dealsCrm, setDealsCrm] = useState<DealCrm[]>([])
  // R12: grupos de deals expandidos no escopo Leads do CRM (marcador "N registros").
  const [gruposExpandidos, setGruposExpandidos] = useState<Set<string>>(new Set())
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
      // é criado, alterado ou apagado nesta tela.
      // R12: o "já cadastrado" NÃO vem mais de contacts.deal — a única régua é
      // a chave canônica de telefone (chaveTelefone), cruzada com os contatos
      // do time já carregados em `deals` (base contacts).
      pb.collection('deals')
        .getFullList<DealCrm>({ filter: `team = '${team.id}'`, sort: '-created' })
        .then(setDealsCrm)
        .catch(() => setDealsCrm([]))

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
              // R12: régua única — a chave canônica substitui a comparação por
              // últimos 8 dígitos (SEM_DDD não casa com DDD).
              const { chave: k } = chaveTelefone(tel)
              if (k) chavesExcluidas.add(k)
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
      const { chave: k } = chaveTelefone(c.phone_number)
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
    // R12b: índice contatoId -> linha, para o nível 2 poder anexar a conversa
    // à linha do cadastro quando a chave canônica não casa (8 dígitos).
    const idxPorContato = new Map<string, number>()

    // FONTE (07/12): cada linha nasce de um registro canônico de contacts
    // (era um deal). contacts já é único por pessoa; sem consolidação.
    for (const d of deals) {
      const primeiroTelefone = d.phones[0] || ''
      // R12: régua única — a chave canônica substitui a comparação por últimos
      // 8 dígitos: número sem DDD não é agrupado com número com DDD.
      const { chave: k } = chaveTelefone(primeiroTelefone)
      if (k && contatosExcluidos.has(k)) {
        continue
      }
      if (k) telefonesUsados.add(k)
      const conversa = k ? conversaPorTelefone.get(k) : undefined
      const nome = rotuloFallback(
        d.canonical_name || '',
        primeiroTelefone || conversa?.phone_number || '',
      )
      linhas.push({
        contato: d,
        conversa,
        nome,
        telefone: primeiroTelefone || conversa?.phone_number || '',
        temConversa: Boolean(conversa),
        contatoId: d.id,
        tagsIds: d.tags || [],
      })
      idxPorContato.set(d.id, linhas.length - 1)
    }

    // Conversas que ainda não têm cadastro em contacts — UMA linha por telefone
    // (07/12, mesma régua chaveTelefone/últimos8): duas conversas do MESMO
    // número não criam duas linhas da mesma pessoa; fica a mais recente.
    const idxConversaPorChave = new Map<string, number>()
    for (const c of conversas) {
      const { chave: k } = chaveTelefone(c.phone_number)
      if (k && contatosExcluidos.has(k)) {
        continue
      }
      if (k && telefonesUsados.has(k)) continue
      // R12: a chave canônica é registrada e consultada no MESMO formato — o
      // mesmo telefone não vira duas linhas no escopo WhatsApp sem cadastro.
      if (k) telefonesUsados.add(k)
      // R12b — NÍVEL 2 na classificação "sem cadastro": a conversa tem DDD e o
      // cadastro tem só 8 dígitos (SEM_DDD:… nunca casa com a chave canônica —
      // foi isso que inflou o escopo de 2 para 36). Com candidato ÚNICO, a
      // conversa é anexada à linha do cadastro e SAI deste escopo; ambíguo
      // segue como linha "sem cadastro" com aviso — nada é criado nem
      // escolhido no chute.
      const casamento = casamentoTelefone(deals, c.phone_number)
      if (casamento && casamento.caso === 'encontrado') {
        const idxAlvo = idxPorContato.get(casamento.contato.id)
        if (idxAlvo !== undefined) {
          const alvo = linhas[idxAlvo]
          if (!alvo.conversa || (c.last_message_at || '') > (alvo.conversa.last_message_at || '')) {
            linhas[idxAlvo] = { ...alvo, conversa: c, temConversa: true }
          }
          continue
        }
      }
      const linha: ContatoRow = {
        contato: null as unknown as ContatoMirror,
        conversa: c,
        nome: rotuloFallback(
          (c.family_name || '').trim() || (c.display_name || '').trim(),
          c.phone_number || '',
        ),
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
    }),
    [contatos, dealsCrm],
  )

  // ---------------- filtro ----------------
  // SEM ACENTO (regra geral): "Antônio" ≡ "Antonio" — nome comparado via
  // normalizarTexto (src/lib/texto.ts). O filtro roda sobre as linhas DO
  // ESCOPO escolhido na barra do topo (Contatos / WhatsApp sem cadastro /
  // Todas); o escopo Leads do CRM usa leadsFiltrados acima.
  const linhasDoEscopo = useMemo(() => {
    if (escopo === 'semCadastro') return contatos.filter((c) => !c.contatoId)
    return contatos.filter((c) => c.contatoId)
  }, [escopo, contatos])

  const filtrados = useMemo(() => {
    const q = normalizarTexto(busca)
    const digitos = busca.replace(/\D/g, '')

    const lista = linhasDoEscopo.filter((c) => {
      if (filtroConversa === 'com' && !c.temConversa) return false
      if (filtroConversa === 'sem' && c.temConversa) return false

      if (filtroOrigem !== 'todas') {
        // Comparação direta sobre contacts.origin (sem fallback 'outro').
        const origem: string = c.contato?.origin || ''
        if (filtroOrigem === 'sem' ? origem !== '' : origem !== filtroOrigem) return false
      }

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

  // ---------------- busca de contato e vínculo (R12a) ----------------
  // Selo "já cadastrado" e a ação "Editar cadastro" (D33) decidem pelo MESMO
  // critério: o TELEFONE canônico é a regra; o vínculo contacts.deal é só
  // motivo do selo.
  //
  // encontrarContato: casa pelo TELEFONE canônico — chave de chaveTelefone
  // (DDD + 8 últimos) aplicada do mesmo jeito ao telefone buscado e aos phones
  // do contato, de modo que 61981727328 e 6181727328 produzem a MESMA chave e
  // casam. Chave null nunca casa. NÃO usa contacts.deal nem CPF como critério.
  //
  // R12b: mesmo nome e assinatura; o retorno distingue TRÊS casos (nível 1,
  // nível 2, ambíguo) via casamentoTelefone. Chamadores: classificação "sem
  // cadastro", selo "já cadastrado" do escopo Leads do CRM e o gate da ação
  // "Editar cadastro" (D33).
  const encontrarContato = (
    contatos: ContatoMirror[],
    telefone: string | null | undefined,
  ): CasamentoTelefone | null => casamentoTelefone(contatos, telefone)

  // vinculoPorDeal: retorna o contato cujo contacts.deal aponta para o deal —
  // uso permitido APENAS como MOTIVO do selo ("vinculado: <nome>"), nunca
  // como critério de "já cadastrado".
  const vinculoPorDeal = (dealId: string): ContatoMirrorComDeal | null => {
    if (!dealId) return null
    for (const c of deals as ContatoMirrorComDeal[]) {
      if (c.deal === dealId) return c
    }
    return null
  }

  // D33 — "Editar cadastro" APENAS ABRE a ficha (Sheet com FichaContato); a
  // criação do registro em contacts acontece ao clicar em SALVAR dentro da
  // ficha (FormDadosContato, modo ehNovo). Nada é gravado no clique do botão.
  // A dedup por telefone continua garantida DENTRO da ficha: FormDadosContato
  // grava e o pai valida o casamento canônico na recarga da lista. O antigo
  // handler "oficializar" (que criava direto no clique) foi removido.
  // (D33) — handlers abrirFichaConversa/abrirFichaLead apenas fazem setPainel;
  // chamadores diretos usam setPainel(c) para abrir a ficha (Sheet).
  const abrirFichaConversa = (c: ContatoRow) => {
    if (!c.conversa) return
    setPainel(c)
  }

  /** Lead do CRM (deal) sem contato canônico: abre a ficha em modo criação. */
  const abrirFichaLead = (d: DealCrm) => {
    setPainel({
      contato: null as unknown as ContatoMirror,
      conversa: undefined,
      nome: rotuloFallback(d.contact_name || d.title || '', d.contact_phone || ''),
      telefone: d.contact_phone || '',
      temConversa: false,
      contatoId: null,
      tagsIds: [],
    })
  }

  const total = contatos.length
  const comConversa = contatos.filter((c) => c.temConversa).length
  const semConversa = total - comConversa
  // D35: "sem nome" = linha exibida com rótulo de fallback (número ou neutro).
  const semNome = contatos.filter((c) => ehRotuloFallback(c.nome)).length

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
            <form onSubmit={(e) => e.preventDefault()} className="contents">
              <Input
                type="search"
                name="busca-contatos"
                autoComplete="off"
                inputMode="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, criança, e-mail ou telefone..."
                aria-label="Buscar por nome, criança, e-mail ou telefone"
                className="pl-9 h-9 text-xs bg-white border-[#E5E9F0] rounded-lg focus-visible:ring-1 focus-visible:ring-teal-500 placeholder:text-slate-400"
              />
            </form>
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
              <SelectItem value="todas">Todas</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
              <SelectItem value="import">Importado</SelectItem>
              <SelectItem value="manual">Manual</SelectItem>
              <SelectItem value="sem">Sem origem</SelectItem>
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
              {semNome} contato(s) sem nome legível no cadastro
            </p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              São leads que chegaram pelo WhatsApp sem se identificar — na lista aparecem pelo
              telefone. Ao abrir o contato você pode preencher o nome.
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
             somente leitura; nada de editar/salvar. Única ação: "Editar
             cadastro" (D33), que abre a ficha; criar acontece ao salvar. */
          leadsFiltrados.length === 0 ? (
            <div className="py-16 text-center">
              <Users2 className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-700">Nenhum lead encontrado</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Ajuste a busca acima.</p>
            </div>
          ) : (
            <div>
              <p className="px-4 pt-3 pb-2 text-[11px] text-slate-400">
                Base histórica do RD Station — somente leitura.
              </p>
              <div className="divide-y divide-[#E5E9F0]">
                {leadsFiltrados.map((d) => {
                  // SELO (R12a): "já cadastrado" decide pelo TELEFONE canônico
                  // (regra); o vínculo contacts.deal entra só como MOTIVO.
                  const casamento = encontrarContato(deals, d.contact_phone)
                  const porTelefone = casamento?.caso === 'encontrado' ? casamento.contato : null
                  const porDeal = vinculoPorDeal(d.id)
                  const jaCadastrado = porTelefone !== null || porDeal !== null
                  const nomeVinculo = porTelefone?.canonical_name ?? porDeal?.canonical_name
                  const ambiguoLeads = casamento?.caso === 'ambiguo' ? casamento.candidatos : 0
                  const estado = String(d.negotiation_status || '').replace('_', ' ')
                  return (
                    <div key={d.id} className="px-4 py-3 flex items-center gap-3">
                      <SeloOrigem texto="RD Station" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {d.contact_name || d.title || 'Sem nome'}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {[d.title, d.company].filter(Boolean).join(' · ') || '—'}
                        </p>
                        {estado && (
                          <p className="text-[10px] text-slate-400">Negociação: {estado}</p>
                        )}
                        {jaCadastrado && (
                          <p className="text-[10px] font-semibold text-teal-700">
                            {porTelefone
                              ? casamento?.caso === 'encontrado' && casamento.nivel === 2
                                ? 'já cadastrado (telefone incompleto no cadastro): '
                                : 'já cadastrado: '
                              : 'já cadastrado (vinculado): '}
                            {nomeVinculo || 'sem nome'}
                          </p>
                        )}
                        {ambiguoLeads > 0 && (
                          <p className="text-[10px] font-semibold text-amber-700">
                            telefone ambíguo: {ambiguoLeads} contatos
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-600 font-mono shrink-0">
                        {formatarTelefone(d.contact_phone)}
                      </span>
                      {!jaCadastrado && ambiguoLeads === 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => abrirFichaLead(d)}
                          className="h-7 px-2 text-[11px] border-[#E5E9F0] text-slate-700 hover:text-teal-800 hover:border-teal-300 shrink-0"
                        >
                          Editar cadastro
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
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
              const nomeReal = !ehRotuloFallback(c.nome)
              // R12b: linha só de conversa — casamento contra contacts apenas
              // para o aviso de ambiguidade (nível 2 com 2+ candidatos não tem
              // botão "Editar cadastro"; a conversa casada nem chega a este escopo).
              const casamentoLinha =
                escopo === 'semCadastro' && c.conversa ? encontrarContato(deals, c.telefone) : null
              const ambiguoLinha =
                casamentoLinha?.caso === 'ambiguo' ? casamentoLinha.candidatos : 0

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
                      {/* D35: linha sem nome legível não usa número no avatar
                          (getInitials do telefone devolve DDI/DDD) — "?" neutro. */}
                      {getInitials(nomeReal ? c.nome : '?')}
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-900 block truncate">
                        {c.nome}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <SeloOrigem texto={rotuloOrigem(c)} />
                        {ambiguoLinha > 0 && (
                          <span className="inline-flex items-center text-[9px] font-semibold px-1.5 py-px rounded-full border border-amber-200 bg-amber-50 text-amber-700">
                            telefone ambíguo: {ambiguoLinha} contatos
                          </span>
                        )}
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
                    {escopo === 'semCadastro' && c.conversa && ambiguoLinha === 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPainel(c)}
                        className="h-7 px-2 text-[11px] border-[#E5E9F0] text-slate-700 hover:text-teal-800 hover:border-teal-300"
                        title="Abrir a ficha para completar os dados — o contato é criado ao salvar"
                      >
                        Editar cadastro
                      </Button>
                    )}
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
