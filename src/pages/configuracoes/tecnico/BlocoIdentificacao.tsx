import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { VERSAO_FRONTEND } from '@/lib/versao'

/** Fuso fixo do painel: UTC-3 (America/Sao_Paulo, sem horário de verão). */
const FUSO = 'America/Sao_Paulo'

const formatarAgora = (d: Date): string =>
  d.toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'medium' })

/** Mesma rota e mesmo campo que o card "Saúde da publicação" usa (CardSaudePublicacao.tsx:96-97). */
const ROTA_ESTADO = '/backend/v1/r4/contacts/estado'

export default function BlocoIdentificacao() {
  const [consultadoEm] = useState(() => new Date())
  const [versaoBackend, setVersaoBackend] = useState<string | null>(null)
  const [dataBackend, setDataBackend] = useState('')

  useEffect(() => {
    let cancelado = false
    const buscar = async () => {
      try {
        const resp = await fetch(`${pb.baseUrl}${ROTA_ESTADO}`, {
          method: 'GET',
          headers: { Authorization: pb.authStore.token },
        })
        if (!resp.ok) throw new Error(String(resp.status))
        const json = await resp.json()
        const versao = typeof json?.versao_hook === 'string' ? json.versao_hook : ''
        if (!cancelado) {
          setVersaoBackend(versao || 'indisponível')
          setDataBackend(formatarAgora(new Date()))
        }
      } catch (_) {
        if (!cancelado) {
          setVersaoBackend('indisponível')
          setDataBackend(formatarAgora(new Date()))
        }
      }
    }
    buscar()
    return () => {
      cancelado = true
    }
  }, [])

  // As duas linhas seguintes medem coisas diferentes: a constante VERSAO_FRONTEND
  // é digitada à mão em src/lib/versao.ts (não sai do build); versao_hook é a
  // versão do hook R4/R5 de contacts em execução no servidor. Compará-las como
  // se fossem a mesma escala é o defeito que o card de saúde tinha — aqui a
  // comparação fica declarada como "não aplicável" (REGRAS §13).
  const linhas: { rotulo: string; valor: string; lidoEm: string; detalhe?: string }[] = [
    {
      rotulo: 'Versão do frontend (build)',
      valor: VERSAO_FRONTEND,
      lidoEm: formatarAgora(consultadoEm),
      detalhe:
        'Valor ainda vem de src/lib/versao.ts (digitação manual) — o define do Vite é arquivo gerenciado pela plataforma e não aceita __BUILD_VERSION__.',
    },
    {
      rotulo: 'Versão do hook de contacts',
      valor: versaoBackend ?? 'consultando…',
      lidoEm: dataBackend || formatarAgora(consultadoEm),
      detalhe: ROTA_ESTADO,
    },
    {
      rotulo: 'Comparação entre versões',
      valor: 'não aplicável',
      lidoEm: formatarAgora(consultadoEm),
      detalhe:
        'As duas linhas acima medem coisas diferentes. A versão publicada é a do build no Skip.',
    },
    {
      rotulo: 'Ambiente (URL do PocketBase)',
      valor: pb.baseUrl,
      lidoEm: formatarAgora(consultadoEm),
    },
    {
      rotulo: 'Data e hora desta consulta (UTC-3)',
      valor: formatarAgora(consultadoEm),
      lidoEm: formatarAgora(consultadoEm),
    },
    {
      rotulo: 'Regras (docs/REGRAS.md)',
      valor: 'v1.5.3',
      lidoEm: formatarAgora(consultadoEm),
    },
  ]

  return (
    <section aria-labelledby="bloco-identificacao-titulo" className="space-y-3">
      <h2 id="bloco-identificacao-titulo" className="text-base font-bold text-slate-900">
        Identificação e versão
      </h2>
      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {linhas.map((l) => (
          <div key={l.rotulo} className="flex items-start justify-between gap-4 p-4">
            <p className="text-sm text-slate-500">{l.rotulo}</p>
            <div className="text-right min-w-0">
              <p className="font-mono text-sm text-slate-900 break-all">{l.valor}</p>
              {l.detalhe && <p className="text-xs text-slate-400">{l.detalhe}</p>}
              <p className="text-xs text-slate-400">lido em {l.lidoEm}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
