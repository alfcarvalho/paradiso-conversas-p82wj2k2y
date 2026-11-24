import React from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  GraduationCap,
  Sparkles,
  ArrowRight,
  Baby,
  Users,
  CalendarCheck,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'

export const Index: React.FC = () => {
  const { user } = useAuth()

  if (user) {
    return <Navigate to="/conversas" replace />
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-between">
      {/* Header */}
      <header className="px-6 py-6 max-w-7xl mx-auto w-full flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-lg shadow-teal-900/30">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <span className="font-black text-lg tracking-tight text-white block">Nexo CRM</span>
            <span className="text-[10px] text-teal-400 font-bold uppercase tracking-wider">
              Captação Escolar
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link to="/entrar">
            <Button
              variant="outline"
              className="text-xs h-9 border-slate-700 text-slate-200 hover:bg-slate-800"
            >
              Entrar
            </Button>
          </Link>
          <Link to="/entrar">
            <Button className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-semibold shadow-xs">
              Começar Agora
            </Button>
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-5xl mx-auto px-6 py-16 text-center space-y-8 flex-1 flex flex-col justify-center items-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-teal-500/10 border border-teal-500/20 text-teal-300 text-xs font-semibold">
          <Sparkles className="w-3.5 h-3.5 text-teal-400" />
          <span>Especializado no fluxo real de escolas particulares</span>
        </div>

        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight max-w-3xl leading-tight">
          Transforme famílias interessadas em{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-400 to-emerald-400">
            matrículas concluídas
          </span>
        </h1>

        <p className="text-sm sm:text-base text-slate-400 max-w-2xl leading-relaxed">
          Do primeiro contato e agendamento da visita até o pós-visita, negociações com a direção e
          envio do cadastro. Cálculo automático de série pelo corte do MEC e visão 360° da captação.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-3 pt-4">
          <Link to="/entrar">
            <Button className="h-12 px-8 bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm rounded-2xl shadow-xl shadow-teal-900/30 flex items-center gap-2">
              <span>Acessar CRM Escolar</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-12 text-left w-full max-w-4xl">
          <div className="p-5 bg-slate-800/60 rounded-2xl border border-slate-700/60 space-y-2">
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center">
              <Baby className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-white">Cálculo Automático de Série</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Data de corte oficial (31 de março) com cálculo imediato do Infantil ao Ensino Médio.
            </p>
          </div>

          <div className="p-5 bg-slate-800/60 rounded-2xl border border-slate-700/60 space-y-2">
            <div className="w-8 h-8 rounded-lg bg-violet-500/20 text-violet-400 flex items-center justify-center">
              <CalendarCheck className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-white">Funil de Visitas & Pós-Visita</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Acompanhamento de visitas agendadas, feedbacks das famílias e negociações com a
              direção.
            </p>
          </div>

          <div className="p-5 bg-slate-800/60 rounded-2xl border border-slate-700/60 space-y-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-white">Métricas por Série & Conversão</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Filtro global por série no painel, taxa de conversão e alertas de famílias pendentes.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="px-6 py-6 border-t border-slate-800 text-center text-xs text-slate-500">
        Nexo CRM • Plataforma de Captação Escolar e Gestão de Matrículas
      </footer>
    </div>
  )
}

export default Index
