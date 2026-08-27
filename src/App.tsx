import React from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { Toaster } from './components/ui/toaster'
import { Layout } from './components/Layout'
import Dashboard from './pages/Dashboard'
import Pipeline from './pages/Pipeline'
import Deals from './pages/Deals'
import Followups from './pages/Followups'
import Reports from './pages/Reports'
import Rematricula from './pages/Rematricula'
import Loyalty from './pages/Loyalty'
import Team from './pages/Team'
import Settings from './pages/Settings'
import KnowledgeBase from './pages/KnowledgeBase'
import Automations from './pages/Automations'
import WhatsAppSimulator from './pages/WhatsAppSimulator'
import CreateTeam from './pages/CreateTeam'
import AcceptInvite from './pages/AcceptInvite'
import Login from './pages/Login'
import NotFound from './pages/NotFound'

// Protected Route Component
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, loading, team, userTeams } = useAuth()

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-medium">Carregando Nexo CRM...</p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/entrar" replace />
  }

  // If user has no teams, send to create team page
  if (userTeams.length === 0 && window.location.pathname !== '/novo-time') {
    return <Navigate to="/novo-time" replace />
  }

  return <>{children}</>
}

export function App() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          {/* Public routes - /entrar is the official auth page, /login redirects to /entrar */}
          <Route path="/entrar" element={<Login />} />
          <Route path="/login" element={<Navigate to="/entrar" replace />} />
          <Route path="/convite/:token" element={<AcceptInvite />} />

          {/* Protected routes */}
          <Route
            path="/novo-time"
            element={
              <ProtectedRoute>
                <CreateTeam />
              </ProtectedRoute>
            }
          />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="pipeline" element={<Pipeline />} />
            <Route path="negocios" element={<Deals />} />
            <Route path="followups" element={<Followups />} />
            <Route path="relatorios" element={<Reports />} />
            <Route path="rematricula" element={<Rematricula />} />
            <Route path="fidelizacao" element={<Loyalty />} />
            <Route path="conhecimento" element={<KnowledgeBase />} />
            <Route path="whatsapp" element={<WhatsAppSimulator />} />
            <Route path="automacoes" element={<Automations />} />
            <Route path="equipe" element={<Team />} />
            <Route path="configuracoes" element={<Settings />} />
          </Route>

          {/* 404 */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        <Toaster />
      </AuthProvider>
    </Router>
  )
}

export default App
