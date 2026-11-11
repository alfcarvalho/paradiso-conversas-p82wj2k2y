import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { Toaster } from '@/components/ui/toaster'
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
import KnowledgeBase from '@/pages/KnowledgeBase'
import WhatsAppSimulator from '@/pages/WhatsAppSimulator'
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
import NotFound from '@/pages/NotFound'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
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

  // If user has no teams, redirect to create-team
  if (!team && userTeams.length === 0) {
    return <Navigate to="/criar-escola" replace />
  }

  return <>{children}</>
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/entrar" element={<Login />} />
          <Route path="/convite/:token" element={<AcceptInvite />} />

          <Route
            path="/criar-escola"
            element={
              <ProtectedRoute>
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
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/painel" element={<Navigate to="/dashboard" replace />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/familias" element={<Deals />} />
            <Route path="/negocios" element={<Navigate to="/familias" replace />} />
            <Route path="/followups" element={<Followups />} />
            <Route path="/familias-fundadoras" element={<FoundingFamilies />} />
            <Route path="/aniversarios" element={<Birthdays />} />
            <Route path="/etiquetas" element={<TagsPage />} />
            <Route path="/carteiras" element={<Wallets />} />
            <Route path="/templates" element={<TemplateMessages />} />
            <Route path="/segmentacoes" element={<Segments />} />
            <Route path="/campanhas" element={<Campaigns />} />
            <Route path="/marketing" element={<Marketing />} />
            <Route path="/alunos" element={<Students />} />
            <Route path="/rematricula" element={<Rematricula />} />
            <Route path="/importacao" element={<Importation />} />
            <Route path="/fidelizacao" element={<Loyalty />} />
            <Route path="/relatorios" element={<Reports />} />
            <Route path="/whatsapp" element={<WhatsAppSimulator />} />
            <Route path="/knowledge-base" element={<KnowledgeBase />} />
            <Route path="/automacoes" element={<Automations />} />
            <Route path="/agentes" element={<AgentsAndSkills />} />
            <Route path="/configuracoes" element={<Settings />} />
            <Route path="/equipe" element={<Team />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
