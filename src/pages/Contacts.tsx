import React, { useEffect, useMemo, useState } from 'react'
import {
  Search,
  Users2,
  MessageCircle,
  MessageSquare,
  Phone,
  Mail,
  Baby,
  Wallet as WalletIcon,
  CheckSquare,
  Square,
  Loader2,
  Send,
  X,
  AlertCircle,
  UserRound,
  Info,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import {
  dealService,
  whatsappService,
  whatsappOfficialService,
  walletsService,
} from '@/services/crm'
import { getInitials, formatRelativeTimeBR } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TagChip } from '@/components/TagChip'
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
import { TagsPessoa, carregarTagsDoTime } from '@/components/TagsPessoa'
import type { TagCatalogo } from '@/components/TagsPessoa'
import { TagsLinhaContato } from '@/components/TagsLinhaContato'
import { PainelRelacoesContato } from '@/components/PainelRelacoesContato'
import { FormDadosContato } from '@/components/FormDadosContato'
import { carregarContatos } from '@/services/contatosImport'
import type { Deal, WhatsAppConversation } from '@/types/crm'

/**
 * Tela de Contatos.
 *
 * Existe porque os nomes das famílias estavam espalhados entre `deals` (o
 * cadastro em si) e `whatsapp_conversations` (o histórico de conversa), e a
 * tela de Conversas só mostrava quem já tinha escrito. Aqui o contato é a
 * unidade: dá para buscar qualquer uma das ~2.500 pessoas, ver a situação dela
 * e iniciar uma conversa — com ou sem histórico anterior.
 */

interface ContatoRow {
  deal: Deal
  conversa?: WhatsAppConversation
  nome: string
  telefone: string
  temConversa: boolean
  ultimaMensagem?: string
  ultimaMensagemEm?: string
  /** Id do registro na base canônica `contacts` (null = ainda sem registro). */
  contatoId: string | null
  /** Ids de tag aplicados no registro `contacts`. */
  tagsIds: string[]
}

/** Normaliza telefone para os últimos 8 dígitos — mesma regra do webhook. */
const chaveTelefone = (tel?: string): string => {
  const d = (tel || '').replace(/\D/g, '')
  return d ? d.slice(-8) : ''
}

