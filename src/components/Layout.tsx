import React, { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Kanban,
  Users2,
  PhoneCall,
  CalendarCheck2,
  FileCheck2,
  HeartHandshake,
  Bot,
  MessageSquare,
  BookOpen,
  Zap,
  BarChart3,
  Settings as SettingsIcon,
  Users,
  LogOut,
  ChevronDown,
  Bell,
  CheckCircle2,
  Sparkles,
  Shield,
  GraduationCap,
  Upload,
  Crown,
  Cake,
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

  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  // Update favicon dynamically if school logo is present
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

  // Navigation Items with RBAC visibility rules
  const mainNav = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
    { to: '/pipeline', label: 'Funil de Captação', icon: Kanban, badge: null, visible: true },
    { to: '/familias', label: 'Famílias & Leads', icon: Users2, visible: true },
    {
      to: '/familias-fundadoras',
      label: 'Famílias Fundadoras',
      icon: Crown,
      visible: true,
    },
    {
      to: '/aniversarios',
      label: 'Aniversários',
      icon: Cake,
      visible: true,
    },
    {
      to: '/followups',
      label: 'Follow-ups & Tarefas',
      icon: CalendarCheck2,
      badge: pendingFollowupCount > 0 ? pendingFollowupCount : null,
      visible: true,
    },
    { to: '/alunos', label: 'Alunos Matriculados', icon: GraduationCap, visible: true },
    { to: '/rematricula', label: 'Rematrícula & Vagas', icon: FileCheck2, visible: true },
    { to: '/importacao', label: 'Importação de Dados', icon: Upload, visible: canEditPipeline },
    { to: '/fidelizacao', label: 'Fidelização & Relação', icon: HeartHandshake, visible: true },
    { to: '/relatorios', label: 'Relatórios & Metas', icon: BarChart3, visible: true },
  ]

  const intelligenceNav = [
    {
      to: '/whatsapp',
      label: 'Central WhatsApp',
      icon: MessageSquare,
      visible: canViewAssignedWhatsApp,
    },
    {
      to: '/knowledge-base',
      label: 'Base Conhecimento',
      icon: BookOpen,
      visible: canManageKnowledgeBase,
    },
    {
      to: '/automacoes',
      label: 'Disparos Automáticos',
      icon: Zap,
      visible: canConfigureAutomations,
    },
  ]

  const settingsNav = [
    {
      to: '/configuracoes',
      label: 'Configurações & Séries',
      icon: SettingsIcon,
      visible: canManageSettingsAndTeam,
    },
    { to: '/equipe', label: 'Equipe & Perfis', icon: Users, visible: true },
  ]

  const logoUrl = team?.logo && team?.id ? getPocketBaseFileUrl('teams', team.id, team.logo) : null

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden text-slate-800">
      {/* SIDEBAR */}
      <aside className="w-64 bg-slate-900 text-slate-200 flex flex-col border-r border-slate-800 shrink-0 select-none">
        {/* Brand Header */}
        <div className="p-4 border-b border-slate-800/80">
          <div className="flex items-center gap-3.5">
            {logoUrl ? (
              <div className="h-14 w-14 min-w-[56px] min-h-[56px] rounded-2xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow-md border border-slate-700/80 overflow-hidden">
                <img
                  src={logoUrl}
                  alt={team?.name || 'Escola'}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="h-14 w-14 min-w-[56px] min-h-[56px] rounded-2xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center text-white font-black text-2xl shrink-0 shadow-md">
                N
              </div>
            )}
            <div className="min-w-0 flex-1">
              <span className="font-bold text-sm tracking-tight text-white block truncate leading-tight">
                {team?.name || 'Nexo CRM Escolar'}
              </span>
              <span className="text-[10px] text-teal-400 font-semibold flex items-center gap-1 mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                CRM de Matrículas
              </span>
            </div>
          </div>

          {/* Team Switcher & Role Badge */}
          {userTeams.length > 0 && (
            <div className="mt-3">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="w-full flex items-center justify-between p-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 text-left border border-slate-700/60 transition-colors">
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-semibold text-slate-200 block truncate">
                        {team?.name || 'Selecione a Escola'}
                      </span>
                      <span className="text-[10px] text-slate-400 block truncate">
                        Perfil: {roleBadge.label}
                      </span>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-1" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56 bg-slate-900 border-slate-800 text-slate-200">
                  <DropdownMenuLabel className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Suas Escolas / Unidades
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-slate-800" />
                  {userTeams.map((t) => (
                    <DropdownMenuItem
                      key={t.id}
                      onClick={() => switchTeam(t.id)}
                      className={`text-xs cursor-pointer ${t.id === team?.id ? 'bg-teal-950 text-teal-300 font-bold' : 'text-slate-300 hover:bg-slate-800'}`}
                    >
                      {t.name}
                    </DropdownMenuItem>
                  ))}
                  {canManageSettingsAndTeam && (
                    <>
                      <DropdownMenuSeparator className="bg-slate-800" />
                      <DropdownMenuItem
                        onClick={() => navigate('/criar-escola')}
                        className="text-xs text-teal-400 hover:bg-slate-800 cursor-pointer"
                      >
                        + Criar Nova Escola / Unidade
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        {/* Scrollable Navigation */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5 custom-scrollbar">
          {/* Main Funnel Section */}
          <div>
            <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
              Captação & Alunos
            </span>
            <nav className="space-y-0.5">
              {mainNav
                .filter((item) => item.visible)
                .map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                          isActive
                            ? 'bg-teal-600 text-white shadow-sm'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`
                      }
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.badge !== null && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-rose-500 text-white shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  )
                })}
            </nav>
          </div>

          {/* Intelligence Modules */}
          {intelligenceNav.some((i) => i.visible) && (
            <div>
              <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-teal-400 block mb-1.5 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-teal-400" />
                Módulos de IA & WhatsApp
              </span>
              <nav className="space-y-0.5">
                {intelligenceNav
                  .filter((item) => item.visible)
                  .map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={({ isActive }) =>
                          `flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                            isActive
                              ? 'bg-teal-600 text-white shadow-sm'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`
                        }
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </div>
                      </NavLink>
                    )
                  })}
              </nav>
            </div>
          )}

          {/* Admin & Settings */}
          <div>
            <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1.5">
              Administração
            </span>
            <nav className="space-y-0.5">
              {settingsNav
                .filter((item) => item.visible)
                .map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                          isActive
                            ? 'bg-teal-600 text-white shadow-sm'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`
                      }
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </div>
                    </NavLink>
                  )
                })}
            </nav>
          </div>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-teal-800 text-white text-xs font-bold flex items-center justify-center shrink-0 border border-teal-700">
                {getInitials(user?.name || user?.email || 'U')}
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
              className="h-8 w-8 p-0 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg shrink-0"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-50">
        {/* Top Navbar */}
        <header className="h-14 bg-white border-b border-slate-200/80 px-6 flex items-center justify-between shrink-0 shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {team?.name || 'Nexo CRM'}
            </span>
            <span className="text-slate-300">•</span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${roleBadge.badgeColor}`}
            >
              {roleBadge.label}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Notification Bell */}
            <Popover>
              <PopoverTrigger asChild>
                <button className="relative p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors">
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-0 rounded-2xl shadow-lg border-slate-200">
                <div className="p-3 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Notificações</span>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllAsRead}
                      className="text-[11px] text-teal-600 hover:underline font-semibold"
                    >
                      Marcar lidas
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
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
        <main className="flex-1 overflow-y-auto p-6 custom-scrollbar">
          <Outlet />
        </main>
      </div>

      {/* Embedded Copilot Assistant (Módulo 5: LGPD Sanitized) */}
      <NexoAssistant />
    </div>
  )
}

export default Layout
