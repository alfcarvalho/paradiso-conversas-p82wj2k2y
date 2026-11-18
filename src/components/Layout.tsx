import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Kanban,
  Users2,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  Users,
  Settings as SettingsIcon,
  MessageSquare,
  GraduationCap,
  FileCheck2,
  HeartHandshake,
  BarChart3,
  BookOpen,
  Zap,
  Crown,
  Cake,
  Tags,
  Wallet as WalletIcon,
  MessageSquareText,
  Filter as FilterIcon,
  Send,
  Megaphone,
  Upload,
  LogOut,
  Bell,
  Menu,
  ChevronDown,
  Building2,
  Plus,
  Briefcase,
  Sliders,
  ChevronRight,
  Bot,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { notificationService, getPocketBaseFileUrl } from '@/services/crm'
import { NexoAssistant } from '@/components/NexoAssistant'
import { VinculoMark } from '@/components/VinculoBrand'
import { getInitials } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { ROLE_INFO, type Notification, type UserRole } from '@/types/crm'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'

interface NavItemConfig {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  badge?: number | null
  visible: boolean
  group?: 'primary' | 'crm' | 'intelligence' | 'system'
  description?: string
}

interface NavGroupConfig {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  items: NavItemConfig[]
  visible: boolean
}

export const Layout: React.FC = () => {
  const {
    user,
    team,
    userTeams,
    switchTeam,
    logout,
    pendingFollowupCount,
    role,
    canViewAssignedWhatsApp,
    canManageSettingsAndTeam,
    canManageKnowledgeBase,
    canConfigureAutomations,
    canEditPipeline,
    canViewConversations,
    canViewCRM,
    canViewMarketing,
    canViewDirection,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [openGroupId, setOpenGroupId] = useState<string | null>(null)
  const [panelPos, setPanelPos] = useState<{ top: number; left: number }>({ top: 0, left: 74 })
  const groupButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const floatingPanelRef = useRef<HTMLDivElement | null>(null)

  // Fecha o drawer mobile e qualquer painel suspenso ao navegar
  useEffect(() => {
    setMobileMenuOpen(false)
    setOpenGroupId(null)
  }, [location.pathname])

  // Atualiza a posição do painel ancorado sempre que openGroupId muda ou em resize/scroll
  useEffect(() => {
    if (!openGroupId) return

    const updatePosition = () => {
      const btn = groupButtonRefs.current[openGroupId]
      if (btn) {
        const rect = btn.getBoundingClientRect()
        // Largura do rail é 68px; botão está ancorado, posiciona com folga de 6px à direita do rail
        const left = rect.right + 6
        // Garante que o painel não ultrapasse a parte inferior da viewport (estimativa de 320px)
        const panelHeightApprox = 280
        const maxTop = Math.max(12, window.innerHeight - panelHeightApprox - 16)
        const top = Math.min(Math.max(12, rect.top), maxTop)
        setPanelPos({ top, left })
      }
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [openGroupId])

  // Fecha o menu suspenso ao pressionar Esc ou clicar fora
  useEffect(() => {
    if (!openGroupId) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenGroupId(null)
      }
    }

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return

      // Se o clique foi no painel flutuante, não fecha
      if (floatingPanelRef.current?.contains(target)) {
        return
      }

      // Se o clique foi no próprio botão que abre esse grupo, o handler do botão cuidará de alternar
      const activeBtn = groupButtonRefs.current[openGroupId]
      if (activeBtn?.contains(target)) {
        return
      }

      // Se o clique foi em qualquer outro botão de grupo, deixa o clique do botão abrir o novo grupo
      const isOtherGroupBtn = Object.values(groupButtonRefs.current).some((btn) =>
        btn?.contains(target),
      )
      if (isOtherGroupBtn) {
        return
      }

      setOpenGroupId(null)
    }

    window.addEventListener('keydown', handleKeyDown)
    // Pequeno timeout para não capturar o próprio clique que abriu o painel
    const timer = setTimeout(() => {
      window.addEventListener('mousedown', handleClickOutside)
    }, 0)

    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('mousedown', handleClickOutside)
    }
  }, [openGroupId])

  // Atualiza o favicon dinamicamente se o logo da escola estiver presente
  useEffect(() => {
    if (team?.logo && team?.id) {
      const logoUrl = getPocketBaseFileUrl('teams', team.id, team.logo)
      let favicon = document.querySelector("link[rel*='icon']") as HTMLLinkElement
      if (!favicon) {
        favicon = document.createElement('link')
        favicon.rel = 'shortcut icon'
        document.getElementsByTagName('head')[0].appendChild(favicon)
      }
      favicon.href = logoUrl
    }
  }, [team?.logo, team?.id])

  // -------------------------------------------------------------------
  // SINO DE NOTIFICAÇÕES — leve (18/11/2026)
  //
  // ANTES: a cada 30 segundos baixava TODAS as notificações do usuário
  // (~11 mil, em 11 requisições de 1000) para contar as não lidas. Em toda
  // aba aberta. Isso saturava o back-end e deixava lento até o envio de
  // anexo, que ficava atrás dessa fila.
  //
  // AGORA: a cada 30 s pede só a CONTAGEM (1 requisição, 1 registro). A
  // lista — 30 itens, o que cabe no painel — é carregada uma vez, ao abrir,
  // e de novo apenas quando o usuário abre o painel do sino.
  // -------------------------------------------------------------------
  const loadNotifications = async () => {
    if (!user) return
    try {
      const notifs = await notificationService.getUserNotifications(user.id, 30)
      setNotifications(notifs)
    } catch {
      /* intentionally ignored */
    }
  }

  const refreshUnread = async () => {
    if (!user) return
    try {
      setUnreadCount(await notificationService.countUnread(user.id))
    } catch {
      /* intentionally ignored */
    }
  }

  useEffect(() => {
    loadNotifications()
    refreshUnread()
    const interval = setInterval(refreshUnread, 30000)
    return () => clearInterval(interval)
  }, [user?.id])

  const handleMarkAllAsRead = async () => {
    if (!user) return
    try {
      await notificationService.markAllAsRead(user.id)
      setUnreadCount(0)
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    } catch {
      /* intentionally ignored */
    }
  }

  const roleKey = (role || 'member') as UserRole
  const roleBadge = ROLE_INFO[roleKey] || ROLE_INFO.member

  // 1. Itens DIRETO NO RAIL — no máximo 3, para a navegação ficar simples.
  // Conversas é o item principal: é o que quase todas as funcionárias usam.
  const directRailItems: NavItemConfig[] = [
    {
      to: '/whatsapp',
      label: 'Conversas',
      icon: MessageSquare,
      badge: pendingFollowupCount > 0 ? pendingFollowupCount : null,
      visible: canViewConversations,
      description: 'Atendimento no WhatsApp com as famílias',
    },
    {
      to: '/pipeline',
      label: 'Funil de vendas',
      icon: Kanban,
      visible: canViewCRM,
      description: 'Etapas da matrícula, do primeiro contato ao fechamento',
    },
    {
      // Aponta para a seção com abas (números, relatórios e famílias
      // fundadoras), e não só para o painel de números. Assim o clique no rail
      // abre o assunto inteiro.
      to: '/visao-geral',
      label: 'Visão geral',
      icon: LayoutDashboard,
      visible: canViewDirection,
      description: 'Números, relatórios e famílias fundadoras',
    },
  ]

  // 2. Grupos de MENUS SUSPENSOS (Estilo RD Conversas: ícone no rail -> painel flutuante navy)
  // - Pessoas: Alunos, Famílias Fundadoras, Aniversários
  // - Captação: Pipeline, Negócios, Importação
  // - WhatsApp: Central WhatsApp, Automações
  // - Gestão: Painel, Relatórios, Rematrícula, Fidelização, Base de Conhecimento
  // - Configuração: Equipe, Configurações (só admin)
  // ---------------------------------------------------------------------
  // 4 ÁREAS DO SISTEMA — a navegação inteira cabe aqui.
  // Antes eram 5 grupos com 21 itens; agora são 4 grupos com o essencial,
  // e cada perfil vê só o que precisa.
  // ---------------------------------------------------------------------
  // ---------------------------------------------------------------------
  // NAVEGAÇÃO — 4 áreas, no máximo 3 itens cada (pedido do Alfredo, 18/11)
  //
  // ANTES: 24 destinos. "Direção" sozinha tinha 8 itens e o painel flutuante
  // cortava a lista no meio — ele não conseguia ver até o fim.
  //
  // AGORA: cada área tem no máximo 3 itens. As telas que são "o mesmo assunto"
  // viraram ABAS dentro de uma seção (ver src/pages/VisaoGeral.tsx,
  // Captacao.tsx, FamiliasAlunos.tsx, AtendimentoAutomatico.tsx e
  // MinhaEquipe.tsx). Nada foi apagado: as rotas antigas continuam valendo.
  //
  // O que ficou de fora do menu e por quê:
  //   • /pipeline  → já está no rail, com 1 clique (trabalho diário)
  //   • /dashboard → já está no rail, com 1 clique
  //   • abas internas (alunos, etiquetas, carteiras, relatórios, fundadoras,
  //     agentes, automações, base de conhecimento, equipe) → abertas pelas
  //     abas da seção a que pertencem
  // ---------------------------------------------------------------------
  const navGroups: NavGroupConfig[] = [
    // ---------------- CONVERSAS ----------------
    {
      id: 'conversas',
      label: 'Conversas',
      icon: MessageSquare,
      visible: canViewConversations,
      // A tela de atendimento NÃO entra aqui: ela já está no rail
      // (`directRailItems`, 1 clique) e apareceria duas vezes no menu do
      // celular, que mostra o rail e os grupos juntos.
      items: [
        {
          to: '/contatos',
          label: 'Contatos',
          icon: Users2,
          visible: canViewConversations,
          description: 'Toda a base da escola — buscar e iniciar conversa',
        },
        {
          to: '/followups',
          label: 'Retornos pendentes',
          icon: CalendarCheck2,
          badge: pendingFollowupCount > 0 ? pendingFollowupCount : null,
          visible: canViewConversations,
          description: 'Quem ficou de responder e ainda não respondeu',
        },
        {
          to: '/templates',
          label: 'Mensagens prontas',
          icon: MessageSquareText,
          visible: canViewConversations,
          description: 'Textos aprovados para enviar às famílias',
        },
      ],
    },

    // ---------------- FAMÍLIAS E ALUNOS (cadastro) ----------------
    {
      id: 'cadastro',
      label: 'Famílias e alunos',
      icon: Briefcase,
      visible: canViewCRM,
      items: [
        {
          to: '/cadastro?aba=familias',
          label: 'Famílias e alunos',
          icon: Users2,
          visible: canViewCRM,
          description: 'Cadastro: famílias, alunos, rematrícula, etiquetas',
        },
        {
          to: '/agenda-visitas',
          label: 'Agenda de visitas',
          icon: CalendarDays,
          // Pedido do Alfredo (14/11): "todos podem acessar os horários de
          // agendamento das visitas". Antes era canViewCRM, e o financeiro
          // também vê CRM — mas o atendente (member) ficava de fora, e é ele
          // quem mais precisa saber se o horário está livre.
          visible: true,
          description: 'Horários e bloqueios que a família vê no link',
        },
      ],
    },

    // ---------------- CAPTAÇÃO (marketing) ----------------
    {
      id: 'captacao',
      label: 'Captação',
      icon: Megaphone,
      visible: canViewMarketing,
      items: [
        {
          to: '/captacao?aba=acoes',
          label: 'Captação',
          icon: Megaphone,
          visible: canViewMarketing,
          description: 'Ações, públicos, campanhas, indicações e aniversários',
        },
      ],
    },

    // ---------------- DIREÇÃO ----------------
    {
      id: 'direcao',
      label: 'Direção',
      icon: BarChart3,
      visible: canViewDirection,
      items: [
        {
          to: '/atendimento-automatico?aba=agentes',
          label: 'Atendimento automático',
          icon: Bot,
          visible: canConfigureAutomations,
          description: 'Agentes de IA, automações e base de conhecimento',
        },
        {
          to: '/minha-equipe?aba=equipe',
          label: 'Equipe e configurações',
          icon: Users,
          visible: canManageSettingsAndTeam,
          description: 'Funcionárias, perfis, escola e WhatsApp',
        },
      ],
    },
  ]

  // Função auxiliar para verificar rota ativa.
  //
  // ATENÇÃO ao `split('?')`: os itens das seções com abas apontam para
  // "/cadastro?aba=familias". Comparar o endereço inteiro com `pathname` nunca
  // casaria, e o item apareceria como inativo mesmo estando aberto.
  const isRouteActive = (targetPath: string) => {
    const alvo = targetPath.split('?')[0]
    if (location.pathname === alvo) return true
    if (alvo === '/dashboard' && (location.pathname === '/' || location.pathname === '/painel')) {
      return true
    }
    if (alvo === '/familias' && location.pathname === '/negocios') {
      return true
    }
    // Um item de seção fica ativo quando QUALQUER aba dela está aberta —
    // inclusive as rotas antigas, que continuam funcionando.
    const equivalente: Record<string, string[]> = {
      '/visao-geral': ['/relatorios', '/familias-fundadoras'],
      '/captacao': ['/marketing', '/segmentacoes', '/campanhas', '/fidelizacao', '/aniversarios'],
      '/cadastro': [
        '/familias',
        '/negocios',
        '/alunos',
        '/rematricula',
        '/etiquetas',
        '/carteiras',
        '/importacao',
      ],
      '/atendimento-automatico': ['/agentes', '/automacoes', '/knowledge-base'],
      '/minha-equipe': ['/equipe', '/configuracoes'],
      '/conversas': ['/whatsapp'],
    }
    const irmaos = equivalente[alvo]
    if (irmaos && irmaos.indexOf(location.pathname) !== -1) return true
    return false
  }

  // Grupos visíveis (com ao menos um item visível)
  const visibleGroups = navGroups
    .filter((g) => g.visible)
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => item.visible),
    }))
    .filter((g) => g.items.length > 0)

  const logoUrl = team?.logo && team?.id ? getPocketBaseFileUrl('teams', team.id, team.logo) : null
  const userInitials = getInitials(user?.name || user?.email || 'N')

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-screen bg-[#F8FAFC] overflow-hidden text-slate-800 antialiased font-sans">
        {/* ========================================================= */}
        {/* DESKTOP SLIM RAIL (68px, #0B1F33, RD Station Conversas style) */}
        {/* ========================================================= */}
        <aside
          className="hidden md:flex flex-col w-[68px] min-w-[68px] max-w-[68px] bg-[#0B1F33] text-slate-300 border-r border-[#132A42] shrink-0 select-none z-30 justify-between py-3 items-center shadow-xl shadow-slate-950/20"
          aria-label="Barra de navegação principal"
        >
          {/* Top Section: Brand Logo + School Switcher */}
          <div className="flex flex-col items-center gap-3 w-full px-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="group relative flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-teal-700 text-white shadow-md shadow-teal-950/40 hover:shadow-teal-500/20 hover:scale-105 active:scale-95 transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1F33]"
                  title={team?.name || 'Vínculo'}
                  aria-label="Menu da Escola"
                >
                  {/* Logo da escola, se a escola enviou um. Sem logo, a marca
                      do Vínculo (dois traços que se encontram) em vez do "N". */}
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={team?.name || 'Escola'}
                      className="w-full h-full object-contain p-1 rounded-xl bg-white"
                    />
                  ) : (
                    <VinculoMark size={28} variant="branco" />
                  )}
                  {/* Subtle school switcher badge */}
                  <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#081726] border border-[#1E3A59] text-[9px] flex items-center justify-center text-teal-300 group-hover:text-white transition-colors">
                    <ChevronDown className="w-2.5 h-2.5" />
                  </span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="right"
                align="start"
                sideOffset={12}
                className="w-64 bg-[#0E243A] border border-[#1E3A59] text-slate-200 shadow-2xl rounded-2xl p-1.5"
              >
                <DropdownMenuLabel className="px-2.5 py-2">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-xs text-white block truncate">
                        {team?.name || 'Vínculo'}
                      </span>
                      <span className="text-[10px] text-teal-300 block truncate font-medium">
                        {roleBadge.label}
                      </span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-[#1E3A59] my-1" />
                <div className="px-2.5 py-1 text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                  Suas Escolas / Unidades
                </div>
                {userTeams.map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onClick={() => switchTeam(t.id)}
                    className={`text-xs cursor-pointer rounded-lg px-2.5 py-2 transition-colors ${
                      t.id === team?.id
                        ? 'bg-teal-500/20 text-teal-300 font-bold border border-teal-500/30'
                        : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{t.name}</span>
                  </DropdownMenuItem>
                ))}
                {canManageSettingsAndTeam && (
                  <>
                    <DropdownMenuSeparator className="bg-[#1E3A59] my-1" />
                    <DropdownMenuItem
                      onClick={() => navigate('/criar-escola')}
                      className="text-xs text-teal-300 hover:bg-teal-500/10 hover:text-teal-200 cursor-pointer rounded-lg px-2.5 py-2 flex items-center gap-1.5 font-medium"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar Nova Escola</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="w-8 h-[1px] bg-[#1A334F]" />
          </div>

          {/* Center Navigation Icons (Slim Rail) */}
          <nav className="flex-1 flex flex-col items-center gap-1.5 w-full px-2 py-2 overflow-y-auto overflow-x-hidden custom-scrollbar">
            {/* 1. ITENS DIRETOS NO RAIL */}
            {directRailItems
              .filter((item) => item.visible)
              .map((item) => {
                const Icon = item.icon
                const active = isRouteActive(item.to)

                return (
                  <Tooltip key={`direct-${item.to}`}>
                    <TooltipTrigger asChild>
                      <NavLink
                        to={item.to}
                        onClick={() => setOpenGroupId(null)}
                        aria-label={item.label}
                        className={`relative group flex items-center justify-center w-11 h-11 rounded-xl transition-all duration-150 outline-none ${
                          active
                            ? 'bg-teal-500/20 text-white shadow-inner font-semibold'
                            : 'text-slate-400 hover:text-white hover:bg-[#132A42]/70'
                        }`}
                      >
                        {/* Teal pill/indicator on active */}
                        {active && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-teal-400 rounded-r-full shadow-[0_0_8px_rgba(45,212,191,0.6)]" />
                        )}
                        <Icon
                          className={`w-5 h-5 transition-transform duration-150 group-hover:scale-110 ${
                            active ? 'text-teal-300 stroke-[2.2]' : 'stroke-[1.8]'
                          }`}
                        />
                        {/* Follow-up pending badge (amber) */}
                        {item.badge !== null && item.badge !== undefined && (
                          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-slate-950 font-black text-[10px] flex items-center justify-center shadow-md ring-2 ring-[#0B1F33] animate-pulse">
                            {item.badge}
                          </span>
                        )}
                      </NavLink>
                    </TooltipTrigger>
                    <TooltipContent
                      side="right"
                      sideOffset={14}
                      className="bg-[#0E243A] text-white border border-[#1E3A59] shadow-xl text-xs font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-2 z-50"
                    >
                      <span>{item.label}</span>
                      {item.badge !== null && item.badge !== undefined && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950">
                          {item.badge}
                        </span>
                      )}
                    </TooltipContent>
                  </Tooltip>
                )
              })}

            {/* Separador sutil entre itens diretos e menus suspensos */}
            <div className="w-8 h-[1px] bg-[#1A334F] my-1" />

            {/* 2. MENUS SUSPENSOS (RD Conversas Style) */}
            {visibleGroups.map((group) => {
              const GroupIcon = group.icon
              const hasChildActive = group.items.some((item) => isRouteActive(item.to))
              const isOpen = openGroupId === group.id

              return (
                <div key={group.id} className="relative flex items-center justify-center">
                  <Tooltip open={isOpen ? false : undefined}>
                    <TooltipTrigger asChild>
                      <button
                        ref={(el) => {
                          groupButtonRefs.current[group.id] = el
                        }}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setOpenGroupId((prev) => (prev === group.id ? null : group.id))
                        }}
                        aria-label={`Menu ${group.label}`}
                        aria-expanded={isOpen}
                        aria-haspopup="menu"
                        className={`relative group flex items-center justify-center w-11 h-11 rounded-xl transition-all duration-150 outline-none cursor-pointer ${
                          isOpen
                            ? 'bg-teal-500/25 text-teal-300 ring-1 ring-teal-400/50 shadow-md'
                            : hasChildActive
                              ? 'bg-teal-500/20 text-white shadow-inner font-semibold'
                              : 'text-slate-400 hover:text-white hover:bg-[#132A42]/70'
                        }`}
                      >
                        {/* Teal pill/indicator on active group */}
                        {(hasChildActive || isOpen) && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-teal-400 rounded-r-full shadow-[0_0_8px_rgba(45,212,191,0.6)]" />
                        )}
                        <GroupIcon
                          className={`w-5 h-5 transition-transform duration-150 group-hover:scale-110 pointer-events-none ${
                            hasChildActive || isOpen ? 'text-teal-300 stroke-[2.2]' : 'stroke-[1.8]'
                          }`}
                        />
                        {/* Pequeno pontinho indicador no canto inferior direito para indicar menu suspenso */}
                        <span
                          className={`absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full transition-colors pointer-events-none ${
                            isOpen
                              ? 'bg-teal-400 ring-2 ring-[#0B1F33]'
                              : hasChildActive
                                ? 'bg-teal-300'
                                : 'bg-slate-500 group-hover:bg-slate-300'
                          }`}
                        />
                      </button>
                    </TooltipTrigger>
                    {!isOpen && (
                      <TooltipContent
                        side="right"
                        sideOffset={14}
                        className="bg-[#0E243A] text-white border border-[#1E3A59] shadow-xl text-xs font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 z-50 pointer-events-none"
                      >
                        <span>{group.label}</span>
                        <ChevronRight className="w-3 h-3 text-teal-400" />
                      </TooltipContent>
                    )}
                  </Tooltip>
                </div>
              )
            })}
          </nav>

          {/* Bottom Section: Compact User Card (Avatar + Logout button with tooltip) */}
          <div className="flex flex-col items-center gap-2 w-full px-2 pt-2 border-t border-[#132A42]">
            {/* User Profile Popover / Tooltip */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  className="w-10 h-10 rounded-xl bg-[#132A42] hover:bg-[#1A3755] text-teal-300 font-bold text-xs flex items-center justify-center cursor-pointer border border-[#1E3A59] transition-colors shadow-sm select-none"
                  aria-label={`Usuário: ${user?.name || user?.email}`}
                >
                  {userInitials}
                </div>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                sideOffset={14}
                className="bg-[#0E243A] text-white border border-[#1E3A59] shadow-xl text-xs p-2.5 rounded-xl min-w-[180px] z-50"
              >
                <div className="font-bold text-slate-100 truncate">{user?.name || 'Usuário'}</div>
                <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
                <div className="mt-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  {roleBadge.label}
                </div>
              </TooltipContent>
            </Tooltip>

            {/* Logout Button */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sair da conta"
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors duration-150 outline-none"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                sideOffset={14}
                className="bg-[#0E243A] text-rose-300 border border-rose-900/40 shadow-xl text-xs font-semibold px-2.5 py-1.5 rounded-lg z-50"
              >
                Sair da conta
              </TooltipContent>
            </Tooltip>
          </div>
        </aside>

        {/* ========================================================= */}
        {/* MOBILE DRAWER (Sheet adaptado ao estilo #0B1F33 + Teal)     */}
        {/* ========================================================= */}
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetContent
            side="left"
            className="w-[280px] sm:w-[320px] p-0 bg-[#0B1F33] text-slate-200 border-r border-[#132A42] flex flex-col justify-between"
          >
            {/* Header com Logo & Escola */}
            <SheetHeader className="p-4 border-b border-[#132A42] text-left">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center text-white font-black text-lg shadow-md shrink-0">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={team?.name || 'Escola'}
                      className="w-full h-full object-contain p-1 rounded-xl bg-white"
                    />
                  ) : (
                    <VinculoMark size={26} variant="branco" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <SheetTitle className="font-bold text-sm text-white tracking-tight truncate leading-tight">
                    {team?.name || 'Vínculo'}
                  </SheetTitle>
                  <span className="text-[11px] text-teal-400 font-semibold flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                    CRM de Matrículas
                  </span>
                </div>
              </div>
            </SheetHeader>

            {/* Nav Links Lista Mobile: Reorganizado pelos mesmos grupos solicitados */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 custom-scrollbar text-xs">
              {/* Itens Diretos Principais */}
              <div>
                <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
                  Acesso Rápido
                </span>
                <nav className="space-y-0.5">
                  {directRailItems
                    .filter((item) => item.visible)
                    .map((item) => {
                      const Icon = item.icon
                      const active = isRouteActive(item.to)

                      return (
                        <NavLink
                          key={`mob-direct-${item.to}`}
                          to={item.to}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-medium transition-colors ${
                            active
                              ? 'bg-teal-500/20 text-teal-300 font-bold border-l-4 border-teal-400 pl-2'
                              : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${active ? 'text-teal-300' : 'text-teal-400'}`}
                            />
                            <span className="truncate">{item.label}</span>
                          </div>
                          {item.badge !== null && item.badge !== undefined && (
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </NavLink>
                      )
                    })}
                </nav>
              </div>

              {/* Grupos Reorganizados: Pessoas, Captação, WhatsApp, Gestão, Configuração */}
              {visibleGroups.map((group) => {
                const GroupIcon = group.icon

                return (
                  <div key={`mob-group-${group.id}`}>
                    <div className="flex items-center gap-2 px-2 mb-1.5">
                      <GroupIcon className="w-3.5 h-3.5 text-teal-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {group.label}
                      </span>
                    </div>
                    <nav className="space-y-0.5">
                      {group.items.map((item) => {
                        const ItemIcon = item.icon
                        const active = isRouteActive(item.to)

                        return (
                          <NavLink
                            key={`mob-${item.to}-${group.id}`}
                            to={item.to}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl font-medium transition-colors ${
                              active
                                ? 'bg-teal-500/20 text-teal-300 font-bold border-l-4 border-teal-400 pl-2'
                                : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                            }`}
                          >
                            {' '}
                            <div className="flex items-center gap-3 min-w-0">
                              <ItemIcon
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-teal-300' : 'text-slate-400'
                                }`}
                              />
                              <span className="truncate">{item.label}</span>
                            </div>
                            {active && (
                              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 shadow-[0_0_6px_rgba(45,212,191,0.8)] shrink-0" />
                            )}
                          </NavLink>
                        )
                      })}
                    </nav>
                  </div>
                )
              })}
            </div>

            {/* User Footer Mobile */}
            <div className="p-3 border-t border-[#132A42] bg-[#081726]/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-800 text-white text-xs font-bold flex items-center justify-center shrink-0 border border-teal-700">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-white block truncate">
                    {user?.name || user?.email}
                  </span>
                  <span className="text-[10px] text-teal-400 block truncate font-medium">
                    {roleBadge.label}
                  </span>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                className="h-8 w-8 p-0 text-slate-400 hover:text-rose-400 hover:bg-[#132A42] rounded-lg shrink-0"
                title="Sair"
              >
                <LogOut className="w-4 h-4" />
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* ========================================================= */}
        {/* MAIN CONTENT AREA                                         */}
        {/* ========================================================= */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F8FAFC]">
          {/* Top Navbar Header */}
          <header className="h-14 bg-white border-b border-[#E5E9F0] px-4 sm:px-6 flex items-center justify-between shrink-0 shadow-2xs z-10">
            <div className="flex items-center gap-3">
              {/* Mobile Menu Hamburger */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                aria-label="Abrir menu lateral"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2.5">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {team?.name || 'Vínculo'}
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span
                  className={`hidden sm:inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${roleBadge.badgeColor}`}
                >
                  {roleBadge.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {/* Notification Bell */}
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="relative p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors outline-none"
                    aria-label="Notificações"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0 rounded-2xl shadow-xl border-[#E5E9F0] bg-white">
                  <div className="p-3 border-b border-[#E5E9F0] flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Notificações</span>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllAsRead}
                        className="text-[11px] text-teal-600 hover:underline font-semibold"
                      >
                        Marcar todas como lidas
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E9F0]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">
                        Nenhuma notificação por enquanto.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 text-xs ${!n.read ? 'bg-teal-50/50' : 'bg-white'}`}
                        >
                          <span className="font-bold text-slate-900 block">{n.title}</span>
                          <p className="text-slate-600 mt-0.5 text-[11px]">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </header>

          {/* Dynamic Route Content */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
            <Outlet />
          </main>
        </div>

        {/* PAINEL FLUTUANTE NAVY VIA PORTAL (Estilo RD Conversas) */}
        {openGroupId &&
          typeof document !== 'undefined' &&
          (() => {
            const activeGroup = visibleGroups.find((g) => g.id === openGroupId)
            if (!activeGroup) return null
            const GroupIcon = activeGroup.icon

            return createPortal(
              <div
                ref={floatingPanelRef}
                style={{
                  position: 'fixed',
                  top: `${panelPos.top}px`,
                  left: `${panelPos.left}px`,
                }}
                className="w-64 bg-[#081827] border border-[#1E3A59] text-slate-200 rounded-2xl shadow-2xl shadow-black/80 p-2 z-[9999] backdrop-blur-md animate-in fade-in-0 zoom-in-95 duration-150 select-none"
                role="menu"
                aria-label={`Opções de ${activeGroup.label}`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Cabeçalho do painel RD Conversas */}
                <div className="px-3 py-2 border-b border-[#142D45] flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center shrink-0">
                      <GroupIcon className="w-3.5 h-3.5" />
                    </div>
                    <span className="font-bold text-xs text-white uppercase tracking-wider">
                      {activeGroup.label}
                    </span>
                  </div>
                  <span className="text-[10px] text-teal-400/80 font-medium">
                    {activeGroup.items.length} {activeGroup.items.length === 1 ? 'item' : 'itens'}
                  </span>
                </div>

                {/* Lista de itens filhos.
                    ROLAGEM: antes este painel não tinha altura máxima, então
                    com 8 itens em "Direção" a lista era cortada pela borda da
                    tela e o Alfredo não conseguia ver até o fim (relato de
                    18/11). Agora ele cresce até 70% da altura da janela e rola
                    dentro. */}
                <div className="space-y-1 max-h-[70vh] overflow-y-auto custom-scrollbar">
                  {activeGroup.items.map((item) => {
                    const ItemIcon = item.icon
                    const isItemActive = isRouteActive(item.to)

                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => setOpenGroupId(null)}
                        className={`group/item flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition-all duration-150 ${
                          isItemActive
                            ? 'bg-teal-500/20 text-teal-200 font-bold border border-teal-500/40 shadow-inner'
                            : 'text-slate-300 hover:bg-[#122A42] hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                              isItemActive
                                ? 'bg-teal-500/30 text-teal-300'
                                : 'bg-[#102438] text-slate-400 group-hover/item:text-teal-300 group-hover/item:bg-teal-500/10'
                            }`}
                          >
                            <ItemIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 text-left">
                            <span className="block truncate font-medium text-xs">{item.label}</span>
                            {item.description && (
                              <span className="block text-[10px] text-slate-400 truncate group-hover/item:text-slate-300">
                                {item.description}
                              </span>
                            )}
                          </div>
                        </div>

                        {isItemActive && (
                          <span className="w-2 h-2 rounded-full bg-teal-400 shadow-[0_0_6px_rgba(45,212,191,0.8)] shrink-0 ml-1.5" />
                        )}
                      </NavLink>
                    )
                  })}
                </div>
              </div>,
              document.body,
            )
          })()}

        {/* Embedded Copilot Assistant (Módulo 5: LGPD Sanitized) */}
        <NexoAssistant />
      </div>
    </TooltipProvider>
  )
}

export default Layout
