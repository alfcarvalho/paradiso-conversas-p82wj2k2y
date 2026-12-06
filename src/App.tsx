import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { Toaster } from '@/components/ui/toaster'
import { AppErrorBoundary } from '@/components/AppErrorBoundary'
import Layout from '@/components/Layout'
import Login from '@/pages/Login'

import Settings from '@/pages/Settings'
import Team from '@/pages/Team'
import CreateTeam from '@/pages/CreateTeam'
import AcceptInvite from '@/pages/AcceptInvite'
import ResetPassword from '@/pages/ResetPassword'
import Students from '@/pages/Students'
import TagsPage from '@/pages/Tags'
import TemplateMessages from '@/pages/TemplateMessages'
import Contacts from '@/pages/Contacts'
import { ContatosRevisao } from '@/pages/ContatosRevisao'

import MinhaEquipe from '@/pages/MinhaEquipe'
import { Conversas } from '@/pages/conversas/Conversas'
import { RegrasTags } from '@/pages/configuracoes/RegrasTags'
import Tecnico from '@/pages/configuracoes/tecnico/Tecnico'
import NotFound from '@/pages/NotFound'

/** Run 20c-2 — destino único das rotas públicas e das páginas desligadas:
 * o WhatsApp da escola. Redirect puro, sem tela. */
const WHATSAPP_ESCOLA = 'https://wa.me/556131999680'

function RedirectWhatsApp() {
  React.useEffect(() => {
    window.location.replace(WHATSAPP_ESCOLA)
  }, [])
  return (
    <div className="min-h-dvh flex items-center justify-center bg-slate-50 text-sm text-slate-500">
      Redirecionando para o WhatsApp da escola…
    </div>
  )
}

/** Tela de carregamento da sessão — usada pelo ProtectedRoute e pelo AreaGuard
 * enquanto o papel/permissões do AuthContext ainda não resolveram. */
function TelaCarregandoSessao() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-teal-500 border-t-transparent animate-spin" />
        <span className="text-xs text-slate-400 font-medium tracking-wide">
          Carregando ambiente escolar…
        </span>
      </div>
    </div>
  )
}

/**
 * Guarda de área: além de esconder o item do menu, bloqueia o acesso digitando
 * a URL na mão. Sem isso, um Atendente que soubesse o endereço veria o CRM.
 *
 * ENQUANTO CARREGA, NÃO DECIDE NADA (run 4F): as flags de área nascem falsas
 * no AuthContext e só sobem quando o papel resolve. Decidir nesse intervalo
 * quicava o usuário de volta para /conversas no meio da navegação interna
 * (a URL mudava e a tela voltava) — agora o guard mostra carregamento, igual
 * ao ProtectedRoute.
 */
function AreaGuard({
  children,
  area,
}: {
  children: React.ReactNode
  area: 'conversas' | 'crm' | 'marketing' | 'direcao'
}) {
  const { loading, canViewConversations, canViewCRM, canViewMarketing, canViewDirection } =
    useAuth()

  const permitido =
    area === 'conversas'
      ? canViewConversations
      : area === 'crm'
        ? canViewCRM
        : area === 'marketing'
          ? canViewMarketing
          : canViewDirection

  if (loading) {
    return <TelaCarregandoSessao />
  }

  if (!permitido) {
    // Diagnóstico (run 4F): quando negar de verdade, deixa o motivo no Console
    // — área e as quatro flags no momento da decisão.
    console.warn(`[AreaGuard] Área "${area}" negada.`, {
      canViewConversations,
      canViewCRM,
      canViewMarketing,
      canViewDirection,
    })
    // Manda para a área que o perfil realmente usa.
    // Run 20c-2 — /agenda-visitas saiu; destino do CRM agora é /alunos.
    if (canViewConversations) return <Navigate to="/conversas" replace />
    if (canViewCRM) return <Navigate to="/alunos" replace />
    // Run 20b — /atendimento-automatico saiu (bot e automações removidos):
    // o destino da Direção é o painel da equipe.
    if (canViewDirection) return <Navigate to="/minha-equipe" replace />
    return <Navigate to="/entrar" replace />
  }

  return <>{children}</>
}

// Raiz "/": a comunicação é a função principal do sistema — todo mundo cai
// direto em /conversas (decisão 21/11/2026; antes /painel).

function ProtectedRoute({
  children,
  allowNoTeam = false,
}: {
  children: React.ReactNode
  /** Rotas que existem justamente para CRIAR o primeiro time (ex.: /criar-escola). */
  allowNoTeam?: boolean
}) {
  const { user, loading, team, userTeams } = useAuth()

  if (loading) {
    return <TelaCarregandoSessao />
  }

  if (!user) {
    return <Navigate to="/entrar" replace />
  }

  // Se o usuário ainda não tem time, manda para /criar-escola — EXCETO quando a
  // própria rota é a de criar escola. Sem essa exceção, /criar-escola se
  // redirecionava para si mesma num loop infinito e a tela ficava branca
  // (causa do relato de 16/11).
  if (!allowNoTeam && !team && userTeams.length === 0) {
    return <Navigate to="/criar-escola" replace />
  }

  return <>{children}</>
}

