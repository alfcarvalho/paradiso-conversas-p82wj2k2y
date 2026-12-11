/**
 * R24 · D37/D38 — REPARO DE DATA DAS BOLHAS DE MÍDIA, fonte única do histórico.
 *
 * Extraído de JanelaConversa.tsx (R22 · D36/D37): o reparo vivia dentro da
 * renderização, enquanto `mudaDia` seguia recebendo a lista original — a bolha
 * de mídia sem `timestamp` quebrava o agrupamento de dia (chaveDia('') !==
 * chaveDia(data)) e inseria um separador de dia indevido logo após a bolha
 * (caso do PDF enviado à Caroline).
 *
 * Aqui o reparo acontece UMA única vez, no TOPO: `useHistoricoReparado` monta a
 * lista reparada ANTES de qualquer uso — a MESMA lista alimenta a renderização
 * das bolhas, a decisão do separador (mudaDia) e o scroll. Nenhum componente
 * repara por conta própria depois.
 *
 * Consulta à coleção de mídia: UMA por abertura de conversa (batch
 * pb.collection('whatsapp_media_files').getFullList({ filter: 'id in ...' })),
 * nunca uma por bolha (D38). Nenhum dado é regravado — tudo em memória.
 */
import { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import type { ConversaMensagem } from './conversasUtils'

/** Timestamp ISO da própria bolha (campo legado `ts`, do envio de mídia). */
function tsLegadoDaBolha(m: ConversaMensagem): string {
  return ((m as { ts?: string }).ts || '').replace(' ', 'T')
}

/** Timestamp ISO do registro de mídia (`created`, fallback `updated`). */
function tsDoRegistroMidia(reg: { created?: string; updated?: string }): string {
  return (reg.created || reg.updated || '').replace(' ', 'T')
}

/**
 * Reparo em memória: cada bolha de mídia SEM timestamp recebe a data do campo
 * legado `ts`, ou a data consultada no registro de mídia. Bolhas de texto e
 * bolhas de mídia que já têm data voltam intocadas. A lista que sai daqui é a
 * única fonte de datas da janela — renderização, mudaDia e scroll leem a mesma
 * lista.
 */
function repararDatas(
  mensagens: ConversaMensagem[],
  datasMidia: Record<string, string>,
): ConversaMensagem[] {
  return mensagens.map((m) => {
    if (!m.kind || m.timestamp) return m
    const ts = tsLegadoDaBolha(m) || (m.media_id ? datasMidia[m.media_id] || '' : '')
    return ts ? { ...m, timestamp: ts } : m
  })
}

/**
 * Lista de mensagens com a data das bolhas de mídia reparada, pronta para
 * renderização E para mudaDia. O estado das datas resolvidas vive AQUI dentro:
 * a consulta batch roda uma vez por conjunto de media_id ainda sem data, e a
 * lista reparada só é remontada (useMemo) quando o histórico ou as datas mudam.
 */
export function useHistoricoReparado(mensagens: ConversaMensagem[]): ConversaMensagem[] {
  const [datasMidia, setDatasMidia] = useState<Record<string, string>>({})

  // media_id distintos de bolhas de mídia SEM data e ainda sem data conhecida.
  // `mensagens` é recriada a cada render (lerHistorico), por isso o efeito
  // dispara pela CHAVE dos ids faltantes, não pela lista em si.
  const idsFaltantes = useMemo(
    () =>
      Array.from(
        new Set(
          mensagens
            .filter((m) => m.kind && !m.timestamp && m.media_id)
            .filter((m) => !Object.prototype.hasOwnProperty.call(datasMidia, m.media_id))
            .map((m) => m.media_id as string),
        ),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mensagens.map((m) => `${m.kind || ''}|${m.timestamp || ''}|${m.media_id || ''}`).join(';')],
  )
  const chaveFaltantes = idsFaltantes.join(',')

  useEffect(() => {
    if (idsFaltantes.length === 0) return
    let vivo = true
    const filtro = idsFaltantes.map((id) => `id='${id}'`).join(' || ')
    pb.collection('whatsapp_media_files')
      .getFullList({ filter: filtro, batch: 10, requestKey: null })
      .then((regs) => {
        if (!vivo) return
        const novas: Record<string, string> = {}
        for (const reg of regs) {
          const ts = tsDoRegistroMidia(reg as { created?: string; updated?: string })
          if (ts) novas[reg.id] = ts
        }
        setDatasMidia((atual) => ({ ...atual, ...novas }))
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveFaltantes])

  return useMemo(() => repararDatas(mensagens, datasMidia), [mensagens, datasMidia])
}
