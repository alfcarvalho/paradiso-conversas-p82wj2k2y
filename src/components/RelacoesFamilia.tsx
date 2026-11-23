// Autocompletes de relação de família (Run A) — usados no painel do contato
// (/contatos e /conversas) e na ficha do aluno (/alunos).
//
// Todos os usuários editam cônjuge/filhos/pais (regra do usuário); a edição de
// tags continua restrita a admin (podeEditar={ehAdmin} nos componentes de tags,
// intocado aqui).
import { useEffect, useRef, useState } from 'react'
import { Loader2, Search, UserRound, Users, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import pb from '@/lib/pocketbase/client'
import { normalizarTexto } from '@/lib/texto'

/** Rótulo para exibição de um contato (nome canônico da escola). */
export const nomeDeContato = (c: { canonical_name?: string; name?: string }): string =>
  (c.canonical_name || c.name || '').trim() || 'Sem nome'

/** Rótulo para exibição de um aluno. */
export const nomeDeAluno = (s: { full_name?: string }): string =>
  (s.full_name || '').trim() || 'Sem nome'

function useAtraso(valor: string, ms = 250): string {
  const [atrasado, setAtrasado] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return atrasado
}

/** Chave de casamento por telefone: só dígitos, últimos 8 (mesma regra do hook). */
const chaveTelefone = (tel?: string): string => {
  const d = (tel || '').replace(/\D/g, '')
  return d ? d.slice(-8) : ''
}

/**
 * Busca com debounce em `contacts` — por nome (canonical/name) OU por telefone
 * (últimos 8 dígitos do campo json `phones`). Exclui o próprio id. Retorna até
 * `limite` resultados (padrão 20).
 */
export function useBuscarContatos(
  teamId: string,
  termo: string,
  excluirId?: string | null,
  limite = 20,
) {
  const termoAtrasado = useAtraso(termo)
  const [resultados, setResultados] = useState<{ id: string; nome: string }[]>([])
  const [buscando, setBuscando] = useState(false)

  useEffect(() => {
    const q = termoAtrasado.trim()
    if (!teamId) return
    let ativo = true
    setBuscando(true)
    const digitos = chaveTelefone(q)
    // SEM ACENTO (regra geral): "Antônio" ≡ "Antonio" — o LIKE (~) do
    // PocketBase não ignora acento, então o nome é refinado em memória
    // (normalizarTexto); o servidor só filtra o time.
    const qNorm = normalizarTexto(q)
    const filtro = [`team = "${teamId}"`, `id != "${excluirId || ''}"`].filter(Boolean).join(' && ')
    // Busca por telefone: a API não consulta dentro do array json `phones`,
    // então trazemos uma fatia maior e filtramos aqui pelos últimos 8 dígitos.
    const porTelefone = q.length > 0 && digitos.length >= 8
    pb.collection('contacts')
      .getList(1, porTelefone ? 300 : 500, { filter: filtro, sort: 'canonical_name' })
      .then((res) => {
        if (!ativo) return
        const mapeados = res.items.map((r) => ({
          id: r.id,
          nome: nomeDeContato(r as { canonical_name?: string; name?: string }),
          phones: Array.isArray((r as { phones?: unknown }).phones)
            ? ((r as { phones?: unknown[] }).phones as unknown[]).map(String)
            : [],
        }))
        const finais = porTelefone
          ? mapeados.filter((c) => c.phones.some((tel) => chaveTelefone(tel) === digitos))
          : qNorm
            ? mapeados.filter((c) => normalizarTexto(c.nome).includes(qNorm))
            : mapeados
        setResultados(finais.slice(0, limite).map(({ id, nome }) => ({ id, nome })))
      })
      .catch(() => ativo && setResultados([]))
      .finally(() => ativo && setBuscando(false))
    return () => {
      ativo = false
    }
  }, [teamId, termoAtrasado, excluirId])

  return { resultados, buscando }
}

/** Busca com debounce em `students` (full_name) — exclui o próprio id. */
export function useBuscarAlunos(
  teamId: string,
  termo: string,
  excluirId?: string | null,
  limite = 20,
) {
  const termoAtrasado = useAtraso(termo)
  const [resultados, setResultados] = useState<{ id: string; nome: string }[]>([])
  const [buscando, setBuscando] = useState(false)

  useEffect(() => {
    const q = termoAtrasado.trim()
    if (!teamId) return
    let ativo = true
    setBuscando(true)
    // SEM ACENTO (regra geral): varredura em memória após a leitura — o LIKE
    // (~) do PocketBase não ignora acento.
    const qNorm = normalizarTexto(q)
    const filtro = [`team = "${teamId}"`, `id != "${excluirId || ''}"`].filter(Boolean).join(' && ')
    pb.collection('students')
      .getList(1, 500, { filter: filtro, sort: 'full_name' })
      .then((res) => {
        if (!ativo) return
        const mapeados = res.items.map((r) => ({
          id: r.id,
          nome: nomeDeAluno(r as { full_name?: string }),
        }))
        const finais = qNorm
          ? mapeados.filter((c) => normalizarTexto(c.nome).includes(qNorm))
          : mapeados
        setResultados(finais.slice(0, limite).map(({ id, nome }) => ({ id, nome })))
      })
      .catch(() => ativo && setResultados([]))
      .finally(() => ativo && setBuscando(false))
    return () => {
      ativo = false
    }
  }, [teamId, termoAtrasado, excluirId])

  return { resultados, buscando }
}

interface RegistroLinkProps {
  id: string
  nome: string
  /** Onde o link abre o registro: conversa (contato) ou alunos (aluno). */
  destino: 'conversas' | 'alunos'
}

/**
 * Chip clicável de um registro já relacionado — leva para o registro dele
 * (/conversas?telefone=… ou /alunos?foco=…).
 */
export function RegistroLink({ id, nome, destino }: RegistroLinkProps) {
  const navigateSafe = () => {
    if (destino === 'alunos') {
      window.location.assign(`/alunos?foco=${id}`)
    } else {
      // Contato: a central casa por telefone; enviar o nome serve de busca.
      window.location.assign(`/conversas?busca=${encodeURIComponent(nome)}`)
    }
  }
  return (
    <button
      type="button"
      onClick={navigateSafe}
      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-900 hover:underline"
      title={`Abrir ${destino === 'alunos' ? 'ficha do aluno' : 'contato'}`}
    >
      <UserRound className="w-3 h-3" />
      {nome}
    </button>
  )
}

/** Item único selecionado (cônjuge): chip com remover + link. */
export function ItemSelecionado({
  id,
  nome,
  destino,
  podeRemover,
  onRemover,
}: {
  id: string
  nome: string
  destino: 'conversas' | 'alunos'
  podeRemover: boolean
  onRemover?: () => void
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50/60 px-2.5 py-1.5">
      <RegistroLink id={id} nome={nome} destino={destino} />
      {podeRemover && (
        <button
          type="button"
          onClick={onRemover}
          className="ml-auto text-slate-400 hover:text-rose-600"
          title="Remover relação"
          aria-label="Remover relação"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  )
}

/** Input de busca com dropdown de resultados (reuso nos três autocompletes). */
export function BuscaRelacao({
  placeholder,
  resultados,
  buscando,
  desabilitado,
  onSelecionar,
  onTermoMudou,
}: {
  placeholder: string
  resultados: { id: string; nome: string }[]
  buscando: boolean
  /** Desabilita o input (ex.: contato não casado — salvar a ficha primeiro). */
  desabilitado?: boolean
  onSelecionar: (id: string, nome: string) => void
  /**
   * Repassa o termo digitado ao dono do painel — é ele que alimenta o hook de
   * busca (useBuscarContatos/useBuscarAlunos). Sem isso o dropdown mostra só os
   * primeiros resultados sem filtro.
   */
  onTermoMudou: (termo: string) => void
}) {
  const [termo, setTermo] = useState('')
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const fora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [])

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 w-3.5 h-3.5 -translate-y-1/2 text-slate-400" />
        <input
          value={termo}
          onChange={(e) => {
            setTermo(e.target.value)
            onTermoMudou(e.target.value)
            setAberto(true)
          }}
          onFocus={() => setAberto(true)}
          disabled={desabilitado}
          placeholder={placeholder}
          className="w-full h-8 rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs outline-none placeholder:text-slate-400 focus:border-teal-400 focus:ring-1 focus:ring-teal-400"
        />
        {buscando && (
          <Loader2 className="absolute right-2.5 top-1/2 w-3.5 h-3.5 -translate-y-1/2 animate-spin text-slate-400" />
        )}
      </div>
      {aberto && (termo.trim() || resultados.length > 0) && (
        <div className="absolute z-30 mt-1 w-full max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {resultados.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-slate-400">
              {termo.trim() ? 'Nada encontrado com esse nome.' : 'Digite para buscar…'}
            </p>
          ) : (
            resultados.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onSelecionar(r.id, r.nome)
                  setTermo('')
                  onTermoMudou('')
                  setAberto(false)
                }}
                className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-teal-50"
              >
                <Users className="w-3 h-3 shrink-0 text-slate-400" />
                <span className="min-w-0 truncate">{r.nome}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

/** Rótulo de seção reusado nos painéis de contato e de aluno. */
export function TituloSecao({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
      {children}
    </span>
  )
}

// Reexport para os consumidores não importarem lucide direto.
export { cn as cnUtil }
