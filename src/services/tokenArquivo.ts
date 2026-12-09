// ============================================================================
// R20 · D16 — TOKEN DE ARQUIVO DO POCKETBASE PARA MÍDIA DE /conversas.
// ============================================================================
// A migration 0163 fechou a leitura de whatsapp_media_files para usuários
// autenticados. O binário é consumido por URL direta (<img src>, <audio src>,
// <a download>), que não manda header Authorization — então a URL precisa do
// TOKEN DE ARQUIVO como query param `token=` (o PocketBase aceita o token da
// rota POST api/files/token como credencial na rota /api/files/...).
//
// Cache: o token vale por alguns minutos; guardamos o valor com o instante em
// que foi emitido e renovamos 1 minuto antes de expirar. Em novo login /
// logout (authStore.onChange) o cache é descartado e o próximo pedido busca
// um token novo, da sessão do momento. Chamadas concorrentes compartilham a
// mesma promessa (uma única ida à rede).
// ============================================================================
import pb from '@/lib/pocketbase/client'

/** Duração informada pelo PocketBase para o token de arquivo (segundos). */
const DURACAO_PADRAO_SEG = 180
/** Margem de segurança antes de considerar o token vencido (ms). */
const MARGEM_MS = 60_000

let cache: { token: string; expiraEm: number } | null = null
let emVoo: Promise<string> | null = null

// Novo login / logout / troca de sessão: descarta o token em cache.
pb.authStore.onChange(() => {
  cache = null
  emVoo = null
})

/**
 * Devolve o token de arquivo da sessão corrente (buscando na rede se
 * necessário). Sem sessão válida devolve '' — a URL sai sem ?token= e o
 * PocketBase nega (404/403), como a regra da coleção exige.
 */
export async function obterTokenArquivo(): Promise<string> {
  if (!pb.authStore.isValid) return ''
  const agora = Date.now()
  if (cache && agora < cache.expiraEm) return cache.token
  if (emVoo) return emVoo
  emVoo = pb.files
    .getToken()
    .then((token: string) => {
      if (!token) {
        cache = null
        return ''
      }
      // O SDK guarda a duração real em authTokenDuration (segundos).
      const seg =
        (pb.files as unknown as { authTokenDuration?: number }).authTokenDuration ||
        DURACAO_PADRAO_SEG
      cache = { token, expiraEm: Date.now() + seg * 1000 - MARGEM_MS }
      return token
    })
    .finally(() => {
      emVoo = null
    })
  return emVoo
}

/**
 * Anexa `token=<token de arquivo>` a uma URL de arquivo do PocketBase,
 * apenas quando há token (sessão autenticada). Idempotente: se a URL já
 * traz ?token=, não duplica.
 */
export async function urlComTokenArquivo(url: string): Promise<string> {
  if (!url) return url
  if (url.startsWith('http') && !url.startsWith(pb.baseUrl)) return url
  if (url.includes('token=')) return url
  const token = await obterTokenArquivo()
  if (!token) return url
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
}
