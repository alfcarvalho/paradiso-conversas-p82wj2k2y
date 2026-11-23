import { useEffect, useState } from 'react'
import { Loader2, Pencil } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import { getErrorMessage } from '@/lib/pocketbase/errors'

interface EditarNomeUsuarioProps {
  aberto: boolean
  onAberto: (v: boolean) => void
}

/**
 * Edita o nome do PRÓPRIO usuário logado. Só isso: e-mail, papel e vínculo de
 * time não são editáveis aqui (a regra de API da coleção users também bloqueia
 * role/team no próprio registro). O novo nome se propaga pela interface via
 * AuthContext (refreshAuth), atualizando sidebar, assinaturas e a variável
 * 'operador' do seletor de templates.
 */
export function EditarNomeUsuario({ aberto, onAberto }: EditarNomeUsuarioProps) {
  const { user, setNome } = useAuth()
  const [nome, setNomeLocal] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (aberto) {
      setNomeLocal(user?.name || '')
      setErro(null)
    }
  }, [aberto, user?.name])

  const salvar = async () => {
    if (salvando) return
    setSalvando(true)
    setErro(null)
    try {
      await setNome(nome)
      onAberto(false)
    } catch (e) {
      setErro(getErrorMessage(e))
    } finally {
      setSalvando(false)
    }
  }

  const mudou = (nome || '').trim() !== (user?.name || '').trim()

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar meu nome</DialogTitle>
          <DialogDescription>
            Este é o nome que aparece na interface e assina suas mensagens. E-mail e papel não mudam
            por aqui.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="editar-nome-usuario">Nome</Label>
          <Input
            id="editar-nome-usuario"
            value={nome}
            onChange={(e) => setNomeLocal(e.target.value)}
            placeholder="Seu nome completo"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && mudou && !salvando) void salvar()
            }}
          />
          {erro && (
            <p role="alert" className="text-xs text-red-600">
              {erro}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onAberto(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={() => void salvar()} disabled={salvando || !mudou || !nome.trim()}>
            {salvando ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Salvando…
              </>
            ) : (
              <>
                <Pencil className="h-4 w-4" /> Salvar
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
