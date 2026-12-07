/**
 * Criação de contato canônico a partir das fichas (FichaContato).
 *
 * Regra do usuário (anti-duplicação): ANTES de criar um contato em `contacts`,
 * buscar no MESMO team um registro cujo telefone case pelos últimos 8 dígitos
 * (chaveTelefone — ignora 9º dígito e prefixos 55/+55/zeros). Se casar,
 * ATUALIZAR o registro existente (preencher nome vazio, acrescentar
 * telefone/fonte/refConversa) em vez de criar outro. Só cria quando não há
 * casamento por telefone.
 *
 * O casamento reusa carregarContatos/encontrarContato (contatosImport), que já
 * aplicam a mesma normalização do resto do app — inclusive o fallback para
 * contatos antigos gravados sem DDD (8 dígitos).
 */
import pb from '@/lib/pocketbase/client'
import { chaveTelefone } from '@/lib/telefone'
import { carregarContatos, encontrarContato } from '@/services/contatosImport'

export interface RefOrigem {
  type: string
  id: string
}

export interface ContatoCriadoOuReusado {
  id: string
  reusado: boolean
  [campo: string]: unknown
}

const vazio = (v: unknown): boolean =>
  v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

/**
 * Cria o contato canônico OU reusa o existente que case pelo telefone.
 *
 * @param teamId   time dondo contato será criado (obrigatório).
 * @param nome     canonical_name (usado só se o existente estiver sem nome).
 * @param telefone telefone principal (dispara o casamento pelos últimos 8).
 * @param campos   demais campos do formulário (endereço, notes) já com
 *                 null nos vazios — no reuso, só preenchem campos vazios.
 * @param refConversa origem gravada em source_refs (ex.: conversa de /conversas).
 */
export async function criarOuReusarContato(opts: {
  teamId: string
  nome: string
  telefone?: string | null
  campos?: Record<string, unknown>
  refConversa?: RefOrigem | null
  origin?: string
}): Promise<ContatoCriadoOuReusado> {
  const nome = (opts.nome || '').trim()
  const telefone = (opts.telefone || '').trim()
  const campos = opts.campos || {}

  const reaproveitar = async (
    idContato: string,
    via: 'telefone',
  ): Promise<ContatoCriadoOuReusado> => {
    const atual = await pb.collection('contacts').getOne<{
      id: string
      canonical_name?: string
      name?: string
      phones?: unknown
      source_refs?: unknown
      [campo: string]: unknown
    }>(idContato)

    const patch: Record<string, unknown> = {}
    const nomeAtual = String(atual.canonical_name || atual.name || '').trim()
    if (!nomeAtual && nome) patch.canonical_name = nome

    // Telefone: acrescenta só se nenhuma chave existente casa (evita duplicar
    // o mesmo número variando formato/9º dígito).
    const phonesAtuais = Array.isArray(atual.phones) ? (atual.phones as unknown[]).map(String) : []
    const chaveNova = chaveTelefone(telefone)
    const jaTem = chaveNova && phonesAtuais.some((t) => chaveTelefone(t) === chaveNova)
    if (chaveNova && !jaTem) patch.phones = [...phonesAtuais, telefone]

    // Campos do form: só preenchem o que está vazio (nunca rebaixam dados).
    for (const [campo, valor] of Object.entries(campos)) {
      if (vazio(valor) || !vazio(atual[campo])) continue
      patch[campo] = valor
    }

    // Origem (source_refs): acrescenta a ref se ainda não estiver lá.
    if (opts.refConversa) {
      const refsAtuais = Array.isArray(atual.source_refs) ? (atual.source_refs as unknown[]) : []
      const jaRef = refsAtuais.some(
        (r) =>
          typeof r === 'object' &&
          r !== null &&
          (r as RefOrigem).type === opts.refConversa!.type &&
          (r as RefOrigem).id === opts.refConversa!.id,
      )
      if (!jaRef) patch.source_refs = [...refsAtuais, opts.refConversa]
    }

    if (Object.keys(patch).length === 0) {
      return { ...atual, id: idContato, reusado: true, via }
    }
    const atualizado = await pb.collection('contacts').update(idContato, patch)
    return { ...atualizado, id: idContato, reusado: true, via }
  }

  // 1. Casamento por telefone dentro do mesmo team.
  if (telefone && chaveTelefone(telefone)) {
    const contatos = await carregarContatos(opts.teamId)
    const casado = encontrarContato(contatos, telefone)
    if (casado) return reaproveitar(casado.id, 'telefone')
  }

  // 2. Sem casamento por telefone: cria de verdade.
  const criado = await pb.collection('contacts').create<{
    id: string
    [campo: string]: unknown
  }>({
    ...campos,
    canonical_name: nome,
    phones: telefone ? [telefone] : [],
    team: opts.teamId,
    origin: opts.origin || 'whatsapp',
    source_refs: opts.refConversa ? [opts.refConversa] : [],
  })
  return { ...criado, id: criado.id, reusado: false }
}
