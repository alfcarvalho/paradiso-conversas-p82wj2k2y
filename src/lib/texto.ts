/**
 * Normalização de texto para busca e ordenação (regra PERMANENTE do usuário):
 * acentos são equivalentes e caixa é ignorada — "Antônio" ≡ "antonio" ≡ "ANTONIO".
 * Usada em TODAS as buscas de nome do sistema (frontend).
 */
export function normalizarTexto(s: string): string {
  return (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Comparação alfabética de nomes ignorando acentos e caixa — usada para ordenar
 * listas (ex.: /contatos em ordem alfabética).
 */
export function compararNome(a: string, b: string): number {
  const na = normalizarTexto(a)
  const nb = normalizarTexto(b)
  if (na < nb) return -1
  if (na > nb) return 1
  return 0
}
