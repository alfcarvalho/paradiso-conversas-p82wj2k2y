import React, { useMemo, useState } from 'react'
import { GraduationCap, Check } from 'lucide-react'

import { cn } from '@/lib/utils'
import { SCHOOL_GRADES } from '@/types/crm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/**
 * Escolha de série/ano.
 *
 * POR QUE ESTE COMPONENTE EXISTE
 *
 * A série é o campo com mais opções do sistema: 17 (Infantil 1 a 3ª série do
 * EM). Ela estava num seletor suspenso em SEIS telas — e num seletor de 8
 * linhas visíveis a pessoa via metade das opções e precisava rolar uma lista
 * minúscula para achar a certa, com o menu ainda podendo sair da tela.
 *
 * Aqui a escolha abre uma janela com todas as séries visíveis de uma vez, em
 * grade e separadas por segmento. Duas consequências práticas:
 *   - a pessoa VÊ todas as opções, sem rolar;
 *   - o alvo do clique é maior que uma linha de menu, o que importa em celular
 *     e para quem não tem tela grande.
 *
 * Só aparece o segmento que tem série: escola que não tem Ensino Médio não vê
 * um grupo "Médio" vazio.
 */

type Segmento = 'Infantil' | 'Fundamental 1' | 'Fundamental 2' | 'Médio'

const SEGMENTOS: { nome: Segmento; curto: string }[] = [
  { nome: 'Infantil', curto: 'Infantil' },
  { nome: 'Fundamental 1', curto: 'Fund. 1' },
  { nome: 'Fundamental 2', curto: 'Fund. 2' },
  { nome: 'Médio', curto: 'Médio' },
]

/**
 * A que segmento a série pertence.
 *
 * Aceita o padrão do sistema ("Infantil 3", "7º Ano") e também os nomes que a
 * escola cadastra por conta própria ("Maternal II", "Berçário", "Pré I"), para
 * não jogar a série da escola num segmento errado.
 */
export function segmentoDaSerie(serie: string): Segmento {
  const s = (serie || '').trim()
  if (/^infantil|maternal|ber[cç]|^pr[eé]\b/i.test(s)) return 'Infantil'
  if (/ensino\s*m[eé]dio|e\.?m\.?\b|[1-3]\s*[ªº]\s*s[eé]rie\s*(do\s*)?m/i.test(s)) return 'Médio'
  if (/^[6-9]\s*[ºª°]?\s*ano|^2[ªº]\s*s[eé]rie\s*(do\s*)?f/i.test(s)) return 'Fundamental 2'
  if (/^[1-5]\s*[ºª°]?\s*ano|^1[ªº]\s*s[eé]rie\s*(do\s*)?f/i.test(s)) return 'Fundamental 1'
  // "1ª Série EM", "2ª série", "3ª série" caem aqui pelo número.
  const m = s.match(/^([1-3])\s*[ªº]/)
  if (m) return 'Médio'
  return 'Fundamental 1'
}

const ORDEM_SEGMENTO: Record<Segmento, number> = {
  Infantil: 1,
  'Fundamental 1': 2,
  'Fundamental 2': 3,
  Médio: 4,
}

/** Ordena séries na ordem pedagógica, não alfabética (1º antes de 6º). */
export function ordemDaSerie(serie: string): number {
  const s = (serie || '').toLowerCase()
  const seg = ORDEM_SEGMENTO[segmentoDaSerie(serie)] * 1000
  if (/ber[cç]/.test(s)) return seg + 1
  if (/maternal/.test(s)) return seg + (/ii|2/.test(s) ? 3 : 2)
  if (/^pr[eé]/.test(s)) return seg + (/ii|2/.test(s) ? 5 : 4)
  const m = (serie || '').match(/(\d+)/)
  return seg + (m ? parseInt(m[1], 10) : 9)
}

/** Agrupa as séries por segmento, mantendo a ordem pedagógica. */
export function agruparSeries(series: string[]) {
  const unicas = Array.from(new Set((series || []).filter(Boolean)))
  unicas.sort((a, b) => ordemDaSerie(a) - ordemDaSerie(b))
  return SEGMENTOS.map((seg) => ({
    ...seg,
    series: unicas.filter((s) => segmentoDaSerie(s) === seg.nome),
  })).filter((g) => g.series.length > 0)
}

interface GradePickerProps {
  /** Série selecionada (texto, como fica gravado no banco). */
  value?: string
  onChange: (serie: string) => void
  /** Série recomendada pela idade, para destacar como sugestão. */
  sugerida?: string
  /** Séries da escola. Se vazio, usa a lista padrão. */
  grades?: { name: string }[]
  /** Permite limpar (usado em filtros, com "Todas as séries"). */
  permitirVazio?: boolean
  placeholder?: string
  className?: string
  triggerClassName?: string
  disabled?: boolean
}

