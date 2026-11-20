// Tipos e endpoints de WhatsApp no service do CRM (inbox /conversas).
// Templates de resposta rápida: coleção whatsapp_templates (migration 0071).

import pb from '@/lib/pocketbase/client'

export interface WhatsAppTemplate {
  id: string
  team: string
  title: string
  body: string
  /** Atalho curto sem "/" (ex.: "matricula" para /matricula). */
  shortcut?: string
  created?: string
  updated?: string
  [key: string]: unknown
}

/** Payload de criação/edição — o campo da coleção é `team` (relation → teams). */
export interface WhatsAppTemplateInput {
  team: string
  title: string
  body: string
  shortcut?: string
}

export const whatsappTemplateService = {
  async list(teamId: string): Promise<WhatsAppTemplate[]> {
    return await pb
      .collection('whatsapp_templates')
      .getFullList<WhatsAppTemplate>({
        filter: `team = '${teamId}'`,
        sort: 'title',
      })
      .catch(() => [] as WhatsAppTemplate[])
  },

  async create(data: WhatsAppTemplateInput): Promise<WhatsAppTemplate> {
    return await pb.collection('whatsapp_templates').create<WhatsAppTemplate>(data)
  },

  async update(
    id: string,
    data: { title?: string; body?: string; shortcut?: string },
  ): Promise<WhatsAppTemplate> {
    return await pb.collection('whatsapp_templates').update<WhatsAppTemplate>(id, data)
  },

  async remove(id: string): Promise<void> {
    await pb.collection('whatsapp_templates').delete(id)
  },

  /** Alias usado pelo modal "Gerenciar templates" (TemplatesPopover). */
  async delete(id: string): Promise<void> {
    await this.remove(id)
  },
}
