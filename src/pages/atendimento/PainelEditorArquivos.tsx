// PASSO 3 — painel de entrada do editor por arquivos em /atendimento-automatico.
//
// Mostra o agente (nome, status ativo/inativo, nº de bases vinculadas) e o
// botão "Bases de arquivos" que abre o EditorAgenteArquivos logo abaixo.
// Não-admin vê a mensagem de acesso restrito (mesma regra do AreaGuardAdmin).

import { useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { aiAgentService } from '@/services/crm'
import type { AiAgent } from '@/types/crm'
import { EditorAgenteArquivos } from '@/pages/atendimento/EditorAgenteArquivos'
import { AreaGuardAdmin } from '@/pages/configuracoes/AreaGuardAdmin'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Bot, FolderOpen, Loader2, X } from 'lucide-react'

export function PainelEditorArquivos() {
  const { team, canManageSettingsAndTeam } = useAuth()
  const [agente, setAgente] = useState<AiAgent | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [aberto, setAberto] = useState(false)

  useEffect(() => {
    let ativo = true
    if (!team?.id) {
      setCarregando(false)
      return
    }
    aiAgentService
      .getByTeam(team.id)
      .then((lista) => {
        if (ativo) setAgente(lista.find((a) => a.is_default) || lista[0] || null)
      })
      .catch(() => {
        if (ativo) setAgente(null)
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [team?.id])

  if (!canManageSettingsAndTeam) {
    // Não-admin: só vê o estado do agente, sem o editor.
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center gap-3">
        <Bot className="w-5 h-5 text-slate-400 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800 truncate">
            {agente?.name || 'Agente de WhatsApp'}
          </p>
          <p className="text-xs text-slate-500">
            {agente?.is_active
              ? 'Ativo — responde automaticamente no WhatsApp.'
              : 'Inativo — o bot não responde até a direção ativar.'}
          </p>
        </div>
        <Badge variant="outline" className="text-slate-400 border-slate-200 shrink-0">
          Somente leitura
        </Badge>
      </div>
    )
  }

  return (
    <AreaGuardAdmin>
      <div className="space-y-4">
        <Card className="border-slate-200">
          <CardContent className="py-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                <Bot className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-slate-900 truncate">
                    {agente?.name || 'Agente de WhatsApp'}
                  </span>
                  {agente?.is_default && (
                    <Badge className="bg-teal-50 text-teal-700 border border-teal-200 text-[10px]">
                      Principal
                    </Badge>
                  )}
                  <Badge
                    variant="outline"
                    className={
                      agente?.is_active
                        ? 'text-emerald-700 border-emerald-200 bg-emerald-50 text-[10px]'
                        : 'text-slate-400 border-slate-200 text-[10px]'
                    }
                  >
                    {agente?.is_active ? 'Ativo' : 'Inativo'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {carregando
                    ? 'Carregando agente…'
                    : (agente?.knowledge_base_ids || []).length
                      ? `${(agente?.knowledge_base_ids || []).length} base(s) de conhecimento vinculada(s)`
                      : 'Nenhuma base de conhecimento vinculada'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {aberto && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAberto(false)}
                  className="h-8 text-xs text-slate-500"
                >
                  <X className="w-3.5 h-3.5 mr-1" /> Fechar
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => setAberto((v) => !v)}
                disabled={carregando || !agente}
                className="h-8 text-xs font-semibold"
              >
                {carregando ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5 mr-1.5" />
                )}
                Bases de arquivos
              </Button>
            </div>
          </CardContent>
        </Card>

        {aberto && agente && team?.id && (
          <EditorAgenteArquivos agente={agente} teamId={team.id} onAgenteAtualizado={setAgente} />
        )}
      </div>
    </AreaGuardAdmin>
  )
}
