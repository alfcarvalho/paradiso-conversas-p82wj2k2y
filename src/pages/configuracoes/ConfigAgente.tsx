import { useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { aiAgentService, knowledgeService } from '@/services/crm'
import type { AiAgent, KnowledgeItem } from '@/types/crm'
import { AreaGuardAdmin } from '@/pages/configuracoes/AreaGuardAdmin'
import { PainelAgente } from '@/pages/configuracoes/PainelAgente'
import { EditorBase } from '@/pages/configuracoes/EditorBase'
import { Loader2, Info } from 'lucide-react'

/**
 * /configuracoes/agente — auditoria e manutenção do agente de WhatsApp.
 * Painel do agente (estado, prompt em leitura, skills) + editor visual das
 * bases de conhecimento (documentos, revisão por IA). Só admin.
 */
export function ConfigAgente() {
  const { team } = useAuth()
  const [agente, setAgente] = useState<AiAgent | null>(null)
  const [bases, setBases] = useState<KnowledgeItem[]>([])
  const [carregando, setCarregando] = useState(true)

  const teamId = team?.id

  useEffect(() => {
    let ativo = true
    const carregar = async () => {
      if (!teamId) return
      try {
        const [listaAgentes, listaBases] = await Promise.all([
          aiAgentService.getByTeam(teamId),
          knowledgeService.getByTeam(teamId),
        ])
        if (!ativo) return
        // O agente da escola é o único do time; usa o default, senão o primeiro.
        setAgente(listaAgentes.find((a) => a.is_default) || listaAgentes[0] || null)
        setBases(listaBases)
      } catch {
        if (ativo) {
          setAgente(null)
          setBases([])
        }
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    carregar()
    return () => {
      ativo = false
    }
  }, [teamId])

  const aoToggleAtivo = (novo: AiAgent) => setAgente(novo)

  const idsVinculados = new Set(agente?.knowledge_base_ids || [])

  return (
    <AreaGuardAdmin>
      <div className="p-4 md:p-6 space-y-6 max-w-6xl">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Agente de atendimento</h1>
          <p className="text-sm text-slate-500">
            Calibração do atendente virtual de WhatsApp: bases de conhecimento e comportamento.
          </p>
        </div>

        {carregando && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin" /> Carregando agente…
          </div>
        )}

        {!carregando && !agente && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Nenhum agente configurado para esta escola ainda.
          </div>
        )}

        {!carregando && agente && (
          <>
            <PainelAgente agente={agente} onToggleAtivo={aoToggleAtivo} />

            <div>
              <h2 className="text-lg font-semibold text-slate-900">Bases de conhecimento</h2>
              <p className="text-sm text-slate-500">
                Documentos que o agente consulta antes de responder. O selo indica as bases
                vinculadas a ele.
              </p>
            </div>

            <div className="space-y-4">
              {bases.map((base) => (
                <EditorBase
                  key={base.id}
                  base={{ id: base.id, title: base.title }}
                  vinculado={idsVinculados.has(base.id)}
                  teamId={teamId || ''}
                />
              ))}
            </div>

            {bases.length === 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Nenhuma base de conhecimento cadastrada.
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-500">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
              <p>
                A revisão por IA sugere ajustes (desatualizações, contradições, tom) — nada é
                alterado sem que você aplique. Desativar o agente faz o bot ficar mudo no WhatsApp.
              </p>
            </div>
          </>
        )}
      </div>
    </AreaGuardAdmin>
  )
}
