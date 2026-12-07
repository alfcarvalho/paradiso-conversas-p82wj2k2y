/**
 * FormDadosContato — formulário de edição dos dados gerais do contato
 * (registro canônico `contacts`). TODOS os usuários editam (regra do usuário):
 * tags continuam restritas a admin (TagsPessoa com podeEditar).
 *
 * Usado no painel do contato de /conversas (PainelContato) e em /contatos.
 *
 * E-mail: removido (decisão do usuário) — origem não confiável/sem distinção
 * pai-mãe. Os e-mails da família passam a viver em contacts.emails (json) e
 * entram por uma carga específica futura (usuário enviará os arquivos).
 */
import React, { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { criarOuReusarContato } from '@/services/contatoFicha'
import { formatarTelefoneExibicao } from '@/lib/telefoneExibicao'

export type DadosContato = {
  id: string
  canonical_name?: string
  first_name?: string
  last_name?: string
  phones?: string[] | null
  emails?: string[] | null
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
  // SEMPRE editável (decisão do usuário): sem botão "Editar" — abre com os
  // campos ativos; só aparece "Salvar" quando há alteração pendente (se o
  // usuário não editar, apenas fecha a ficha).
  const [sujo, setSujo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [form, setForm] = useState({
    canonical_name: '',
    telefone: '',
    cpf: '',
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

  const formDoContato = (c: DadosContato) => {
    const phones = Array.isArray(c.phones) ? c.phones : []
    return {
      canonical_name: c.canonical_name || c.first_name || '',
      // O campo EXIBE formatado ((61) 9928-8607, padrão da lista de /contatos).
      // O valor cru gravado continua em contato.phones[0] — a edição parte do
      // formato de exibição, mas o que vai para o banco é sempre normalizado
      // em salvar() (somente dígitos) e o casamento por telefone usa dígitos.
      telefone: formatarTelefoneExibicao(phones[0] || ''),
      cpf: c.cpf || '',
      address_street: c.address_street || '',
      address_number: c.address_number || '',
      address_complement: c.address_complement || '',
      address_neighborhood: c.address_neighborhood || '',
      address_city: c.address_city || '',
      address_state: c.address_state || '',
      address_zip: c.address_zip || '',
      notes: c.notes || '',
    }
  }

  useEffect(() => {
    setForm(formDoContato(contato))
    setSujo(false)
    setSalvando(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contato.id])

  // O registro canônico mudou por fora (recarga pós-relação, pai adotou o id)
  // e o usuário não editou nada: reflete o novo registro no formulário.
  useEffect(() => {
    if (sujo) return
    setForm(formDoContato(contato))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contato])

  // Remove a formatação de exibição antes de gravar — o banco continua
  // recebendo o telefone como o usuário digitou (sem "(", ")", "-", " ").
  const digitosDe = (v: string) => v.replace(/\D/g, '')

  const setCampo = (campo: keyof typeof form, valor: string) => {
    setSujo(true)
    setForm((f) => ({ ...f, [campo]: valor }))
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
      // Sai do formato de exibição ((61) 9928-8607) para o cru (6199288607).
      const telefoneNovo = digitosDe(form.telefone)
      const semTelefone = !telefoneNovo && !form.telefone.trim()
      const phones = semTelefone
        ? []
        : telefoneNovo
          ? [telefoneNovo, ...phonesAtuais.filter((p) => p !== telefoneNovo)]
          : phonesAtuais
      const dados = {
        canonical_name: nome,
        phones,
        cpf: form.cpf.trim() || null,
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
        // com o mesmo telefone (últimos 8 dígitos) OU o mesmo CPF
        // (contatoFicha), ATUALIZA em vez de criar.
        if (!teamId) throw new Error('Time não definido para criar o contato.')
        atualizado = await criarOuReusarContato({
          teamId,
          nome,
          telefone: telefoneNovo,
          campos: {
            cpf: dados.cpf,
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
      setSujo(false)
      await onSalvo?.(atualizado)
    } catch (err: unknown) {
      toast({ title: 'Erro ao salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className={compacto ? 'space-y-2' : 'space-y-3'}>
      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
        Dados do contato
      </span>
      <div className="space-y-2">
        <Label className="text-[11px] text-slate-500">Nome *</Label>
        <Input
          value={form.canonical_name}
          onChange={(e) => setCampo('canonical_name', e.target.value)}
          placeholder="Nome do contato"
          className="h-8 text-xs"
          disabled={salvando}
        />
      </div>
      <div className="space-y-2">
        <Label className="text-[11px] text-slate-500">Telefone principal</Label>
        <Input
          value={form.telefone}
          onChange={(e) => setCampo('telefone', e.target.value)}
          placeholder="(61) 99999-9999"
          className="h-8 text-xs"
          disabled={salvando}
        />
        {/* Texto de apoio usa o MESMO util da lista de /contatos — nunca
            diverge do campo acima nem da lista. Só aparece quando a formatação
            do que está digitado diverge do campo (valor já formatado = nada a
            mostrar). A gravação em salvar() já normaliza (somente dígitos),
            dedup por telefone intacta. */}
        {form.telefone.trim() &&
          formatarTelefoneExibicao(digitosDe(form.telefone)) !== form.telefone.trim() && (
            <p className="text-[11px] text-slate-400">
              Exibição: {formatarTelefoneExibicao(digitosDe(form.telefone))}
            </p>
          )}
      </div>
      <div className="space-y-2">
        <Label className="text-[11px] text-slate-500">CPF</Label>
        <Input
          value={form.cpf}
          onChange={(e) => setCampo('cpf', e.target.value)}
          placeholder="000.000.000-00"
          inputMode="numeric"
          autoComplete="off"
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
              onChange={(e) => setCampo(k as keyof typeof form, e.target.value)}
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
          onChange={(e) => setCampo('notes', e.target.value)}
          rows={compacto ? 2 : 3}
          className="text-xs"
          disabled={salvando}
          placeholder="Observações sobre o contato"
        />
      </div>
      {/* Salvar só aparece quando há alteração pendente — sem edição, o
          usuário apenas fecha a ficha. Ao salvar, a base é atualizada e o pai
          recarrega o registro canônico (dedup por telefone preservada). */}
      {sujo && (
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
        </div>
      )}
    </div>
  )
}
