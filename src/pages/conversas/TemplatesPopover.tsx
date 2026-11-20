import { useState } from 'react'
import { Loader2, Pencil, Plus, Trash2, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import type { WhatsAppTemplate, WhatsAppTemplateInput } from '@/services/whatsappTemplates'
import { whatsappTemplateService } from '@/services/whatsappTemplates'

interface TemplatesPopoverProps {
  teamId: string
  templates: WhatsAppTemplate[]
  onRecarregar: () => Promise<void> | void
  onSelecionar: (t: WhatsAppTemplate) => void
}

interface FormTemplate {
  id: string | null
  title: string
  body: string
  shortcut: string
}

const VAZIO: FormTemplate = { id: null, title: '', body: '', shortcut: '' }

/** Atalho permitido: letras/números, 1–24 chars (o "/" é só o gatilho). */
function limparAtalho(v: string): string {
  return v
    .replace(/^\//, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .toLowerCase()
    .slice(0, 24)
}

/**
 * Popover ⚡ do composer: lista os templates do time; clicar preenche o campo
 * de texto (o operador ajusta antes de enviar; a assinatura é aplicada
 * normalmente pelo fluxo de envio, nada muda aqui). O link "Gerenciar
 * templates" abre o modal de CRUD (title + body + atalho tipo "/matricula").
 */
export function TemplatesPopover({
  teamId,
  templates,
  onRecarregar,
  onSelecionar,
}: TemplatesPopoverProps) {
  const [gerenciarAberto, setGerenciarAberto] = useState(false)
  const [form, setForm] = useState<FormTemplate | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const abrirNovo = () => setForm({ ...VAZIO })
  const abrirEdicao = (t: WhatsAppTemplate) =>
    setForm({ id: t.id, title: t.title, body: t.body, shortcut: t.shortcut || '' })

  const salvar = async () => {
    if (!form || !teamId) return
    const title = form.title.trim()
    const body = form.body.trim()
    if (!title || !body) {
      setErro('Preencha título e mensagem do template.')
      return
    }
    setSalvando(true)
    setErro(null)
    try {
      const payload: WhatsAppTemplateInput = {
        team: teamId,
        title,
        body,
        shortcut: limparAtalho(form.shortcut),
      }
      if (form.id)
        await whatsappTemplateService.update(form.id, {
          title: payload.title,
          body: payload.body,
          shortcut: payload.shortcut,
        })
      else await whatsappTemplateService.create(payload)
      setForm(null)
      await onRecarregar()
    } catch (e) {
      setErro(getErrorMessage(e))
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async (t: WhatsAppTemplate) => {
    try {
      await whatsappTemplateService.delete(t.id)
      await onRecarregar()
    } catch (e) {
      setErro(getErrorMessage(e))
    }
  }

  return (
    <div className="flex max-h-96 flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Zap className="h-4 w-4 text-amber-500" />
          Templates de resposta
        </div>
        <button
          type="button"
          onClick={() => setGerenciarAberto(true)}
          className="text-xs font-medium text-teal-600 hover:text-teal-700 hover:underline"
        >
          Gerenciar templates
        </button>
      </div>

      {erro && (
        <div className="border-b border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
          {erro}
        </div>
      )}

      <div className="overflow-y-auto">
        {templates.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">
            Nenhum template ainda. Clique em “Gerenciar templates” para criar o primeiro.
          </p>
        ) : (
          <div className="py-1">
            {templates.map((t) => (
              <div key={t.id} className="group flex items-start gap-2 px-3 py-2 hover:bg-slate-50">
                <button
                  type="button"
                  onClick={() => onSelecionar(t)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-baseline gap-2">
                    {t.shortcut && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">
                        /{t.shortcut}
                      </span>
                    )}
                    <span className="truncate text-sm font-medium text-slate-900">{t.title}</span>
                  </div>
                  <p className="truncate text-xs text-slate-500">{t.body}</p>
                </button>
                <button
                  type="button"
                  title="Editar"
                  onClick={() => abrirEdicao(t)}
                  className="mt-0.5 shrink-0 text-slate-400 hover:text-slate-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Excluir"
                  onClick={() => excluir(t)}
                  className="mt-0.5 shrink-0 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de CRUD */}
      <Dialog open={gerenciarAberto} onOpenChange={setGerenciarAberto}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Gerenciar templates</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {(form || templates.length === 0) && (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="mb-3 text-xs font-medium text-slate-600">
                  {form?.id ? 'Editar template' : 'Novo template'}
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Título</label>
                    <Input
                      value={form?.title ?? ''}
                      onChange={(e) => setForm((f) => (f ? { ...f, title: e.target.value } : f))}
                      placeholder="Ex.: Boas-vindas"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Atalho (opcional)
                    </label>
                    <Input
                      value={form?.shortcut ?? ''}
                      onChange={(e) =>
                        setForm((f) => (f ? { ...f, shortcut: limparAtalho(e.target.value) } : f))
                      }
                      placeholder="/matricula"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Mensagem
                    </label>
                    <Textarea
                      value={form?.body ?? ''}
                      onChange={(e) => setForm((f) => (f ? { ...f, body: e.target.value } : f))}
                      placeholder="Texto que preencherá o campo de mensagem"
                      rows={4}
                    />
                  </div>
                </div>
              </div>
            )}

            {!(form || templates.length === 0) && (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {templates.map((t) => (
                  <div key={t.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    {t.shortcut && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">
                        /{t.shortcut}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                    <button
                      type="button"
                      onClick={() => abrirEdicao(t)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => excluir(t)}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setGerenciarAberto(false)}>
              Fechar
            </Button>
            {!form && (
              <Button size="sm" onClick={abrirNovo}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Novo template
              </Button>
            )}
            {form && (
              <>
                <Button variant="ghost" size="sm" onClick={() => setForm(null)}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={salvar} disabled={salvando}>
                  {salvando && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  Salvar
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
