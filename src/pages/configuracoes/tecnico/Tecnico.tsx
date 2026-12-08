import { useCallback, useEffect, useRef, useState } from 'react'
import BlocoIdentificacao from '@/pages/configuracoes/tecnico/BlocoIdentificacao'
import BlocoEscolas from '@/pages/configuracoes/tecnico/BlocoEscolas'
import BlocoColecoes from '@/pages/configuracoes/tecnico/BlocoColecoes'
import BlocoReconciliacao from '@/pages/configuracoes/tecnico/BlocoReconciliacao'
import BlocoInvisiveis from '@/pages/configuracoes/tecnico/BlocoInvisiveis'
import BlocoCarga from '@/pages/configuracoes/tecnico/BlocoCarga'
import BlocoBackup from '@/pages/configuracoes/tecnico/BlocoBackup'
import BlocoPublicacao from '@/pages/configuracoes/tecnico/BlocoPublicacao'
import { DiagnosticoBackend } from '@/components/DiagnosticoBackend'
import { lerContagens, type ContagensServidor } from '@/services/tecnico'

const FUSO = 'America/Sao_Paulo'

const carimboDe = (iso: string | null): string => {
  if (!iso) return 'leitura ainda não feita'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return 'leitura ainda não feita'
  return `Leitura em ${d.toLocaleString('pt-BR', {
    timeZone: FUSO,
    dateStyle: 'short',
    timeStyle: 'short',
  })} (UTC-3)`
}

export default function Tecnico() {
  const [carregando, setCarregando] = useState(true)
  const [dados, setDados] = useState<ContagensServidor | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [fallback, setFallback] = useState<string | null>(null)
  const raizRef = useRef<HTMLDivElement>(null)

  const ler = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    const r = await lerContagens()
    if (r.ok) {
      setDados(r)
    } else {
      setDados(null)
      setErro(r.erro ?? 'erro desconhecido')
    }
    setCarregando(false)
  }, [])

  useEffect(() => {
    void ler()
  }, [ler])

  const copiarResumo = async () => {
    const raiz = raizRef.current
    if (!raiz) return
    const partes: string[] = []
    const elementos = raiz.querySelectorAll<HTMLElement>('[data-resumo="1"]')
    for (const el of Array.from(elementos)) {
      // Da lista de backups entra apenas a linha "N backups · mais recente em
      // ..." — extraída do próprio DOM do card (CardBackups não é alterado).
      if (el.dataset.resumoBackups === 'excluir') {
        const itens = el.querySelectorAll('li')
        if (itens.length > 0) {
          const textoPrimeiro = (itens[0].textContent ?? '').replace(/\s+/g, ' ').trim()
          partes.push(`${itens.length} backups · mais recente em ${textoPrimeiro}`)
        } else {
          const nenhum = (el.textContent ?? '').includes('Nenhum backup encontrado')
          partes.push(nenhum ? '0 backups' : 'backups: não medido')
        }
        continue
      }
      const texto = (el.textContent ?? '')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim()
      if (!texto) continue
      partes.push(texto)
    }
    const resumo = partes.join('\n\n')
    try {
      await navigator.clipboard.writeText(resumo)
      setCopiado(true)
      setFallback(null)
      setTimeout(() => setCopiado(false), 4000)
    } catch (_) {
      setFallback(resumo)
      setCopiado(false)
    }
  }

  return (
    <div ref={raizRef} className="p-4 md:p-6 space-y-6 max-w-4xl">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Painel técnico</h1>
          <p className="text-xs text-slate-500">
            Esta tela reúne desenvolvimento, migração, carga, backup e diagnóstico. Não deve ser
            usada na rotina de secretaria.
          </p>
        </div>
        <p className="text-xs text-slate-500 font-mono">
          {new Date().toLocaleString('pt-BR', {
            timeZone: FUSO,
            dateStyle: 'short',
            timeStyle: 'short',
          })}{' '}
          (UTC-3)
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void ler()}
          disabled={carregando}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {carregando ? 'Atualizando…' : 'Atualizar tudo'}
        </button>
        <span className="text-xs text-slate-500">{carimboDe(dados?.lidoEm ?? null)}</span>
        <button
          type="button"
          onClick={() => void copiarResumo()}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {copiado ? 'Copiado!' : 'Copiar resumo'}
        </button>
      </div>

      {carregando && (
        <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600">
          Lendo contagens…
        </p>
      )}

      {!carregando && erro && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          Erro ao ler contagens: {erro}
        </div>
      )}

      {!carregando && !erro && dados && (
        <>
          <BlocoIdentificacao />

          <DiagnosticoBackend />

          <div data-resumo="1">
            <BlocoEscolas dados={dados} />
          </div>

          <div data-resumo="1">
            <BlocoColecoes colecoes={dados.colecoes} />
          </div>

          <div data-resumo="1">
            <BlocoReconciliacao />
          </div>

          <div data-resumo="1">
            <BlocoInvisiveis />
          </div>

          <div data-resumo="1">
            <BlocoCarga />
          </div>

          <div data-resumo="1" data-resumoBackups="excluir">
            <BlocoBackup />
          </div>

          <div data-resumo="1">
            <BlocoPublicacao />
          </div>
        </>
      )}

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        O card de saúde compara uma constante digitada à mão com a versão do backend. Por isso ele
        não é evidência de publicação dessincronizada.
      </div>

      {fallback && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
          <p className="text-xs text-amber-900">A cópia automática falhou. Selecione e copie:</p>
          <textarea
            aria-label="Resumo do painel para copiar manualmente"
            readOnly
            value={fallback}
            onFocus={(e) => e.currentTarget.select()}
            autoFocus
            className="w-full h-64 rounded-md border border-amber-300 bg-white p-2 font-mono text-xs text-slate-800"
          />
        </div>
      )}
    </div>
  )
}
