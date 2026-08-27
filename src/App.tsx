/* Main App Component - Handles routing, auth provider and global notifications */
import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/toaster'
import { Toaster as Sonner } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider, useAuth } from '@/context/AuthContext'

import Layout from '@/components/Layout'
import Index from '@/pages/Index'
import Login from '@/pages/Login'
import AcceptInvite from '@/pages/AcceptInvite'
import CreateTeam from '@/pages/CreateTeam'
import Dashboard from '@/pages/Dashboard'
import Pipeline from '@/pages/Pipeline'
import Deals from '@/pages/Deals'
import Followups from '@/pages/Followups'
import TeamPage from '@/pages/Team'
import SettingsPage from '@/pages/Settings'
import NotFound from '@/pages/NotFound'

// Protected route guard
const ProtectedLayout: React.FC = () => {
  const { user, team, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B1F33]">
        <div className="w-10 h-10 rounded-xl bg-teal-500 flex items-center justify-center animate-pulse text-white font-bold text-lg">
          N
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/entrar" replace />
  }

  if (!team) {
    return <Navigate to="/criar-equipe" replace />
  }

  return <Layout />
}

const App: React.FC = () => (
  <BrowserRouter>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <Routes>
          {/* Public / Auth routes */}
          <Route path="/" element={<Index />} />
          <Route path="/entrar" element={<Login />} />
          <Route path="/convite/:token" element={<AcceptInvite />} />
          <Route path="/criar-equipe" element={<CreateTeam />} />

          {/* Authenticated routes inside Layout */}
          <Route element={<ProtectedLayout />}>
            <Route path="/painel" element={<Dashboard />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/negocios" element={<Deals />} />
            <Route path="/followups" element={<Followups />} />
            <Route path="/equipe" element={<TeamPage />} />
            <Route path="/configuracoes" element={<SettingsPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </TooltipProvider>
    </AuthProvider>
  </BrowserRouter>
)

export default App
