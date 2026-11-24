import React from 'react'
import { GraduationCap, FileCheck2, Tags, Wallet as WalletIcon, Upload } from 'lucide-react'
import Students from '@/pages/Students'
import Rematricula from '@/pages/Rematricula'
import TagsPage from '@/pages/Tags'
import Wallets from '@/pages/Wallets'
import Importation from '@/pages/Importation'
import { SecaoComAbas } from '@/components/SecaoComAbas'

/**
 * "Famílias e alunos" — cadastro da escola, em abas.
 *
 * POR QUÊ (pedido do Alfredo, 18/11/2026): ele pediu para juntar o cadastro com
 * a visão geral e reduzir as opções da primeira tela. O grupo "CRM e Funil"
 * tinha 8 itens; seis deles são CADASTRO, não funil:
 *
 *   • Famílias     — os contatos e negócios em aberto
 *   • Alunos       — os matriculados, com série e turma
 *   • Rematrícula  — a renovação de quem já estuda
 *   • Etiquetas    — marcações por turma, plano e situação
 *   • Carteiras    — grupos de contatos por responsável
 *   • Importar     — trazer planilhas de contatos
 *
 * São consultas e ajustes de cadastro: a pessoa entra, olha, corrige e sai. Não
 * precisam de um item de menu cada uma.
 *
 * /painel, /pipeline, /negocios e /followups saíram de vez (24/11/2026) —
 * rotas e links; digitar a URL antiga cai no NotFound.
 *
 * A tela de funil (Deals) também saiu de vez (run 4D, 24/11/2026): /familias
 * redireciona para /alunos e a aba "Famílias" não existe mais — o cadastro da
 * escola é contatos, alunos e conversas (bases canônicas).
 *
 * Nada além disso foi removido: as rotas das abas continuam valendo.
 */
export const FamiliasAlunos: React.FC = () => {
  return (
    <SecaoComAbas
      abas={[
        { id: 'alunos', label: 'Alunos', icon: GraduationCap, element: <Students /> },
        { id: 'rematricula', label: 'Rematrícula', icon: FileCheck2, element: <Rematricula /> },
        { id: 'etiquetas', label: 'Etiquetas', icon: Tags, element: <TagsPage /> },
        { id: 'carteiras', label: 'Carteiras', icon: WalletIcon, element: <Wallets /> },
        { id: 'importar', label: 'Importar', icon: Upload, element: <Importation /> },
      ]}
    />
  )
}

export default FamiliasAlunos
