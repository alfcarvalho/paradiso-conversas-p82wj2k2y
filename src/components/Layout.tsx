import React, { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  Users2,
  Users,
  MessageSquare,
  MessageSquareText,
  LogOut,
  Menu,
  Baby,
  Pencil,
  Settings,
  Tags,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { getPocketBaseFileUrl } from '@/services/crm'
import { getInitials } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { EditarNomeUsuario } from '@/components/EditarNomeUsuario'
import { ROLE_INFO, type UserRole } from '@/types/crm'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'

interface NavItemConfig {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  visible: boolean
}

export const Layout: React.FC = () => {
  const {
    user,
    team,
    logout,
    role,
    canViewCRM,
    canManageSettingsAndTeam,
    canViewConversations,
    canViewDirection,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [editarNomeAberto, setEditarNomeAberto] = useState(false)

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

  // Run 12: menu lateral refeito do zero — lista PLANA, sem grupos, sem
  // submenus e sem o botão de logo da escola no topo. Um botão por item,
  // todos do mesmo tipo, nesta ordem.
  const roleKey = (role || 'member') as UserRole
  const roleBadge = ROLE_INFO[roleKey] || ROLE_INFO.member

  const navItems: NavItemConfig[] = [
    {
      to: '/conversas',
      label: 'Conversas',
      icon: MessageSquare,
      visible: canViewConversations,
    },
    {
      to: '/contatos',
      label: 'Contatos',
      icon: Users2,
      visible: canViewConversations,
    },
    {
      to: '/alunos',
      label: 'Alunos',
      icon: Baby,
      visible: canViewCRM,
    },
    {
      to: '/templates',
      label: 'Templates',
      icon: MessageSquareText,
      visible: canViewConversations,
    },
    {
      // R38/D4 — "Minha Equipe" (/minha-equipe) saiu do menu de lado e ficou
      // acessível só digitando a rota (redirecionamento pós-login a mantém).
      // Tela de equipe agora é uma só: /equipe.
      to: '/equipe',
      label: 'Equipe',
      icon: Users,
      visible: canViewDirection,
    },
    {
      // Só para admin (como hoje): canManageSettingsAndTeam é role === 'admin'.
      to: '/configuracoes',
      label: 'Configurações',
      icon: Settings,
      visible: canManageSettingsAndTeam,
    },
    {
      // Run 23 — item próprio "Etiquetas" (7º), acessível a todos os perfis;
      // saiu de dentro de Configurações.
      to: '/etiquetas',
      label: 'Etiquetas',
      icon: Tags,
      visible: true,
    },
  ].filter((item) => item.visible)

  // Rota ativa: compara só o caminho (sem a query — itens de seção com abas
  // tipo /atendimento-automatico?aba=agentes ficariam nunca ativos) e trata
  // subpaths (/configuracoes/regras-tags deixa Configurações ativo).
  const isRouteActive = (targetPath: string) => {
    const alvo = targetPath.split('?')[0]
    return location.pathname === alvo || location.pathname.startsWith(alvo + '/')
  }

  const userInitials = getInitials(user?.name || user?.email || 'N')

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-screen bg-[#F8FAFC] overflow-hidden text-slate-800 antialiased font-sans">
        {/* ========================================================= */}
        {/* DESKTOP SLIM RAIL (68px, #0B1F33) — lista plana de links   */}
        {/* ========================================================= */}
        <aside
          className="hidden md:flex flex-col w-[68px] min-w-[68px] max-w-[68px] bg-[#0B1F33] text-slate-300 border-r border-[#132A42] shrink-0 select-none z-30 justify-between py-3 items-center shadow-xl shadow-slate-950/20"
          aria-label="Barra de navegação principal"
        >
          {/* Navegação: um botão por item, todos do mesmo tipo, em sequência direta */}
          <nav className="flex-1 flex flex-col items-center gap-1.5 w-full px-2 py-2 overflow-y-auto overflow-x-hidden custom-scrollbar">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = isRouteActive(item.to)

              return (
                <Tooltip key={item.to}>
                  <TooltipTrigger asChild>
                    <NavLink
                      to={item.to}
                      onClick={(e) => {
                        // Padrão Run 4E: navegação explícita, sem depender do clique do link
                        e.preventDefault()
                        navigate(item.to)
                      }}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`relative group flex items-center justify-center w-11 h-11 rounded-xl transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1F33] ${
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
                    </NavLink>
                  </TooltipTrigger>
                  <TooltipContent
                    side="right"
                    sideOffset={14}
                    className="bg-[#0E243A] text-white border border-[#1E3A59] shadow-xl text-xs font-semibold px-2.5 py-1.5 rounded-lg z-50"
                  >
                    <span>{item.label}</span>
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </nav>

          {/* Bottom Section: Compact User Card (Avatar + Logout button with tooltip) */}
          <div className="flex flex-col items-center gap-2 w-full px-2 pt-2 border-t border-[#132A42]">
            {/* User Profile Popover — com edição do PRÓPRIO nome (Run: nome editável) */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="w-10 h-10 rounded-xl bg-[#132A42] hover:bg-[#1A3755] text-teal-300 font-bold text-xs flex items-center justify-center cursor-pointer border border-[#1E3A59] transition-colors shadow-sm select-none outline-none focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1F33]"
                  aria-label={`Usuário: ${user?.name || user?.email}`}
                >
                  {userInitials}
                </button>
              </PopoverTrigger>
              <PopoverContent
                side="right"
                sideOffset={14}
                className="w-56 bg-[#0E243A] border border-[#1E3A59] text-white shadow-xl p-3 rounded-xl z-50"
              >
                <div className="font-bold text-slate-100 truncate text-xs">
                  {user?.name || 'Usuário'}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{user?.email}</div>
                <div className="mt-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  {roleBadge.label}
                </div>
                <div className="mt-2.5 border-t border-[#1E3A59] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditarNomeAberto(true)
                    }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-[#132A42] hover:text-teal-200 transition-colors"
                  >
                    <Pencil className="h-3 w-3" /> Editar meu nome
                  </button>
                </div>
              </PopoverContent>
            </Popover>

            {/* Logout Button */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sair da conta"
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1F33]"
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
            {/* Header só com o nome da escola — sem logo/botão */}
            <SheetHeader className="p-4 border-b border-[#132A42] text-left">
              <SheetTitle className="font-bold text-sm text-white tracking-tight truncate leading-tight">
                {team?.name || 'Paradiso Conversas'}
              </SheetTitle>
              <span className="text-[11px] text-teal-400 font-semibold flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse motion-reduce:animate-none" />
                CRM de Matrículas
              </span>
            </SheetHeader>

            {/* Nav Links Mobile: lista plana, um botão por item */}
            <nav
              className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5 custom-scrollbar"
              aria-label="Menu"
            >
              {navItems.map((item) => {
                const ItemIcon = item.icon
                const active = isRouteActive(item.to)

                return (
                  <NavLink
                    key={`mob-${item.to}`}
                    to={item.to}
                    onClick={(e) => {
                      // Padrão Run 4E: preventDefault + fechar painel + navigate explícito
                      e.preventDefault()
                      const destino = item.to
                      setMobileMenuOpen(false)
                      navigate(destino)
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center px-3 py-2.5 rounded-xl font-medium transition-colors ${
                      active
                        ? 'bg-teal-500/20 text-teal-300 font-bold border-l-4 border-teal-400 pl-2'
                        : 'text-slate-300 hover:bg-[#132A42] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ItemIcon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-teal-300' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{item.label}</span>
                    </div>
                  </NavLink>
                )
              })}
            </nav>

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
                onClick={() => setEditarNomeAberto(true)}
                className="h-8 w-8 p-0 text-slate-400 hover:text-teal-300 hover:bg-[#132A42] rounded-lg shrink-0"
                title="Editar meu nome"
                aria-label="Editar meu nome"
              >
                <Pencil className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                className="h-8 w-8 p-0 text-slate-400 hover:text-rose-400 hover:bg-[#132A42] rounded-lg shrink-0"
                title="Sair"
                aria-label="Sair da conta"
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
                  {team?.name || 'Paradiso Conversas'}
                </span>
                <span className="text-slate-300 hidden sm:inline">•</span>
                <span
                  className={`hidden sm:inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${roleBadge.badgeColor}`}
                >
                  {roleBadge.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3" />
          </header>

          {/* Dynamic Route Content */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
            <Outlet />
          </main>
        </div>

        {/* Diálogo de edição do PRÓPRIO nome (sidebar e menu mobile usam o mesmo estado) */}
        <EditarNomeUsuario aberto={editarNomeAberto} onAberto={setEditarNomeAberto} />
      </div>
    </TooltipProvider>
  )
}

export default Layout