const formatarTelefone = (tel?: string): string => {
  const d = (tel || '').replace(/\D/g, '')
  if (!d) return '—'
  const nacional = d.startsWith('55') ? d.slice(2) : d
  if (nacional.length === 11) {
    return `(${nacional.slice(0, 2)}) ${nacional.slice(2, 7)}-${nacional.slice(7)}`
  }
  if (nacional.length === 10) {
    return `(${nacional.slice(0, 2)}) ${nacional.slice(2, 6)}-${nacional.slice(6)}`
  }
  return `+${d}`
}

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
  const [deals, setDeals] = useState<Deal[]>([])
  const [conversas, setConversas] = useState<WhatsAppConversation[]>([])
  const [carteiras, setCarteiras] = useState<Record<string, string>>({})
  const [carregando, setCarregando] = useState(true)

  // Base canônica de contatos (contacts) e tags do time — para o painel.
  const [basePorTelefone, setBasePorTelefone] = useState<
    Map<string, { id: string; tagsIds: string[] }>
  >(new Map())
  const [tagsDoTime, setTagsDoTime] = useState<TagCatalogo[]>([])
  const [painel, setPainel] = useState<ContatoRow | null>(null)
  const [tagsOverride, setTagsOverride] = useState<Record<string, string[]>>({})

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
  const [canal, setCanal] = useState<'oficial' | 'simulado'>('oficial')

  // ---------------- carga ----------------
  const carregar = async () => {
    if (!team) return
    setCarregando(true)
    try {
      const [dls, convs, wal] = await Promise.all([
        dealService.getDealsByTeam(team.id),
        whatsappService.getConversationsByTeam(team.id),
        walletsService.getByTeam(team.id).catch(() => []),
      ])
      setDeals(dls)
      setConversas(convs)
      const mapaCarteiras: Record<string, string> = {}
      for (const w of wal as Array<{ id: string; name?: string }>) {
        mapaCarteiras[w.id] = w.name || ''
      }
      setCarteiras(mapaCarteiras)

      // Base canônica (contacts) + catálogo de tags do time — o painel usa
      // os dois para aplicar/remover tags no registro certo.
      Promise.all([carregarContatos(team.id), carregarTagsDoTime(team.id)])
        .then(([bases, tags]) => {
          const mapa = new Map<string, { id: string; tagsIds: string[] }>()
          for (const b of bases) {
            for (const tel of b.phones) {
              const k = chaveTelefone(tel)
              if (k && !mapa.has(k))
                mapa.set(k, { id: b.id, tagsIds: (b as unknown as { tags?: string[] }).tags || [] })
            }
          }
          setBasePorTelefone(mapa)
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

    // O bot cria um deal próprio para cada número que escreve, mesmo quando a
    // pessoa já existe na base importada. Isso fazia o mesmo telefone aparecer
    // duas vezes (uma como "Lead WhatsApp", outra com o nome real).
    // Aqui a base é consolidada por telefone, ficando o cadastro com nome.
    const porTelefone = new Map<string, Deal>()
    const semTelefone: Deal[] = []
    for (const d of deals) {
      const k = chaveTelefone(d.contact_phone)
      if (!k) {
        semTelefone.push(d)
        continue
      }
      const atual = porTelefone.get(k)
      if (!atual) {
        porTelefone.set(k, d)
        continue
      }
      const nomeAtual = (atual.contact_name || '').trim()
      const nomeNovo = (d.contact_name || '').trim()
      const atualGenerico = !nomeAtual || /^Lead WhatsApp/i.test(atual.title || '')
      const novoGenerico = !nomeNovo || /^Lead WhatsApp/i.test(d.title || '')
      if (atualGenerico && !novoGenerico) porTelefone.set(k, d)
    }
    const dealsConsolidados = [...porTelefone.values(), ...semTelefone]

    for (const d of dealsConsolidados) {
      const k = chaveTelefone(d.contact_phone)
      if (k) telefonesUsados.add(k)
      const conversa = k ? conversaPorTelefone.get(k) : undefined
      // O nome bom é o do cadastro; o family_name só serve de reserva.
      const nome =
        (d.contact_name || '').trim() ||
        (d.title || '').trim() ||
        (conversa?.family_name || '').trim() ||
        'Sem nome'
      const base = k ? basePorTelefone.get(k) : undefined
      linhas.push({
        deal: d,
        conversa,
        nome,
        telefone: d.contact_phone || conversa?.phone_number || '',
        temConversa: Boolean(conversa),
        ultimaMensagem: conversa?.last_message,
        ultimaMensagemEm: conversa?.last_message_at,
        contatoId: base?.id ?? null,
        tagsIds: base?.tagsIds ?? [],
      })
    }

    // Conversas que ainda não têm nenhum cadastro em deals
    for (const c of conversas) {
      const k = chaveTelefone(c.phone_number)
      if (k && telefonesUsados.has(k)) continue
      const base = chaveTelefone(c.phone_number)
        ? basePorTelefone.get(chaveTelefone(c.phone_number))
        : undefined
      linhas.push({
        deal: null as unknown as Deal,
        conversa: c,
        nome: (c.family_name || '').trim() || 'Sem nome',
        telefone: c.phone_number || '',
        temConversa: true,
        ultimaMensagem: c.last_message,
        ultimaMensagemEm: c.last_message_at,
        contatoId: base?.id ?? null,
        tagsIds: base?.tagsIds ?? [],
      })
    }

    return linhas
  }, [deals, conversas, conversaPorTelefone])

  // ---------------- filtro ----------------
  const filtrados = useMemo(() => {
    const q = busca.toLowerCase().trim()
    const digitos = busca.replace(/\D/g, '')

    return contatos.filter((c) => {
      if (filtroConversa === 'com' && !c.temConversa) return false
      if (filtroConversa === 'sem' && c.temConversa) return false

      if (filtroOrigem !== 'todas' && (c.deal?.origin || 'outro') !== filtroOrigem) return false

      const valido = telefoneValido(c.telefone)
      if (filtroTelefone === 'validos' && !valido) return false
      if (filtroTelefone === 'invalidos' && valido) return false

      if (q) {
        const alvo = [
          c.nome,
          c.deal?.child_name,
          c.deal?.mother_name,
          c.deal?.father_name,
          c.deal?.contact_email,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        const porNome = alvo.includes(q)
        const porTelefone =
          digitos.length >= 3 && (c.telefone || '').replace(/\D/g, '').includes(digitos)
        if (!porNome && !porTelefone) return false
      }

      return true
    })
  }, [contatos, busca, filtroConversa, filtroOrigem, filtroTelefone])

  // ---------------- seleção ----------------
  const alternar = (id: string) => {
    setSelecionados((prev) => {
      const novo = new Set(prev)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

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
    // Se a pessoa já conversou, continua no histórico existente.
    setCanal(contato.conversa ? 'oficial' : 'oficial')
    setModalAberto(true)
  }

  const abrirDisparoEmMassa = () => {
    setContatoModal(null)
    setMensagemInicial('')
    setCanal('oficial')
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
        if (canal === 'oficial') {
          // O hook lê `phone`, `message`, `team_id` e `name` — não `phone_number`.
          await whatsappOfficialService.sendMessage({
            phone: alvo.telefone,
            message: texto,
            team_id: team.id,
            name: alvo.nome,
          })
        } else {
          await whatsappService.simulateIncoming({
            team_id: team.id,
            phone_number: alvo.telefone,
            family_name: alvo.nome,
            message: texto,
            conversation_id: alvo.conversa?.id || null,
          })
        }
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
              className="pl-8.5 h-8.5 text-xs bg-white border-[#E5E9F0] rounded-lg focus-visible:ring-1 focus-visible:ring-teal-500 placeholder:text-slate-400"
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

      {/* Tabela */}
      <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-2xs overflow-hidden">
        {carregando ? (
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
            <div className="hidden md:grid grid-cols-[36px_1.6fr_1fr_170px_1.5fr_150px] gap-3 px-4 py-2.5 bg-[#f8fafc] border-b border-[#E5E9F0] text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span />
              <span>Contato</span>
              <span>Telefone</span>
              <span>Tags</span>
              <span>Conversa</span>
              <span className="text-right">Ação</span>
            </div>

            {filtrados.slice(0, 300).map((c, i) => {
              const id = chaveLinha(c, i)
              const marcado = selecionados.has(id)
              const telOk = telefoneValido(c.telefone)
              const idsTagsLinha = tagsOverride[c.contatoId || ''] ?? c.tagsIds
              const nomeReal = c.nome !== 'Sem nome' && !/^Lead WhatsApp/.test(c.nome)

              return (
                <div
                  key={id}
                  className={`grid grid-cols-2 md:grid-cols-[36px_1.6fr_1fr_170px_1.5fr_150px] gap-2 md:gap-3 px-4 py-3 items-center transition-colors ${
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
                        {c.deal?.child_name && (
                          <span className="text-[10px] text-teal-800 font-medium">
                            {c.deal.child_name}
                          </span>
                        )}
                        {c.deal?.grade && <TagChip label={c.deal.grade} variant="teal" size="xs" />}
                        {c.deal?.wallet && carteiras[c.deal.wallet] && (
                          <span className="text-[10px] text-slate-500 inline-flex items-center gap-0.5">
                            <WalletIcon className="w-2.5 h-2.5" />
                            {carteiras[c.deal.wallet]}
                          </span>
                        )}
                      </div>
                    </div>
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

                  {/* telefone */}
                  <div className="text-[11px] text-slate-600 font-mono">
                    {formatarTelefone(c.telefone)}
                    {!telOk && (
                      <span className="ml-1 text-[9px] text-amber-600 font-sans font-semibold">
                        incompleto
                      </span>
                    )}
                  </div>

                  {/* conversa */}
                  <div className="min-w-0">
                    {c.temConversa ? (
                      <>
                        <span className="text-[11px] text-slate-600 block truncate">
                          {c.ultimaMensagem || 'Conversa sem mensagem'}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {c.ultimaMensagemEm
                            ? formatRelativeTimeBR(c.ultimaMensagemEm)
                            : 'sem data'}
                        </span>
                      </>
                    ) : (
                      <span className="text-[10px] text-slate-400 italic">Ainda não conversou</span>
                    )}
                  </div>

                  {/* ação */}
                  <div className="flex items-center gap-1.5 justify-start md:justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPainel(c)}
                      className="h-7 px-2 text-[11px] border-[#E5E9F0] text-slate-700 hover:text-teal-800 hover:border-teal-300"
                      title="Abrir painel do contato"
                    >
                      <UserRound className="w-3 h-3" />
                      Painel
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => abrirNovaConversa(c)}
                      className="h-7 px-2 text-[11px] border-[#E5E9F0] text-slate-700 hover:text-teal-800 hover:border-teal-300"
                    >
                      <MessageCircle className="w-3 h-3" />
                      {c.temConversa ? 'Responder' : 'Iniciar'}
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

        {filtrados.length > 300 && (
          <div className="px-4 py-2.5 bg-slate-50 border-t border-[#E5E9F0] text-[11px] text-slate-500">
            Mostrando os primeiros 300 de {filtrados.length}. Use a busca para refinar.
          </div>
        )}
      </div>

      {/* PAINEL DO CONTATO (tags do time no registro canônico `contacts`) */}
      <Sheet open={Boolean(painel)} onOpenChange={(open) => !open && setPainel(null)}>
        <SheetContent className="w-full sm:max-w-md p-6 overflow-y-auto space-y-5">
          {painel && (
            <>
              {/* Dados gerais do contato — TODOS os usuários editam (nome,
                  telefone, endereço, e-mail, observações). */}
              {painel.contatoId && team && (
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
                  <FormDadosContato
                    contato={{ id: painel.contatoId, canonical_name: painel.nome }}
                    onSalvo={(atualizado) => {
                      // Reflete o nome salvo no cabeçalho do painel e recarrega a lista.
                      const novoNome = String(atualizado.canonical_name || '').trim()
                      setPainel((prev) => (prev && novoNome ? { ...prev, nome: novoNome } : prev))
                      void carregar()
                    }}
                  />
                </div>
              )}

              <SheetHeader className="space-y-1 text-left">
                <SheetTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <UserRound className="w-5 h-5 text-teal-600" />
                  {painel.nome}
                </SheetTitle>
                <SheetDescription className="text-xs text-slate-500">
                  {formatarTelefone(painel.telefone)}
                  {painel.deal?.child_name ? ` • ${painel.deal.child_name}` : ''}
                </SheetDescription>
              </SheetHeader>

              {/* Relações de família (cônjuge/filhos) — TODOS os usuários editam (Run A). */}
              {painel.contatoId && team && (
                <PainelRelacoesContato
                  contatoId={painel.contatoId}
                  teamId={team.id}
                  onAlterado={() => {
                    // Reflete a relação no deal de referência (sem recarregar tudo).
                    void carregar()
                  }}
                />
              )}

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Tags do time
                </span>
                {painel.contatoId ? (
                  <TagsPessoa
                    escopo="contact"
                    colecao="contacts"
                    registroId={painel.contatoId}
                    idsAtuais={tagsOverride[painel.contatoId] ?? painel.tagsIds}
                    tagsDoTime={tagsDoTime}
                    podeEditar={ehAdmin}
                    onAlterado={async (novosIds) => {
                      if (painel.contatoId) {
                        setTagsOverride((prev) => ({ ...prev, [painel.contatoId]: novosIds }))
                      }
                    }}
                  />
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    Este contato ainda não tem registro na base canônica — as tags ficam disponíveis
                    após o primeiro casamento de telefone.
                  </p>
                )}
              </div>

              {painel.deal && (
                <div className="p-4 bg-teal-50/50 rounded-2xl border border-teal-200/80 space-y-1.5 text-xs">
                  <span className="font-bold text-teal-950 block">Família no funil:</span>
                  {painel.deal.mother_name && (
                    <p className="text-teal-900">
                      Mãe: <span className="font-semibold">{painel.deal.mother_name}</span>
                    </p>
                  )}
                  {painel.deal.father_name && (
                    <p className="text-teal-900">
                      Pai: <span className="font-semibold">{painel.deal.father_name}</span>
                    </p>
                  )}
                  {painel.deal.child_name && (
                    <p className="text-teal-900">
                      Aluno: <span className="font-semibold">{painel.deal.child_name}</span>
                    </p>
                  )}
                </div>
              )}

              <Button
                variant="outline"
                onClick={() => setPainel(null)}
                className="w-full text-xs h-9"
              >
                Fechar painel
              </Button>
            </>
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
                {contatoModal.deal?.contact_email && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <Mail className="w-3 h-3 text-slate-400" />
                    {contatoModal.deal.contact_email}
                  </div>
                )}
                {contatoModal.deal?.child_name && (
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                    <Baby className="w-3 h-3 text-slate-400" />
                    {contatoModal.deal.child_name}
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

            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Canal</Label>
              <Select value={canal} onValueChange={(v) => setCanal(v as never)}>
                <SelectTrigger className="h-8 text-xs border-[#E5E9F0]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="oficial">WhatsApp Oficial (envia de verdade)</SelectItem>
                  <SelectItem value="simulado">Teste interno (não envia)</SelectItem>
                </SelectContent>
              </Select>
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

/** Chave estável de linha para a seleção (deal id ou telefone). */
function chaveLinha(c: ContatoRow, indice: number): string {
  return c.deal?.id || c.conversa?.id || c.telefone || `linha-${indice}`
}

export default Contacts
