import React from 'react'
import { Megaphone, Filter as FilterIcon, Send, HeartHandshake, Cake } from 'lucide-react'
import Marketing from '@/pages/Marketing'
import Segments from '@/pages/Segments'
import Campaigns from '@/pages/Campaigns'
import Loyalty from '@/pages/Loyalty'
import Birthdays from '@/pages/Birthdays'
import { SecaoComAbas } from '@/components/SecaoComAbas'

/**
 * "Captação" — o que a escola faz para atrair e reter famílias, em abas.
 *
 * POR QUÊ (18/11/2026): o grupo "Marketing" tinha 5 itens e todos respondem à
 * mesma pergunta: "o que estamos fazendo para trazer e manter famílias?".
 *
 *   • Ações        — posts, anúncios, páginas e o que cada um gerou
 *   • Públicos     — grupos de contatos por etiqueta e região
 *   • Campanhas    — disparo de mensagem para um público
 *   • Indicações   — quem trouxe quem
 *   • Aniversários — datas para mensagem de carinho
 *
 * Nada foi removido: todas as rotas antigas continuam valendo.
 */
export const Captacao: React.FC = () => {
  return (
    <SecaoComAbas
      abas={[
        { id: 'acoes', label: 'Ações', icon: Megaphone, element: <Marketing /> },
        { id: 'publicos', label: 'Públicos', icon: FilterIcon, element: <Segments /> },
        { id: 'campanhas', label: 'Campanhas', icon: Send, element: <Campaigns /> },
        { id: 'indicacoes', label: 'Indicações', icon: HeartHandshake, element: <Loyalty /> },
        { id: 'aniversarios', label: 'Aniversários', icon: Cake, element: <Birthdays /> },
      ]}
    />
  )
}

export default Captacao
