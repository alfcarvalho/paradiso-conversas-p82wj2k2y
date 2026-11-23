/**
 * Exibição de telefone (SOMENTE exibição — nada aqui muda a gravação).
 *
 * Padrão aprovado pelo usuário:
 * - com DDD:   (61) 99928-8607   → "(DD) 9XXXX-XXXX" com hífen;
 * - sem DDD:   999288607? não — gravações antigas têm só 8 dígitos
 *              (ex. "92393484") → "9XXXX-XXXX" SEM inventar DDD.
 *
 * NÃO quebra o casamento por telefone: chaveTelefone/ultimos8 continuam
 * intactos; quem casa conversas por telefone não usa este util.
 */

/** Extrai os dígitos de um telefone, ignorando prefixo do país e zeros. */
function digitos(valor: string | null | undefined): string {
  let d = String(valor ?? '').replace(/\D/g, '')
  if (d.startsWith('55') && d.length > 10) d = d.slice(2)
  d = d.replace(/^0+/, '')
  return d
}

/**
 * Formata um telefone para EXIBIÇÃO:
 * - 10/11 dígitos (com DDD)  → "(61) 99928-8607" (o 9 do celular entra no grupo)
 * - 8 dígitos (sem DDD)      → "9239-3484" → espera: padrão pedido é 9XXXX-XXXX
 *
 * Regra do usuário: número de 8 dígitos sem DDD exibe "XXXX-XXXX" (não se
 * inventa DDD, e o 9 não é adicionado — é só o que está gravado).
 */
export function formatarTelefoneExibicao(valor: string | null | undefined): string {
  const d = digitos(valor)
  if (!d) return ''
  if (d.length === 8) {
    // "92393484" → "9239-3484" (sem DDD — não se inventa)
    return `${d.slice(0, 4)}-${d.slice(4)}`
  }
  if (d.length === 9) {
    // celular sem DDD mas com 9: "999288607" → "99928-8607"
    return `${d.slice(0, 5)}-${d.slice(5)}`
  }
  if (d.length === 10) {
    // fixo com DDD: "6133551234" → "(61) 3355-1234"
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  }
  if (d.length === 11) {
    // celular com DDD: "61999288607" → "(61) 99928-8607"
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  }
  // comprimento inesperado: devolve cru (nunca inventa dados)
  return String(valor ?? '').trim()
}
