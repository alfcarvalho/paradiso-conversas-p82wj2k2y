import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Loader2, User } from 'lucide-react'
import { dealService } from '@/services/crm'
import type { Deal } from '@/types/crm'
import { WhatsAppConversa } from './conversasUtils'
import { ChipTag } from './ChipTag'
import { TAG_FUNDADORA, type TagCompleta } from '@/services/tagsAutomaticas'

interface PainelContatoProps {
  conversa: WhatsAppConversa
  /** Tags da conversa (automáticas + manuais) — PainelContato mostra com tier. */
  tagsDe?: (
    c: Pick<WhatsAppConversa, 'deal' | 'phone_number' | 'ad_id' | 'ctwa_clid'>,
  ) => TagCompleta[]
}

/** Rótulo legível da etapa do aluno (grade) do deal. */
function rotuloEtapa(grade?: string): string {
  if (!grade) return '—'
  if (grade.startsWith('fund')) return `Fundamental ${grade.replace('fund', '')}`
  return grade
}

/**
 * Painel do contato dentro da janela de conversa: dados da família vindos do
 * deal relacionado (nome do responsável, aluno, etapa, telefone) + link
 * "Abrir negócio" para o pipeline.
 */
export function PainelContato({ conversa, tagsDe }: PainelContatoProps) {
  const tags = tagsDe ? tagsDe(conversa) : []
  const fundadora = tags.find((t) => t.nome === TAG_FUNDADORA)
  const [deal, setDeal] = useState<Deal | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState(false)

  const dealId = conversa.deal

  useEffect(() => {
    setDeal(null)
    setErro(false)
    if (!dealId) return
    setCarregando(true)
    dealService
      .getDeal(dealId)
      .then(setDeal)
      .catch(() => setErro(true))
      .finally(() => setCarregando(false))
  }, [dealId])

  if (!dealId) {
    return (
      <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-slate-500">
        <User className="h-6 w-6 text-slate-300" />
        {/* Nome completo casado pelo telefone (useNomesContatos), quando houver. */}
        {conversa.contato_nome ? (
          <span className="text-sm font-semibold text-slate-800">{conversa.contato_nome}</span>
        ) : null}
        Sem negócio vinculado a esta conversa.
      </div>
    )
  }

  if (carregando) {
    return (
      <div className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando contato…
      </div>
    )
  }

  if (erro || !deal) {
    return (
      <div className="p-6 text-center text-sm text-slate-500">
        Não foi possível carregar os dados do negócio.
      </div>
    )
  }

  const linhas: { rotulo: string; valor: string }[] = [
    { rotulo: 'Responsável', valor: deal.contact_name || deal.title || '—' },
    { rotulo: 'Aluno', valor: deal.child_name || '—' },
    { rotulo: 'Etapa', valor: rotuloEtapa(deal.grade) },
    { rotulo: 'Telefone', valor: deal.contact_phone || conversa.phone_number },
  ]

  return (
    <div className="space-y-3 p-4">
      {(tags.length > 0 || fundadora) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {fundadora && <ChipTag tag={fundadora} comTier />}
          {tags
            .filter((t) => t !== fundadora)
            .map((t) => (
              <ChipTag key={t.nome} tag={t} comTier={false} />
            ))}
        </div>
      )}
      <div className="rounded-lg border border-teal-100 bg-teal-50 p-3">
        <div className="text-xs font-medium uppercase tracking-wide text-teal-700">
          {deal.expand?.stage?.name || 'Funil'}
        </div>
        <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">{deal.title}</div>
      </div>

      <dl className="space-y-2.5">
        {linhas.map((l) => (
          <div key={l.rotulo}>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              {l.rotulo}
            </dt>
            <dd className="text-sm text-slate-800">{l.valor}</dd>
          </div>
        ))}
      </dl>

      <Link
        to={`/pipeline?deal=${deal.id}`}
        className="flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-700"
      >
        <ExternalLink className="h-4 w-4" />
        Abrir negócio
      </Link>
    </div>
  )
}
