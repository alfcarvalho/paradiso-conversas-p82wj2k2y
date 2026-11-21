import React from 'react'
import { Bot, Zap, BookOpen } from 'lucide-react'
import AgentsAndSkills from '@/pages/AgentsAndSkills'
import Automations from '@/pages/Automations'
import KnowledgeBase from '@/pages/KnowledgeBase'
import { SecaoComAbas } from '@/components/SecaoComAbas'
import { PainelEditorArquivos } from '@/pages/atendimento/PainelEditorArquivos'

/**
 * "Atendimento automático" — agentes de IA, automações e base de conhecimento.
 *
 * POR QUÊ (pedido do Alfredo, 18/11/2026): ele pediu explicitamente "automação
 * pode ficar junto com agente de IA". As três telas são o mesmo assunto visto de
 * três ângulos:
 *
 *   • Agentes IA           — COMO o bot responde (tom, regras, modelo)
 *   • Automações           — QUANDO ele age sozinho (disparos, cadências)
 *   • Base de conhecimento — O QUE ele sabe (preços, calendário, regras)
 *
 * Mexer em uma sem ver as outras é o que causa incoerência: ensinar um preço
 * novo na base e deixar o agente com a regra antiga, por exemplo. Juntas, na
 * mesma tela, o risco de esquecer uma desaparece.
 *
 * Nada foi removido: /agentes, /automacoes e /knowledge-base continuam valendo.
 */
export const AtendimentoAutomatico: React.FC = () => {
  return (
    <SecaoComAbas
      topo={<PainelEditorArquivos />}
      abas={[
        {
          id: 'agentes',
          label: 'Agentes de IA',
          icon: Bot,
          element: <AgentsAndSkills />,
        },
        {
          id: 'automacoes',
          label: 'Automações',
          icon: Zap,
          element: <Automations />,
        },
        {
          id: 'conhecimento',
          label: 'Base de conhecimento',
          icon: BookOpen,
          element: <KnowledgeBase />,
        },
      ]}
    />
  )
}

export default AtendimentoAutomatico
