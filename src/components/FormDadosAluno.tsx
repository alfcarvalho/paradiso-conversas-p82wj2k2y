/**
 * FormDadosAluno — formulário de edição dos dados gerais do aluno (registro
 * `students`). TODOS os usuários editam (regra do usuário): tags continuam
 * restritas a admin.
 *
 * Nota: série/turno/plano do registro são "situação atual" espelhada do
 * enrollment do ano corrente — podem ser editados, mas é espelho.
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

export type DadosAluno = {
  id: string
  full_name?: string
  first_name?: string
  last_name?: string
  birth_date?: string
  notes?: string
  obs?: string
  grade?: string
  shift?: string
  plan?: string
  [key: string]: unknown
}

interface FormDadosAlunoProps {
  aluno: DadosAluno
  /** Notifica o pai após salvar (recarrega a ficha/lista). */
  onSalvo?: (atualizado: DadosAluno) => Promise<void> | void
}

const dataBR = (iso?: string): string => {
  if (!iso) return ''
  // Já vem em yyyy-mm-dd (date picker do PocketBase) — mantém.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const m = String(iso).match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}

export function FormDadosAluno({ aluno, onSalvo }: FormDadosAlunoProps) {
  const [editando, setEditando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [form, setForm] = useState({
    full_name: '',
    birth_date: '',
    notes: '',
  })
  const { toast } = useToast()

  useEffect(() => {
    setEditando(false)
    setSalvando(false)
  }, [aluno.id])

  const abrirEdicao = () => {
    setForm({
      full_name: aluno.full_name || aluno.first_name || '',
      birth_date: dataBR(aluno.birth_date),
      notes: aluno.notes || aluno.obs || '',
    })
    setEditando(true)
  }

  const salvar = async () => {
    const nome = form.full_name.trim()
    if (!nome) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe ao menos o nome do aluno.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const atualizado = await pb.collection('students').update<DadosAluno>(aluno.id, {
        full_name: nome,
        birth_date: form.birth_date || null,
        notes: form.notes.trim() || null,
      })
      toast({ title: 'Dados salvos', description: `Aluno “${nome}” atualizado.` })
      setEditando(false)
      await onSalvo?.(atualizado)
    } catch (err: unknown) {
      toast({ title: 'Erro ao salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  if (!editando) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1.5 text-xs"
        onClick={abrirEdicao}
      >
        <Pencil className="h-3.5 w-3.5" />
        Editar dados do aluno
      </Button>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
          Dados do aluno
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
      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Nome completo *</Label>
        <Input
          value={form.full_name}
          onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
          placeholder="Nome do aluno"
          className="h-8 text-xs"
          disabled={salvando}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Data de nascimento</Label>
        <Input
          type="date"
          value={form.birth_date}
          onChange={(e) => setForm((f) => ({ ...f, birth_date: e.target.value }))}
          className="h-8 text-xs"
          disabled={salvando}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Observações</Label>
        <Textarea
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          rows={3}
          className="text-xs"
          disabled={salvando}
          placeholder="Observações sobre o aluno"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => void salvar()}
          disabled={salvando || !form.full_name.trim()}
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
