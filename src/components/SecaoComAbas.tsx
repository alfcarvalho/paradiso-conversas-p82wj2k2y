import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'

/**
 * Seção com abas — junta várias telas que são "o mesmo assunto" numa só.
 *
 * POR QUÊ (pedido do Alfredo, 18/11/2026)
 * ---------------------------------------
 * A navegação tinha 24 destinos. O menu de "Direção" sozinho tinha 8, e o
 * painel flutuante cortava a lista no meio — ele não conseguia ver até o fim.
 * Pedidos explícitos dele:
 *   • Automações junto com Agentes de IA
 *   • Famílias fundadoras junto com Visão geral / cadastro
 *   • analisar todas as tabelas e reduzir as opções da primeira tela
 *
 * COMO RESOLVE
 * ------------
 * Em vez de apagar telas (o que perderia função) ou fundir arquivos grandes (o
 * que arriscaria quebrar o que funciona), cada assunto vira UMA entrada no
 * menu e as telas viram ABAS dentro dela. Nada foi removido: todas as rotas
 * antigas continuam existindo, então um favorito ou link antigo ainda abre a
 * tela certa.
 *
 * Sem título próprio de propósito: cada tela já traz o cabeçalho dela. Duas
 * manchetes empilhadas deixariam a página pesada.
 *
 * A aba escolhida fica na URL (`?aba=`), então dá para mandar o endereço de uma
 * aba específica e recarregar sem perder onde estava.
 */

export interface AbaSecao {
  /** Identificador curto, usado na URL: ?aba=relatorios */
  id: string
  label: string
  icon?: LucideIcon
  element: React.ReactNode
}

interface Props {
  abas: AbaSecao[]
  /** Conteúdo opcional ACIMA das abas (ex.: painel do agente em
      /atendimento-automatico). Fica fora da troca de aba: permanece na tela
      enquanto o usuário navega entre as abas. */
  topo?: React.ReactNode
}

export const SecaoComAbas: React.FC<Props> = ({ abas, topo }) => {
  const local = useLocation()
  const navigate = useNavigate()

  const daUrl = new URLSearchParams(local.search).get('aba')
  const valida = daUrl && abas.some((a) => a.id === daUrl) ? daUrl : abas[0]?.id
  const [ativa, setAtiva] = useState(valida)

  // Mantém a aba em sincronia quando o endereço muda por fora (link direto).
  useEffect(() => {
    setAtiva(valida)
  }, [valida])

  const trocar = (id: string) => {
    setAtiva(id)
    const busca = new URLSearchParams(local.search)
    busca.set('aba', id)
    navigate({ search: busca.toString() }, { replace: true })
  }

  const abaAtual = abas.find((a) => a.id === ativa) || abas[0]
  if (!abaAtual) return null

  return (
    <div className="space-y-4">
      {topo}
      {/* Abas. No celular rolam na horizontal em vez de quebrar linha. */}
      <div className="border-b border-slate-200 overflow-x-auto custom-scrollbar -mt-1">
        <div className="flex items-center gap-1 min-w-max">
          {abas.map((aba) => {
            const Icone = aba.icon
            const selecionada = aba.id === abaAtual.id
            return (
              <button
                key={aba.id}
                type="button"
                onClick={() => trocar(aba.id)}
                aria-current={selecionada ? 'page' : undefined}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-t-xl transition-colors whitespace-nowrap ${
                  selecionada
                    ? 'text-teal-700 bg-teal-50/70'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                }`}
              >
                {Icone && <Icone className="w-3.5 h-3.5 shrink-0" />}
                <span>{aba.label}</span>
                {selecionada && (
                  <span className="absolute left-2 right-2 -bottom-px h-0.5 bg-teal-600 rounded-full" />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* `key` força remontar ao trocar de aba: cada tela carrega os dados
          dela, em vez de reaproveitar o estado da anterior. */}
      <div key={abaAtual.id}>{abaAtual.element}</div>
    </div>
  )
}

export default SecaoComAbas
