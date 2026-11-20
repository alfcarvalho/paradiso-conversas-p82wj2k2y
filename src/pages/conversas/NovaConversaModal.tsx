// Modal "+ Nova Conversa": cria a conversa no CRM sem falar com a Meta.
//
// O operador digita um telefone BR (com máscara, validando 10–11 dígitos depois
// do +55) e, opcionalmente, um nome. Ao confirmar, a conversa passa a existir
// no banco para a secretaria responder depois pelo composer — NENHUMA mensagem
// é enviada à Meta aqui (quem envia é o send-message, quando o operador
// escrever; fora da janela de 24h vale o fluxo de template já existente).
// Se o número já tem conversa (mesmos últimos 9 dígitos no time), ela é apenas
// aberta — nunca duplicada.

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import { dealService, whatsappService } from '@/services/crm'
import type { Deal } from '@/types/crm'
import { mensagemDeErro } from './conversasUtils'

interface NovaConversaModalProps {
  aberto: boolean
  onFechar: () => void
  /** Id da conversa criada (ou já existente) para abrir na janela. */
  onCriada: (id: string) => void
}

/** Máscara BR: +55 (DD) NNNNN-NNNN enquanto digita. */
export function mascaraTelefoneBR(valor: string): string {
  let d = valor.replace(/\D/g, '')
  if (d.startsWith('55') && d.length > 2 && d.length <= 13) d = d.slice(2)
  d = d.slice(0, 11)
  if (d.length === 0) return ''
  let saida = '+55'
  if (d.length > 0) saida += ' (' + d.slice(0, 2)
  if (d.length >= 2) saida += ')'
  if (d.length > 2) saida += ' ' + d.slice(2, d.length > 10 ? 7 : 6)
  if (d.length > (d.length > 10 ? 7 : 6)) saida += '-' + d.slice(d.length > 10 ? 7 : 6)
  return saida
}

/** Só os dígitos locais (sem DDI 55) — 10 (fixo) ou 11 (com nono dígito). */
export function digitosLocais(valor: string): string {
  let d = valor.replace(/\D/g, '')
  if (d.startsWith('55') && d.length > 2) d = d.slice(2)
  return d
}

export function NovaConversaModal({ aberto, onFechar, onCriada }: NovaConversaModalProps) {
  const { team } = useAuth()
  const [telefone, setTelefone] = useState('')
  const [nome, setNome] = useState('')
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState('')
  const [contatosBase, setContatosBase] = useState<Deal[]>([])
  const [buscaContato, setBuscaContato] = useState('')
  const [carregandoContatos, setCarregandoContatos] = useState(false)

  // Contatos da base do time (mesma fonte do casamento de nomes do inbox).
  useEffect(() => {
    if (!aberto || !team?.id) return
    let ativo = true
    setCarregandoContatos(true)
    dealService
      .getDealsByTeam(team.id)
      .then((deals: Deal[]) => {
        if (!ativo) return
        setContatosBase(deals.filter((d) => (d.contact_phone || '').replace(/\D/g, '').length >= 8))
      })
      .catch(() => {
        if (ativo) setContatosBase([])
      })
      .finally(() => {
        if (ativo) setCarregandoContatos(false)
      })
    return () => {
      ativo = false
    }
  }, [aberto, team?.id])

  const contatosFiltrados = useMemo(() => {
    const t = buscaContato.trim().toLowerCase()
    const soDigitos = t.replace(/\D/g, '')
    return contatosBase
      .filter((d) => {
        if (!t) return true
        const nomeContato = (d.contact_name || d.title || '').toLowerCase()
        const dig = (d.contact_phone || '').replace(/\D/g, '')
        return nomeContato.includes(t) || (soDigitos.length >= 3 && dig.includes(soDigitos))
      })
      .slice(0, 50)
  }, [contatosBase, buscaContato])

  const digitos = useMemo(() => digitosLocais(telefone), [telefone])
  const valido = digitos.length === 10 || digitos.length === 11

  const fechar = () => {
    if (criando) return
    setTelefone('')
    setNome('')
    setErro('')
    setBuscaContato('')
    onFechar()
  }

  // Cria (ou abre, se já existir) a conversa para um telefone, sem falar com a Meta.
  const criarPara = async (telefoneBruto: string, nomeContato: string) => {
    const numero = digitosLocais(telefoneBruto)
    if ((numero.length !== 10 && numero.length !== 11) || criando) return
    setCriando(true)
    setErro('')
    try {
      const conversa = await whatsappService.criarConversa({
        team_id: team?.id || '',
        telefone: numero,
        nome: nomeContato.trim(),
      })
      onCriada(conversa.id)
      fechar()
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível criar a conversa.'))
    } finally {
      setCriando(false)
    }
  }

  const confirmar = () => criarPara(digitos, nome)

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova conversa</DialogTitle>
          <DialogDescription>
            A conversa é criada aqui no CRM para você escrever depois. Nenhuma mensagem é enviada
            agora.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nova-conversa-telefone">Telefone (WhatsApp)</Label>
            <Input
              id="nova-conversa-telefone"
              value={telefone}
              onChange={(e) => setTelefone(mascaraTelefoneBR(e.target.value))}
              placeholder="+55 (11) 99999-9999"
              inputMode="tel"
              autoFocus
            />
            {telefone.length > 0 && !valido ? (
              <p className="text-xs text-red-600">
                Digite o número completo com DDD: {digitos.length} de 10 ou 11 dígitos.
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nova-conversa-nome">Nome (opcional)</Label>
            <Input
              id="nova-conversa-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome da família ou contato"
            />
          </div>
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <Label htmlFor="nova-conversa-busca-contato">Contatos da base</Label>
            <Input
              id="nova-conversa-busca-contato"
              value={buscaContato}
              onChange={(e) => setBuscaContato(e.target.value)}
              placeholder="Pesquisar por nome ou telefone"
            />
            <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200">
              {carregandoContatos ? (
                <p className="p-3 text-sm text-slate-500">Carregando contatos…</p>
              ) : contatosFiltrados.length === 0 ? (
                <p className="p-3 text-sm text-slate-500">Nenhum contato encontrado.</p>
              ) : (
                contatosFiltrados.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    disabled={criando}
                    onClick={() =>
                      criarPara(d.contact_phone || '', d.contact_name || d.title || '')
                    }
                    className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
                  >
                    <span className="w-full truncate font-medium text-slate-900">
                      {d.contact_name || d.title}
                    </span>
                    <span className="text-xs text-slate-500">
                      {mascaraTelefoneBR(d.contact_phone || '')}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
          {erro ? <p className="text-sm text-red-600">{erro}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={fechar} disabled={criando}>
            Cancelar
          </Button>
          <Button type="button" onClick={confirmar} disabled={!valido || criando}>
            {criando ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Criar conversa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
