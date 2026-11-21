import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { Toaster } from '@/components/ui/toaster'
import { AppErrorBoundary } from '@/components/AppErrorBoundary'
import Layout from '@/components/Layout'
import Login from '@/pages/Login'
import Dashboard from '@/pages/Dashboard'
import Pipeline from '@/pages/Pipeline'
import Deals from '@/pages/Deals'
import Followups from '@/pages/Followups'
import Rematricula from '@/pages/Rematricula'
import Loyalty from '@/pages/Loyalty'
import Reports from '@/pages/Reports'
import Settings from '@/pages/Settings'
import Team from '@/pages/Team'
import CreateTeam from '@/pages/CreateTeam'
import AcceptInvite from '@/pages/AcceptInvite'
import ResetPassword from '@/pages/ResetPassword'
import KnowledgeBase from '@/pages/KnowledgeBase'
import Automations from '@/pages/Automations'
import AgentsAndSkills from '@/pages/AgentsAndSkills'
import Importation from '@/pages/Importation'
import Students from '@/pages/Students'
import FoundingFamilies from '@/pages/FoundingFamilies'
import Birthdays from '@/pages/Birthdays'
import TagsPage from '@/pages/Tags'
import Wallets from '@/pages/Wallets'
import TemplateMessages from '@/pages/TemplateMessages'
import Segments from '@/pages/Segments'
import Campaigns from '@/pages/Campaigns'
import Marketing from '@/pages/Marketing'
import Contacts from '@/pages/Contacts'
import PreMatricula from '@/pages/PreMatricula'
import AgendarVisita from '@/pages/AgendarVisita'
import AgendaVisitas from '@/pages/AgendaVisitas'
import NotFound from '@/pages/NotFound'

// SEÇÕES COM ABAS (18/11/2026) — cada uma junta telas do mesmo assunto numa
// entrada só do menu. As rotas originais continuam existindo e abrem a aba
// certa, então link antigo e favorito não quebram.
import VisaoGeral from '@/pages/VisaoGeral'
import Captacao from '@/pages/Captacao'
import FamiliasAlunos from '@/pages/FamiliasAlunos'
import AtendimentoAutomatico from '@/pages/AtendimentoAutomatico'
import MinhaEquipe from '@/pages/MinhaEquipe'
import { Conversas } from '@/pages/conversas/Conversas'
import { ConfigAgente } from '@/pages/configuracoes/ConfigAgente'
import { AreaGuardAdmin } from '@/pages/configuracoes/AreaGuardAdmin'
import { RegrasTags } from '@/pages/configuracoes/RegrasTags'

/**
 * Guarda de área: além de esconder o item do menu, bloqueia o acesso digitando
 * a URL na mão. Sem isso, um Atendente que soubesse o endereço veria o CRM.
 */
function AreaGuard({
  children,
  area,
}: {
  children: React.ReactNode
  area: 'conversas' | 'crm' | 'marketing' | 'direcao'
}) {
  const { canViewConversations, canViewCRM, canViewMarketing, canViewDirection } = useAuth()

  const permitido =
    area === 'conversas'
      ? canViewConversations
      : area === 'crm'
        ? canViewCRM
        : area === 'marketing'
          ? canViewMarketing
          : canViewDirection

  if (!permitido) {
    // Manda para a área que o perfil realmente usa
    if (canViewConversations) return <Navigate to="/conversas" replace />
    if (canViewCRM) return <Navigate to="/pipeline" replace />
    if (canViewDirection) return <Navigate to="/dashboard" replace />
    return <Navigate to="/entrar" replace />
  }

  return <>{children}</>
}

/**
 * Raiz "/": manda cada perfil para a primeira área que ele realmente usa.
 * Sem isso, um Atendente cairia em /dashboard e veria a guarda de Direção.
 */
