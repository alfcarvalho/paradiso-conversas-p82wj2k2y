// Serviço de gestão dos arquivos (documentos) das bases de conhecimento do agente.
// Os documentos completos vivem em knowledge_base_items (item_type='document'),
// sem o limite de 5000 caracteres do campo knowledge_base.content.
import pb from '@/lib/pocketbase/client'

export const KB_ITEMS_COLLECTION = 'knowledge_base_items'

export interface ArquivoBase {
  id: string
  baseId: string
  title: string
  itemType: string
  content: string
  file?: string
  created: string
  updated: string
}

export function contarCaracteres(texto: string | undefined | null): number {
  return (texto ?? '').length
}

export const agentKbService = {
  /** Lista os itens (arquivos/documentos) de uma base. */
  async listarArquivos(baseId: string): Promise<ArquivoBase[]> {
    const registros = await pb.collection(KB_ITEMS_COLLECTION).getFullList({
      filter: `knowledge_base="${baseId}"`,
      sort: '-created',
    })
    return registros.map((r) => ({
      id: r.id,
      baseId: baseId,
      title: r.title ?? '',
      itemType: r.item_type ?? 'document',
      content: r.content ?? '',
      file: r.file,
      created: r.created,
      updated: r.updated,
    }))
  },

  /** Faz upload de um arquivo (.docx/.pdf/.txt) como item de documento de uma base. */
  async subirArquivo(baseId: string, arquivo: File): Promise<ArquivoBase> {
    const formData = new FormData()
    formData.append('knowledge_base', baseId)
    formData.append('team', pb.authStore.record?.team ?? '')
    formData.append('item_type', 'document')
    formData.append('title', arquivo.name)
    formData.append('file', arquivo)
    const registro = await pb.collection(KB_ITEMS_COLLECTION).create(formData)
    return {
      id: registro.id,
      baseId,
      title: registro.title ?? arquivo.name,
      itemType: registro.item_type ?? 'document',
      content: registro.content ?? '',
      file: registro.file,
      created: registro.created,
      updated: registro.updated,
    }
  },

  /** Extrai o texto de um arquivo (.docx/.pdf/.txt) via hook server-side. */
  async extrairTexto(nomeArquivo: string, base64: string): Promise<string> {
    const resposta = await pb.send('/backend/v1/knowledge/extract-document', {
      method: 'POST',
      body: JSON.stringify({ fileName: nomeArquivo, content: base64 }),
    })
    return resposta?.text ?? resposta?.content ?? ''
  },

  /** URL para download do arquivo original. */
  urlDownload(item: ArquivoBase): string | null {
    if (!item.file) return null
    return pb.files.getUrl(
      {
        id: item.id,
        collectionId: pb.collection(KB_ITEMS_COLLECTION).collectionId,
        collectionName: KB_ITEMS_COLLECTION,
      },
      item.file,
      { download: true },
    )
  },

  /** Remove um item de documento. */
  async removerArquivo(itemId: string): Promise<void> {
    await pb.collection(KB_ITEMS_COLLECTION).delete(itemId)
  },

  /** Salva texto puro como item de documento (usado pela migração do editor). */
  async salvarTexto(baseId: string, titulo: string, texto: string): Promise<ArquivoBase> {
    const registro = await pb.collection(KB_ITEMS_COLLECTION).create({
      knowledge_base: baseId,
      team: pb.authStore.record?.team ?? '',
      item_type: 'document',
      title: titulo,
      content: texto,
    })
    return {
      id: registro.id,
      baseId,
      title: registro.title ?? titulo,
      itemType: registro.item_type ?? 'document',
      content: registro.content ?? '',
      file: registro.file,
      created: registro.created,
      updated: registro.updated,
    }
  },
}
