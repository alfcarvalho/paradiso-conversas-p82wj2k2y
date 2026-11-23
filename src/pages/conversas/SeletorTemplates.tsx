import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowLeft, LayoutTemplate, Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getErrorMessage } from '@/lib/pocketbase/errors'
import { normalizarTexto } from '@/lib/texto'
import {
  enviarTemplateWhatsApp,
  listarTemplatesAprovados,
  type TemplateAprovado,
} from '@/services/whatsappTemplateEnvio'
import { nomeDaConversa, type WhatsAppConversa } from './conversasUtils'

interface SeletorTemplatesProps {
  conversa: WhatsAppConversa
  teamId?: string
  senderName: string
  onEnviado: () => Promise<void> | void
}

/** Números de variáveis {{n}} presentes no texto, em ordem. */
function variaveisDoTexto(texto: string): number[] {
  const nums = new Set<number>()
  const re = /\{\{(\d+)\}\}/g
  let m = re.exec(texto)
  while (m) {
    nums.add(Number(m[1]))
    m = re.exec(texto)
  }
  return [...nums].sort((a, b) => a - b)
}

/** Rótulo da variável: o que foi cadastrado no template; sem cadastro, genérico. */
function rotuloVariavel(t: TemplateAprovado, n: number): string {
  const label = (t.variables || []).find((v) => Number(v.index) === n)?.label
  return (label || '').trim() || `Variável {{${n}}}`
}

/** Primeiro token do nome ("Carolina Pessôa" → "Carolina"); vazio se não houver. */
function primeiroNome(nome: string): string {
  return (nome || '').trim().split(/\s+/)[0] || ''
}

/**
 * Rótulo é de nome do contato ("Nome do contato", "Nome da criança",
 * "Nome do responsável"…): começa por "nome" e não é o nome do operador.
 */
function ehRotuloNomeContato(rotulo: string): boolean {
  const r = normalizarTexto(rotulo)
  return r.startsWith('nome') && !r.includes('operador')
}

/** Substitui {{n}} pelos valores; variável vazia aparece como lacuna. */
function preencher(texto: string, valores: string[]): string {
  return texto.replace(/\{\{(\d+)\}\}/g, (_, n: string) => {
    const v = (valores[Number(n) - 1] || '').trim()
    return v || `{{${n}}}`
  })
}

/**
 * Seletor de templates aprovados da Meta, dentro da conversa. Lê a coleção
 * message_templates a cada abertura (status approved), então um template
 * sincronizado pela tela de templates aparece aqui sem mudança de código.
 */
export function SeletorTemplates({
  conversa,
  teamId,
  senderName,
  onEnviado,
}: SeletorTemplatesProps) {
  const [aberto, setAberto] = useState(false)
  const [lista, setLista] = useState<TemplateAprovado[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [escolhido, setEscolhido] = useState<TemplateAprovado | null>(null)
  const [valores, setValores] = useState<string[]>([])
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (!aberto || !teamId) return
    setCarregando(true)
    setErro(null)
    listarTemplatesAprovados(teamId)
      .then(setLista)
      .catch((e) => setErro(getErrorMessage(e)))
      .finally(() => setCarregando(false))
  }, [aberto, teamId])

  const fechar = () => {
    setAberto(false)
    setEscolhido(null)
    setValores([])
    setBusca('')
    setErro(null)
  }

  const escolher = (t: TemplateAprovado) => {
    const nums = variaveisDoTexto(t.body)
    const maior = nums.length ? nums[nums.length - 1] : 0
    // Pré-preenche pelo rótulo cadastrado: nome do operador com o usuário
    // logado; nome do contato com o primeiro nome do contato da conversa.
    // Demais variáveis ficam para o atendente digitar.
    const nomeContato = primeiroNome(nomeDaConversa(conversa))
    const iniciais = Array.from({ length: maior }, (_, i) => {
      const rotulo = rotuloVariavel(t, i + 1)
      if (/operador/i.test(rotulo)) return senderName || ''
      if (ehRotuloNomeContato(rotulo)) return nomeContato
      return ''
    })
    setEscolhido(t)
    setValores(iniciais)
    setErro(null)
  }

  const termo = normalizarTexto(busca.trim())
  const filtrados = lista.filter((t) =>
    normalizarTexto(`${t.name} ${t.meta_category || ''} ${t.body}`).includes(termo),
  )

  const previa = escolhido ? preencher(escolhido.body, valores) : ''

  const enviar = async () => {
    if (!escolhido || enviando) return
    if (valores.some((v) => !v.trim())) {
      setErro('Preencha todas as variáveis antes de enviar.')
      return
    }
    setEnviando(true)
    setErro(null)
    try {
      await enviarTemplateWhatsApp({
        phone: conversa.phone_number,
        teamId,
        senderName,
        previewText: previa,
        template: {
          name: escolhido.meta_template_name || escolhido.name,
          language: escolhido.language || 'pt_BR',
          params: valores.map((v) => v.trim()),
        },
      })
      fechar()
      await onEnviado()
    } catch (e) {
      setErro(getErrorMessage(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <button
        type="button"
        title="Templates aprovados (WhatsApp)"
        onClick={() => setAberto(true)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-teal-600 transition-colors hover:bg-teal-50"
      >
        <LayoutTemplate className="h-4 w-4" />
      </button>

      <Dialog open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Templates aprovados</DialogTitle>
          </DialogHeader>

          {erro && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          {!escolhido && (
            <div className="space-y-3">
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar template pelo nome ou texto…"
              />
              {carregando ? (
                <div className="flex items-center justify-center py-8 text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : lista.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500">
                  Nenhum template aprovado — submeta no WhatsApp Manager e clique em Sincronizar.
                </p>
              ) : filtrados.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Nenhum template encontrado para essa busca.
                </p>
              ) : (
                <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                  {filtrados.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => escolher(t)}
                      className="block w-full px-3 py-2 text-left hover:bg-slate-50"
                    >
                      <div className="flex items-baseline gap-2">
                        <span className="truncate font-mono text-sm font-medium text-slate-900">
                          {t.name}
                        </span>
                        {t.meta_category && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {t.meta_category}
                          </span>
                        )}
                      </div>
                      <p className="line-clamp-2 text-xs text-slate-500">{t.body}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {escolhido && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setEscolhido(null)}
                className="flex items-center gap-1 text-xs font-medium text-teal-600 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Voltar à lista
              </button>

              {valores.map((v, i) => (
                <div key={i}>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    {rotuloVariavel(escolhido, i + 1)}
                  </label>
                  <Input
                    value={v}
                    onChange={(e) =>
                      setValores((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))
                    }
                  />
                </div>
              ))}

              <div>
                <p className="mb-1 text-xs font-medium text-slate-600">Prévia</p>
                <div className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
                  {previa}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={fechar}>
                  Cancelar
                </Button>
                <Button size="sm" onClick={enviar} disabled={enviando}>
                  {enviando ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="mr-1 h-3.5 w-3.5" />
                  )}
                  Enviar template
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