function HomeRedirect() {
  const { canViewConversations, canViewCRM, canViewDirection, canViewMarketing } = useAuth()

  // Direção cai na seção com abas (números, relatórios e fundadoras), não no
  // painel sozinho — é o mesmo lugar, com tudo à mão.
  if (canViewDirection) return <Navigate to="/visao-geral" replace />
  if (canViewConversations) return <Navigate to="/conversas" replace />
  if (canViewCRM) return <Navigate to="/pipeline" replace />
  if (canViewMarketing) return <Navigate to="/marketing" replace />
  return <Navigate to="/entrar" replace />
}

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

            {/* Páginas PÚBLICAS, sem login. O slug identifica a escola.
                `/visita/paradiso` é o PRIMEIRO contato: família preenche os
                dados e escolhe o horário da visita. A pré-matrícula só é
                enviada depois da visita, pela secretaria. */}
            <Route path="/visita/:slug" element={<AgendarVisita />} />
            <Route path="/pre-matricula/:slug" element={<PreMatricula />} />

            {/* LINKS CURTOS — endereços que a escola divulga.
                "agendamento" em vez de "/visita/paradiso". A escola é única
                neste CRM; quando houver mais de uma, o slug volta a ser
                obrigatório e estes atalhos apontam para a escola principal. */}
            <Route path="/agendamento" element={<AgendarVisita />} />
            <Route path="/matricula" element={<PreMatricula />} />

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
              <Route path="/" element={<HomeRedirect />} />
              <Route path="/painel" element={<Navigate to="/dashboard" replace />} />
              <Route path="/negocios" element={<Navigate to="/familias" replace />} />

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
              <Route
                path="/followups"
                element={
                  <AreaGuard area="conversas">
                    <Followups />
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

              {/* ---- CRM E FUNIL ---- */}
              <Route
                path="/pipeline"
                element={
                  <AreaGuard area="crm">
                    <Pipeline />
                  </AreaGuard>
                }
              />
              <Route
                path="/familias"
                element={
                  <AreaGuard area="crm">
                    <Deals />
                  </AreaGuard>
                }
              />
              <Route
                path="/alunos"
                element={
                  <AreaGuard area="crm">
                    <Students />
                  </AreaGuard>
                }
              />
              <Route
                path="/rematricula"
                element={
                  <AreaGuard area="crm">
                    <Rematricula />
                  </AreaGuard>
                }
              />
              {/* Agenda de visitas: TODOS consultam os horários (pedido do
                  Alfredo em 14/11). Fica fora do AreaGuard de propósito — o
                  atendente não tem área de CRM e precisa ver a agenda. Quem
                  pode EDITAR continua sendo quem tem vínculo com a escola,
                  garantido nas regras das coleções. */}
              <Route path="/agenda-visitas" element={<AgendaVisitas />} />
              <Route
                path="/etiquetas"
                element={
                  <AreaGuard area="crm">
                    <TagsPage />
                  </AreaGuard>
                }
              />
              <Route
                path="/carteiras"
                element={
                  <AreaGuard area="crm">
                    <Wallets />
                  </AreaGuard>
                }
              />
              <Route
                path="/importacao"
                element={
                  <AreaGuard area="crm">
                    <Importation />
                  </AreaGuard>
                }
              />

              {/* ---- MARKETING ---- */}
              <Route
                path="/marketing"
                element={
                  <AreaGuard area="marketing">
                    <Marketing />
                  </AreaGuard>
                }
              />
              <Route
                path="/segmentacoes"
                element={
                  <AreaGuard area="marketing">
                    <Segments />
                  </AreaGuard>
                }
              />
              <Route
                path="/campanhas"
                element={
                  <AreaGuard area="marketing">
                    <Campaigns />
                  </AreaGuard>
                }
              />
              <Route
                path="/fidelizacao"
                element={
                  <AreaGuard area="marketing">
                    <Loyalty />
                  </AreaGuard>
                }
              />
              <Route
                path="/aniversarios"
                element={
                  <AreaGuard area="marketing">
                    <Birthdays />
                  </AreaGuard>
                }
              />

              {/* ---- SEÇÕES COM ABAS ---- */}
              <Route
                path="/visao-geral"
                element={
                  <AreaGuard area="direcao">
                    <VisaoGeral />
                  </AreaGuard>
                }
              />
              <Route
                path="/captacao"
                element={
                  <AreaGuard area="marketing">
                    <Captacao />
                  </AreaGuard>
                }
              />
              <Route
                path="/cadastro"
                element={
                  <AreaGuard area="crm">
                    <FamiliasAlunos />
                  </AreaGuard>
                }
              />
              <Route
                path="/atendimento-automatico"
                element={
                  <AreaGuard area="direcao">
                    <AtendimentoAutomatico />
                  </AreaGuard>
                }
              />
              <Route
                path="/minha-equipe"
                element={
                  <AreaGuard area="direcao">
                    <MinhaEquipe />
                  </AreaGuard>
                }
              />

              {/* ---- DIREÇÃO ---- */}
              <Route
                path="/dashboard"
                element={
                  <AreaGuard area="direcao">
                    <Dashboard />
                  </AreaGuard>
                }
              />
              <Route
                path="/relatorios"
                element={
                  <AreaGuard area="direcao">
                    <Reports />
                  </AreaGuard>
                }
              />
              <Route
                path="/familias-fundadoras"
                element={
                  <AreaGuard area="direcao">
                    <FoundingFamilies />
                  </AreaGuard>
                }
              />
              <Route
                path="/agentes"
                element={
                  <AreaGuard area="direcao">
                    <AgentsAndSkills />
                  </AreaGuard>
                }
              />
              <Route
                path="/automacoes"
                element={
                  <AreaGuard area="direcao">
                    <Automations />
                  </AreaGuard>
                }
              />
              <Route
                path="/knowledge-base"
                element={
                  <AreaGuard area="direcao">
                    <KnowledgeBase />
                  </AreaGuard>
                }
              />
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
              {/* Agente de WhatsApp: a gestão agora vive em /atendimento-automatico
                  (aba "Agentes de IA"), que já exige a área de direção. A rota antiga
                  redireciona — ConfigAgente é renderizado DENTRO dela. */}
              <Route
                path="/configuracoes/agente"
                element={<Navigate to="/atendimento-automatico" replace />}
              />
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
