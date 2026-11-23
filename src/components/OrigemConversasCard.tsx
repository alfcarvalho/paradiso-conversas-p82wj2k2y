import React, { useEffect, useMemo, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { whatsappOfficialService } from '@/services/crm'
import { useAuth } from '@/context/AuthContext'
import type { WhatsAppConversation } from '@/types/crm'

export interface OrigemConversasData {
  total: number
  anuncio: number
  organico: number
  refAnuncio: string
}

/** Origem das conversas de WhatsApp nos últimos 7 dias (anúncio vs. orgânico). */
export const useOrigemConversas = (): OrigemConversasData => {
  const { team } = useAuth()
  const [convs, setConvs] = useState<WhatsAppConversation[]>([])

  useEffect(() => {
    if (!team) return
    let vivo = true
    whatsappOfficialService
      .getConversationsByTeam(team.id)
      .then((cs) => {
        if (vivo) setConvs(cs)
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [team])

  return useMemo(() => {
    const sete = Date.now() - 7 * 24 * 60 * 60 * 1000
    let anuncio = 0
    let organico = 0
    const refs: string[] = []

    for (const c of convs) {
      // Criada nos últimos 7 dias.
      const t = new Date(c.created || '').getTime()
      if (!(t >= sete)) continue
      const temAnuncio = Boolean(c.ad_id || c.ad_headline || c.ad_ref || c.ctwa_clid)
      if (temAnuncio) {
        anuncio++
        const ref = c.ad_headline || c.ad_ref || c.ad_id || c.ctwa_clid || ''
        if (ref && refs.indexOf(ref) === -1) refs.push(ref)
      } else {
        organico++
      }
    }

    return {
      total: anuncio + organico,
      anuncio,
      organico,
      refAnuncio: refs.slice(0, 1).join(', '),
    }
  }, [convs])
}

/**
 * Card "Origem das conversas (7 dias)" — Painel (/dashboard), pt-BR, visual
 * navy/teal consistente com os demais cards.
 * Conversas com ad_ref/ad_id/ad_headline/ctwa_clid contam como anúncio
 * (mostrando a ref da campanha quando houver); as demais, orgânico/direto.
 */
export const OrigemConversasCard: React.FC = () => {
  const dados = useOrigemConversas()
  const max = Math.max(1, dados.anuncio, dados.organico)

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4 h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-teal-600" />
            <span>Origem das conversas (7 dias)</span>
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            De onde vieram as conversas de WhatsApp da semana
          </p>
        </div>
        <Link to="/conversas">
          <span className="text-xs font-semibold text-teal-600 hover:text-teal-700 cursor-pointer">
            Ver inbox →
          </span>
        </Link>
      </div>

      <div className="space-y-3 pt-1">
        <div className="space-y-1 text-xs">
          <div className="flex items-center justify-between font-medium">
            <span className="text-slate-800 font-semibold">
              Anúncio
              {dados.refAnuncio && (
                <span className="ml-2 text-[10px] font-normal text-slate-500 truncate inline-block max-w-[160px] align-middle">
                  {dados.refAnuncio}
                </span>
              )}
            </span>
            <span className="text-slate-600">
              <strong>{dados.anuncio}</strong> de {dados.total}
            </span>
          </div>
          <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-slate-900 rounded-full transition-all duration-500"
              style={{ width: `${(dados.anuncio / max) * 100}%` }}
            />
          </div>
        </div>

        <div className="space-y-1 text-xs">
          <div className="flex items-center justify-between font-medium">
            <span className="text-slate-800 font-semibold">Orgânico / direto</span>
            <span className="text-slate-600">
              <strong>{dados.organico}</strong> de {dados.total}
            </span>
          </div>
          <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 rounded-full transition-all duration-500"
              style={{ width: `${(dados.organico / max) * 100}%` }}
            />
          </div>
        </div>

        {dados.total === 0 && (
          <p className="text-[11px] text-slate-400 pt-1">Nenhuma conversa nos últimos 7 dias.</p>
        )}
      </div>
    </div>
  )
}
