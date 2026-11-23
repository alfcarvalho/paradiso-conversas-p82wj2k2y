/**
 * FormDadosContato — formulário de edição dos dados gerais do contato
 * (registro canônico `contacts`). TODOS os usuários editam (regra do usuário):
 * tags continuam restritas a admin (TagsPessoa com podeEditar).
 *
 * Usado no painel do contato de /conversas (PainelContato) e em /contatos.
 */
import React, { useEffect, useState } from 'react'
import { Loader2, Pencil, X } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { criarOuReusarContato } from '@/services/contatoFicha'

export type DadosContato = {
  id: string
  canonical_name?: string
  first_name?: string
  last_name?: string
  email?: string
  phones?: string[] | null
  address_street?: string
  address_number?: string
  address_complement?: string
  address_neighborhood?: string
  address_city?: string
  address_state?: string
  address_zip?: string
  notes?: string
  [key: string]: unknown
}

interface FormDadosContatoProps {
  /** Registro atual (o painel já o possui — evita refetch). */
  contato: DadosContato
  /** Notifica o pai após salvar (recarrega lista/nomes). */
  onSalvo?: (atualizado: DadosContato) => Promise<void> | void
  /** Visual compacto (painel lateral de /conversas). */
  compacto?: boolean
  /** Modo criação: id sintótico '__novo__' + teamId cria o contato ao salvar. */
  ehNovo?: boolean
  /** Obrigatório quando ehNovo — time do novo contato. */
  teamId?: string
  /** Referência de origem gravada em source_refs na criação (ex.: conversa). */
  refConversa?: { type: string; id: string }
}

const rotulos: Array<{ campo: keyof DadosContato; rotulo: string; placeholder?: string }> = [
  { campo: 'email', rotulo: 'E-mail', placeholder: 'email@exemplo.com' },
  { campo: 'address_street', rotulo: 'Rua' },
  { campo: 'address_number', rotulo: 'Número' },
  { campo: 'address_complement', rotulo: 'Complemento' },
  { campo: 'address_neighborhood', rotulo: 'Bairro' },
  { campo: 'address_city', rotulo: 'Cidade' },
  { campo: 'address_state', rotulo: 'UF' },
  { campo: 'address_zip', rotulo: 'CEP' },
]

