// ============================================================================
// BLOCO 2 — COLEÇÕES (Painel técnico)
// ============================================================================
// Recebe as contagens prontas do hook de servidor via props (colecoes) e NÃO
// dispara leitura própria: quem carrega é Tecnico.tsx. Selo de estado vem do
// catálogo (catalogoColecoes.ts); nome fora do catálogo fica como
// NÃO CATALOGADA. Total não medido aparece em cinza.
// ============================================================================

import { COLECOES, type EstadoColecao } from '@/pages/configuracoes/tecnico/catalogoColecoes'
import type { ContagemColecaoServidor } from '@/services/tecnico'

interface Props {
  colecoes: ContagemColecaoServidor[]
}

const classeSelo: Record<EstadoColecao, string> = {
  ATIVO: 'border-teal-200 bg-teal-50 text-teal-700',
  RESERVA: 'border-slate-200 bg-slate-100 text-slate-600',
  LIXO: 'border-red-200 bg-red-50 text-red-700',
  INDEFINIDO: 'border-amber-200 bg-amber-50 text-amber-800',
}

const classeNaoCatalogada = 'border-slate-300 bg-white text-slate-500'

export default function BlocoColecoes({ colecoes }: Props) {
  const comRegistros = colecoes.filter((c) => (c.total ?? 0) > 0).length
  const semRegistros = colecoes.filter((c) => c.total === 0).length
  const naoMedidas = colecoes.filter((c) => c.total == null).length
  const resumo = `${colecoes.length} coleções · ${comRegistros} com registros · ${semRegistros} sem registros · ${naoMedidas} não medidas`

  return (
    <section aria-labelledby="bloco-colecoes-titulo" className="space-y-3">
      <h2 id="bloco-colecoes-titulo" className="text-base font-bold text-slate-900">
        Coleções
      </h2>

      <p className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
        {resumo}
      </p>

      <p className="text-xs text-slate-500">Contagem total do banco, feita no servidor.</p>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {colecoes.map((c) => {
          const catalogo = COLECOES.find((k) => k.nome === c.nome)
          const estado = catalogo?.estado ?? null
          return (
            <div key={c.nome} className="flex items-start justify-between gap-4 p-4">
              <div className="min-w-0">
                <p className="font-mono text-sm text-slate-900 break-all">{c.nome}</p>
                {catalogo?.nota && <p className="mt-0.5 text-xs text-slate-400">{catalogo.nota}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-3 pt-0.5">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    estado ? classeSelo[estado] : classeNaoCatalogada
                  }`}
                >
                  {estado ?? 'NÃO CATALOGADA'}
                </span>
                <span
                  className={`font-mono text-sm min-w-[5rem] text-right ${
                    c.total == null ? 'text-slate-400' : 'text-slate-900'
                  }`}
                >
                  {c.total == null ? 'não medido' : String(c.total)}
                </span>
              </div>
            </div>
          )
        })}
        {colecoes.length === 0 && (
          <div className="p-4 text-sm text-slate-500">Nenhuma coleção devolvida pela rota.</div>
        )}
      </div>
    </section>
  )
}
