/**
 * Datas nas bolhas de mensagem (tela de conversa, /conversas) — ponto 1 da
 * entrega: marcador central de dia estilo WhatsApp e data+hora dentro da bolha.
 * Regras:
 *  - Marcador central ("Hoje", "Ontem" ou "23/11/2026") quando o DIA muda entre
 *    mensagens consecutivas — e também antes da primeira mensagem visível.
 *  - Dentro da bolha: data+hora em fonte reduzida ("23/11/2026 09:42") junto
 *    com o nome do operador — a bolha tem largura mínima para nunca quebrar
 *    essa linha.
 *  - Notas de sistema continuam como estavam (centradas, sem bolha de fala).
 */
import type { ConversaMensagem } from './conversasUtils'

/** "23/11/2026" — data no padrão brasileiro (fuso local). */
export function dataCurta(iso?: string): string {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  } catch {
    return ''
  }
}

/** "09:42" — hora no padrão brasileiro (fuso local). */
export function horaCurta(iso?: string): string {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

/** "23/11/2026 09:42" — data+hora dentro da bolha (fonte reduzida). */
export function dataHoraBolha(iso?: string): string {
  const d = dataCurta(iso)
  const h = horaCurta(iso)
  return d && h ? `${d} ${h}` : d || h
}

/** Chave do DIA (AAAA-M-D local) — duas mensagens no mesmo dia dividem marcador. */
function chaveDia(iso?: string): string {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
  } catch {
    return ''
  }
}

/** "Hoje", "Ontem" ou "23/11/2026" — rótulo do marcador central de dia. */
export function rotuloDeDia(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const hoje = new Date()
  const ontem = new Date()
  ontem.setDate(ontem.getDate() - 1)
  const mesmoDia = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  if (mesmoDia(d, hoje)) return 'Hoje'
  if (mesmoDia(d, ontem)) return 'Ontem'
  return dataCurta(iso)
}

/** Deve aparecer marcador de dia antes da mensagem `m` (índice i)? true para
 *  a primeira mensagem visível e sempre que o dia muda em relação à anterior. */
export function mudaDia(mensagens: ConversaMensagem[], i: number): boolean {
  const atual = mensagens[i]?.timestamp
  if (!atual) return false
  if (i === 0) return true
  const anterior = mensagens[i - 1]?.timestamp
  if (!anterior) return true
  return chaveDia(anterior) !== chaveDia(atual)
}