export const GradePicker: React.FC<GradePickerProps> = ({
  value,
  onChange,
  sugerida,
  grades,
  permitirVazio = false,
  placeholder = 'Selecione a série',
  className,
  triggerClassName,
  disabled,
}) => {
  const [aberto, setAberto] = useState(false)
  const [aba, setAba] = useState<Segmento | 'todas'>('todas')

  const lista = useMemo(() => {
    const bruto = grades && grades.length > 0 ? grades.map((g) => g.name) : [...SCHOOL_GRADES]
    return Array.from(new Set(bruto.filter(Boolean))).sort(
      (a, b) => ordemDaSerie(a) - ordemDaSerie(b),
    )
  }, [grades])

  const segmentosPresentes = useMemo(() => agruparSeries(lista), [lista])

  const visiveis = useMemo(() => {
    if (aba === 'todas') return lista
    return lista.filter((s) => segmentoDaSerie(s) === aba)
  }, [lista, aba])

  const escolher = (serie: string) => {
    onChange(serie)
    setAberto(false)
  }

  const textoAtual = value && value.trim() ? value : permitirVazio ? 'Todas as séries' : placeholder

  return (
    <div className={className}>
      <Select
        value={value || (permitirVazio ? 'all' : '')}
        onValueChange={(v) => {
          if (v === 'all') {
            onChange('')
            return
          }
          if (v === '__abrir__') {
            setAba('todas')
            setAberto(true)
            return
          }
          onChange(v)
        }}
        disabled={disabled}
      >
        <SelectTrigger className={cn('text-xs', triggerClassName)}>
          <SelectValue placeholder={placeholder}>{textoAtual}</SelectValue>
        </SelectTrigger>
        <SelectContent className="max-h-56">
          {permitirVazio && <SelectItem value="all">Todas as séries</SelectItem>}

          {/* Atalho para a janela: o seletor continua sendo o campo na tela,
              mas a escolha acontece onde todas as opções cabem. */}
          <SelectItem value="__abrir__" className="font-semibold text-teal-800">
            <span className="flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5" />
              Escolher série…
            </span>
          </SelectItem>

          {value && lista.indexOf(value) !== -1 && (
            <SelectItem value={value}>
              <span className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-teal-600" />
                {value}
              </span>
            </SelectItem>
          )}
        </SelectContent>
      </Select>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-teal-600" />
              Escolher a série
            </DialogTitle>
          </DialogHeader>

          {/* Abas por segmento: evita uma lista única de 17 itens sem
              referência. "Todas" mostra tudo de uma vez para quem já sabe. */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setAba('todas')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors',
                aba === 'todas'
                  ? 'bg-teal-600 text-white border-teal-600'
                  : 'bg-white text-slate-600 border-[#E5E9F0] hover:bg-slate-50',
              )}
            >
              Todas ({lista.length})
            </button>
            {segmentosPresentes.map((seg) => (
              <button
                key={seg.nome}
                type="button"
                onClick={() => setAba(seg.nome)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors',
                  aba === seg.nome
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-white text-slate-600 border-[#E5E9F0] hover:bg-slate-50',
                )}
              >
                {seg.curto}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[45vh] overflow-y-auto overscroll-contain pr-1">
            {visiveis.map((serie) => {
              const ativa = serie === value
              const ehSugerida = Boolean(sugerida) && serie === sugerida && !ativa
              return (
                <button
                  key={serie}
                  type="button"
                  onClick={() => escolher(serie)}
                  className={cn(
                    'px-2 py-2.5 rounded-xl border text-[11px] font-semibold text-left transition-colors flex items-center justify-between gap-1',
                    ativa
                      ? 'bg-teal-50 border-teal-500 text-teal-800'
                      : ehSugerida
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-white border-[#E5E9F0] text-slate-700 hover:bg-slate-50',
                  )}
                  title={ehSugerida ? 'Sugestão pela idade da criança' : serie}
                >
                  <span className="truncate">{serie}</span>
                  {ativa && <Check className="h-3.5 w-3.5 shrink-0 text-teal-600" />}
                </button>
              )
            })}
            {visiveis.length === 0 && (
              <div className="col-span-full p-4 text-center text-xs text-slate-400">
                Nenhuma série cadastrada neste segmento.
              </div>
            )}
          </div>

          {sugerida && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              Pela data de nascimento, a série recomendada é <strong>{sugerida}</strong>.
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setAberto(false)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
