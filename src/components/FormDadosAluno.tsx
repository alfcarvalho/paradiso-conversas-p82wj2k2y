/**
 * FormDadosAluno — formulário de edição dos dados gerais do aluno (registro
 * `students`). TODOS os usuários editam (regra do usuário): tags continuam
 * restritas a admin.
 *
 * Nota: série/turno/plano do registro são "situação atual" espelhada do
 * enrollment do ano corrente — podem ser editados, mas é espelho.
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
  // SEMPRE editável (decisão do usuário): sem botão "Editar" — abre com os
  // campos ativos; "Salvar" só aparece quando há alteração pendente (sem
  // edição, o usuário apenas fecha a ficha).
  const [sujo, setSujo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [form, setForm] = useState({
    full_name: '',
    birth_date: '',
    notes: '',
  })
  const { toast } = useToast()

  const formDoAluno = (a: DadosAluno) => ({
    full_name: a.full_name || a.first_name || '',
    birth_date: dataBR(a.birth_date),
    notes: a.notes || a.obs || '',
  })

  useEffect(() => {
    setForm(formDoAluno(aluno))
    setSujo(false)
    setSalvando(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aluno.id])

  // O registro mudou por fora (pai recarregou a ficha) e o usuário não
  // editou nada: reflete o registro novo no formulário.
  useEffect(() => {
    if (sujo) return
    setForm(formDoAluno(aluno))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aluno])

  const setCampo = (campo: keyof typeof form, valor: string) => {
    setSujo(true)
    setForm((f) => ({ ...f, [campo]: valor }))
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
      setSujo(false)
      await onSalvo?.(atualizado)
    } catch (err: unknown) {
      toast({ title: 'Erro ao salvar', description: getErrorMessage(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-3">
      <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
        Dados do aluno
      </span>
      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Nome completo *</Label>
        <Input
          value={form.full_name}
          onChange={(e) => setCampo('full_name', e.target.value)}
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
          onChange={(e) => setCampo('birth_date', e.target.value)}
          className="h-8 text-xs"
          disabled={salvando}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-slate-500">Observações</Label>
        <Textarea
          value={form.notes}
          onChange={(e) => setCampo('notes', e.target.value)}
          rows={3}
          className="text-xs"
          disabled={salvando}
          placeholder="Observações sobre o aluno"
        />
      </div>
      {/* Salvar só aparece quando há alteração pendente — sem edição, o
          usuário apenas fecha a ficha. */}
      {sujo && (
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
        </div>
      )}
    </div>
  )
}
