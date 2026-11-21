/**
 * Chave canônica de telefone (FONTE ÚNICA de verdade — frontend e webhook).
 *
 * Regra permanente do usuário:
 * - celular com 9 e sem 9 é o MESMO número (6181727328 = 61981727328);
 * - tudo que vier antes do DDD é ignorado (55, +55, zeros à esquerda);
 * - a chave é DDD + 8 dígitos (ex.: 6181727328).
 *
 * Exemplos (todos produzem 6181727328):
 *   6181727328 · 61981727328 · 5561981727328 · +55 61 98172-7328
 *
 * A MESMA regra está copiada no webhook (pocketbase/hooks/whatsapp_webhook_post.js)
 * e na migration 0088 — a JSVM do PocketBase não importa módulos do frontend.
 * Se mudar aqui, mudar lá também.
 */
export function chaveTelefone(valor: string | null | undefined): string {
  let d = String(valor ?? '').replace(/\D/g, '')
  if (d.startsWith('55') && d.length > 11) d = d.slice(2)
  d = d.replace(/^0+/, '')
  if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3)
  return d
}

/** Fallback para contatos antigos gravados SEM DDD (8 dígitos): casa pelo final. */
export function ultimos8(valor: string | null | undefined): string {
  const d = String(valor ?? '').replace(/\D/g, '')
  return d.length > 8 ? d.slice(-8) : d
}

/** Casamento tolerante: chave canônica igual OU contato antigo de 8 dígitos. */
export function chavesCasam(a: string, b: string): boolean {
  if (!a || !b) return false
  if (a === b) return true
  return b.length === 8 && ultimos8(a) === b
}