export function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/entrar" element={<Login />} />
            {/* Destino do link "Esqueci minha senha" enviado por e-mail.
                O PocketBase usa exatamente /reset-password?token=... */}
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/convite/:token" element={<AcceptInvite />} />

            {/* Run 20c-2 — ROTAS PÚBLICAS viram redirect para o WhatsApp da
                escola. Os hooks públicos do backend (public/agendamento etc.)
                continuam vivos e intocados. */}
            <Route path="/visita/:slug" element={<RedirectWhatsApp />} />
            <Route path="/pre-matricula/:slug" element={<RedirectWhatsApp />} />
            <Route path="/agendamento" element={<RedirectWhatsApp />} />
            <Route path="/matricula" element={<RedirectWhatsApp />} />

            <Route
              path="/criar-escola"
              element={
                <ProtectedRoute allowNoTeam>
                  <CreateTeam />
                </ProtectedRoute>
              }
            />

            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              {/* Cada rota é protegida pela área a que pertence. */}
              <Route path="/" element={<Navigate to="/conversas" replace />} />
              {/* /painel, /pipeline, /negocios e /followups saíram de vez
                  (decisão 24/11/2026): digitá-las cai no catch-all (NotFound). */}

              {/* ---- CONVERSAS ---- */}
              <Route
                path="/conversas"
                element={
                  <AreaGuard area="conversas">
                    <Conversas />
                  </AreaGuard>
                }
              />
              <Route
                path="/contatos"
                element={
                  <AreaGuard area="conversas">
                    <Contacts />
                  </AreaGuard>
                }
              />
              {/* Revisão/merge de duplicatas da base canônica — área de
                  conversas, alinhada ao item do menu (visível com
                  canViewConversations). A permissão de EXCLUIR contato segue
                  garantida nas regras das coleções e no botão da tela. */}
              <Route
                path="/contatos/revisao"
                element={
                  <AreaGuard area="conversas">
                    <ContatosRevisao />
                  </AreaGuard>
                }
              />

              <Route
                path="/templates"
                element={
                  <AreaGuard area="conversas">
                    <TemplateMessages />
                  </AreaGuard>
                }
              />

              {/* ---- ALUNOS (CRM) ---- */}
              {/* /familias não tem mais tela própria: a tela de funil saiu de
                  vez (run 4D, 24/11/2026) e o endereço leva para /alunos. */}
              <Route path="/familias" element={<Navigate to="/alunos" replace />} />
              <Route
                path="/alunos"
                element={
                  <AreaGuard area="crm">
                    <Students />
                  </AreaGuard>
                }
              />
              {/* Run 20c-2 — /rematricula, /carteiras, /importacao,
                  /aniversarios, /agenda-visitas e /cadastro saíram de vez junto
                  com suas páginas: digitá-las cai no catch-all (NotFound). */}
              {/* Run 23 — Etiquetas saiu de Configurações e virou item próprio
                  do menu, acessível a TODOS os perfis: sem AreaGuard de área
                  (só exige sessão, pelo ProtectedRoute do Layout). */}
              <Route path="/etiquetas" element={<TagsPage />} />
              <Route
                path="/minha-equipe"
                element={
                  <AreaGuard area="direcao">
                    <MinhaEquipe />
                  </AreaGuard>
                }
              />

              {/* ---- DIREÇÃO ---- */}
              {/* /dashboard, /relatorios e /familias-fundadoras saíram de vez
                  (run 11, funções standby): digitá-las cai no NotFound. */}
              {/* Run 20b — /agentes, /automacoes e /knowledge-base saíram
                  (bot e automações removidos): digitá-las cai no NotFound. */}
              <Route
                path="/equipe"
                element={
                  <AreaGuard area="direcao">
                    <Team />
                  </AreaGuard>
                }
              />
              <Route
                path="/configuracoes"
                element={
                  <AreaGuard area="direcao">
                    <Settings />
                  </AreaGuard>
                }
              />
              {/* Run 20b — /configuracoes/agente saiu junto com o atendimento
                  automático: digitá-la cai no NotFound. */}
              {/* Regras das tags automáticas de conversas — decisão da direção:
                  só admin. */}
              <Route
                path="/configuracoes/regras-tags"
                element={
                  <AreaGuard area="direcao">
                    <RegrasTags />
                  </AreaGuard>
                }
              />
              <Route
                path="/configuracoes/tecnico"
                element={
                  <AreaGuard area="direcao">
                    <Tecnico />
                  </AreaGuard>
                }
              />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  )
}

export default App
