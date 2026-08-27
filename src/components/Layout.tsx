import React, { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Kanban,
  Users,
  CalendarCheck,
  Settings,
  LogOut,
  Bell,
  Search,
  CheckCircle2,
  Calendar,
  Layers,
  GraduationCap,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { notificationService, dealService } from '@/services/crm'
import { useRealtime } from '@/hooks/use-realtime'
import { getInitials, formatRelativeTimeBR } from '@/lib/formatters'
import type { Notification, Deal } from '@/types/crm'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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

export const Layout: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { user, team, role, pendingFollowupCount, logout, refreshFollowupsCount } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [allDeals, setAllDeals] = useState<Deal[]>([])

  // Global search dialog (⌘K)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearching, setIsSearching] = useState(false)

  // Realtime deals subscription
  useRealtime<Deal>('deals', (data) => {
    const { action, record } = data
    setAllDeals((prev) => {
      if (action === 'delete') return prev.filter((d) => d.id !== record.id)
      const exists = prev.some((d) => d.id === record.id)
      if (exists) return prev.map((d) => (d.id === record.id ? record : d))
      return [record, ...prev]
    })
    refreshFollowupsCount()
  })

  // Realtime notifications
  useRealtime<Notification>('notifications', (data) => {
    const { action, record } = data
    if (record.user !== user?.id) return
    if (action === 'create') {
      setNotifications((prev) => [record, ...prev])
      setUnreadCount((c) => c + 1)
    } else if (action === 'update') {
      setNotifications((prev) => prev.map((n) => (n.id === record.id ? record : n)))
    } else if (action === 'delete') {
      setNotifications((prev) => prev.filter((n) => n.id !== record.id))
    }
  })

  // Load initial notifications & deals for search
  useEffect(() => {
    if (user) {
      notificationService.getNotifications(user.id).then((notifs) => {
        setNotifications(notifs)
        setUnreadCount(notifs.filter((n) => !n.read).length)
      })
    }
    if (team) {
      dealService.getDealsByTeam(team.id).then(setAllDeals)
    }
  }, [user, team])

  // Keyboard shortcut ⌘K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleMarkAllRead = async () => {
    if (!user) return
    await notificationService.markAllAsRead(user.id)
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
    { label: 'Funil de Captação', path: '/pipeline', icon: Kanban },
    { label: 'Famílias', path: '/negocios', icon: Users },
    {
      label: 'Follow-ups',
      path: '/followups',
      icon: CalendarCheck,
      badge: pendingFollowupCount,
    },
    { label: 'Equipe', path: '/equipe', icon: Users },
    { label: 'Configurações', path: '/configuracoes', icon: Settings },
  ]

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden font-sans antialiased text-slate-800">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col justify-between shrink-0 shadow-xl z-20">
        <div>
          {/* Logo */}
          <div className="p-5 flex items-center gap-3 border-b border-slate-800/80">
            <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-md shadow-teal-900/40">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-white font-bold text-lg tracking-tight">Nexo CRM</span>
                <span className="text-[10px] font-semibold bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded border border-teal-500/30">
                  Escola
                </span>
              </div>
              <p className="text-[11px] text-slate-400 tracking-wide font-medium">
                Captação Escolar
              </p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = location.pathname === item.path
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all group ${
                    isActive
                      ? 'bg-teal-600 text-white shadow-sm shadow-teal-900/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`w-4 h-4 transition-transform group-hover:scale-105 ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>
                  {Boolean(item.badge && item.badge > 0) && (
                    <span className="bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full ring-2 ring-slate-900">
                      {item.badge}
                    </span>
                  )}
                </Link>
              )
            })}
          </nav>
        </div>

        {/* User Card & Logout */}
        <div className="p-3 border-t border-slate-800/80 bg-slate-900/50">
          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-800/40 border border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-teal-800/80 border border-teal-700/50 flex items-center justify-center text-teal-200 text-xs font-bold shrink-0">
                {getInitials(user?.name || user?.email || 'U')}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-200 truncate">
                  {user?.name || user?.email?.split('@')[0]}
                </p>
                <p className="text-[10px] text-teal-400 font-medium capitalize truncate">
                  {role === 'admin' ? 'Coordenador / Admin' : 'Consultor(a)'}
                </p>
              </div>
            </div>
            <button
              onClick={() => logout()}
              title="Sair"
              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="h-16 bg-white border-b border-slate-200/80 flex items-center justify-between px-6 shrink-0 shadow-2xs z-10">
          <div className="flex items-center gap-4">
            <h2 className="text-base font-bold text-slate-800 tracking-tight">
              {currentPageTitle}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick Search trigger */}
            <button
              onClick={() => setSearchOpen(true)}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100/80 text-slate-400 text-xs transition-colors w-64 justify-between"
            >
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-slate-500 truncate">Buscar crianças, famílias...</span>
              </div>
              <kbd className="text-[10px] font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200 text-slate-400">
                ⌘K
              </kbd>
            </button>

            {/* Notifications Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="relative p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors">
                  <Bell className="w-5 h-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-teal-500 rounded-full ring-2 ring-white animate-pulse" />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-80 p-0 rounded-2xl shadow-xl border-slate-200"
              >
                <div className="p-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                  <span className="text-xs font-bold text-slate-800">Notificações</span>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-semibold text-teal-600 hover:text-teal-700"
                    >
                      Marcar todas como lidas
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhuma notificação no momento.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          if (n.link) navigate(n.link)
                        }}
                        className={`p-3 text-xs transition-colors cursor-pointer hover:bg-slate-50 ${
                          !n.read ? 'bg-teal-50/40' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 font-semibold text-slate-900">
                          <span>{n.title}</span>
                          <span className="text-[10px] text-slate-400 font-normal">
                            {formatRelativeTimeBR(n.created)}
                          </span>
                        </div>
                        {n.message && (
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                            {n.message}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Content Viewport */}
        <main className="flex-1 overflow-y-auto p-6 bg-slate-50/60">{children}</main>
      </div>

      {/* Global Search Dialog (⌘K) */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="p-0 max-w-lg rounded-2xl overflow-hidden border-slate-200 shadow-2xl">
          <div className="flex items-center px-4 border-b border-slate-200 bg-white">
            <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por criança, pai, mãe, responsável ou série..."
              className="border-none shadow-none focus-visible:ring-0 text-sm h-12 bg-transparent"
              autoFocus
            />
          </div>

          <div className="max-h-72 overflow-y-auto p-2 divide-y divide-slate-100">
            {filteredSearchDeals.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {searchQuery
                  ? 'Nenhuma família encontrada para esta busca.'
                  : 'Digite o nome da criança, pais ou responsável para buscar...'}
              </div>
            ) : (
              filteredSearchDeals.map((deal) => (
                <div
                  key={deal.id}
                  onClick={() => {
                    setSearchOpen(false)
                    navigate(`/pipeline`)
                  }}
                  className="p-2.5 rounded-xl hover:bg-slate-50 cursor-pointer flex items-center justify-between group transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 group-hover:text-teal-700">
                        {deal.child_name || deal.title}
                      </span>
                      {deal.grade && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                          {deal.grade}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {deal.contact_name ? `Resp: ${deal.contact_name}` : deal.title}
                      {deal.contact_phone ? ` • ${deal.contact_phone}` : ''}
                    </p>
                  </div>
                  {deal.shift && (
                    <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded capitalize shrink-0">
                      {deal.shift}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Layout
