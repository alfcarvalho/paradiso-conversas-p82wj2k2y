import { pb } from '@/lib/pocketbase/client'
import { getPocketBaseFileUrl } from '@/services/crm'

export const KB_FILES_COLLECTION = 'agent_kb_files'

export interface ArquivoBase {
  id: string
  base: string
  title: string
  content: string
  file: string
  created: string
}

type RegistroArquivo = {
  id: string
  base: string
  title: string
  content?: string
  file?: string
  created: string
}

function normalizar(reg: RegistroArquivo): ArquivoBase {
  return {
    id: reg.id,
    base: reg.base,
    title: reg.title,
    content: reg.content ?? '',
    file: reg.file ?? '',
    created: reg.created,
  }
}

export const contarCaracteres = (arquivo: ArquivoBase): number => (arquivo.content ?? '').length

export const agentKbService = {
  async listar(baseId: string): Promise<ArquivoBase[]> {
    const registros = await pb.collection(KB_FILES_COLLECTION).getFullList({
      filter: `base = "${baseId}"`,
      sort: '-created',
    })
    return registros.map((r) => normalizar(r as unknown as RegistroArquivo))
  },

  async subir(baseId: string, title: string, file: File): Promise<ArquivoBase> {
    const fd = new FormData()
    fd.append('base', baseId)
    fd.append('title', title)
    fd.append('file', file)
    const reg = await pb.collection(KB_FILES_COLLECTION).create(fd)
    return normalizar(reg as unknown as RegistroArquivo)
  },

  async criarDocumento(baseId: string, title: string, content: string): Promise<ArquivoBase> {
    const reg = await pb.collection(KB_FILES_COLLECTION).create({ base: baseId, title, content })
    return normalizar(reg as unknown as RegistroArquivo)
  },

  async remover(id: string): Promise<void> {
    await pb.collection(KB_FILES_COLLECTION).delete(id)
  },

  urlDownload(arquivo: ArquivoBase): string | null {
    if (!arquivo.file) return null
    return getPocketBaseFileUrl(KB_FILES_COLLECTION, arquivo.id, arquivo.file)
  },
}
