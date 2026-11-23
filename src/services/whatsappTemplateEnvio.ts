// Templates aprovados da Meta (coleção message_templates, sincronizada pela
// tela de templates) e envio de template pela Meta Cloud API na conversa.

import pb from '@/lib/pocketbase/client'

export interface TemplateAprovado {
  id: string
  name: string
  meta_template_name?: string
  language?: string
  meta_category?: string
  body: string
  /** Rótulos das variáveis, como sincronizados da Meta (campo json `variables`). */
  variables?: { index: number; label?: string; example?: string }[]
}

export interface TemplateEnvio {
  /** Nome do template na Meta (meta_template_name; cai no name). */
  name: string
  language: string
  /** Valores de {{1}}, {{2}}… na ordem. */
  params: string[]
}

/** Lista os templates APROVADOS do time, lidos da coleção local (sem chamar a Meta). */
export async function listarTemplatesAprovados(teamId: string): Promise<TemplateAprovado[]> {
  return await pb.collection('message_templates').getFullList<TemplateAprovado>({
    filter: `team = '${teamId}' && status = 'approved'`,
    sort: 'name',
  })
}

/** Envia o template pela Meta (endpoint de envio oficial) e grava a bolha na conversa. */
export async function enviarTemplateWhatsApp(args: {
  phone: string
  teamId?: string
  senderName?: string
  /** Texto final (template preenchido) — vai para o histórico da conversa. */
  previewText: string
  template: TemplateEnvio
}): Promise<void> {
  const res = await fetch(
    `${import.meta.env.VITE_POCKETBASE_URL}/backend/v1/whatsapp/send-message`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: pb.authStore.token,
      },
      body: JSON.stringify({
        phone: args.phone,
        message: args.previewText,
        team_id: args.teamId || undefined,
        sender_name: args.senderName || undefined,
        template: args.template,
      }),
    },
  )
  const data = await res.json()
  if (!res.ok || data.success === false) {
    throw new Error(data?.error || 'Falha ao enviar template pela Meta')
  }
}
