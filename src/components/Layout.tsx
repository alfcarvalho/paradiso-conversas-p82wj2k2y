import React, { useState, useEffect } from 'react'
import { NavLink, useNavigate, useLocation, Outlet } from 'react-router-dom'
import {
  LayoutDashboard,
  Kanban,
  Briefcase,
  BellRing,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  CheckCircle2,
  Calendar,
  Layers,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { notificationService, dealService } from '@/services/crm'
import { useRealtime } from '@/hooks/use-realtime'
import { getInitials, formatRelativeTimeBR, formatBRL } from '@/lib/formatters'
import type { Notification, Deal } from '@/types/crm'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

const PAGE_TITLES: Record<string, string> = {
  '/painel': 'Painel de Captação Escolar',
  '/pipeline': 'Funil de Captação Escolar',
  '/negocios': 'Famílias & Alunos',
  '/followups': 'Follow-ups & Atividades',
  '/equipe': 'Gestão de Equipe',
  '/configuracoes': 'Configurações',
}
export const Layout: React.FC = () => {
  const { user, team, role, pendingFollowupCount, logout, refreshFollowupsCount } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  // Global search modal (⌘K)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [allDeals, setAllDeals] = useState<Deal[]>([])
  const [isSearching, setIsSearching] = useState(false)

  // Load notifications
  const loadNotifications = async () => {
    if (!user) return
    try {
      const list = await notificationService.getUserNotifications(user.id)
      setNotifications(list)
      setUnreadCount(list.filter((n) => !n.read).length)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadNotifications()
  }, [user])

  // Realtime notification & activity subscription
  useRealtime<Notification>(
    'notifications',
    () => {
      loadNotifications()
    },
    !!user,
  )

  useRealtime(
    'activities',
    () => {
      refreshFollowupsCount()
    },
    !!user,
  )

  // Keyboard shortcut ⌘K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Fetch deals for search when dialog opens
  useEffect(() => {
    if (searchOpen && team) {
      setIsSearching(true)
      dealService
        .getDeals(team.id)
        .then((res) => setAllDeals(res))
        .catch(() => {})
        .finally(() => setIsSearching(false))
    }
  }, [searchOpen, team])

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = 'auto'
    }
    return () => {
      document.body.style.overflow = 'auto'
    }
  }, [mobileMenuOpen])

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  const handleNotificationClick = async (notif: Notification) => {
    if (!notif.read) {
      await notificationService.markAsRead(notif.id).catch(() => {})
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)))
      setUnreadCount((prev) => Math.max(0, prev - 1))
    }
    if (notif.link) {
      navigate(notif.link)
    }
  }

  const handleMarkAllRead = async () => {
    if (!user) return
    await notificationService.markAllAsRead(user.id).catch(() => {})
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    setUnreadCount(0)
  }

  const filteredSearchDeals = allDeals.filter((d) => {
    if (!searchQuery.trim()) return false
    const q = searchQuery.toLowerCase()
    return (
      d.title.toLowerCase().includes(q) ||
      d.child_name?.toLowerCase().includes(q) ||
      d.father_name?.toLowerCase().includes(q) ||
      d.mother_name?.toLowerCase().includes(q) ||
      d.contact_name?.toLowerCase().includes(q) ||
      d.contact_phone?.toLowerCase().includes(q) ||
      d.grade?.toLowerCase().includes(q)
    )
  })
  const currentPageTitle = PAGE_TITLES[location.pathname] || 'Nexo CRM'

  const navItems = [
    { label: 'Painel', path: '/painel', icon: LayoutDashboard },
    { label: 'Pipeline', path: '/pipeline', icon: Kanban },
    { label: 'Negócios', path: '/negocios', icon: Briefcase },
    {
      label: 'Follow-ups',
      path: '/followups',
      icon: BellRing,
      badge: pendingFollowupCount > 0 ? pendingFollowupCount : null,
    },
    { label: 'Equipe', path: '/equipe', icon: Users },
    ...(role === 'admin'
      ? [{ label: 'Configurações', path: '/configuracoes', icon: Settings }]
      : []),
  ]

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between bg-gradient-to-b from-[#0B1F33] to-[#0A1A2F] text-slate-300 relative overflow-hidden select-none">
      {/* Subtle bottom teal radial glow */}
      <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

      <div>
        {/* Logo area */}
        <div className="p-6 pb-5 flex items-center gap-3.5 border-b border-slate-800/80">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-600 to-teal-400 flex items-center justify-center shadow-md shadow-teal-900/40">
            <span className="text-white font-black text-xl tracking-tight">N</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-white font-bold text-lg tracking-tight">Nexo CRM</span>
              <span className="text-[10px] font-semibold bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded border border-teal-500/30">
                Escola
              </span>
            </div>
            <p className="text-[11px] text-slate-400 tracking-wide font-medium">Captação Escolar</p>
          </div>
        </div>

        {/* Primary Nav */}
        <nav className="p-3.5 space-y-1 mt-2">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname.startsWith(item.path)

            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={`group flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 relative ${
                  isActive
                    ? 'text-white bg-teal-500/15 font-semibold shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                {/* Active left indicator */}
                {isActive && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 bg-teal-400 rounded-r" />
                )}

                <div className="flex items-center gap-3">
                  <Icon
                    className={`w-[18px] h-[18px] transition-colors ${
                      isActive ? 'text-teal-400' : 'text-slate-400 group-hover:text-slate-200'
                    }`}
                  />
                  <span>{item.label}</span>
                </div>

                {item.badge !== null && (
                  <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* User Card at bottom */}
      <div className="p-4 m-3 rounded-xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-sm relative z-10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold text-xs flex items-center justify-center flex-shrink-0 shadow-inner">
              {getInitials(user?.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">
                {user?.name || user?.email}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{team?.name || 'Sem equipe'}</p>
            </div>
          </div>

          <button
            onClick={logout}
            title="Sair"
            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors flex-shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F4F6FA] flex flex-col antialiased selection:bg-teal-500/20 selection:text-teal-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block fixed left-0 top-0 bottom-0 w-[264px] z-30 shadow-xl border-r border-slate-800/60">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-[280px] max-w-[85vw] bg-[#0B1F33] shadow-2xl z-50 flex flex-col">
            <div className="p-4 flex justify-end">
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
          </div>
        </div>
      )}

      {/* Main Container (offset on desktop by sidebar width 264px) */}
      <div className="flex-1 lg:pl-[264px] flex flex-col min-h-screen">
        {/* Topbar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {currentPageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-4">
            {/* Global search trigger */}
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500 bg-slate-100 hover:bg-slate-200/80 rounded-lg border border-slate-200 transition-colors w-36 sm:w-56 justify-between"
            >
              <div className="flex items-center gap-1.5 truncate">
                <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span className="truncate">Buscar negócios…</span>
              </div>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 bg-white border border-slate-300 rounded shadow-2xs">
                ⌘ K
              </kbd>
            </button>

            {/* Notifications Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors">
                  <BellRing className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-amber-500 rounded-full ring-2 ring-white animate-pulse" />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-80 p-0 rounded-xl shadow-xl border-slate-200"
              >
                <div className="p-3.5 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900">Notificações</span>
                    {unreadCount > 0 && (
                      <span className="px-1.5 py-0.2 text-[11px] font-bold bg-amber-100 text-amber-800 rounded-full">
                        {unreadCount} novas
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-xs text-teal-600 hover:text-teal-700 font-medium"
                    >
                      Marcar lidas
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhuma notificação recente.
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <DropdownMenuItem
                        key={notif.id}
                        onClick={() => handleNotificationClick(notif)}
                        className={`p-3 cursor-pointer flex items-start gap-2.5 transition-colors ${
                          !notif.read ? 'bg-teal-50/50' : ''
                        }`}
                      >
                        <div className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0 bg-teal-500 opacity-90">
                          {!notif.read ? '' : null}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-900 leading-snug">
                            {notif.title}
                          </p>
                          {notif.message && (
                            <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                              {notif.message}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 mt-1">
                            {formatRelativeTimeBR(notif.created)}
                          </p>
                        </div>
                      </DropdownMenuItem>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Content Outlet */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Global Search Dialog (⌘K) */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-lg p-0 overflow-hidden rounded-2xl shadow-2xl border-slate-200">
          <div className="p-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
            <Search className="w-4 h-4 text-slate-400 ml-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por criança, pai, mãe, responsável ou série..."
              className="w-full bg-transparent border-none text-sm focus:outline-hidden text-slate-900 placeholder:text-slate-400"
              autoFocus
            />
          </div>

          <div className="max-h-72 overflow-y-auto p-2">
            {isSearching ? (
              <div className="p-8 text-center text-sm text-slate-400">Buscando...</div>
            ) : filteredSearchDeals.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                {searchQuery
                  ? 'Nenhuma família encontrada.'
                  : 'Digite o nome da criança ou dos pais para buscar.'}
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {filteredSearchDeals.map((deal) => (
                  <div
                    key={deal.id}
                    onClick={() => {
                      setSearchOpen(false)
                      navigate(`/pipeline?deal=${deal.id}`)
                    }}
                    className="p-2.5 rounded-lg hover:bg-slate-100 cursor-pointer flex items-center justify-between gap-3 transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 group-hover:text-teal-700 truncate">
                          {deal.child_name || deal.title}
                        </p>
                        {deal.grade && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 bg-teal-100 text-teal-800 rounded">
                            {deal.grade}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {deal.contact_name ? `Resp: ${deal.contact_name}` : deal.title}
                      </p>
                    </div>
                    {deal.shift && (
                      <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded capitalize shrink-0">
                        {deal.shift}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}{' '}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Layout
