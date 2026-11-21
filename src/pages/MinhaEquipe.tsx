import React from 'react'
import { Users, Sliders, Tags } from 'lucide-react'

/**
 * "Minha equipe" — acessos e configurações da escola, em abas.
 *
 * POR QUÊ (18/11/2026): eram dois itens no menu de Direção ("Equipe e acessos" e
 * "Configurações"). Para quem administra, é a mesma tarefa: quem entra e como o
 * sistema está configurado. Uma entrada, duas abas.
 *
 * A ÁREA MOSTRADA DEPENDE DO PAPEL — e quem decide isso é o SERVIDOR, não esta
 * tela. A aba "Equipe" só aparece para admin do time (senão a pessoa veria a
 * lista de funcionárias e o botão de redefinir senha, mesmo que o servidor
 * depois recusasse cada ação). Aqui o esconderijo é conveniência de tela; a
 * permissão real está nas regras das coleções e no hook de redefinição.
 */

import Equipe from '@/pages/Team'
import Configuracoes from '@/pages/Settings'
import { RegrasTags } from '@/pages/configuracoes/RegrasTags'
import { SecaoComAbas } from '@/components/SecaoComAbas'
import { useAuth } from '@/context/AuthContext'

export const MinhaEquipe: React.FC = () => {
  // O papel vem do contexto de sessão, que já é a fonte da verdade na tela.
  // Esconder a aba aqui é conveniência: a permissão real está nas regras das
  // coleções e no hook de redefinição, que recusam sozinhos.
  const { role } = useAuth()
  const ehAdmin = role === 'admin'

  const abas = ehAdmin
    ? [
        { id: 'equipe', label: 'Equipe e acessos', icon: Users, element: <Equipe /> },
        { id: 'config', label: 'Configurações', icon: Sliders, element: <Configuracoes /> },
        { id: 'regras-tags', label: 'Regras de tags', icon: Tags, element: <RegrasTags /> },
      ]
    : [{ id: 'config', label: 'Configurações', icon: Sliders, element: <Configuracoes /> }]

  return <SecaoComAbas abas={abas} />
}

export default MinhaEquipe
