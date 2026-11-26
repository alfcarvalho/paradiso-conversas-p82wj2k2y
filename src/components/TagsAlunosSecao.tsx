/**
 * TagsAlunosSecao — seção "Tags dos alunos" (opção B do usuário, pós-Run 9).
 *
 * Mostra as tags de escopo student dos FILHOS de um contato, agrupadas e
 * ROTULADAS POR FILHO ("Tags dos alunos — Antônio: Matutino, …"), em seção
 * PRÓPRIA e visualmente distinta das chips de tags do próprio contato —
 * assim nunca parecem tags do pai/mãe. MESMA FONTE nos dois lados (ficha de
 * /contatos e conversa em /conversas): useGruposTagsFilhos (tagsEscopo.ts),
 * que lê a carga única e cacheada de students por time e casa `parents` em
 * memória — sem query por linha.
 *
 * Dois modos:
 *  - AUTÔNOMO (padrão, ficha): o componente lê o cache por si
 *    (useGruposTagsFilhos) — spinner curto durante a 1ª carga.
 *  - CONTROLADO (lista/cabeçalho de /conversas): o PAI calcula os grupos
 *    (gruposTagsDosFilhos sobre a MESMA carga única, uma vez por tela) e
 *    passa em `gruposProntos` — zero queries por conversa, zero spinners
 *    por linha.
 *
 * Nada aqui grava tags: é só exibição. Filho sem tag não gera grupo; sem
 * filho com tag, a seção não aparece.
 */
import { Loader2, User } from 'lucide-react'
import {
  useGruposTagsFilhos,
  type AlunoEspelho,
  type TagAlunoExibicao,
} from '@/components/tagsEscopo'
// REGRA DO PROJETO: TagCatalogo LOCAL (src/components/TagsPessoa) — nunca o tipo
// Tag extends RecordModel de src/types/crm.
import type { TagCatalogo } from '@/components/TagsPessoa'
import { cn } from '@/lib/utils'

interface TagsAlunosSecaoProps {
  /** Id(s) do(s) contato(s) dono(s) da ficha/conversa (students.parents). */
  idsContatos?: string | string[] | null | undefined
  /** Catálogo do time (TagCatalogo) — resolve id → nome/cor/escopo. Ignorado
   * no modo controlado (gruposProntos definido). */
  tagsDoTime?: TagCatalogo[]
  /** 'ficha' = borda; 'conversa' = fundo neutro; 'linha' = compacto (lista). */
  variante?: 'ficha' | 'conversa' | 'linha'
  /** Pronto (carga do cache de students terminou) — falso = spinner. */
  pronto?: boolean
  /** Modo CONTROLADO: grupos já calculados pelo pai (tagEscopo.gruposTagsDosFilhos
   * sobre a carga única de students) — ignora idsContatos/tagsDoTime. */
  gruposProntos?: TagAlunoExibicao[]
  className?: string
}

/** Referência ESTÁVEL para "sem catálogo": um `[]` literal no render cria um
 * array novo a cada render, muda a dependência do efeito do hook e gera loop
 * de renderização ("Maximum update depth exceeded") — travava a navegação. */
const CATALOGO_VAZIO: TagCatalogo[] = []

/** Grupo compacto "Antônio: [chips]" — o rótulo é o primeiro nome do filho. */
export function TagsAlunosSecao({
  idsContatos,
  tagsDoTime,
  variante = 'ficha',
  pronto = true,
  gruposProntos,
  className,
}: TagsAlunosSecaoProps) {
  const autonomo = useGruposTagsFilhos(idsContatos ?? null, tagsDoTime ?? CATALOGO_VAZIO)
  // CONTROLADO vence: gruposProntos definido (mesmo vazio) = pai manda.
  const controlado = gruposProntos !== undefined
  const grupos = controlado ? gruposProntos : autonomo.grupos
  const carregando = controlado ? false : autonomo.carregando

  if (!pronto || carregando) {
    return (
      <div
        className={cn('flex items-center gap-1.5 py-1 text-[11px] text-slate-400', className)}
        data-tags-alunos="carregando"
      >
        <Loader2 className="h-3 w-3 animate-spin" /> Carregando tags dos alunos…
      </div>
    )
  }

  if (grupos.length === 0) return null

  // 'linha': sem rótulo, sem moldura — só "Filho: [chip] [chip]" (lista).
  if (variante === 'linha') {
    return (
      <ul
        data-tags-alunos="secao"
        className={cn('flex min-w-0 flex-wrap items-center gap-1', className)}
      >
        {grupos.map((g) => (
          <li key={g.alunoId} className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
              <User className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
              {g.nome}:
            </span>
            {g.tags.map((t) => (
              <span
                key={t.nome}
                title="Tag do aluno — espelho das tags de escopo student"
                className="inline-flex max-w-full items-center truncate rounded border border-dashed border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                style={
                  /^#[0-9a-fA-F]{6}$/.test(t.cor || '')
                    ? {
                        borderColor: `color-mix(in srgb, ${t.cor} 45%, white)`,
                        color: t.cor,
                      }
                    : undefined
                }
              >
                {t.nome}
              </span>
            ))}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div
      data-tags-alunos="secao"
      className={cn(
        variante === 'ficha'
          ? 'rounded-lg border border-dashed border-slate-200 bg-slate-50/60 p-2.5'
          : 'rounded-md bg-slate-50 px-2 py-1.5',
        className,
      )}
    >
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        Tags dos alunos
      </span>
      <ul className={cn('space-y-1', variante === 'ficha' ? 'mt-1.5' : 'mt-1')}>
        {grupos.map((g) => (
          <li key={g.alunoId} className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500">
              <User className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
              {g.nome}:
            </span>
            {g.tags.map((t) => (
              <span
                key={t.nome}
                title="Tag do aluno — espelho das tags de escopo student"
                className="inline-flex max-w-full items-center truncate rounded border border-dashed border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                style={
                  /^#[0-9a-fA-F]{6}$/.test(t.cor || '')
                    ? {
                        borderColor: `color-mix(in srgb, ${t.cor} 45%, white)`,
                        color: t.cor,
                      }
                    : undefined
                }
              >
                {t.nome}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Tipo exportado para consumidores que só querem o formato dos grupos. */
export type { TagAlunoExibicao }
export type { AlunoEspelho }

/** Helper para quem precisa conferir "há seção?" sem renderizar. */
export function temTagsAlunos(grupos: TagAlunoExibicao[]): boolean {
  return grupos.length > 0
}
