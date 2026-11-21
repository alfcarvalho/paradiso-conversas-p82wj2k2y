// Serviço de gestão dos arquivos (documentos) das bases de conhecimento do agente.
//
// Os documentos completos vivem em knowledge_base_items (item_type='document'),
// sem o limite de 5000 caracteres do campo knowledge_base.content. O upload do
// ARQUIVO ORIGINAL (.docx/.pdf/.txt) vai no campo `file` (FileField) e o TEXTO
// EXTRAÍDO vai em `content` — é o content que o motor do bot lê.
// A extração usa o hook existente POST /backend/v1/knowledge/extract-document
// ({fileName, content base64}) — reutilização, sem hook novo.
import pb from '@/lib/pocketbase/client'
import { getPocketBaseFileUrl } from '@/services/crm'
import { extractTextFromFile } from '@/services/documentExtractor'

export const KB_ITEMS_COLLECTION = 'knowledge_base_items'

export interface ArquivoBase {
  id: string
  baseId: string
  title: string
  itemType: string
  content: string
  file?: string
  order: number
  created: string
  updated: string
}

export function contarCaracteres(texto: string | undefined | null): number {
  return (texto ?? '').length
}

function mapear(r: any, baseId: string): ArquivoBase {
  return {
    id: r.id,
    baseId,
    title: r.title ?? '',
    itemType: r.item_type ?? 'document',
    content: r.content ?? '',
    file: r.file || undefined,
    order: typeof r.order === 'number' ? r.order : 0,
    created: r.created ?? '',
    updated: r.updated ?? '',
  }
}

export const agentKbService = {
  /** Lista SOMENTE os itens documento de uma base (arquivos/textos longos). */
  async listarArquivos(baseId: string): Promise<ArquivoBase[]> {
    const registros = await pb.collection(KB_ITEMS_COLLECTION).getFullList({
      filter: `knowledge_base="${baseId}" && item_type="document"`,
      sort: 'order,created',
    })
    return registros.map((r) => mapear(r, baseId))
  },

  /**
   * Sobe um arquivo (.docx/.pdf/.txt) como item document da base:
   * guarda o original no campo `file` e o texto extraído em `content`
   * (o motor do bot lê o content, truncado em 600 chars por item).
   */
  async subirArquivo(baseId: string, arquivo: File, teamId: string): Promise<ArquivoBase> {
    // 1) Texto extraído no cliente (mammoth/pdfjs já no bundle; txt direto).
    const texto = await extractTextFromFile(arquivo)

    // 2) Registro com o texto (content) — o que o motor consome.
    const ordem = await this.proximaOrdem(baseId)
    const formData = new FormData()
    formData.append('knowledge_base', baseId)
    formData.append('team', teamId)
    formData.append('item_type', 'document')
    formData.append('title', arquivo.name)
    formData.append('content', texto)
    formData.append('order', String(ordem))
    formData.append('file', arquivo)
    const registro = await pb.collection(KB_ITEMS_COLLECTION).create(formData)
    return mapear(registro, baseId)
  },

  /** Extração server-side (fallback/hook): base64 → texto via extract-document. */
  async extrairTexto(nomeArquivo: string, base64: string): Promise<string> {
    const resposta = await pb.send('/backend/v1/knowledge/extract-document', {
      method: 'POST',
      body: JSON.stringify({ fileName: nomeArquivo, content: base64 }),
    })
    return resposta?.text ?? resposta?.content ?? ''
  },

  /** URL para download do arquivo original guardado no campo file. */
  urlDownload(item: Pick<ArquivoBase, 'id' | 'file'>): string | null {
    if (!item.file) return null
    return getPocketBaseFileUrl(KB_ITEMS_COLLECTION, item.id, item.file)
  },

  /** Remove um item de documento. */
  async removerArquivo(itemId: string): Promise<void> {
    await pb.collection(KB_ITEMS_COLLECTION).delete(itemId)
  },

  /** Salva texto puro como item de documento (sem arquivo original). */
  async salvarTexto(
    baseId: string,
    teamId: string,
    titulo: string,
    texto: string,
  ): Promise<ArquivoBase> {
    const ordem = await this.proximaOrdem(baseId)
    const registro = await pb.collection(KB_ITEMS_COLLECTION).create({
      knowledge_base: baseId,
      team: teamId,
      item_type: 'document',
      title: titulo,
      content: texto,
      order: ordem,
    })
    return mapear(registro, baseId)
  },

  /** Próximo valor de order dentro da base (máximo + 1). */
  async proximaOrdem(baseId: string): Promise<number> {
    try {
      const existentes = await pb.collection(KB_ITEMS_COLLECTION).getList(1, 1, {
        filter: `knowledge_base="${baseId}" && item_type="document"`,
        sort: '-order',
      })
      const maior = existentes.items[0]?.order
      return typeof maior === 'number' ? maior + 1 : 1
    } catch {
      return 1
    }
  },
}
