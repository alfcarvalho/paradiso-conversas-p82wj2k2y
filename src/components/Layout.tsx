import React, { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Kanban,
  Users2,
  CalendarCheck2,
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
  Upload,
  LogOut,
  Bell,
  Menu,
  ChevronDown,
  Building2,
  Plus,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { notificationService, getPocketBaseFileUrl } from '@/services/crm'
import { NexoAssistant } from '@/components/NexoAssistant'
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
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  // Fecha o drawer mobile ao navegar
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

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

  const loadNotifications = async () => {
    if (!user) return
    try {
      const notifs = await notificationService.getUserNotifications(user.id)
      setNotifications(notifs)
      setUnreadCount(notifs.filter((n) => !n.read).length)
    } catch {
      /* intentionally ignored */
    }
  }

  useEffect(() => {
    loadNotifications()
    const interval = setInterval(loadNotifications, 30000)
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

  // Itens principais do Rail (Painel, Pipeline, Negócios, WhatsApp, Follow-ups, Equipe, Configurações)
  // + Outros módulos do CRM organizados com clean UX
  const primaryNavItems: NavItemConfig[] = [
    { to: '/dashboard', label: 'Painel', icon: LayoutDashboard, visible: true, group: 'primary' },
    {
      to: '/pipeline',
      label: 'Pipeline',
      icon: Kanban,
      badge: null,
      visible: true,
      group: 'primary',
    },
    {
      to: '/familias',
      label: 'Negócios (Famílias)',
      icon: Users2,
      visible: true,
      group: 'primary',
    },
    {
      to: '/whatsapp',
      label: 'WhatsApp',
      icon: MessageSquare,
      visible: canViewAssignedWhatsApp,
      group: 'primary',
    },
    {
      to: '/followups',
      label: 'Follow-ups',
      icon: CalendarCheck2,
      badge: pendingFollowupCount > 0 ? pendingFollowupCount : null,
      visible: true,
      group: 'primary',
    },
  ]

  // Módulos adicionais do CRM
  const secondaryNavItems: NavItemConfig[] = [
    { to: '/alunos', label: 'Alunos', icon: GraduationCap, visible: true, group: 'crm' },
    {
      to: '/familias-fundadoras',
      label: 'Famílias Fundadoras',
      icon: Crown,
      visible: true,
      group: 'crm',
    },
    { to: '/aniversarios', label: 'Aniversários', icon: Cake, visible: true, group: 'crm' },
    { to: '/rematricula', label: 'Rematrícula', icon: FileCheck2, visible: true, group: 'crm' },
    { to: '/fidelizacao', label: 'Fidelização', icon: HeartHandshake, visible: true, group: 'crm' },
    { to: '/relatorios', label: 'Relatórios', icon: BarChart3, visible: true, group: 'crm' },
    {
      to: '/importacao',
      label: 'Importação',
      icon: Upload,
      visible: canEditPipeline,
      group: 'crm',
    },
    {
      to: '/knowledge-base',
      label: 'Base de Conhecimento',
      icon: BookOpen,
      visible: canManageKnowledgeBase,
      group: 'intelligence',
    },
    {
      to: '/automacoes',
      label: 'Automações',
      icon: Zap,
      visible: canConfigureAutomations,
      group: 'intelligence',
    },
  ]

  // Gestão e sistema
  const systemNavItems: NavItemConfig[] = [
    { to: '/equipe', label: 'Equipe', icon: Users, visible: true, group: 'system' },
    {
      to: '/configuracoes',
      label: 'Configurações',
      icon: SettingsIcon,
      visible: canManageSettingsAndTeam, // Apenas administradores
      group: 'system',
    },
  ]

  // Todos os itens visíveis para o Rail fino
  const railItems = [
    ...primaryNavItems.filter((i) => i.visible),
    ...secondaryNavItems.filter((i) => i.visible),
    ...systemNavItems.filter((i) => i.visible),
  ]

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
                  title={team?.name || 'Nexo CRM'}
                  aria-label="Menu da Escola"
                >
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={team?.name || 'Escola'}
                      className="w-full h-full object-contain p-1 rounded-2xl bg-white"
                    />
                  ) : (
                    <span className="font-black text-xl tracking-wider select-none">N</span>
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
                        {team?.name || 'Nexo CRM Escolar'}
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
            {railItems.map((item) => {
              const Icon = item.icon
              const isMatch =
                location.pathname === item.to ||
                (item.to === '/dashboard' &&
                  (location.pathname === '/' || location.pathname === '/painel')) ||
                (item.to === '/familias' && location.pathname === '/negocios')

              return (
                <Tooltip key={item.to}>
                  <TooltipTrigger asChild>
                    <NavLink
                      to={item.to}
                      aria-label={item.label}
                      className={({ isActive }) => {
                        const active = isActive || isMatch
                        return `relative group flex items-center justify-center w-11 h-11 rounded-xl transition-all duration-150 outline-none ${
                          active
                            ? 'bg-teal-500/20 text-white shadow-inner font-semibold'
                            : 'text-slate-400 hover:text-white hover:bg-[#132A42]/70'
                        }`
                      }}
                    >
                      {({ isActive }) => {
                        const active = isActive || isMatch
                        return (
                          <>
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
                          </>
                        )
                      }}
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
                    'N'
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <SheetTitle className="font-bold text-sm text-white tracking-tight truncate leading-tight">
                    {team?.name || 'Nexo CRM Escolar'}
                  </SheetTitle>
                  <span className="text-[11px] text-teal-400 font-semibold flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                    CRM de Matrículas
                  </span>
                </div>
              </div>
            </SheetHeader>

            {/* Nav Links Lista Mobile */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 custom-scrollbar text-xs">
              {/* Principais */}
              <div>
                <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Principal
                </span>
                <nav className="space-y-0.5">
                  {primaryNavItems
                    .filter((item) => item.visible)
                    .map((item) => {
                      const Icon = item.icon
                      const isMatch =
                        location.pathname === item.to ||
                        (item.to === '/dashboard' &&
                          (location.pathname === '/' || location.pathname === '/painel')) ||
                        (item.to === '/familias' && location.pathname === '/negocios')

                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          className={({ isActive }) => {
                            const active = isActive || isMatch
                            return `flex items-center justify-between px-3 py-2.5 rounded-xl font-medium transition-colors ${
                              active
                                ? 'bg-teal-500/20 text-teal-300 font-bold border-l-4 border-teal-400 pl-2'
                                : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                            }`
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className="w-4 h-4 shrink-0 text-teal-400" />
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

              {/* Módulos de Matrícula & Alunos */}
              <div>
                <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Módulos de Gestão
                </span>
                <nav className="space-y-0.5">
                  {secondaryNavItems
                    .filter((item) => item.visible)
                    .map((item) => {
                      const Icon = item.icon
                      const isMatch = location.pathname === item.to

                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          className={({ isActive }) => {
                            const active = isActive || isMatch
                            return `flex items-center justify-between px-3 py-2 rounded-xl font-medium transition-colors ${
                              active
                                ? 'bg-teal-500/20 text-teal-300 font-bold border-l-4 border-teal-400 pl-2'
                                : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                            }`
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className="w-4 h-4 shrink-0 text-slate-400" />
                            <span className="truncate">{item.label}</span>
                          </div>
                        </NavLink>
                      )
                    })}
                </nav>
              </div>

              {/* Sistema & Equipe */}
              <div>
                <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Administração
                </span>
                <nav className="space-y-0.5">
                  {systemNavItems
                    .filter((item) => item.visible)
                    .map((item) => {
                      const Icon = item.icon
                      const isMatch = location.pathname === item.to

                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          className={({ isActive }) => {
                            const active = isActive || isMatch
                            return `flex items-center justify-between px-3 py-2 rounded-xl font-medium transition-colors ${
                              active
                                ? 'bg-teal-500/20 text-teal-300 font-bold border-l-4 border-teal-400 pl-2'
                                : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                            }`
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className="w-4 h-4 shrink-0 text-slate-400" />
                            <span className="truncate">{item.label}</span>
                          </div>
                        </NavLink>
                      )
                    })}
                </nav>
              </div>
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
                  {team?.name || 'Nexo CRM'}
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

        {/* Embedded Copilot Assistant (Módulo 5: LGPD Sanitized) */}
        <NexoAssistant />
      </div>
    </TooltipProvider>
  )
}

export default Layout