export function FormDadosContato({
  contato,
  onSalvo,
  compacto,
  ehNovo,
  teamId,
  refConversa,
}: FormDadosContatoProps) {
  const [editando, setEditando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [form, setForm] = useState({
    canonical_name: '',
    email: '',
    telefone: '',
    address_street: '',
    address_number: '',
    address_complement: '',
    address_neighborhood: '',
    address_city: '',
    address_state: '',
    address_zip: '',
    notes: '',
  })
  const { toast } = useToast()

  useEffect(() => {
    setEditando(false)
    setSalvando(false)
  }, [contato.id])

  const abrirEdicao = () => {
    const phones = Array.isArray(contato.phones) ? contato.phones : []
    setForm({
      canonical_name: contato.canonical_name || contato.first_name || '',
      email: contato.email || '',
      telefone: phones[0] || '',
      address_street: contato.address_street || '',
      address_number: contato.address_number || '',
      address_complement: contato.address_complement || '',
      address_neighborhood: contato.address_neighborhood || '',
      address_city: contato.address_city || '',
      address_state: contato.address_state || '',
      address_zip: contato.address_zip || '',
      notes: contato.notes || '',
    })
    setEditando(true)
  }

  const salvar = async () => {
    const nome = form.canonical_name.trim()
    if (!nome) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe ao menos o nome do contato.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const phonesAtuais = Array.isArray(contato.phones) ? contato.phones.map(String) : []
      const telefoneNovo = form.telefone.trim()
      const phones = telefoneNovo
        ? [telefoneNovo, ...phonesAtuais.filter((p) => p !== telefoneNovo)]
        : phonesAtuais
      const dados = {
        canonical_name: nome,
        email: form.email.trim() || null,
        phones,
        address_street: form.address_street.trim() || null,
        address_number: form.address_number.trim() || null,
        address_complement: form.address_complement.trim() || null,
        address_neighborhood: form.address_neighborhood.trim() || null,
        address_city: form.address_city.trim() || null,
        address_state: form.address_state.trim() || null,
        address_zip: form.address_zip.trim() || null,
        notes: form.notes.trim() || null,
      }
      let atualizado: DadosContato
      if (ehNovo || contato.id === '__novo__') {
        // Contato ainda não casado com a base — editar também cadastra. A
        // criação é SEMPRE deduplicada: se já existe registro no mesmo team
        // com o mesmo telefone (últimos 8 dígitos), ATUALIZA em vez de criar.
        if (!teamId) throw new Error('Time não definido para criar o contato.')
        atualizado = await criarOuReusarContato({
          teamId,
          nome,
          telefone: telefoneNovo,
          campos: {
            email: dados.email,
            address_street: dados.address_street,
            address_number: dados.address_number,
            address_complement: dados.address_complement,
            address_neighborhood: dados.address_neighborhood,
            address_city: dados.address_city,
            address_state: dados.address_state,
            address_zip: dados.address_zip,
            notes: dados.notes,
          },
          refConversa,
        })
      } else {
        atualizado = await pb.collection('contacts').update<DadosContato>(contato.id, dados)
      }
      toast({ title: 'Dados salvos', description: `Contato “${nome}” atualizado.` })
      setEditando(false)
      await onSalvo?.(atualizado)
    } catch (err: unknown) {
      toast({ title: 'Erro ao salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  const campo =
    'h-8 rounded-md border-slate-200 bg-white px-2.5 py-1 text-xs focus-visible:ring-slate-300'

  if (!editando) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={compacto ? 'h-7 w-full gap-1 text-[11px]' : 'h-8 gap-1.5 text-xs'}
        onClick={abrirEdicao}
      >
        <Pencil className={compacto ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        Editar dados do contato
      </Button>
    )
  }

  return (
    <div className={compacto ? 'space-y-2' : 'space-y-3'}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
          Dados do contato
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 w-6 p-0 text-slate-400"
          onClick={() => setEditando(false)}
          disabled={salvando}
        >
          <X className="h-3.5 w-3.5" />
          <span className="sr-only">Cancelar edição</span>
        </Button>
      </div>
      <div className="space-y-2">
        <Label className="text-[11px] text-slate-500">Nome *</Label>
        <Input
          value={form.canonical_name}
          onChange={(e) => setForm((f) => ({ ...f, canonical_name: e.target.value }))}
          placeholder="Nome do contato"
          className="h-8 text-xs"
          disabled={salvando}
        />
      </div>
      <div className="space-y-2">
        <Label className="text-[11px] text-slate-500">Telefone principal</Label>
        <Input
          value={form.telefone}
          onChange={(e) => setForm((f) => ({ ...f, telefone: e.target.value }))}
          placeholder="(61) 99999-9999"
          className="h-8 text-xs"
          disabled={salvando}
        />
      </div>
      <div className={compacto ? 'space-y-2' : 'grid grid-cols-2 gap-2'}>
        {rotulos.map(({ campo: k, rotulo, placeholder }) => (
          <div key={String(k)} className="space-y-1">
            <Label className="text-[11px] text-slate-500">{rotulo}</Label>
            <Input
              value={String(form[k as keyof typeof form] ?? '')}
              onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
              placeholder={placeholder}
              className="h-8 text-xs"
              disabled={salvando}
            />
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Observações</Label>
        <Textarea
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          rows={compacto ? 2 : 3}
          className="text-xs"
          disabled={salvando}
          placeholder="Observações sobre o contato"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => void salvar()}
          disabled={salvando || !form.canonical_name.trim()}
        >
          {salvando && <Loader2 className="h-3 w-3 animate-spin" />}
          Salvar
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 text-xs"
          onClick={() => setEditando(false)}
          disabled={salvando}
        >
          Cancelar
        </Button>
      </div>
    </div>
  )
}
