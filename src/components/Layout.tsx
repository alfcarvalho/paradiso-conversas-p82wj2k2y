import React, { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Layers,
  GraduationCap,
  Heart,
  BarChart3,
  CalendarCheck2,
  Users,
  Settings as SettingsIcon,
  Bell,
  LogOut,
  ChevronDown,
  Building,
  Menu,
  X,
  Plus,
  BookOpen,
  Zap,
  MessageSquare,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { notificationService } from '@/services/crm'
import type { Notification } from '@/types/crm'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { NexoAssistant } from '@/components/NexoAssistant'

const NAV_ITEMS = [
  {
    to: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: '/pipeline',
    label: 'Funil de Captação',
    icon: Layers,
  },
  {
    to: '/negocios',
    label: 'Famílias & Alunos',
    icon: Users,
  },
  {
    to: '/followups',
    label: 'Tarefas & Follow-ups',
    icon: CalendarCheck2,
  },
  {
    to: '/relatorios',
    label: 'Relatórios de Captação',
    icon: BarChart3,
    badge: 'Pilar 1',
  },
  {
    to: '/rematricula',
    label: 'Rematrícula Escolar',
    icon: GraduationCap,
    badge: 'Pilar 2',
  },
  {
    to: '/fidelizacao',
    label: 'Relacionamento & Fidelização',
    icon: Heart,
    badge: 'Pilar 3',
  },
  {
    to: '/conhecimento',
    label: 'Base de Conhecimento IA',
    icon: BookOpen,
    badge: 'IA',
  },
  {
    to: '/whatsapp',
    label: 'WhatsApp da Escola',
    icon: MessageSquare,
    badge: 'Bot',
  },
  {
    to: '/automacoes',
    label: 'Gatilhos & Disparos',
    icon: Zap,
    badge: 'Auto',
  },
  {
    to: '/equipe',
    label: 'Equipe Escolar',
    icon: Users,
  },
  {
    to: '/configuracoes',
    label: 'Configurações',
    icon: SettingsIcon,
  },
]

export const Layout: React.FC = () => {
  const { user, team, userTeams, switchTeam, logout, role } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [notifOpen, setNotifOpen] = useState(false)

  // Load notifications
  useEffect(() => {
    if (user) {
      notificationService
        .getUserNotifications(user.id)
        .then(setNotifications)
        .catch(() => {})
    }
  }, [user])

  const unreadNotifs = notifications.filter((n) => !n.read)

  const handleMarkAllRead = async () => {
    if (!user) return
    await notificationService.markAllAsRead(user.id)
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  }

  const handleNotificationClick = async (notif: Notification) => {
    if (!notif.read) {
      await notificationService.markAsRead(notif.id)
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)))
    }
    if (notif.link) {
      navigate(notif.link)
      setNotifOpen(false)
    }
  }

  // Get current page title for top header
  const getPageTitle = () => {
    const current = NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    )
    return current ? current.label : 'Nexo CRM'
  }

  return (
    <div className="flex h-screen bg-slate-100 font-sans antialiased text-slate-900 overflow-hidden">
      {/* SIDEBAR DESKTOP */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-slate-900 text-slate-100 border-r border-slate-800 shrink-0 select-none">
        {/* Brand / Logo */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center text-white shadow-xs font-black text-base">
              N
            </div>
            <div>
              <span className="font-bold text-sm tracking-tight text-white block">Nexo CRM</span>
              <span className="text-[10px] text-teal-400 font-medium block">
                3 Pilares Escolares
              </span>
            </div>
          </div>
        </div>

        {/* School / Team Selector */}
        <div className="px-3 pt-3.5 pb-2">
          <DropdownMenu>
            <DropdownMenuTrigger className="w-full flex items-center justify-between p-2 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 text-xs text-left transition-colors">
              <div className="flex items-center gap-2 truncate">
                <div className="w-6 h-6 rounded-lg bg-teal-950 text-teal-400 flex items-center justify-center shrink-0 border border-teal-800">
                  <Building className="w-3.5 h-3.5" />
                </div>
                <div className="truncate">
                  <span className="font-semibold text-slate-200 block truncate">
                    {team?.name || 'Selecione o Colégio'}
                  </span>
                  <span className="text-[10px] text-slate-400 block uppercase tracking-wider font-mono">
                    {role === 'admin' ? 'Direção / Coord' : 'Equipe'}
                  </span>
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56 bg-slate-900 text-slate-200 border-slate-700 shadow-xl">
              <DropdownMenuLabel className="text-xs text-slate-400">
                Unidades / Equipes
              </DropdownMenuLabel>
              {userTeams.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onClick={() => switchTeam(t.id)}
                  className={`text-xs cursor-pointer ${
                    t.id === team?.id
                      ? 'bg-teal-900/50 text-teal-300 font-semibold'
                      : 'hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  {t.name}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator className="bg-slate-800" />
              <DropdownMenuItem
                onClick={() => navigate('/novo-time')}
                className="text-xs cursor-pointer text-teal-400 hover:bg-slate-800 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Unidade / Equipe</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-teal-600 text-white font-semibold shadow-xs'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`
                }
              >
                <div className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge && (
                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-800/80 text-teal-300 border border-teal-800/40 shrink-0">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* User Profile Footer */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-900/60">
          <DropdownMenu>
            <DropdownMenuTrigger className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-slate-800/60 transition-colors text-left">
              <div className="flex items-center gap-2.5 truncate">
                <div className="w-8 h-8 rounded-full bg-teal-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="truncate">
                  <span className="text-xs font-semibold text-slate-200 block truncate">
                    {user?.name || 'Usuário'}
                  </span>
                  <span className="text-[10px] text-slate-400 block truncate font-mono">
                    {user?.email}
                  </span>
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-52 bg-slate-900 text-slate-200 border-slate-700 shadow-xl">
              <DropdownMenuItem
                onClick={() => navigate('/configuracoes')}
                className="text-xs cursor-pointer text-slate-300 hover:bg-slate-800 flex items-center gap-2"
              >
                <SettingsIcon className="w-3.5 h-3.5" />
                <span>Configurações</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-slate-800" />
              <DropdownMenuItem
                onClick={logout}
                className="text-xs cursor-pointer text-rose-400 hover:bg-slate-800 flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair do Sistema</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-slate-100">
        {/* Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between shrink-0 z-10 shadow-2xs">
          <div className="flex items-center gap-3">
            {/* Mobile menu toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            {/* Breadcrumb / Title */}
            <div>
              <span className="text-xs font-semibold text-teal-600 uppercase tracking-wider block">
                {team?.name || 'CRM Escolar'}
              </span>
              <h1 className="text-sm font-bold text-slate-800 leading-tight">{getPageTitle()}</h1>
            </div>
          </div>

          {/* Right Header Actions: Notifications */}
          <div className="flex items-center gap-2">
            <Popover open={notifOpen} onOpenChange={setNotifOpen}>
              <PopoverTrigger asChild>
                <button className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors">
                  <Bell className="w-4 h-4" />
                  {unreadNotifs.length > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent
                className="w-80 p-0 shadow-2xl rounded-2xl border-slate-200"
                align="end"
              >
                <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                  <div className="flex items-center gap-1.5">
                    <Bell className="w-4 h-4 text-teal-600" />
                    <span className="text-xs font-bold text-slate-800">Notificações & Alertas</span>
                  </div>
                  {unreadNotifs.length > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-[10px] text-teal-600 hover:underline font-semibold"
                    >
                      Marcar lidas
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 text-xs">
                      Nenhuma notificação no momento.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        className={`p-3 cursor-pointer transition-colors ${
                          !n.read ? 'bg-teal-50/40 hover:bg-teal-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-slate-800 text-[11px]">{n.title}</span>
                          {!n.read && (
                            <span className="w-1.5 h-1.5 rounded-full bg-teal-500 shrink-0 mt-1" />
                          )}
                        </div>
                        {n.message && (
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                            {n.message}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex">
            <div className="w-64 bg-slate-900 text-slate-100 p-4 flex flex-col h-full space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <span className="font-bold text-sm text-white">Nexo CRM</span>
                <button onClick={() => setMobileMenuOpen(false)} className="text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-1 overflow-y-auto">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium ${
                          isActive
                            ? 'bg-teal-600 text-white font-semibold'
                            : 'text-slate-400 hover:bg-slate-800'
                        }`
                      }
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </div>
                      {item.badge && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-800 text-teal-300">
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  )
                })}
              </nav>

              <button
                onClick={logout}
                className="w-full flex items-center gap-2 p-2.5 rounded-xl text-xs text-rose-400 hover:bg-slate-800 font-semibold"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair</span>
              </button>
            </div>
          </div>
        )}

        {/* Dynamic Page Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>

        {/* Global Floating AI Assistant */}
        <NexoAssistant />
      </div>
    </div>
  )
}

export default Layout
