import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'

/**
 * Painel de diagnóstico do backend do preview.
 *
 * Mostra, em tempo de execução, QUAL URL o build do preview está usando
 * (injetada em build time via VITE_POCKETBASE_URL) e se o PocketBase dessa
 * URL responde ao health check. Serve de prova viva de que o valor do
 * .env está realmente injetado no bundle servido pelo preview.
 */
export function DiagnosticoBackend() {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState<'carregando' | 'ok' | 'erro' | 'idle'>('idle')

  const verificar = useCallback(async () => {
    setStatus('carregando')
    try {
      await pb.health.check()
      setStatus('ok')
    } catch {
      setStatus('erro')
    }
  }, [])

  useEffect(() => {
    setUrl(pb.baseUrl)
    verificar()
  }, [verificar])

  return (
    <div className="space-y-2 rounded-md border p-4 text-sm">
      <div>
        <span className="font-medium">VITE_POCKETBASE_URL em runtime:</span>{' '}
        <code className="break-all rounded bg-muted px-1 py-0.5">{url || '(vazia)'}</code>
      </div>
      <div>
        <span className="font-medium">Health check do PocketBase:</span>{' '}
        {status === 'carregando' && <span>verificando…</span>}
        {status === 'ok' && <span className="text-green-600">ok</span>}
        {status === 'erro' && <span className="text-red-600">falhou</span>}
        {status === 'idle' && <span>—</span>}
      </div>
      <button type="button" onClick={verificar} className="rounded border px-2 py-1 text-xs">
        Verificar novamente
      </button>
    </div>
  )
}
