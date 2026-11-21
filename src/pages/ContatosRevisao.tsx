/**
 * Tela de REVISÃO/MERGE de contatos (/contatos/revisao).
 *
 * Lista os grupos suspeitos de duplicata na base canônica `contacts`:
 * - mesma CHAVE de telefone (chaveTelefone — 9 opcional, DDI ignorado) em
 *   contatos diferentes do mesmo time;
 * - mesmo nome com telefones diferentes.
 *
 * NADA é unido automaticamente: o operador compara os registros lado a lado
 * (nome, telefones, origem, deal, tags, conversas ligadas) e clica em "Unir",
 * escolhendo qual nome prevalece (padrão: o mais completo). Ao unir, phones /
 * source_refs / deal / tags / conversas movem para o sobrevivente e o outro
 * registro é excluído.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { chaveTelefone } from '@/lib/telefone'
import { dealService } from '@/services/crm'
import type { Deal, Tag } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { ArrowLeft, Merge, Users } from 'lucide-react'

// json do PocketBase chega já parseado no frontend (array de strings/objetos);
// array de NÚMEROS é bytes UTF-8 do backend.
function lerJson<T>(valor: unknown): T | null {
  if (valor === null || valor === undefined) return null
  if (typeof valor === 'string') {
    try {
      return JSON.parse(valor) as T
    } catch {
      return null
    }
  }
  if (valor instanceof Uint8Array) {
    try {
      return JSON.parse(new TextDecoder('utf-8').decode(valor)) as T
    } catch {
      return null
    }
  }
  if (Array.isArray(valor)) {
    const soBytes = valor.length > 0 && valor.every((n) => typeof n === 'number')
    if (!soBytes) return valor as T
    try {
      return JSON.parse(new TextDecoder('utf-8').decode(Uint8Array.from(valor as number[]))) as T
    } catch {
      return null
    }
  }
  return valor as T
}

interface ContatoRegistro {
  id: string
  team: string
  canonical_name: string
  phones: unknown
  origin: string
  source_refs: unknown
  deal: string
  tags: unknown
  created: string
  updated: string
}

interface ConversaResumo {
  id: string
  phone_number: string
  family_name?: string
  last_message?: string
  last_message_at?: string
}

interface GrupoSuspeito {
  /** Motivo: 'telefone' = mesma chave em contatos diferentes; 'nome' = mesmo nome, telefones diferentes. */
  motivo: 'telefone' | 'nome'
  /** Rótulo do grupo (a chave ou o nome em comum). */
  rotulo: string
  contatos: ContatoRegistro[]
  /** Conversas ligadas a qualquer telefone dos contatos do grupo. */
  conversas: ConversaResumo[]
}

/** Nome canônico válido (não genérico). Mesma regra do useNomesContatos. */
function nomeUtil(nome: string): string {
  const n = (nome || '').trim()
  if (!n) return ''
  if (/^Contato \+/i.test(n)) return ''
  if (/^Lead WhatsApp/i.test(n)) return ''
  if (/^Família \S+$/.test(n)) return ''
  return n
}

