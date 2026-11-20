import { useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import type { AiAgent, AgentExitSkill } from '@/types/crm'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Copy, Bot, Check } from 'lucide-react'
import { aiAgentService } from '@/services/crm'

/** Rótulos das skills de saída — mesma nomenclatura da tela Agentes e Habilidades. */
const ROTULOS_SKILLS: Record<string, string> = {
  no_context: 'Sem contexto na base',
  human_request: 'Pedido de atendimento humano',
  negative_sentiment: 'Sentimento negativo',
  conversation_end: 'Fim da conversa',
  system_error: 'Erro do sistema',
}

/**
 * Painel de estado do agente: toggle ativo/inativo (grava is_active),
 * purpose_instructions em MODO LEITURA com botão copiar e as skills ativas.
 * Sem edição de prompt nesta versão — só leitura e toggle.
 */
export function PainelAgente({
  agente,
  onToggleAtivo,
}: {
  agente: AiAgent
  onToggleAtivo: (novo: AiAgent) => void
}) {
  const { toast } = useToast()
  const [copiado, setCopiado] = useState(false)
  const [trocando, setTrocando] = useState(false)

  const skills = (agente.skills_config || []) as string[]

  const copiarPrompt = async () => {
    try {
      await navigator.clipboard.writeText(agente.purpose_instructions || '')
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
      toast({ title: 'Prompt copiado' })
    } catch {
      toast({
        title: 'Não copiou',
        description: 'Seu navegador bloqueou a cópia.',
        variant: 'destructive',
      })
    }
  }

  const alternarAtivo = async (novoEstado: boolean) => {
    setTrocando(true)
    try {
      const atualizado = await aiAgentService.update(agente.id, { is_active: novoEstado })
      onToggleAtivo(atualizado)
      toast({
        title: novoEstado ? 'Agente ativado' : 'Agente desativado',
        description: novoEstado
          ? 'O bot volta a responder as famílias pelo WhatsApp.'
          : 'O bot fica mudo até que outro agente seja ativado.',
      })
    } catch {
      toast({
        title: 'Não alterou',
        description: 'Tente novamente em alguns instantes.',
        variant: 'destructive',
      })
    } finally {
      setTrocando(false)
    }
  }

  return (
    <Card className="border-slate-200">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-navy-800 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-white" />
            </div>
            <CardTitle className="text-base text-slate-900 truncate">{agente.name}</CardTitle>
            {agente.is_default && (
              <Badge variant="outline" className="text-slate-500 border-slate-200 shrink-0">
                Padrão da escola
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-sm ${agente.is_active ? 'text-teal-700' : 'text-slate-400'}`}>
              {agente.is_active ? 'Ativo' : 'Inativo'}
            </span>
            <Switch
              checked={agente.is_active}
              onCheckedChange={alternarAtivo}
              disabled={trocando}
            />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Instruções do agente (leitura)
            </p>
            <Button variant="ghost" size="sm" onClick={copiarPrompt} className="h-7 text-xs">
              {copiado ? (
                <Check className="w-3.5 h-3.5 mr-1 text-teal-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 mr-1 text-slate-500" />
              )}
              {copiado ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
          <pre className="whitespace-pre-wrap text-sm text-slate-700 bg-slate-50 rounded-lg border border-slate-100 p-3 max-h-72 overflow-y-auto font-sans">
            {agente.purpose_instructions || 'Sem instruções configuradas.'}
          </pre>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
            Skills ativas
          </p>
          {skills.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhuma skill configurada.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {skills.map((s) => (
                <Badge
                  key={s}
                  variant="outline"
                  className="border-teal-200 text-teal-700 bg-teal-50 font-normal"
                >
                  {ROTULOS_SKILLS[s] || s}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {agente.fallback_message && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
              Fallback (sem resposta)
            </p>
            <p className="text-sm text-slate-600 bg-slate-50 rounded-lg border border-slate-100 p-3">
              {agente.fallback_message}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
