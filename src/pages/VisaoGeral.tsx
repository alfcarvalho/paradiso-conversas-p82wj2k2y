import React from 'react'
import { LayoutDashboard, BarChart3, Crown } from 'lucide-react'
import Dashboard from '@/pages/Dashboard'
import Reports from '@/pages/Reports'
import FoundingFamilies from '@/pages/FoundingFamilies'
import { SecaoComAbas } from '@/components/SecaoComAbas'

/**
 * "Visão geral" — números da escola, relatórios e famílias fundadoras, em abas.
 *
 * POR QUÊ (pedido do Alfredo, 18/11/2026): ele pediu explicitamente para juntar
 * "família fundadora junto com parte de visão geral". As três telas respondem à
 * mesma pergunta do dono — "como está a escola?" — e ficavam em três itens
 * separados no menu.
 *
 * Famílias fundadoras é um CADASTRO (quem são os embaixadores e que condição
 * especial cada um tem), mas é lido como parte da visão geral porque é pouca
 * gente e o dono consulta junto com os números.
 *
 * Nada foi removido: as rotas /relatorios e /familias-fundadoras continuam
 * existindo e abrem a aba certa.
 */
export const VisaoGeral: React.FC = () => {
  return (
    <SecaoComAbas
      abas={[
        {
          id: 'numeros',
          label: 'Números',
          icon: LayoutDashboard,
          element: <Dashboard />,
        },
        {
          id: 'relatorios',
          label: 'Relatórios',
          icon: BarChart3,
          element: <Reports />,
        },
        {
          id: 'fundadoras',
          label: 'Famílias fundadoras',
          icon: Crown,
          element: <FoundingFamilies />,
        },
      ]}
    />
  )
}

export default VisaoGeral