function normalizarNome(nome: string): string {
  return (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Telefone formatado para exibição (máscara BR quando reconhecível). */
function formatarTelefone(tel: string): string {
  const d = (tel || '').replace(/\D/g, '')
  const nacional = d.startsWith('55') && d.length > 11 ? d.slice(2) : d
  if (nacional.length === 11)
    return `(${nacional.slice(0, 2)}) ${nacional.slice(2, 7)}-${nacional.slice(7)}`
  if (nacional.length === 10)
    return `(${nacional.slice(0, 2)}) ${nacional.slice(2, 6)}-${nacional.slice(6)}`
  return tel || '—'
}

/** Pontuação de "mais completo" — alimenta o padrão da escolha de merge. */
function riqueza(c: ContatoRegistro): number {
  let p = 0
  if (c.deal) p += 4
  const refs = lerJson<unknown[]>(c.source_refs)
  if (Array.isArray(refs) && refs.length > 0) p += 2
  if (nomeUtil(c.canonical_name)) p += 1
  const phones = lerJson<string[]>(c.phones)
  if (Array.isArray(phones) && phones.length > 0) p += 1
  return p
}

export const ContatosRevisao: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [carregando, setCarregando] = useState(true)
  const [contatos, setContatos] = useState<ContatoRegistro[]>([])
  const [conversas, setConversas] = useState<ConversaResumo[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [tags, setTags] = useState<Tag[]>([])

  // Merge em curso
  const [grupoMerge, setGrupoMerge] = useState<GrupoSuspeito | null>(null)
  const [idSobrevivente, setIdSobrevivente] = useState('')
  const [nomeEscolhido, setNomeEscolhido] = useState('')
  const [unindo, setUnindo] = useState(false)

  const carregar = useCallback(async () => {
    if (!team) return
    setCarregando(true)
    try {
      const [listaContatos, listaConversas, listaDeals, listaTags] = await Promise.all([
        pb.collection('contacts').getFullList<ContatoRegistro>({
          filter: `team = "${team.id}"`,
          batch: 500,
        }),
        pb
          .collection('whatsapp_conversations')
          .getFullList<ConversaResumo>({ filter: `team = "${team.id}"`, batch: 500 })
          .catch(() => [] as ConversaResumo[]),
        dealService.getDealsByTeam(team.id).catch(() => [] as Deal[]),
        pb
          .collection('tags')
          .getFullList<Tag>({ filter: `team = "${team.id}"`, batch: 500 })
          .catch(() => [] as Tag[]),
      ])
      setContatos(listaContatos)
      setConversas(listaConversas)
      setDeals(listaDeals)
      setTags(listaTags)
    } catch (erro) {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar contatos',
        description: getErrorMessage(erro),
      })
    } finally {
      setCarregando(false)
    }
  }, [team, toast])

  useEffect(() => {
    carregar()
  }, [carregar])

  // ------------------------------------------------------------------
  // Grupos suspeitos (calculado em memória — sem mutation no servidor)
  // ------------------------------------------------------------------
  const grupos = useMemo<GrupoSuspeito[]>(() => {
    if (contatos.length === 0) return []

    const conversasPorChave = new Map<string, ConversaResumo[]>()
    for (const conv of conversas) {
      const k = chaveTelefone(conv.phone_number || '')
      if (!k) continue
      if (!conversasPorChave.has(k)) conversasPorChave.set(k, [])
      conversasPorChave.get(k)!.push(conv)
    }

    const gruposSaida: GrupoSuspeito[] = []
    const jaAgrupado = new Set<string>()

    // 1) mesma CHAVE de telefone em contatos diferentes
    const porChave = new Map<string, ContatoRegistro[]>()
    for (const c of contatos) {
      const phones = lerJson<string[]>(c.phones)
      if (!Array.isArray(phones)) continue
      for (const tel of phones) {
        const k = chaveTelefone(tel)
        if (!k) continue
        if (!porChave.has(k)) porChave.set(k, [])
        const grupo = porChave.get(k)!
        if (!grupo.includes(c)) grupo.push(c)
      }
    }
    for (const [k, grupo] of porChave) {
      if (grupo.length < 2) continue
      for (const c of grupo) jaAgrupado.add(c.id)
      const convsDoGrupo: ConversaResumo[] = []
      const vistas = new Set<string>()
      for (const c of grupo) {
        const phones = lerJson<string[]>(c.phones) || []
        for (const tel of phones) {
          for (const conv of conversasPorChave.get(chaveTelefone(tel)) || []) {
            if (vistas.has(conv.id)) continue
            vistas.add(conv.id)
            convsDoGrupo.push(conv)
          }
        }
      }
      gruposSaida.push({ motivo: 'telefone', rotulo: k, contatos: grupo, conversas: convsDoGrupo })
    }

    // 2) mesmo nome (normalizado) com telefones diferentes
    const porNome = new Map<string, ContatoRegistro[]>()
    for (const c of contatos) {
      const nome = nomeUtil(c.canonical_name || '')
      if (!nome) continue
      const n = normalizarNome(nome)
      if (!n) continue
      if (!porNome.has(n)) porNome.set(n, [])
      porNome.get(n)!.push(c)
    }
    for (const [n, grupo] of porNome) {
      if (grupo.length < 2) continue
      const todosNoMesmoGrupo = grupo.every((c) => jaAgrupado.has(c.id))
      if (todosNoMesmoGrupo) continue // já aparece como suspeito de telefone
      const convsDoGrupo: ConversaResumo[] = []
      const vistas = new Set<string>()
      for (const c of grupo) {
        const phones = lerJson<string[]>(c.phones) || []
        for (const tel of phones) {
          for (const conv of conversasPorChave.get(chaveTelefone(tel)) || []) {
            if (vistas.has(conv.id)) continue
            vistas.add(conv.id)
            convsDoGrupo.push(conv)
          }
        }
      }
      gruposSaida.push({
        motivo: 'nome',
        rotulo: grupo[0].canonical_name || n,
        contatos: grupo,
        conversas: convsDoGrupo,
      })
    }

    // telefone primeiro (sinal mais forte), depois nome
    return gruposSaida.sort((a, b) =>
      a.motivo === b.motivo ? 0 : a.motivo === 'telefone' ? -1 : 1,
    )
  }, [contatos, conversas])

  const dealPorId = useMemo(() => new Map(deals.map((d) => [d.id, d])), [deals])
  const tagPorId = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags])

  // ------------------------------------------------------------------
  // União manual — move tudo para o sobrevivente e exclui o outro
  // ------------------------------------------------------------------
  const abrirMerge = (grupo: GrupoSuspeito) => {
    const melhor = [...grupo.contatos].sort((a, b) => {
      const dr = riqueza(b) - riqueza(a)
      if (dr !== 0) return dr
      return a.created < b.created ? -1 : 1
    })[0]
    setGrupoMerge(grupo)
    setIdSobrevivente(melhor.id)
    setNomeEscolhido(nomeUtil(melhor.canonical_name) || '')
  }

  const unir = async () => {
    if (!grupoMerge || !idSobrevivente) return
    const sobrevivente = grupoMerge.contatos.find((c) => c.id === idSobrevivente)
    const outros = grupoMerge.contatos.filter((c) => c.id !== idSobrevivente)
    if (!sobrevivente || outros.length === 0) return
    setUnindo(true)
    try {
      // 1. consolida phones (sem repetir chave), source_refs, deal e tags
      const chavesVistas = new Set<string>()
      const phonesFinais: string[] = []
      for (const c of grupoMerge.contatos) {
        const phones = lerJson<string[]>(c.phones) || []
        for (const tel of phones) {
          const k = chaveTelefone(tel)
          if (!k || chavesVistas.has(k)) continue
          chavesVistas.add(k)
          phonesFinais.push(tel)
        }
      }
      const refsUnidas: unknown[] = []
      for (const c of grupoMerge.contatos) {
        const refs = lerJson<unknown[]>(c.source_refs)
        if (Array.isArray(refs)) refsUnidas.push(...refs)
      }
      const tagsUnidas: string[] = []
      for (const c of grupoMerge.contatos) {
        const tg = lerJson<string[]>(c.tags)
        if (Array.isArray(tg)) tagsUnidas.push(...tg)
      }
      let dealFinal = sobrevivente.deal
      if (!dealFinal) {
        const comDeal = grupoMerge.contatos.find((c) => c.deal)
        dealFinal = comDeal?.deal || ''
      }

      await pb.collection('contacts').update(idSobrevivente, {
        phones: phonesFinais,
        source_refs: refsUnidas,
        deal: dealFinal || undefined,
        ...(tagsUnidas.length > 0 ? { tags: Array.from(new Set(tagsUnidas)) } : {}),
        ...(nomeEscolhido && nomeUtil(nomeEscolhido)
          ? { canonical_name: nomeEscolhido.trim() }
          : {}),
      })

      // 2. move as conversas de todos os telefones do grupo para o sobrevivente
      //    (a conversa não é o contato: ela aponta para o mesmo time; o
      //    vínculo é reconstruído pela chave do telefone — nada a mover aqui,
      //    pois whatsapp_conversations não tem campo contact/relation).

      // 3. exclui os outros registros
      for (const outro of outros) {
        await pb.collection('contacts').delete(outro.id)
      }

      toast({
        title: 'Contatos unidos',
        description: `Agora existe um único registro para "${nomeEscolhido || sobrevivente.canonical_name}".`,
      })
      setGrupoMerge(null)
      await carregar()
    } catch (erro) {
      toast({
        variant: 'destructive',
        title: 'Erro ao unir contatos',
        description: getErrorMessage(erro),
      })
    } finally {
      setUnindo(false)
    }
  }

  if (!team) return null

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link to="/contatos" aria-label="Voltar para contatos">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-xl font-bold md:text-2xl">Revisão de contatos</h1>
          <p className="text-sm text-muted-foreground">
            Possíveis duplicatas na base canônica. Nada é unido sem sua confirmação.
          </p>
        </div>
      </div>

      {carregando ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : grupos.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Users className="h-10 w-10 text-muted-foreground" />
            <p className="font-medium">Nenhuma duplicata suspeita</p>
            <p className="text-sm text-muted-foreground">
              Todos os contatos do time têm telefones e nomes distintos pela chave canônica.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {grupos.length} grupo(s) suspeito(s) —{' '}
            {grupos.filter((g) => g.motivo === 'telefone').length} por telefone igual,{' '}
            {grupos.filter((g) => g.motivo === 'nome').length} por nome igual.
          </p>
          {grupos.map((grupo) => (
            <Card key={grupo.motivo + '-' + grupo.rotulo}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {grupo.motivo === 'telefone' ? (
                      <>Mesmo telefone: {formatarTelefone(grupo.rotulo)}</>
                    ) : (
                      <>Mesmo nome: {grupo.rotulo}</>
                    )}
                  </CardTitle>
                  <Button size="sm" onClick={() => abrirMerge(grupo)}>
                    <Merge className="mr-1.5 h-4 w-4" />
                    Unir
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {grupo.contatos.map((c) => {
                  const phones = lerJson<string[]>(c.phones) || []
                  const deal = c.deal ? dealPorId.get(c.deal) : undefined
                  const tg = (lerJson<string[]>(c.tags) || [])
                    .map((id) => tagPorId.get(id))
                    .filter(Boolean) as Tag[]
                  return (
                    <div key={c.id} className="rounded-lg border p-3 text-sm">
                      <p className="font-medium">
                        {nomeUtil(c.canonical_name) || c.canonical_name || '(sem nome)'}
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        {phones.length > 0
                          ? phones.map(formatarTelefone).join(' · ')
                          : 'sem telefone'}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{c.origin || 'origem?'}</Badge>
                        {deal && (
                          <Badge variant="secondary">
                            {deal.contact_name || deal.title || 'negócio'}
                          </Badge>
                        )}
                        {tg.map((t) => (
                          <Badge key={t.id} variant="outline" className="text-xs">
                            {t.name}
                          </Badge>
                        ))}
                      </div>
                      {grupo.conversas.length > 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {grupo.conversas.length} conversa(s) ligada(s) ao grupo
                          {grupo.conversas[0]?.last_message
                            ? ` — última: "${grupo.conversas[0].last_message.slice(0, 40)}"`
                            : ''}
                        </p>
                      )}
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ---------- diálogo de união ---------- */}
      <Dialog open={!!grupoMerge} onOpenChange={(aberto) => !aberto && setGrupoMerge(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Unir contatos</DialogTitle>
            <DialogDescription>
              Todos os telefones, origens, negócios, tags e conversas passam para o registro
              escolhido; o outro é excluído. Esta ação não tem desfazer.
            </DialogDescription>
          </DialogHeader>
          {grupoMerge && (
            <div className="space-y-4">
              <div>
                <Label className="text-sm font-medium">Registro que sobrevive</Label>
                <RadioGroup
                  value={idSobrevivente}
                  onValueChange={setIdSobrevivente}
                  className="mt-2"
                >
                  {[...grupoMerge.contatos]
                    .sort((a, b) => {
                      const dr = riqueza(b) - riqueza(a)
                      if (dr !== 0) return dr
                      return a.created < b.created ? -1 : 1
                    })
                    .map((c) => (
                      <div key={c.id} className="flex items-start gap-2 rounded-lg border p-2.5">
                        <RadioGroupItem value={c.id} id={'sob-' + c.id} className="mt-0.5" />
                        <Label
                          htmlFor={'sob-' + c.id}
                          className="flex-1 cursor-pointer font-normal"
                        >
                          <span className="font-medium">
                            {nomeUtil(c.canonical_name) || c.canonical_name || '(sem nome)'}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {(lerJson<string[]>(c.phones) || [])
                              .map(formatarTelefone)
                              .join(' · ') || 'sem telefone'}
                            {' · '}
                            {c.origin || 'origem?'}
                            {c.deal && dealPorId.get(c.deal) ? ' · com negócio' : ''}
                          </span>
                        </Label>
                      </div>
                    ))}
                </RadioGroup>
              </div>
              <div>
                <Label className="text-sm font-medium">Nome que prevalece</Label>
                <RadioGroup value={nomeEscolhido} onValueChange={setNomeEscolhido} className="mt-2">
                  {Array.from(
                    new Set(
                      grupoMerge.contatos.map((c) => nomeUtil(c.canonical_name)).filter(Boolean),
                    ),
                  ).map((n) => (
                    <div key={n} className="flex items-center gap-2">
                      <RadioGroupItem value={n} id={'nome-' + normalizarNome(n)} />
                      <Label
                        htmlFor={'nome-' + normalizarNome(n)}
                        className="cursor-pointer font-normal"
                      >
                        {n}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setGrupoMerge(null)} disabled={unindo}>
              Cancelar
            </Button>
            <Button onClick={unir} disabled={unindo || !idSobrevivente}>
              {unindo ? 'Unindo…' : 'Unir contatos'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
