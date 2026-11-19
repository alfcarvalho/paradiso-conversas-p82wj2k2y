import React, { useState, useEffect, useRef, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  MessageSquare,
  Send,
  Phone,
  Search,
  Check,
  CheckCheck,
  Bot,
  UserCheck,
  ShieldAlert,
  ArrowRight,
  Clock,
  Sparkles,
  Calendar,
  Baby,
  RefreshCw,
  Plus,
  ArrowLeft,
  ChevronDown,
  User,
  Users,
  MoreVertical,
  ExternalLink,
  Tag,
  Paperclip,
  Smile,
  FileText,
  Loader2,
  Filter,
  Megaphone,
  CheckCircle2,
  Trash2,
  AlertCircle,
  HelpCircle,
  Archive,
  History,
  Pencil,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  whatsappService,
  whatsappOfficialService,
  novaConversaService,
  walletsService,
  templatesService,
  dealService,
  activityService,
  teamService,
  schoolStructureService,
} from '@/services/crm'
import type {
  WhatsAppConversation,
  WhatsAppMessage,
  Deal,
  Activity,
  SchoolShift,
  LeadOrigin,
  TeamMember,
  SchoolGrade,
} from '@/types/crm'
import { TagChip, type ChipVariant } from '@/components/TagChip'
import { GradePicker } from '@/components/GradePicker'
import { useRealtime } from '@/hooks/use-realtime'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { getInitials, formatDateBR, formatRelativeTimeBR } from '@/lib/formatters'
import { SCHOOL_GRADES, LEAD_ORIGIN_LABELS } from '@/types/crm'
import {
  FormattedMessageRenderer,
  formatToWhatsAppMarkers,
} from '@/components/FormattedMessageRenderer'
import { useAudioRecorder } from '@/hooks/use-audio-recorder'
import { Mic, MicOff, Play, Square, Trash2 as Trash2Icon } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

// Quanto tempo a família está esperando resposta.
//
// Existe porque uma conversa em atendimento humano ficava parada sem que
// ninguém soubesse: a mensagem entrava, o bot se calava (é o comportamento
// correto) e a família ficava no vácuo. O aviso na lista é o que faz a
// secretaria ver quem está esperando — sem devolver a conversa ao bot
// automaticamente, que foi a decisão do Alfredo em 14/11.
const esperaMinutos = (conv: WhatsAppConversation): number | null => {
  const ref = conv.last_inbound_at || conv.last_message_at
  if (!ref) return null
  const ms = Date.now() - new Date(ref).getTime()
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60000)) : null
}

// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
  conv.display_name?.trim() ||
  conv.profile_name?.trim() ||
  conv.family_name?.trim() ||
  'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
  conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

// Bolha de mídia: o binário do arquivo fica na coleção whatsapp_media_files
// (persistido pelo hook send-media) e a bolha guarda a URL pública dele —
// imagem e áudio tocam de verdade e SOBREVIVEM ao refresh, porque a URL vem
// do servidor e não de um data URL vazio. Bolhas antigas (pré-persistência)
// não têm URL: caem no data URL vazio, que mostra a moldura sem o conteúdo.
const mediaSrc = (m: WhatsAppMessage): string => {
  if (m.media_url) return m.media_url
  const mime =
    m.mime ||
    (m.kind === 'image' ? 'image/png' : m.kind === 'audio' ? 'audio/ogg' : 'application/pdf')
  return `data:${mime};base64,`
}

const formatarEspera = (min: number): string => {
  if (min < 1) return 'agora'
  if (min < 60) return `${min} min`
  const horas = Math.floor(min / 60)
  if (horas < 24) return `${horas}h${min % 60 ? ` ${min % 60}min` : ''}`
  const dias = Math.floor(horas / 24)
  return `${dias}d${horas % 24 ? ` ${horas % 24}h` : ''}`
}

// =====================================================================
// REGIÃO RECUPERADA COMO COMENTÁRIO: o texto abaixo ficou corrompido
// com marcas de conflito repetidas (======= / REPLACE) e reinícios do
// componente. Nada aqui é compilado; o arquivo útil recomeça no
// "export const WhatsAppSimulator" logo após o fim deste comentário.
// =====================================================================
/*


=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')


=======

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}


=======

  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}



  // Conversations list & active selection
=======

=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Conversations list & active selection
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([])
=======



=======

=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')


=======

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}


=======

  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}



  // Conversations list & active selection
=======

=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

*/

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Conversations list & active selection
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([])
  const [selectedConv, setSelectedConv] = useState<WhatsAppConversation | null>(null)
  const [messages, setMessages] = useState<WhatsAppMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)

  // Filters & Search
  // A tela de Contatos manda ?telefone=... quando o atendente clica em
  // "abrir na Central"; aqui isso vira o termo de busca da lista.
  const [urlParams] = useSearchParams()
  const [searchTerm, setSearchTerm] = useState(() => urlParams.get('telefone') || '')
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all')
  const [selectedAttendantFilter, setSelectedAttendantFilter] = useState<string>('all')
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all')

  // Supporting CRM data for filters & tabs
  const [deals, setDeals] = useState<Deal[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])

  // Right panel Active Tab: 'mensagens' | 'perfil' | 'atividades'
  const [activeRightTab, setActiveRightTab] = useState<'mensagens' | 'perfil' | 'atividades'>(
    'mensagens',
  )

  // Associated Deal & Activities state for the active conversation
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null)
  const [dealActivities, setDealActivities] = useState<Activity[]>([])
  const [loadingDealDetails, setLoadingDealDetails] = useState(false)
  const [savingDeal, setSavingDeal] = useState(false)

  // Deal Form editable fields
  const [dealTitle, setDealTitle] = useState('')
  const [dealChildName, setDealChildName] = useState('')
  const [dealChildDob, setDealChildDob] = useState('')
  const [dealGrade, setDealGrade] = useState('')
  const [dealShift, setDealShift] = useState<SchoolShift>('matutino')
  const [dealMotherName, setDealMotherName] = useState('')
  const [dealFatherName, setDealFatherName] = useState('')
  const [dealContactPhone, setDealContactPhone] = useState('')
  const [dealContactEmail, setDealContactEmail] = useState('')
  const [dealOrigin, setDealOrigin] = useState<LeadOrigin>('site')
  const [dealVisitDate, setDealVisitDate] = useState('')
  const [dealVisitConductor, setDealVisitConductor] = useState('')
  const [dealVisitNotes, setDealVisitNotes] = useState('')

  // New Activity form state
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newActivityType, setNewActivityType] = useState<
    'call' | 'email' | 'meeting' | 'follow-up' | 'note'
  >('follow-up')
  const [newActivityDate, setNewActivityDate] = useState('')
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Conversations list & active selection
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([])
  const [selectedConv, setSelectedConv] = useState<WhatsAppConversation | null>(null)
  const [messages, setMessages] = useState<WhatsAppMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)

  // Filters & Search
  // A tela de Contatos manda ?telefone=... quando o atendente clica em
  // "abrir na Central"; aqui isso vira o termo de busca da lista.
  const [urlParams] = useSearchParams()
  const [searchTerm, setSearchTerm] = useState(() => urlParams.get('telefone') || '')
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all')
  const [selectedAttendantFilter, setSelectedAttendantFilter] = useState<string>('all')
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all')

  // Supporting CRM data for filters & tabs
  const [deals, setDeals] = useState<Deal[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])

  // Right panel Active Tab: 'mensagens' | 'perfil' | 'atividades'
  const [activeRightTab, setActiveRightTab] = useState<'mensagens' | 'perfil' | 'atividades'>(
    'mensagens',
  )

  // Associated Deal & Activities state for the active conversation
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null)
  const [dealActivities, setDealActivities] = useState<Activity[]>([])
  const [loadingDealDetails, setLoadingDealDetails] = useState(false)
  const [savingDeal, setSavingDeal] = useState(false)

  // Deal Form editable fields
  const [dealTitle, setDealTitle] = useState('')
  const [dealChildName, setDealChildName] = useState('')
  const [dealChildDob, setDealChildDob] = useState('')
  const [dealGrade, setDealGrade] = useState('')
  const [dealShift, setDealShift] = useState<SchoolShift>('matutino')
  const [dealMotherName, setDealMotherName] = useState('')
  const [dealFatherName, setDealFatherName] = useState('')
  const [dealContactPhone, setDealContactPhone] = useState('')
  const [dealContactEmail, setDealContactEmail] = useState('')
  const [dealOrigin, setDealOrigin] = useState<LeadOrigin>('site')
  const [dealVisitDate, setDealVisitDate] = useState('')
  const [dealVisitConductor, setDealVisitConductor] = useState('')
  const [dealVisitNotes, setDealVisitNotes] = useState('')

  // New Activity form state
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newActivityType, setNewActivityType] = useState<
    'call' | 'email' | 'meeting' | 'follow-up' | 'note'
  >('follow-up')
  const [newActivityDate, setNewActivityDate] = useState('')

  // ---------------------------------------------------------------------
  // MODAL: NOVA CONVERSA — A ESCOLA ESCREVE PARA A FAMÍLIA
  //
  // ANTES este modal pedia "Mensagem Inicial da Família", ou seja, inventava
  // uma mensagem RECEBIDA. O texto entrava como se a família tivesse escrito,
  // o bot respondia e a conversa caía na caixa da escola. A secretaria
  // queria o contrário: escrever para a família.
  //
  // AGORA: o texto é a mensagem que a ESCOLA envia, e o destinatário é
  // escolhido por carteira de contato, série e turno (ou um número avulso).
  // ---------------------------------------------------------------------
  const [isNewConvModalOpen, setIsNewConvModalOpen] = useState(false)
  const [newMessage, setNewMessage] = useState(
    'Olá! Aqui é a secretaria da Escola Paradiso. Podemos conversar sobre a matrícula do seu filho?',
  )
  const [wallets, setWallets] = useState<Array<{ id: string; name: string; code?: string }>>([])
  const [selWallets, setSelWallets] = useState<string[]>([])
  const [selGrade, setSelGrade] = useState<string>('')
  const [selShift, setSelShift] = useState<string>('')
  const [modoDestino, setModoDestino] = useState<'carteira' | 'avulso'>('carteira')
  const [avulsoPhone, setAvulsoPhone] = useState('')
  const [previaTotal, setPreviaTotal] = useState<number | null>(null)
  const [previaAmostra, setPreviaAmostra] = useState<
    Array<{ nome: string; telefone: string; serie?: string; turno?: string }>
  >([])
  const [contandoPrevia, setContandoPrevia] = useState(false)
  const [sendingNewConv, setSendingNewConv] = useState(false)
  const [sendingMedia, setSendingMedia] = useState(false)
  const mediaInputRef = useRef<HTMLInputElement | null>(null)

  // ---------------------------------------------------------------------
  // CONFIRMAÇÃO DE TESTE COM O BOT ATIVO
  //
  // O composer envia a mensagem "como se fosse a família" — é um teste.
  // Com o bot ativo, o agente IA responde e a resposta sai DE VERDADE pela
  // API oficial da Meta (e a janela de 24h pode recusar, erro 131047). Antes
  // disso, um clique acidental bastava. A confirmação discreta evita que um
  // teste vire conversa real.
  // ---------------------------------------------------------------------
  const [pendingBotTest, setPendingBotTest] = useState<string | null>(null)
  const confirmarEnvio = (texto: string) => {
    if (selectedConv?.status === 'human_takeover') {
      handleSendMessage(texto)
    } else {
      setPendingBotTest(texto)
    }
  }

   // ---------------------------------------------------------------------
   // MICROFONE: gravar → preview (play + descartar) → enviar como voz
   //
   // Usa o hook useAudioRecorder. O preview fica ACIMA do composer e só
   // some quando a família envia ou descarta. Enviar chama o MESMO serviço
   // do clipe: whatsappOfficialService.sendWhatsAppMedia (OGG/opus, voice).
   // Permissão negada → mensagem amigável, sem travar o composer.
   // ---------------------------------------------------------------------
  const {
    recording: micState,
    segundos: micSeconds,
    erro: micError,
    preview: audioPreview,
    startRecording,
    stopRecording,
    discard: resetRecording,
  } = useAudioRecorder()
  const audioDraft = audioPreview
  const [sendingAudio, setSendingAudio] = useState(false)
  const [fontesPrevia, setFontesPrevia] = useState<{ alunos?: number; negocios?: number }>({})

  // Permissão negada / sem microfone: aviso amigável, composer nunca trava.
  useEffect(() => {
    if (micError) {
      toast({ variant: 'destructive', title: 'Microfone', description: micError })
      resetRecording()
    }
  }, [micError, resetRecording])

  // Envia a gravação como VOZ (mesmo caminho do clipe: send-media, voice=true).
  const handleSendAudio = async () => {
    if (!audioDraft || !selectedConv) return
    const arquivo = new File([audioDraft.blob], audioDraft.filename || 'audio-voz.ogg', {
      type: audioDraft.mime || audioDraft.blob.type || 'audio/ogg',
    })
    setSendingAudio(true)
    try {
      await handleSendMedia(arquivo)
      resetRecording()
    } finally {
      setSendingAudio(false)
    }
  }

  // ---------------------------------------------------------------------
  // TEMPLATE E TESTE
  //
  // Texto livre só chega a quem falou com a escola nas últimas 24h. Para
  // "iniciar conversa" a família NÃO falou — então template aprovado é o
  // único caminho que entrega de verdade. Por isso ele é o modo padrão.
  // ---------------------------------------------------------------------
  const [templates, setTemplates] = useState<
    Array<{ id: string; name: string; body?: string; status?: string; meta_template_name?: string }>
  >([])
  const [selTemplateId, setSelTemplateId] = useState<string>('')
  const [tplValues, setTplValues] = useState<string[]>([])
  const [modoEnvio, setModoEnvio] = useState<'template' | 'texto'>('template')
  const [modoTeste, setModoTeste] = useState(false)
  const [testePhone, setTestePhone] = useState('')

  // Transfer Attendant Modal
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [transferTargetUserId, setTransferTargetUserId] = useState<string>('')

  // Ready-to-send canned messages (respostas rápidas)
  const [showQuickReplies, setShowQuickReplies] = useState(false)

  // Mobile layout state: when true on small screens, show chat details rather than list
  const [mobileShowChat, setMobileShowChat] = useState(false)

  const chatEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
=======
REPLACE-MARK
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Conversations list & active selection
=======
REPLACE-MARK
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
=======
REPLACE-MARK
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()

REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
// Bolha de mídia: o binário do arquivo fica na coleção whatsapp_media_files
// (persistido pelo hook send-media) e a bolha guarda a URL pública dele —
// imagem e áudio tocam de verdade e SOBREVIVEM ao refresh, porque a URL vem
// do servidor e não de um data URL vazio. Bolhas antigas (pré-persistência)
// não têm URL: caem no data URL vazio, que mostra a moldura sem o conteúdo.
const mediaSrc = (m: WhatsAppMessage): string => {
  if (m.media_url) return m.media_url
  const mime =
    m.mime ||
    (m.kind === 'image' ? 'image/png' : m.kind === 'audio' ? 'audio/ogg' : 'application/pdf')
  return `data:${mime};base64,`
}

const formatarEspera = (min: number): string => {
  if (min < 1) return 'agora'
  if (min < 60) return `${min} min`
  const horas = Math.floor(min / 60)
  if (horas < 24) return `${horas}h${min % 60 ? ` ${min % 60}min` : ''}`
  const dias = Math.floor(horas / 24)
  return `${dias}d${horas % 24 ? ` ${horas % 24}h` : ''}`
}

=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
=======
REPLACE-MARK
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
=======
REPLACE-MARK
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
=======
REPLACE-MARK
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

=======
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
REPLACE
// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
=======
=======
// Nome de exibição do contato: nome REAL da pessoa quando o telefone casou
// com a base fundadora (ou quando a equipe editou); senão o nome do perfil do
// WhatsApp; por fim o family_name legado. O profile_name NUNCA é sobrescrito —
// continua aparecendo como "perfil: ..." ao lado, mesmo depois da edição.
const nomeDeExibicao = (conv: WhatsAppConversation): string =>
 conv.display_name?.trim() ||
 conv.profile_name?.trim() ||
 conv.family_name?.trim() ||
 'Família'

// Chave de agrupamento familiar: o family_key gravado pelo inbound (id da
// família na base fundadora) ou, como fallback, o negócio vinculado.
const chaveFamiliaDe = (conv: WhatsAppConversation): string =>
 conv.family_key?.trim() || (conv.deal ? `deal:${conv.deal}` : '')

// Faixas de urgência: o que a secretaria precisa ver primeiro.
const urgenciaDaEspera = (min: number | null): 'ok' | 'atencao' | 'critico' => {
  if (min === null) return 'ok'
  if (min >= 240) return 'critico' // 4 horas ou mais
  if (min >= 30) return 'atencao' // meia hora ou mais
  return 'ok'
}

export const WhatsAppSimulator: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  // Conversations list & active selection
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([])
  const [selectedConv, setSelectedConv] = useState<WhatsAppConversation | null>(null)
  const [messages, setMessages] = useState<WhatsAppMessage[]>([])
  const [inputText, setInputText] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)

  // Filters & Search
  // A tela de Contatos manda ?telefone=... quando o atendente clica em
  // "abrir na Central"; aqui isso vira o termo de busca da lista.
  const [urlParams] = useSearchParams()
  const [searchTerm, setSearchTerm] = useState(() => urlParams.get('telefone') || '')
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all')
  const [selectedAttendantFilter, setSelectedAttendantFilter] = useState<string>('all')
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all')

  // Supporting CRM data for filters & tabs
  const [deals, setDeals] = useState<Deal[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([])
  const [grades, setGrades] = useState<SchoolGrade[]>([])

  // Right panel Active Tab: 'mensagens' | 'perfil' | 'atividades'
  const [activeRightTab, setActiveRightTab] = useState<'mensagens' | 'perfil' | 'atividades'>(
    'mensagens',
  )

  // Associated Deal & Activities state for the active conversation
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null)
  const [dealActivities, setDealActivities] = useState<Activity[]>([])
  const [loadingDealDetails, setLoadingDealDetails] = useState(false)
  const [savingDeal, setSavingDeal] = useState(false)

  // Deal Form editable fields
  const [dealTitle, setDealTitle] = useState('')
  const [dealChildName, setDealChildName] = useState('')
  const [dealChildDob, setDealChildDob] = useState('')
  const [dealGrade, setDealGrade] = useState('')
  const [dealShift, setDealShift] = useState<SchoolShift>('matutino')
  const [dealMotherName, setDealMotherName] = useState('')
  const [dealFatherName, setDealFatherName] = useState('')
  const [dealContactPhone, setDealContactPhone] = useState('')
  const [dealContactEmail, setDealContactEmail] = useState('')
  const [dealOrigin, setDealOrigin] = useState<LeadOrigin>('site')
  const [dealVisitDate, setDealVisitDate] = useState('')
  const [dealVisitConductor, setDealVisitConductor] = useState('')
  const [dealVisitNotes, setDealVisitNotes] = useState('')

  // New Activity form state
  const [newActivityTitle, setNewActivityTitle] = useState('')
  const [newActivityType, setNewActivityType] = useState<
    'call' | 'email' | 'meeting' | 'follow-up' | 'note'
  >('follow-up')
  const [newActivityDate, setNewActivityDate] = useState('')

  // ---------------------------------------------------------------------
  // MODAL: NOVA CONVERSA — A ESCOLA ESCREVE PARA A FAMÍLIA
  //
  // ANTES este modal pedia "Mensagem Inicial da Família", ou seja, inventava
  // uma mensagem RECEBIDA. O texto entrava como se a família tivesse escrito,
  // o bot respondia e a conversa caía na caixa da escola. A secretaria
  // queria o contrário: escrever para a família.
  //
  // AGORA: o texto é a mensagem que a ESCOLA envia, e o destinatário é
  // escolhido por carteira de contato, série e turno (ou um número avulso).
  // ---------------------------------------------------------------------
  const [isNewConvModalOpen, setIsNewConvModalOpen] = useState(false)
  const [newMessage, setNewMessage] = useState(
    'Olá! Aqui é a secretaria da Escola Paradiso. Podemos conversar sobre a matrícula do seu filho?',
  )
  const [wallets, setWallets] = useState<Array<{ id: string; name: string; code?: string }>>([])
  const [selWallets, setSelWallets] = useState<string[]>([])
  const [selGrade, setSelGrade] = useState<string>('')
  const [selShift, setSelShift] = useState<string>('')
  const [modoDestino, setModoDestino] = useState<'carteira' | 'avulso'>('carteira')
  const [avulsoPhone, setAvulsoPhone] = useState('')
  const [previaTotal, setPreviaTotal] = useState<number | null>(null)
  const [previaAmostra, setPreviaAmostra] = useState<
    Array<{ nome: string; telefone: string; serie?: string; turno?: string }>
  >([])
  const [contandoPrevia, setContandoPrevia] = useState(false)
  const [sendingNewConv, setSendingNewConv] = useState(false)
  const [sendingMedia, setSendingMedia] = useState(false)
  const mediaInputRef = useRef<HTMLInputElement | null>(null)

  // ---------------------------------------------------------------------
  // CONFIRMAÇÃO DE TESTE COM O BOT ATIVO
  //
  // O composer envia a mensagem "como se fosse a família" — é um teste.
  // Com o bot ativo, o agente IA responde e a resposta sai DE VERDADE pela
  // API oficial da Meta para o celular da família (e a janela de 24h pode
  // recusar, erro 131047). Antes disso, um clique acidental bastava.
  // A confirmação discreta evita que um teste vire conversa real.
  // ---------------------------------------------------------------------
  const [pendingBotTest, setPendingBotTest] = useState<string | null>(null)
  const confirmarEnvio = (texto: string) => {
    if (selectedConv?.status === 'human_takeover') {
      handleSendMessage(texto)
    } else {
      setPendingBotTest(texto)
    }
  }

   // ---------------------------------------------------------------------
   // MICROFONE: gravar → preview (play + descartar) → enviar como voz
  //
  // Usa o hook useAudioRecorder. O preview fica ACIMA do composer e só
  // some quando a família envia ou descarta. Enviar chama o MESMO serviço
  // do clipe: whatsappOfficialService.sendWhatsAppMedia (OGG/opus, voice).
  // Permissão negada → mensagem amigável, sem travar o composer.
  // ---------------------------------------------------------------------
  const {
    recording: micState,
    segundos: micSeconds,
    erro: micError,
    preview: audioPreview,
    startRecording,
    stopRecording,
    discard: resetRecording,
  } = useAudioRecorder()
  const audioDraft = audioPreview
  const [sendingAudio, setSendingAudio] = useState(false)
  const [fontesPrevia, setFontesPrevia] = useState<{ alunos?: number; negocios?: number }>({})

  // Permissão negada / sem microfone: aviso amigável, composer nunca trava.
  useEffect(() => {
    if (micError) {
      toast({ variant: 'destructive', title: 'Microfone', description: micError })
      resetRecording()
    }
  }, [micError, resetRecording])

  // Envia a gravação como VOZ (mesmo caminho do clipe: send-media, voice=true).
  const handleSendAudio = async () => {
    if (!audioDraft || !selectedConv) return
    const arquivo = new File([audioDraft.blob], audioDraft.filename || 'audio-voz.ogg', {
      type: audioDraft.mime || audioDraft.blob.type || 'audio/ogg',
    })
    setSendingAudio(true)
    try {
      await handleSendMedia(arquivo)
      resetRecording()
    } finally {
      setSendingAudio(false)
    }
  }

  // ---------------------------------------------------------------------
  // TEMPLATE E TESTE
  //
  // Texto livre só chega a quem falou com a escola nas últimas 24h. Para
  // "iniciar conversa" a família NÃO falou — então template aprovado é o
  // único caminho que entrega de verdade. Por isso ele é o modo padrão.
  // ---------------------------------------------------------------------
  const [templates, setTemplates] = useState<
    Array<{ id: string; name: string; body?: string; status?: string; meta_template_name?: string }>
  >([])
  const [selTemplateId, setSelTemplateId] = useState<string>('')
  const [tplValues, setTplValues] = useState<string[]>([])
  const [modoEnvio, setModoEnvio] = useState<'template' | 'texto'>('template')
  const [modoTeste, setModoTeste] = useState(false)
  const [testePhone, setTestePhone] = useState('')

  // Transfer Attendant Modal
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false)
  const [transferTargetUserId, setTransferTargetUserId] = useState<string>('')

  // Ready-to-send canned messages (respostas rápidas)
  const [showQuickReplies, setShowQuickReplies] = useState(false)

  // Mobile layout state: when true on small screens, show chat details rather than list
  const [mobileShowChat, setMobileShowChat] = useState(false)

  const chatEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // Load team data (conversations, deals, members, grades)
  const loadInitialData = async () => {
    if (!team?.id) return
    setFetching(true)
    try {
      // -------------------------------------------------------------------
      // ABERTURA DA CENTRAL — carregar só o que a tela mostra
      //
      // ANTES: as conversas da escola inteiras + TODOS os negócios (3.4 mil,
      // com expand de etapa e responsável) + membros + séries + carteiras +
      // templates, tudo junto, antes de pintar a primeira linha. Era a maior
      // parte da lentidão relatada em 18/11.
      //
      // AGORA: as 200 conversas mais recentes primeiro, em paralelo apenas com
      // o que é pequeno (membros, séries, carteiras, templates). Os negócios
      // são buscados DEPOIS, só os que pertencem a essas conversas — poucas
      // dezenas, em vez de milhares.
      //
      // A tela fica utilizável em bem menos tempo e o resto chega logo atrás.
      // -------------------------------------------------------------------
      const [convsData, membersData, gradesData, walletsData, tplData] = await Promise.all([
        whatsappService
          .getConversationsByTeam(team.id, 200)
          .catch(() => [] as WhatsAppConversation[]),
        teamService.getMembers(team.id).catch(() => [] as TeamMember[]),
        schoolStructureService.getGradesByTeam(team.id).catch(() => [] as SchoolGrade[]),
        // Carteiras de contato da escola: é por elas que a secretaria escolhe
        // para quem escrever na nova conversa.
        walletsService.getByTeam(team.id).catch(() => [] as any[]),
        // Templates aprovados: é o único caminho que ENTREGA mensagem para
        // família que não falou com a escola nas últimas 24 horas.
        templatesService.getByTeam(team.id).catch(() => [] as any[]),
      ])

      setConversations(convsData)
      setTeamMembers(membersData)
      setGrades(gradesData)
      setWallets(walletsData as Array<{ id: string; name: string; code?: string }>)
      setTemplates(tplData as any[])

      // Negócios SÓ das conversas visíveis (ver getDealsForConversations).
      const dealsData = await dealService
        .getDealsForConversations(
          team.id,
          convsData.map((c) => c.deal || '').filter(Boolean),
          convsData.map((c) => c.phone_number || '').filter(Boolean),
        )
        .catch(() => [] as Deal[])
      setDeals(dealsData)

      // Auto-select first conversation if none selected yet
      if (convsData.length > 0 && !selectedConv) {
        selectConversation(convsData[0], dealsData)
      } else if (selectedConv) {
        // Refresh selected conversation reference
        const refreshed = convsData.find((c) => c.id === selectedConv.id)
        if (refreshed) {
          setSelectedConv(refreshed)
          setMessages(refreshed.messages_history || [])
        }
      }
    } catch (err) {
      console.error('Error loading WhatsApp simulator data:', err)
    } finally {
      setFetching(false)
    }
  }

  useEffect(() => {
    loadInitialData()
  }, [team?.id])

  // ---------------------------------------------------------------------
  // Atualização ao vivo da caixa de entrada.
  //
  // ACHADO (14/11/2026): a Caixa de Conversas carregava UMA VEZ, ao abrir a
  // tela. Mensagem nova de família entrava no banco, o bot respondia, e a
  // lista continuava igual até alguém recarregar a página. O Alfredo via o
  // CRM "sem mensagens" com tráfego alto — de fato a mensagem existia, mas a
  // tela não tinha como saber.
  //
  // Escuta a coleção e recarrega. O atraso de 800ms agrupa as várias
  // gravações que uma única mensagem provoca (conversa, lead, atividades),
  // para não disparar quatro recarregamentos seguidos.
  const recarregarTimer = useRef<number | null>(null)
  useRealtime(
    'whatsapp_conversations',
    () => {
      if (recarregarTimer.current) window.clearTimeout(recarregarTimer.current)
      recarregarTimer.current = window.setTimeout(() => {
        // Recarrega só as conversas: é o que mudou. Não mexe no lead em edição.
        if (!team?.id)
          return whatsappService
            .getConversationsByTeam(team.id)
            .then((convs) => {
              setConversations(convs)
              setSelectedConv((atual) => {
                if (!atual) return convs.length > 0 ? convs[0] : null
                const novo = convs.find((c) => c.id === atual.id)
                if (novo) setMessages(novo.messages_history || [])
                return novo || atual
              })
            })
            .catch(() => {})
      }, 800)
    },
    Boolean(team?.id),
  )

  // Rede de segurança: se a plataforma não entregar o evento (aba em segundo
  // plano, conexão caída), atualiza a cada 30s. Barato: uma consulta.
  useEffect(() => {
    if (!team?.id) return
    const t = window.setInterval(() => {
      whatsappService
        .getConversationsByTeam(team.id)
        .then((convs) => {
          setConversations(convs)
          setSelectedConv((atual) => {
            if (!atual) return convs.length > 0 ? convs[0] : null
            const novo = convs.find((c) => c.id === atual.id)
            if (novo) setMessages(novo.messages_history || [])
            return novo || atual
          })
        })
        .catch(() => {})
    }, 30000)
    return () => window.clearInterval(t)
  }, [team?.id])

  // Helper to find associated deal for a conversation
  const findDealForConv = (conv: WhatsAppConversation, dealsList: Deal[] = deals): Deal | null => {
    if (conv.deal) {
      const byId = dealsList.find((d) => d.id === conv.deal)
      if (byId) return byId
    }
    const cleanConvPhone = (conv.phone_number || '').replace(/\D/g, '')
    if (cleanConvPhone) {
      const match = dealsList.find((d) => {
        const dPhone = (d.contact_phone || '').replace(/\D/g, '')
        return (
          dPhone &&
          (cleanConvPhone.endsWith(dPhone.slice(-8)) || dPhone.endsWith(cleanConvPhone.slice(-8)))
        )
      })
      if (match) return match
    }
    return null
  }

  // Helper to select a conversation and load associated CRM deal
  const selectConversation = async (conv: WhatsAppConversation, dealsList: Deal[] = deals) => {
    setSelectedConv(conv)
    setMessages(conv.messages_history || [])
    setMobileShowChat(true)

    const matchedDeal = findDealForConv(conv, dealsList)
    if (matchedDeal) {
      setActiveDeal(matchedDeal)
      populateDealFields(matchedDeal)
      loadActivitiesForDeal(matchedDeal.id)
    } else {
      setActiveDeal(null)
      setDealActivities([])
      clearDealFields(conv)
    }
  }

  const populateDealFields = (deal: Deal) => {
    setDealTitle(deal.title || '')
    setDealChildName(deal.child_name || '')
    setDealChildDob(deal.child_dob ? deal.child_dob.split('T')[0] : '')
    setDealGrade(deal.grade || '')
    setDealShift(deal.shift || 'matutino')
    setDealMotherName(deal.mother_name || '')
    setDealFatherName(deal.father_name || '')
    setDealContactPhone(deal.contact_phone || '')
    setDealContactEmail(deal.contact_email || '')
    setDealOrigin(deal.origin || 'site')
    setDealVisitDate(deal.visit_date ? deal.visit_date.split('T')[0] : '')
    setDealVisitConductor(deal.visit_conductor || '')
    setDealVisitNotes(deal.visit_notes || '')
  }

  const clearDealFields = (conv: WhatsAppConversation) => {
    setDealTitle(conv.family_name || 'Família')
    setDealChildName('')
    setDealChildDob('')
    setDealGrade('')
    setDealShift('matutino')
    setDealMotherName('')
    setDealFatherName('')
    setDealContactPhone(conv.phone_number || '')
    setDealContactEmail('')
    setDealOrigin('outro')
    setDealVisitDate('')
    setDealVisitConductor('')
    setDealVisitNotes('')
  }

  const loadActivitiesForDeal = async (dealId: string) => {
    setLoadingDealDetails(true)
    try {
      const acts = await activityService.getActivitiesByDeal(dealId)
      setDealActivities(acts)
    } catch {
      setDealActivities([])
    } finally {
      setLoadingDealDetails(false)
    }
  }

  // Resolve Attendant (owner) for a conversation
  const getAttendantName = (conv: WhatsAppConversation): string => {
    const matchedDeal = findDealForConv(conv)
    if (matchedDeal?.expand?.owner?.name) {
      return matchedDeal.expand.owner.name
    }
    if (matchedDeal?.owner) {
      const m = teamMembers.find((item) => item.user === matchedDeal.owner)
      if (m?.expand?.user?.name) return m.expand.user.name
    }
    // NOME DO ATENDENTE — nunca inventado.
    //
    // Antes: `'Letticia (Secretaria)'` fixo no código. Toda conversa em
    // atendimento humano aparecia como sendo da Letticia, mesmo quando quem
    // respondia era outra pessoa (ou o próprio Alfredo testando). Em
    // 18/11/2026 ele reclamou: "as respostas estão saindo com o nome de
    // atendente da Letícia".
    //
    // Ordem: dono do negócio → quem assumiu a conversa → quem está logado →
    // "Secretaria". Sem nome de pessoa inventado em nenhum caso.
    if (conv.status === 'human_takeover') {
      const assumiu =
        (conv as unknown as { handled_by?: string }).handled_by ||
        (conv as unknown as { assigned_to?: string }).assigned_to ||
        ''
      if (assumiu) {
        const membro = teamMembers.find((item) => item.user === assumiu)
        const nomeMembro = membro?.expand?.user?.name
        if (nomeMembro) return nomeMembro
      }
      if (user?.name) return user.name
      return 'Secretaria'
    }
    return 'Agente IA Escolar'
  }

  // Derive chips for a conversation (grade, shift, enrollment type, status)
  const getConversationChips = (
    conv: WhatsAppConversation,
  ): Array<{ label: string; variant: ChipVariant }> => {
    const chips: Array<{ label: string; variant: ChipVariant }> = []
    const matchedDeal = findDealForConv(conv)

    // Grade chip
    const gradeVal = matchedDeal?.grade
    if (gradeVal) {
      chips.push({ label: gradeVal, variant: 'teal' })
    } else if (conv.family_name?.toLowerCase().includes('infantil')) {
      chips.push({ label: 'Infantil', variant: 'teal' })
    }

    // Shift chip
    if (matchedDeal?.shift) {
      chips.push({
        label: matchedDeal.shift === 'matutino' ? 'Manhã' : 'Tarde',
        variant: matchedDeal.shift === 'matutino' ? 'amber' : 'indigo',
      })
    }

    // Type chip (Rematrícula vs Leads / Nova Matrícula)
    const isRemat =
      matchedDeal?.title?.toLowerCase().includes('rematr') ||
      conv.family_name?.toLowerCase().includes('rematr')
    chips.push({
      label: isRemat ? 'Rematrícula' : 'leads',
      variant: isRemat ? 'purple' : 'emerald',
    })

    // If there is an active visit scheduled
    if (matchedDeal?.visit_date) {
      chips.push({ label: 'agendamentos', variant: 'violet' })
    }

    // Ad attribution (Click-to-WhatsApp): priority over the matched deal
    const adHeadline = matchedDeal?.ad_headline || conv.ad_headline
    if (adHeadline) {
      chips.push({ label: `Anúncio: ${adHeadline}`, variant: 'rose' })
    }

    return chips
  }

  // Filtered conversations
  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim()
        const nameMatch = (conv.family_name || '').toLowerCase().includes(term)
        const phoneMatch = (conv.phone_number || '').includes(term)
        const lastMsgMatch = (conv.last_message || '').toLowerCase().includes(term)
        if (!nameMatch && !phoneMatch && !lastMsgMatch) return false
      }

      // Grade filter
      if (selectedGradeFilter !== 'all') {
        const matchedDeal = findDealForConv(conv)
        if (matchedDeal?.grade !== selectedGradeFilter) {
          return false
        }
      }

      // Attendant filter
      if (selectedAttendantFilter !== 'all') {
        const matchedDeal = findDealForConv(conv)
        if (matchedDeal?.owner !== selectedAttendantFilter) {
          return false
        }
      }

      // Status filter
      if (selectedStatusFilter !== 'all') {
        if (conv.status !== selectedStatusFilter) {
          return false
        }
      }

      return true
    })
  }, [
    conversations,
    searchTerm,
    selectedGradeFilter,
    selectedAttendantFilter,
    selectedStatusFilter,
    deals,
  ])

  // Count unread / attention badge
  const unreadCountTotal = useMemo(() => {
    return conversations.filter((c) => c.status === 'human_takeover' || (c.message_count || 0) > 0)
      .length
  }, [conversations])

  // -------------------------------------------------------------------
  // ENVIO DE MÍDIA (imagem/áudio/PDF/doc)
  //
  // Lê o arquivo como base64 e chama /whatsapp/send-media. Sem token da Meta
  // configurado o backend grava a bolha localmente (delivered:false) e
  // responde 200 com warning — a mídia só sai de verdade quando o WhatsApp
  // Oficial estiver ativado. Depois relê a conversa do servidor, que é a
  // fonte da verdade do histórico (mesma regra do handleSendMessage).
  // -------------------------------------------------------------------
  const handleSendMedia = async (file: File) => {
    if (!selectedConv || !team?.id || loading) return
    if (file.size > 16 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'Arquivo muito grande',
        description: 'O tamanho máximo para envio é 16 MB.',
      })
      return
    }
    setLoading(true)
    try {
      const res = await whatsappOfficialService.sendWhatsAppMedia(
        selectedConv.id,
        file,
        // REMETENTE REAL: quem da secretaria enviou aparece na bolha (nada de
        // nome fixo). O hook send-media grava sender_name no messages_history.
        user?.name || undefined,
      )
      // AVISO HONESTO (18/11/2026): o envio pode terminar 200 e NÃO entregar
      // (a Meta recusa o arquivo, a janela de 24h está fechada, etc.). Antes o
      // toast dizia "Mídia registrada no CRM" e a bolha ganhava tique verde,
      // então parecia enviado. Agora: `delivered` decide a mensagem, e o
      // motivo devolvido pela Meta aparece para a secretaria.
      if (res.delivered === false) {
        toast({
          variant: 'destructive',
          title: 'A mídia não saiu para o WhatsApp',
          description:
            res.warning || 'O arquivo ficou registrado no CRM, mas a Meta não aceitou o envio.',
        })
      } else {
        toast({
          title: 'Mídia enviada',
          description: `${file.name} saiu via WhatsApp.`,
        })
      }
      try {
        const refreshed = await whatsappService.getConversation(selectedConv.id)
        setSelectedConv(refreshed)
        setMessages(refreshed.messages_history || [])
        setConversations((prev) => prev.map((c) => (c.id === refreshed.id ? refreshed : c)))
      } catch (errRefresh) {
        console.warn('Falha ao reler a conversa após envio de mídia:', errRefresh)
      }
    } catch (err: any) {
      console.warn('Falha no envio de mídia:', err)
      toast({
        variant: 'destructive',
        title: 'Falha ao enviar mídia',
        description: err?.message || 'Tente novamente.',
      })
    } finally {
      setLoading(false)
    }
  }

  // -------------------------------------------------------------------
  // MÍDIA RECEBIDA DA FAMÍLIA (teste): envia kind + base64 ao motor via
  // simulate-incoming. Sem binário a bolha nasce com media_url vazio —
  // mostra "indisponível para tocar". NUNCA bloqueia o composer.
  // -------------------------------------------------------------------
  const handleSimulateIncomingMedia = async (file: File) => {
    if (!team?.id || loading) return
    const phone = selectedConv?.phone_number || avulsoPhone || ''
    if (!phone) {
      toast({ variant: 'destructive', title: 'Escolha uma conversa para simular o recebimento' })
      return
    }
    setLoading(true)
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const result = String(reader.result || '')
          const idx = result.indexOf(',')
          resolve(idx >= 0 ? result.slice(idx + 1) : result)
        }
        reader.onerror = () => reject(new Error('Não foi possível ler o arquivo'))
        reader.readAsDataURL(file)
      })
      const kind = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'document'
      await whatsappOfficialService.simulateIncomingMedia({
        team_id: team.id,
        phone_number: phone,
        family_name: selectedConv?.family_name || 'Família',
        conversation_id: selectedConv?.id || null,
        kind,
        mime: file.type || 'application/octet-stream',
        filename: file.name,
        data_base64: dataBase64,
      })
      toast({
        title: 'Mídia da família registrada',
        description: `${file.name} entrou como recebida.`,
      })
      try {
        const refreshed = selectedConv
          ? await whatsappService.getConversation(selectedConv.id)
          : null
        if (refreshed) {
          setSelectedConv(refreshed)
          setMessages(refreshed.messages_history || [])
          setConversations((prev) => prev.map((c) => (c.id === refreshed.id ? refreshed : c)))
        } else {
          setConversations(await whatsappService.getConversationsByTeam(team.id))
        }
      } catch (errRefresh) {
        console.warn('Falha ao reler a conversa após mídia recebida:', errRefresh)
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Falha ao registrar mídia recebida',
        description: err?.message || 'Tente novamente.',
      })
    } finally {
      setLoading(false)
    }
  }

  // Send message using official Meta Cloud API + fallback simulate
  const handleSendMessage = async (customText?: string) => {
    const text = (customText || inputText).trim()
    if (!text || !team?.id || loading) return

    const phone = selectedConv?.phone_number || avulsoPhone || ''
    const family = selectedConv?.family_name || 'Família'
    const cleanPhone = phone.replace(/\D/g, '')

    // -----------------------------------------------------------------
    // SEM BOLHA OTIMISTA — causa do "monte de tique"
    //
    // ANTES: a mensagem era mostrada na tela na hora (bolha otimista) E o
    // servidor também a gravava no histórico. As duas versões conviviam, e o
    // realtime reenviava a lista do banco. Resultado: a mesma bolha aparecia
    // repetida várias vezes, cada uma com o seu tique de enviado.
    //
    // AGORA: a tela não inventa bolha. Envia, e relê a conversa do servidor —
    // que é a única fonte da verdade do histórico.
    // -----------------------------------------------------------------
    if (!customText) setInputText('')
    setLoading(true)

    try {
      // If human takeover is active, send directly via official Cloud API
      if (selectedConv?.status === 'human_takeover') {
        try {
          await whatsappOfficialService.sendMessage({
            phone: cleanPhone,
            name: family,
            message: text,
            team_id: team.id,
            // REMETENTE REAL: grava quem da secretaria enviou (nada de nome
            // fixo na bolha). O hook send-message grava sender_name.
            sender_name: user?.name || undefined,
          })
          toast({
            title: 'Mensagem enviada',
            description: `Enviada via WhatsApp Cloud API para ${family}.`,
          })
        } catch (apiErr: any) {
          // -----------------------------------------------------------------
          // MENSAGEM QUE NÃO SAI — AVISO HONESTO (19/11/2026)
          //
          // Antes: qualquer falha caía no silêncio de um `wa.me` aberto em
          // outra aba, e a tela mostrava "Mensagem enviada". O Alfredo relatou
          // exatamente isso — "mostra como se tivesse enviado, mas não chega".
          //
          // O caso mais comum é a JANELA DE 24 HORAS: o WhatsApp só permite
          // texto livre até 24h depois da última mensagem da família. Depois
          // disso a Meta recusa (erro 131047) — e o caminho certo é um TEMPLATE
          // aprovado, não texto solto.
          // -----------------------------------------------------------------
          const codigo = apiErr?.code || apiErr?.data?.code || ''
          const ehJanelaFechada =
            codigo === 'WHATSAPP_WINDOW_CLOSED' ||
            /24 ?h|window|janela/i.test(String(apiErr?.message || ''))

          if (ehJanelaFechada) {
            toast({
              variant: 'destructive',
              title: 'A janela de 24 horas está fechada',
              description:
                'O WhatsApp não aceita texto livre para esta família porque ela não escreve há mais de 24 horas. Use "Enviar mensagem da escola" e escolha um TEMPLATE aprovado — é o único caminho que entrega.',
            })
          } else {
            toast({
              variant: 'destructive',
              title: 'A mensagem NÃO foi enviada',
              description:
                apiErr?.message || 'O WhatsApp da escola recusou o envio. Nada chegou à família.',
            })
          }
          // wa.me continua como saída manual, mas o aviso acima já disse a
          // verdade: nada saiu pelo CRM.
          const encoded = encodeURIComponent(text)
          window.open(`https://wa.me/${cleanPhone}?text=${encoded}`, '_blank')
        }

        // -----------------------------------------------------------------
        // HISTÓRICO: não regrava o histórico inteiro pela tela.
        //
        // O endpoint de envio JÁ grava a mensagem no messages_history. Antes,
        // a tela regravava a lista completa logo depois — com a bolha
        // otimista junto — e o resultado era a mesma bolha repetida várias
        // vezes, cada uma com um tique. Era essa a origem do "monte de tique".
        //
        // Agora só relê do servidor, que é a fonte da verdade.
        // -----------------------------------------------------------------
        if (selectedConv) {
          try {
            const refreshed = await whatsappService.getConversation(selectedConv.id)
            setSelectedConv(refreshed)
            setMessages(refreshed.messages_history || [])
            setConversations((prev) => prev.map((c) => (c.id === refreshed.id ? refreshed : c)))
          } catch (errRefresh) {
            console.warn('Falha ao reler a conversa após envio:', errRefresh)
          }
        }
      } else {
        // If bot is active, simulate incoming through agent backend hook
        // simulate_send: sem isso o agente responde so no banco e a mensagem
        // nunca chega ao celular. Com o flag, a resposta sai pela Meta e o
        // teste de cenario vira teste de verdade.
        const res = await whatsappService.simulateIncoming({
          team_id: team.id,
          phone_number: phone,
          family_name: family,
          message: text,
          conversation_id: selectedConv?.id || null,
          simulate_send: true,
        })

        if (res.messages) {
          setMessages(res.messages)
        }

        if (res.sent) {
          toast({
            title: 'Mensagem entregue no WhatsApp',
            description: 'A resposta do agente saiu pela API oficial.',
          })
        } else if (res.send_error) {
          toast({
            variant: 'destructive',
            title: 'Resposta gerada, mas não enviada',
            description: res.send_error,
          })
        }

        if (res.handoff) {
          toast({
            title: '🚨 Transbordo Humano Ativado (Handoff)',
            description: res.handoff_reason || 'Encaminhado para a equipe da coordenação.',
          })
        }

        // Refresh conversations list
        const refreshed = await whatsappService.getConversationsByTeam(team.id)
        setConversations(refreshed)
        if (selectedConv) {
          const updatedCurrent = refreshed.find((c) => c.id === selectedConv.id)
          if (updatedCurrent) setSelectedConv(updatedCurrent)
        }
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao enviar mensagem',
        description: err.message || 'Falha na comunicação com o WhatsApp da escola',
      })
    } finally {
      setLoading(false)
    }
  }

  // Take over by Human
  const handleTakeoverByHuman = async () => {
    if (!selectedConv) return
    try {
      const updated = await whatsappService.updateConversation(selectedConv.id, {
        status: 'human_takeover',
        handoff_reason: `Atendente ${user?.name || 'humano'} assumiu a conversa`,
      })
      setSelectedConv(updated)
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      toast({
        title: 'Atendimento Humano Assumido',
        description: 'O bot foi pausado nesta conversa. Responda em tempo real.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao assumir atendimento',
      })
    }
  }

  // Reactivate bot
  const handleReactivateBot = async () => {
    if (!selectedConv) return
    try {
      const updated = await whatsappService.updateConversation(selectedConv.id, {
        status: 'bot_active',
        handoff_reason: '',
      })
      setSelectedConv(updated)
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      toast({
        title: 'Agente IA Reativado',
        description: 'O bot continuará acolhendo e respondendo esta família.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao reativar bot',
      })
    }
  }

  // Close Conversation (Encerrar)
  const handleCloseConversation = async () => {
    if (!selectedConv) return
    try {
      const updated = await whatsappService.updateConversation(selectedConv.id, {
        status: 'closed',
        handoff_reason: 'Atendimento finalizado com sucesso',
      })
      setSelectedConv(updated)
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      toast({
        title: 'Atendimento Encerrado',
        description: 'A conversa foi arquivada no histórico de atendimentos.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao encerrar atendimento',
      })
    }
  }

  // Transfer conversation to another attendant
  const handleTransferConversation = async () => {
    if (!selectedConv || !transferTargetUserId) return
    try {
      const targetMember = teamMembers.find((m) => m.user === transferTargetUserId)
      const targetName = targetMember?.expand?.user?.name || 'outro atendente'

      // If associated with a deal, update deal owner
      if (activeDeal) {
        await dealService.updateDeal(activeDeal.id, {
          owner: transferTargetUserId,
        })
      }

      await whatsappService.updateConversation(selectedConv.id, {
        status: 'human_takeover',
        handoff_reason: `Transferido para ${targetName}`,
      })

      toast({
        title: 'Conversa Transferida',
        description: `O atendimento foi repassado com sucesso para ${targetName}.`,
      })
      setIsTransferModalOpen(false)
      loadInitialData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao transferir atendimento',
      })
    }
  }

  // Save deal profile changes
  const handleSaveDealProfile = async () => {
    if (!team?.id) return
    setSavingDeal(true)
    try {
      if (activeDeal) {
        // Update existing deal
        const updated = await dealService.updateDeal(activeDeal.id, {
          title: dealTitle.trim() || activeDeal.title,
          child_name: dealChildName.trim() || undefined,
          child_dob: dealChildDob ? new Date(dealChildDob).toISOString() : undefined,
          grade: dealGrade || undefined,
          shift: dealShift,
          mother_name: dealMotherName.trim() || undefined,
          father_name: dealFatherName.trim() || undefined,
          contact_phone: dealContactPhone.trim() || undefined,
          contact_email: dealContactEmail.trim() || undefined,
          origin: dealOrigin,
          visit_date: dealVisitDate ? new Date(dealVisitDate).toISOString() : undefined,
          visit_conductor: dealVisitConductor.trim() || undefined,
          visit_notes: dealVisitNotes.trim() || undefined,
        })
        setActiveDeal(updated)
        setDeals((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      } else {
        // Create new deal linked to this conversation
        const created = await dealService.createDeal({
          team: team.id,
          title: dealTitle.trim() || selectedConv?.family_name || 'Nova Família',
          child_name: dealChildName.trim() || undefined,
          child_dob: dealChildDob ? new Date(dealChildDob).toISOString() : undefined,
          grade: dealGrade || undefined,
          shift: dealShift,
          mother_name: dealMotherName.trim() || undefined,
          father_name: dealFatherName.trim() || undefined,
          contact_phone: dealContactPhone.trim() || selectedConv?.phone_number || undefined,
          contact_email: dealContactEmail.trim() || undefined,
          origin: dealOrigin,
          owner: user?.id,
          visit_date: dealVisitDate ? new Date(dealVisitDate).toISOString() : undefined,
          visit_conductor: dealVisitConductor.trim() || undefined,
          visit_notes: dealVisitNotes.trim() || undefined,
        })
        setActiveDeal(created)
        setDeals((prev) => [created, ...prev])

        // Link conversation to deal
        if (selectedConv) {
          const updatedConv = await whatsappService.updateConversation(selectedConv.id, {
            deal: created.id,
          })
          setSelectedConv(updatedConv)
          setConversations((prev) => prev.map((c) => (c.id === updatedConv.id ? updatedConv : c)))
        }
      }

      toast({
        title: 'Perfil salvo com sucesso',
        description: 'Informações da família atualizadas no CRM.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar perfil',
        description: err.message,
      })
    } finally {
      setSavingDeal(false)
    }
  }

  // Add new activity
  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newActivityTitle.trim()) return

    try {
      let currentDealId = activeDeal?.id
      // If no deal yet, create one first
      if (!currentDealId && team?.id && selectedConv) {
        const createdDeal = await dealService.createDeal({
          team: team.id,
          title: selectedConv.family_name || 'Nova Família',
          contact_phone: selectedConv.phone_number,
          owner: user?.id,
        })
        setActiveDeal(createdDeal)
        setDeals((prev) => [createdDeal, ...prev])
        currentDealId = createdDeal.id
        await whatsappService.updateConversation(selectedConv.id, { deal: createdDeal.id })
      }

      if (!currentDealId) return

      const created = await activityService.createActivity({
        deal: currentDealId,
        title: newActivityTitle.trim(),
        type: newActivityType,
        due_at: newActivityDate ? new Date(newActivityDate).toISOString() : undefined,
        completed: false,
        created_by: user?.id,
      })

      setDealActivities((prev) => [created, ...prev])
      setNewActivityTitle('')
      setNewActivityDate('')
      toast({
        title: 'Atividade agendada',
        description: 'Tarefa registrada no histórico da família.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao adicionar atividade',
      })
    }
  }

  // Toggle activity completed
  const handleToggleActivity = async (act: Activity) => {
    try {
      if (!act.completed) {
        const completed = await activityService.completeActivity(act.id)
        setDealActivities((prev) => prev.map((a) => (a.id === act.id ? completed : a)))
        toast({ title: 'Atividade concluída' })
      }
    } catch {
      /* ignore */
    }
  }

  // -------------------------------------------------------------------
  // NOVA CONVERSA — envia DE VERDADE, da escola para a família.
  //
  // ANTES esta função chamava `whatsappService.simulateIncoming`, que é o
  // motor de mensagem RECEBIDA: o texto da secretaria entrava como se a
  // família tivesse escrito, o bot acordava, respondia, e a conversa caía na
  // caixa da escola. Era por isso que "iniciar nova conversa" parecia enviar
  // para dentro.
  //
  // AGORA: a mensagem sai pela API oficial, do número de família, para os
  // contatos escolhidos (carteira de contato, série e turno), e a conversa
  // nasce como atendimento da secretaria.
  // -------------------------------------------------------------------
  const filtrosDaSelecao = () => ({
    carteiras: modoDestino === 'carteira' ? selWallets : [],
    serie: modoDestino === 'carteira' ? selGrade : '',
    turno: modoDestino === 'carteira' ? selShift : '',
    telefone: modoDestino === 'avulso' ? avulsoPhone.trim() : '',
  })

  // Prévia: quem receberia. Só conta, não envia nada.
  const contarDestinatarios = async () => {
    if (!team?.id) return
    setContandoPrevia(true)
    try {
      const res = await novaConversaService.contatosElegiveis({
        team_id: team.id,
        ...filtrosDaSelecao(),
      })
      setPreviaTotal(res.total)
      setPreviaAmostra(res.amostra || [])
      setFontesPrevia((res as any).fontes || {})
    } catch (err: any) {
      setPreviaTotal(null)
      setPreviaAmostra([])
      toast({ variant: 'destructive', title: 'Erro ao contar contatos', description: err.message })
    } finally {
      setContandoPrevia(false)
    }
  }

  const handleCreateNewThread = async (forcar = false) => {
    if (!team?.id) return

    const usandoTemplate = modoEnvio === 'template' && Boolean(selTemplateId)

    if (!usandoTemplate && !newMessage.trim()) {
      toast({
        variant: 'destructive',
        title: 'Escolha um template ou escreva a mensagem',
      })
      return
    }
    if (modoTeste && !testePhone.trim()) {
      toast({ variant: 'destructive', title: 'Informe o número que vai receber o teste' })
      return
    }
    if (!modoTeste) {
      if (modoDestino === 'avulso' && !avulsoPhone.trim()) {
        toast({ variant: 'destructive', title: 'Informe o número da família' })
        return
      }
      if (modoDestino === 'carteira' && selWallets.length === 0 && !selGrade && !selShift) {
        toast({
          variant: 'destructive',
          title: 'Escolha a carteira, a série ou o turno',
          description: 'Sem filtro a mensagem sairia para toda a base da escola.',
        })
        return
      }
    }

    setSendingNewConv(true)
    try {
      const res = await novaConversaService.enviar({
        team_id: team.id,
        mensagem: usandoTemplate ? '' : newMessage.trim(),
        // Template vai por ID: o nome e o idioma reais vêm do banco, não da
        // tela — evita enviar um nome que não existe na Meta.
        template_id: usandoTemplate ? selTemplateId : '',
        template_values: usandoTemplate ? tplValues : [],
        // Teste: um único destinatário, ignorando a seleção.
        teste_phone: modoTeste ? testePhone.trim() : '',
        ...filtrosDaSelecao(),
        confirmar: forcar,
      })

      // Acima do teto: a tela pede confirmação em vez de disparar em silêncio.
      if (res.requer_confirmacao) {
        const ok = window.confirm(
          `${res.total} famílias serão alcançadas (o teto por envio é ${res.limite}).\n\n` +
            'Cada mensagem é paga e não tem como desfazer.\n\nConfirma o envio para todas?',
        )
        setSendingNewConv(false)
        if (ok) await handleCreateNewThread(true)
        return
      }

      setIsNewConvModalOpen(false)
      setPreviaTotal(null)
      setPreviaAmostra([])
      toast({
        title: res.enviados > 0 ? 'Mensagem enviada pela escola' : 'Nada foi enviado',
        description: res.message,
        variant: res.enviados > 0 ? undefined : 'destructive',
      })
      await loadInitialData()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao enviar a mensagem',
        description: err.message,
      })
    } finally {
      setSendingNewConv(false)
    }
  }

  // Ready-to-send message presets (mensagens prontas acolhedoras)
  const cannedResponses = [
    {
      title: 'Acolhimento & Boas-vindas',
      text: 'Olá! É um prazer falar com vocês! Como posso ajudar hoje com as informações da escola?',
    },
    {
      title: 'Convite para Visita Guiada',
      text: 'Gostaríamos muito de receber vocês para uma visita ao colégio! Qual seria o melhor dia e horário para a família conhecer a proposta pedagógica e a estrutura?',
    },
    {
      title: 'Tabela de Valores & Descontos',
      text: 'Esses são os valores das mensalidades para 2026. Nós não cobramos taxa de matrícula e oferecemos 5% de desconto para pagamento pontual até o dia 5!',
    },
    {
      title: 'Documentos para Matrícula',
      text: 'Para prosseguirmos com a reserva da vaga, solicitamos o RG/Certidão de nascimento da criança e o comprovante de residência. Podemos enviar o link digital?',
    },
    {
      title: 'Pedido de Desculpas por Espera',
      text: 'Pedimos desculpas pela demora em retornar! Estamos com alto volume de famílias na secretaria e já estamos dando total prioridade ao seu atendimento 💛',
    },
  ]

  return (
    <div className="flex flex-col h-[calc(100vh-4.25rem)] -m-4 sm:-m-6 bg-[#F8FAFC] overflow-hidden text-slate-800 font-sans">
      {/* 2-Column RD Station Conversas Inbox Container */}
      <div className="flex-1 flex overflow-hidden bg-white border-t border-[#E5E9F0]">
        {/* ========================================================= */}
        {/* COLUNA ESQUERDA — LISTA DE CONVERSAS (RD Conversas Style) */}
        {/* ========================================================= */}
        <aside
          className={`w-full md:w-[340px] lg:w-[380px] xl:w-[410px] bg-white border-r border-[#E5E9F0] flex flex-col shrink-0 overflow-hidden ${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Top Bar: Operadores + New Chat action */}
          <div className="px-4 py-3 border-b border-[#E5E9F0] bg-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-teal-700 transition-colors">
                    <span>Operadores</span>
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white font-bold text-[11px] flex items-center justify-center">
                      {unreadCountTotal}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56 bg-white border-[#E5E9F0]">
                  <DropdownMenuLabel className="text-xs text-slate-500">
                    Status de Atendimento
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => setSelectedStatusFilter('all')}
                    className="text-xs cursor-pointer font-medium"
                  >
                    Todos os atendimentos ({conversations.length})
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSelectedStatusFilter('human_takeover')}
                    className="text-xs cursor-pointer text-rose-600 font-medium"
                  >
                    Humano no Controle
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSelectedStatusFilter('bot_active')}
                    className="text-xs cursor-pointer text-teal-700 font-medium"
                  >
                    Agente IA Ativo
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={loadInitialData}
                title="Recarregar conversas"
                className="h-8 w-8 p-0 text-slate-400 hover:text-teal-700 hover:bg-teal-50 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetching ? 'animate-spin' : ''}`} />
              </Button>
              <Button
                size="sm"
                onClick={() => setIsNewConvModalOpen(true)}
                className="h-8 px-2.5 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg shadow-2xs flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nova Conversa</span>
              </Button>
            </div>
          </div>

          {/* Search bar */}
          <div className="p-3 border-b border-[#E5E9F0] bg-white space-y-2 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por contato..."
                className="h-9 pl-9 pr-8 text-xs bg-[#F8FAFC] border-[#E5E9F0] rounded-lg placeholder:text-slate-400 focus-visible:ring-1 focus-visible:ring-teal-500"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Filter Dropdowns row (Setores / Canais / Séries / Atendentes) */}
            <div className="flex items-center gap-2">
              {/* Série / Etapa */}
              <GradePicker
                value={selectedGradeFilter === 'all' ? '' : selectedGradeFilter}
                onChange={(v) => setSelectedGradeFilter(v || 'all')}
                grades={grades}
                permitirVazio
                placeholder="Série / Turno"
                className="flex-1"
                triggerClassName="h-7 text-[11px] bg-white border-[#E5E9F0] rounded-md px-2 font-medium text-slate-600"
              />

              {/* Atendente responsável */}
              <Select value={selectedAttendantFilter} onValueChange={setSelectedAttendantFilter}>
                <SelectTrigger className="h-7 text-[11px] bg-white border-[#E5E9F0] rounded-md px-2 flex-1 font-medium text-slate-600">
                  <SelectValue placeholder="Atendente" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="all">Todos Atendentes</SelectItem>
                  {teamMembers.map((m) => (
                    <SelectItem key={m.id} value={m.user}>
                      {m.expand?.user?.name || m.expand?.user?.email || 'Membro'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Subheader: Order & Total Count */}
          <div className="px-4 py-2 bg-[#F8FAFC] border-b border-[#E5E9F0] flex items-center justify-between text-[11px] text-slate-500 shrink-0 font-medium">
            <div className="flex items-center gap-1.5 text-teal-800">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-500" />
              <span>Mais recente</span>
            </div>
            <span>
              {filteredConversations.length} de {conversations.length} conversas
            </span>
          </div>

          {/* Conversation Cards List (Scrollable) */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#E5E9F0] bg-white">
            {fetching ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Carregando conversas do WhatsApp...
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <p>Nenhuma conversa encontrada com os filtros selecionados.</p>
                {(searchTerm ||
                  selectedGradeFilter !== 'all' ||
                  selectedAttendantFilter !== 'all' ||
                  selectedStatusFilter !== 'all') && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchTerm('')
                      setSelectedGradeFilter('all')
                      setSelectedAttendantFilter('all')
                      setSelectedStatusFilter('all')
                    }}
                    className="h-7 text-xs border-[#E5E9F0] text-teal-700"
                  >
                    Limpar Filtros
                  </Button>
                )}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = selectedConv?.id === conv.id
                const isHuman = conv.status === 'human_takeover'
                // Só conta espera quando é humano quem precisa agir: no bot
                // ativo a resposta é automática e o número não quer dizer nada.
                const esperando = isHuman ? esperaMinutos(conv) : null
                const urgencia = urgenciaDaEspera(esperando)
                const attendant = getAttendantName(conv)
                const chips = getConversationChips(conv)
                const initials = getInitials(conv.family_name || 'Família')

                return (
                  <div
                    key={conv.id}
                    onClick={() => selectConversation(conv)}
                    className={`p-3.5 cursor-pointer transition-colors flex items-start gap-3 select-none ${
                      isSelected
                        ? 'bg-teal-50/60 border-l-4 border-teal-600'
                        : urgencia === 'critico'
                          ? 'bg-rose-50/50 hover:bg-rose-50 border-l-4 border-rose-500'
                          : urgencia === 'atencao'
                            ? 'bg-amber-50/40 hover:bg-amber-50 border-l-4 border-amber-400'
                            : 'hover:bg-slate-50 border-l-4 border-transparent'
                    }`}
                  >
                    {/* Avatar with Teal Gradient + WhatsApp tiny badge */}
                    <div className="relative shrink-0 mt-0.5">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold text-xs flex items-center justify-center shadow-2xs">
                        {initials}
                      </div>
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center text-[7px] text-white font-black"
                        title="Canal WhatsApp"
                      >
                        ✓
                      </span>
                    </div>

                    {/* Card Content */}
                    <div className="flex-1 min-w-0">
                      {/* Name + Relative Time */}
                      <div className="flex items-center justify-between gap-1 leading-tight">
                        <span className="text-[13px] font-semibold text-slate-900 truncate">
                          {conv.family_name || 'Família'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-normal shrink-0">
                          {conv.last_message_at
                            ? new Date(conv.last_message_at).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : ''}
                        </span>
                      </div>

                      {/* Message Preview in clean gray */}
                      <p className="text-[11px] text-slate-500 line-clamp-1 truncate mt-0.5 font-normal">
                        {conv.last_message || 'Nenhuma mensagem recente'}
                      </p>

                      {/* Chips row (grade / shift / leads / agendamentos) + unread badge */}
                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        {chips.slice(0, 4).map((chip, idx) => (
                          <TagChip key={idx} label={chip.label} variant={chip.variant} size="xs" />
                        ))}

                        {/* Unread badge if applicable */}
                        {(conv.message_count || 0) > 0 && isHuman && (
                          <span className="ml-auto w-4 h-4 rounded-full bg-rose-500 text-white font-bold text-[9px] flex items-center justify-center">
                            {conv.message_count}
                          </span>
                        )}
                      </div>

                      {/* Aviso de espera: a família falou e ninguém respondeu.
                          É o que faltava para a conversa parada não passar
                          invisível — o bot fica calado por desenho. */}
                      {esperando !== null && (
                        <div
                          className={`mt-1.5 flex items-center gap-1 text-[10px] font-semibold ${
                            urgencia === 'critico'
                              ? 'text-rose-700'
                              : urgencia === 'atencao'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                          title="Tempo desde a última mensagem da família sem resposta da equipe"
                        >
                          <Clock className="w-3 h-3" />
                          <span>
                            {esperando < 1
                              ? 'Esperando resposta agora'
                              : `Esperando há ${formatarEspera(esperando)}`}
                          </span>
                        </div>
                      )}

                      {/* Footer: Attendant Name */}
                      <div className="mt-2 pt-1 border-t border-[#E5E9F0]/60 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="truncate max-w-[170px] text-slate-500">{attendant}</span>
                        <span
                          className={`font-medium ${isHuman ? 'text-rose-600' : 'text-teal-700'}`}
                        >
                          {isHuman ? 'Humano' : 'Bot IA'}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer: Online Status Indicator */}
          <div className="p-2.5 px-4 bg-[#F8FAFC] border-t border-[#E5E9F0] flex items-center justify-between text-xs shrink-0">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[11px] font-medium text-slate-700">Online</span>
            </div>
            <span className="text-[10px] text-slate-400">Meta Cloud API Oficial</span>
          </div>
        </aside>

        {/* ========================================================= */}
        {/* PAINEL DIREITO — CONVERSA ABERTA & ABAS DE CONTEXTO       */}
        {/* ========================================================= */}
        <main
          className={`flex-1 flex flex-col bg-white overflow-hidden ${
            !mobileShowChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          {selectedConv ? (
            <div className="flex-1 flex flex-col h-full min-h-0 bg-white">
              {/* Header Clean RD Conversas Style */}
              <div className="px-5 py-3.5 bg-white border-b border-[#E5E9F0] flex items-center justify-between shrink-0 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Mobile Back button */}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setMobileShowChat(false)}
                    className="md:hidden h-8 w-8 p-0 text-slate-500"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </Button>

                  {/* Teal Gradient Avatar */}
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-2xs">
                    {getInitials(selectedConv.family_name || 'Família')}
                  </div>

                  <div className="min-w-0 text-left">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                        {selectedConv.family_name || 'Família'}
                      </h2>
                      {/* Indicação de anúncio na conversa aberta.
                          O webhook grava `ad_id`/`ad_headline` quando a Meta
                          manda o bloco `referral` na primeira mensagem. Antes
                          esse dado existia no banco e não aparecia em lugar
                          nenhum — quem atende não sabia de qual anúncio a
                          família veio, e não dava para conferir se a captura
                          estava funcionando sem abrir o log do servidor. */}
                      {selectedConv.ad_id ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-medium">
                          <Megaphone className="w-3 h-3 text-sky-600" />
                          {selectedConv.ad_headline || 'Veio de anúncio'}
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 text-slate-500 border border-slate-200 text-[11px] font-medium"
                          title="A Meta só envia a identificação do anúncio em anúncios Click-to-WhatsApp nativos, na primeira mensagem da conversa."
                        >
                          <Megaphone className="w-3 h-3 text-slate-400" />
                          Sem identificação de anúncio
                        </span>
                      )}

                      {/* WhatsApp phone badge */}
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-mono font-medium">
                        <Phone className="w-3 h-3 text-emerald-600" />
                        <span>{selectedConv.phone_number}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                      <span>{getAttendantName(selectedConv)}</span>
                      <span>•</span>
                      {selectedConv.status === 'human_takeover' ? (
                        <span className="text-rose-600 font-semibold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" />
                          Humano no Controle ({selectedConv.handoff_reason || 'Atendimento manual'})
                        </span>
                      ) : (
                        <span className="text-teal-700 font-medium flex items-center gap-1">
                          <Bot className="w-3 h-3" />
                          Agente IA Escolar Ativo
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Top Actions: Transferir, Encerrar, More */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* Toggle Bot / Human Takeover */}
                  {selectedConv.status === 'human_takeover' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleReactivateBot}
                      className="h-8 text-xs text-teal-800 border-[#c7ede6] hover:bg-teal-50 rounded-lg shadow-2xs font-medium"
                    >
                      <Bot className="w-3.5 h-3.5 mr-1 text-teal-600" />
                      <span className="hidden sm:inline">Devolver ao Bot</span>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleTakeoverByHuman}
                      className="h-8 text-xs text-slate-700 border-[#E5E9F0] hover:bg-slate-50 rounded-lg shadow-2xs font-medium"
                    >
                      <UserCheck className="w-3.5 h-3.5 mr-1 text-slate-500" />
                      <span className="hidden sm:inline">Assumir Atendimento</span>
                    </Button>
                  )}

                  {/* Transferir Atendimento */}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setTransferTargetUserId(teamMembers[0]?.user || '')
                      setIsTransferModalOpen(true)
                    }}
                    className="h-8 text-xs text-slate-700 border-[#E5E9F0] hover:bg-slate-50 rounded-lg shadow-2xs font-medium flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    <span className="hidden sm:inline">Transferir</span>
                  </Button>

                  {/* Encerrar Atendimento */}
                  <Button
                    size="sm"
                    onClick={handleCloseConversation}
                    className="h-8 text-xs bg-[#0B1F33] hover:bg-[#132A42] text-white rounded-lg shadow-2xs font-medium"
                  >
                    <span>Encerrar</span>
                  </Button>
                </div>
              </div>

              {/* Sub-Tabs: Mensagens | Perfil | Atividades */}
              <Tabs
                value={activeRightTab}
                onValueChange={(v) => setActiveRightTab(v as any)}
                className="flex-1 flex flex-col min-h-0 bg-white"
              >
                <div className="px-5 border-b border-[#E5E9F0] bg-white shrink-0">
                  <TabsList className="bg-transparent h-10 p-0 gap-6 border-0 rounded-none justify-start">
                    <TabsTrigger
                      value="mensagens"
                      className="rounded-none border-b-2 border-transparent px-1 pb-2 pt-2 text-xs font-medium text-slate-500 data-[state=active]:border-teal-600 data-[state=active]:text-teal-900 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                    >
                      Mensagens ({messages.length})
                    </TabsTrigger>
                    <TabsTrigger
                      value="perfil"
                      className="rounded-none border-b-2 border-transparent px-1 pb-2 pt-2 text-xs font-medium text-slate-500 data-[state=active]:border-teal-600 data-[state=active]:text-teal-900 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                    >
                      Perfil da Família
                    </TabsTrigger>
                    <TabsTrigger
                      value="atividades"
                      className="rounded-none border-b-2 border-transparent px-1 pb-2 pt-2 text-xs font-medium text-slate-500 data-[state=active]:border-teal-600 data-[state=active]:text-teal-900 data-[state=active]:shadow-none data-[state=active]:bg-transparent"
                    >
                      Atividades ({dealActivities.length})
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* ========================================================= */}
                {/* ABA 1: MENSAGENS (WhatsApp Oficial / Meta Cloud API)       */}
                {/* ========================================================= */}
                <TabsContent
                  value="mensagens"
                  className="flex-1 flex flex-col min-h-0 p-0 m-0 data-[state=inactive]:hidden bg-[#F8FAFC]"
                >
                  {/* Messages Flow Area */}
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 min-h-0">
                    {/* Faixa de espera dentro da conversa: quem abre a conversa
                        precisa saber que a família está esperando, não só quem
                        olha a lista. */}
                    {selectedConv.status === 'human_takeover' &&
                      (() => {
                        const min = esperaMinutos(selectedConv)
                        if (min === null) return null
                        const urg = urgenciaDaEspera(min)
                        return (
                          <div
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium ${
                              urg === 'critico'
                                ? 'bg-rose-50 border-rose-200 text-rose-800'
                                : urg === 'atencao'
                                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                                  : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Esta conversa está com a equipe — o agente não responde aqui.{' '}
                              {min < 1
                                ? 'A família acabou de escrever.'
                                : `A família espera resposta há ${formatarEspera(min)}.`}
                            </span>
                          </div>
                        )
                      })()}
                    {messages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center border border-[#c7ede6]">
                          <MessageSquare className="w-6 h-6" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">
                            Nenhuma mensagem trocada ainda
                          </h4>
                          <p className="text-xs text-slate-500 max-w-sm mt-1">
                            Inicie a conversa digitando uma mensagem abaixo ou use um dos cenários
                            rápidos de teste acolhedores.
                          </p>
                        </div>
                      </div>
                    ) : (
                      messages.map((m, idx) => {
                        const isFamily = m.sender === 'family'
                        const isBot = m.sender === 'bot'
                        // Nome de quem enviou. PRIMEIRO o remetente gravado no
                        // histórico (sender_name) — é a fonte da verdade: quem
                        // da secretaria digitou. Sem isso, cai no dono da
                        // conversa (getAttendantName). Nada de nome fixo.
                        const senderName = isFamily
                          ? selectedConv.family_name || 'Família'
                          : isBot
                            ? 'Agente IA'
                            : (m as { sender_name?: string }).sender_name ||
                              getAttendantName(selectedConv)

                        return (
                          <div
                            key={idx}
                            className={`flex flex-col ${isFamily ? 'items-start' : 'items-end'}`}
                          >
                            <div className="max-w-[85%] sm:max-w-[70%]">
                              {/* Sender name label */}
                              <div
                                className={`text-[10px] font-semibold mb-1 flex items-center gap-1.5 ${
                                  isFamily ? 'text-slate-500' : 'text-teal-800 justify-end'
                                }`}
                              >
                                <span>{senderName}</span>
                              </div>

                              {/* Message bubble: clean soft gray for family, soft teal for school */}
                              <div
                                className={`p-3.5 rounded-2xl text-xs leading-relaxed shadow-2xs ${
                                  isFamily
                                    ? 'bg-white border border-[#E5E9F0] text-slate-900 rounded-tl-xs'
                                    : 'bg-teal-50/90 border border-[#c7ede6] text-slate-900 rounded-tr-xs'
                                } ${m.kind ? 'min-w-[180px]' : 'whitespace-pre-wrap'}`}
                              >
                                {m.kind === 'image' && (
                                  <img
                                    src={mediaSrc(m)}
                                    alt={m.filename || 'Imagem enviada'}
                                    className="max-w-[220px] rounded-lg border border-[#c7ede6] bg-white/60"
                                  />
                                )}
                                {m.kind === 'audio' &&
                                  (m.media_url ? (
                                    <audio
                                      controls
                                      src={mediaSrc(m)}
                                      className="max-w-[240px] h-9"
                                    />
                                  ) : (
                                    // Sem URL: o binário não foi persistido (mídia
                                    // recebida sem token da Meta, por exemplo). Avisar
                                    // é melhor que um player que toca nada.
                                    <span className="flex items-center gap-2 text-[11px] text-slate-500 italic">
                                      <MicOff className="w-4 h-4 text-slate-400 shrink-0" />
                                      Áudio indisponível para tocar
                                    </span>
                                  ))}
                                {m.kind === 'image' && !m.media_url && (
                                  <p className="mt-1.5 text-[11px] text-slate-500 italic">
                                    Imagem indisponível — o arquivo não foi recebido pelo servidor.
                                  </p>
                                )}
                                {m.kind === 'document' && (
                                  <span className="flex items-center gap-2 bg-white border border-[#E5E9F0] rounded-lg px-2.5 py-2 w-fit">
                                    <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                                    <span className="text-[11px] font-medium text-slate-800 break-all">
                                      {m.filename || m.text || 'Documento'}
                                    </span>
                                  </span>
                                )}
                                {m.kind && m.text && m.kind !== 'document' && (
                                  <p className="mt-1.5 text-[11px] text-slate-600">{m.text}</p>
                                )}
                                {!m.kind && (
                                  <FormattedMessageRenderer
                                    content={m.text}
                                    bubbleType={isFamily ? 'received' : 'sent'}
                                  />
                                )}

                                {/* Bubble Footer: Relative time + Delivery Check */}
                                <div
                                  className={`flex items-center gap-1 mt-1.5 text-[9px] ${
                                    isFamily ? 'text-slate-400' : 'text-teal-700 justify-end'
                                  }`}
                                >
                                  <span>
                                    {m.timestamp
                                      ? new Date(m.timestamp).toLocaleTimeString('pt-BR', {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })
                                      : ''}
                                  </span>
                                  {/* TIQUE HONESTO (18/11/2026)
                                      Antes: qualquer bolha que não tivesse
                                      `delivered === false` ganhava o tique
                                      verde — inclusive as antigas, que não
                                      têm o campo, e as que a Meta recusou.
                                      Resultado: a tela dizia "enviado" com a
                                      mensagem parada no CRM. Agora o tique
                                      verde só aparece quando o servidor
                                      confirmou a entrega; nos outros casos
                                      fica o relógio âmbar. */}
                                  {!isFamily &&
                                    (m.delivered === true ? (
                                      <span title="Entregue pelo WhatsApp" className="inline-flex">
                                        <CheckCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                                      </span>
                                    ) : m.falha ? (
                                      <span
                                        title={
                                          'Não saiu para o WhatsApp: ' +
                                          m.falha +
                                          ' — peça que a família mande uma mensagem ou use um modelo aprovado.'
                                        }
                                        className="inline-flex items-center gap-0.5"
                                      >
                                        <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                      </span>
                                    ) : (
                                      <span
                                        title="Não saiu para o WhatsApp — registrada só no CRM"
                                        className="inline-flex"
                                      >
                                        <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                      </span>
                                    ))}
                                  {!isFamily && m.falha && (
                                    <span className="text-rose-500 font-medium truncate max-w-[220px]">
                                      {m.falha}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}

                    {loading && (
                      <div className="flex items-center gap-2 text-slate-500 bg-white p-2.5 rounded-xl border border-[#E5E9F0] w-fit shadow-2xs">
                        <div className="w-3.5 h-3.5 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
                        <span className="text-[11px] font-medium">Processando mensagem...</span>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Canned Responses Dropdown / Quick Replies Drawer */}
                  {showQuickReplies && (
                    <div className="p-3 bg-white border-t border-[#E5E9F0] max-h-48 overflow-y-auto space-y-1.5 shrink-0">
                      <div className="flex items-center justify-between pb-1 border-b border-[#E5E9F0]">
                        <span className="text-xs font-semibold text-slate-800">
                          Respostas Prontas da Escola
                        </span>
                        <button
                          onClick={() => setShowQuickReplies(false)}
                          className="text-xs text-slate-400 hover:text-slate-600"
                        >
                          ✕ Fechar
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {cannedResponses.map((item, idx) => (
                          <button
                            key={idx}
                            onClick={() => {
                              setInputText(item.text)
                              setShowQuickReplies(false)
                            }}
                            className="p-2 text-left rounded-lg border border-[#E5E9F0] hover:border-teal-400 hover:bg-teal-50/50 transition-colors"
                          >
                            <span className="text-[11px] font-semibold text-teal-900 block truncate">
                              {item.title}
                            </span>
                            <span className="text-[10px] text-slate-500 line-clamp-1 truncate">
                              {item.text}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bottom Input Area */}
                  <div className="p-3 bg-white border-t border-[#E5E9F0] flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowQuickReplies(!showQuickReplies)}
                      title="Respostas prontas da escola"
                      className={`h-9 px-2 text-xs font-medium rounded-lg border ${
                        showQuickReplies
                          ? 'bg-teal-50 text-teal-800 border-[#c7ede6]'
                          : 'text-slate-600 border-[#E5E9F0] hover:bg-slate-50'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1 text-teal-600" />
                      <span className="hidden sm:inline">Mensagens Prontas</span>
                    </Button>

                    {/* PREVIEW DO ÁUDIO GRAVADO: play + descartar antes de enviar */}
                    {audioDraft && (
                      <div className="px-4 py-2 w-full flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            const a = document.getElementById(
                              'audio-preview',
                            ) as HTMLAudioElement | null
                            if (!a) return
                            if (a.paused) {
                              a.play()
                            } else {
                              a.pause()
                            }
                          }}
                          className="h-8 w-8 flex items-center justify-center rounded-full bg-teal-600 text-white hover:bg-teal-700 shrink-0"
                          title="Ouvir gravação"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                        <audio
                          id="audio-preview"
                          src={audioDraft.url}
                          preload="auto"
                          className="hidden"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-slate-700">Gravação de voz</p>
                          <p className="text-[11px] text-slate-400">
                            {Math.floor(micSeconds / 60)}:{String(micSeconds % 60).padStart(2, '0')}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            // descartar: o hook libera a URL do preview e limpa o rascunho
                            resetRecording()
                          }}
                          className="text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2Icon className="w-4 h-4" />
                          Descartar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleSendAudio}
                          disabled={sendingAudio}
                        >
                          {sendingAudio ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                          Enviar áudio
                        </Button>
                      </div>
                    )}
                    {/* O `ref` é o que faz o botão de clipe ABRIR a janela de
                        arquivo. Sem ele, `mediaInputRef.current?.click()` não
                        encontra nada e o clique no clipe não fazia nada — era
                        o "anexo não funciona" relatado em 18/11. */}
                    <input
                      ref={mediaInputRef}
                      type="file"
                      accept="image/*,audio/*,application/pdf,.doc,.docx"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        // limpa o valor para permitir reenviar o MESMO arquivo
                        e.target.value = ''
                        if (!file) return
                        setSendingMedia(true)
                        handleSendMedia(file).finally(() => setSendingMedia(false))
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={loading || sendingMedia || micState || Boolean(audioDraft)}
                      onClick={() => mediaInputRef.current?.click()}
                      title="Enviar imagem, áudio, PDF ou documento"
                      className="h-10 w-10 shrink-0 text-slate-600 hover:bg-slate-50 rounded-lg"
                    >
                      {sendingMedia ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Paperclip className="w-4 h-4" />
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={loading || sendingMedia || Boolean(audioDraft)}
                      onClick={() => {
                        if (micState) stopRecording()
                        else startRecording()
                      }}
                      title={micState ? 'Parar gravação' : 'Gravar áudio'}
                      className="h-10 w-10 shrink-0 text-slate-600 hover:bg-slate-50 rounded-lg"
                    >
                      {micState ? (
                        <span className="flex items-center gap-1" title="Gravando...">
                          <MicOff className="w-4 h-4 text-rose-500" />
                          <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                        </span>
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                    </Button>

                    <Input
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          confirmarEnvio(inputText)
                        }
                      }}
                      placeholder={
                        selectedConv.status === 'human_takeover'
                          ? 'Digite sua resposta como atendente da escola...'
                          : 'Digite a mensagem como se fosse a família...'
                      }
                      className="h-10 text-xs rounded-lg bg-[#F8FAFC] border-[#E5E9F0] focus-visible:ring-1 focus-visible:ring-teal-500 placeholder:text-slate-400"
                      disabled={loading}
                    />

                    <Button
                      disabled={loading || !inputText.trim()}
                      onClick={() => confirmarEnvio(inputText)}
                      size="icon"
                      className="h-10 w-10 shrink-0 bg-teal-600 hover:bg-teal-700 text-white rounded-lg shadow-2xs"
                    >
                      <Send className="w-4 h-4" />
                    </Button>
                  </div>
                </TabsContent>

                {/* ========================================================= */}
                {/* ABA 2: PERFIL DA FAMÍLIA (Reaproveitado do Drawer)        */}
                {/* ========================================================= */}
                <TabsContent
                  value="perfil"
                  className="flex-1 overflow-y-auto p-5 space-y-4 m-0 data-[state=inactive]:hidden bg-white"
                >
                  <div className="max-w-2xl mx-auto space-y-4">
                    {/* Top status indicator card */}
                    <div className="p-3.5 bg-teal-50/70 rounded-xl border border-[#c7ede6] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-teal-600 shrink-0" />
                        <div>
                          <span className="text-xs font-semibold text-teal-950 block">
                            Contexto do Lead na Escola
                          </span>
                          <span className="text-[11px] text-slate-600">
                            {activeDeal
                              ? `Vinculado ao card: ${activeDeal.title}`
                              : 'Lead ainda sem oportunidade formal no funil.'}
                          </span>
                        </div>
                      </div>
                      {dealVisitDate && (
                        <span className="text-[11px] font-medium text-teal-900 bg-white px-2 py-1 rounded-md border border-[#c7ede6]">
                          Visita: {formatDateBR(dealVisitDate)}
                        </span>
                      )}
                    </div>

                    {/* Form: Dados do Aluno & Contatos */}
                    <div className="bg-white p-4 rounded-xl border border-[#E5E9F0] shadow-2xs space-y-3">
                      <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Baby className="w-3.5 h-3.5 text-teal-600" />
                        <span>Dados do Aluno & Contatos</span>
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">
                            Nome da Família / Card
                          </Label>
                          <Input
                            value={dealTitle}
                            onChange={(e) => setDealTitle(e.target.value)}
                            className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">
                            Nome da Criança
                          </Label>
                          <Input
                            value={dealChildName}
                            onChange={(e) => setDealChildName(e.target.value)}
                            placeholder="Ex: Sofia Fernandes"
                            className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">Série Letiva</Label>
                          <GradePicker
                            value={dealGrade}
                            onChange={setDealGrade}
                            grades={grades}
                            placeholder="Selecione a série"
                            triggerClassName="h-8 border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">Turno</Label>
                          <Select
                            value={dealShift}
                            onValueChange={(v: SchoolShift) => setDealShift(v)}
                          >
                            <SelectTrigger className="h-8 text-xs border-[#E5E9F0] rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="matutino">Matutino</SelectItem>
                              <SelectItem value="vespertino">Vespertino</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">
                            Data de Nascimento
                          </Label>
                          <Input
                            type="date"
                            value={dealChildDob}
                            onChange={(e) => setDealChildDob(e.target.value)}
                            className="h-8 text-xs font-mono border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">
                            WhatsApp / Telefone
                          </Label>
                          <Input
                            value={dealContactPhone}
                            onChange={(e) => setDealContactPhone(e.target.value)}
                            className="h-8 text-xs font-mono border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">Nome da Mãe</Label>
                          <Input
                            value={dealMotherName}
                            onChange={(e) => setDealMotherName(e.target.value)}
                            className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">Nome do Pai</Label>
                          <Input
                            value={dealFatherName}
                            onChange={(e) => setDealFatherName(e.target.value)}
                            className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs text-slate-600 font-normal">E-mail</Label>
                          <Input
                            value={dealContactEmail}
                            onChange={(e) => setDealContactEmail(e.target.value)}
                            className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Visita Pedagógica & Origem */}
                    <div className="bg-white p-4 rounded-xl border border-[#E5E9F0] shadow-2xs space-y-3">
                      <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-teal-600" />
                        <span>Visita Pedagógica & Origem</span>
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">Origem</Label>
                          <Select
                            value={dealOrigin}
                            onValueChange={(v: LeadOrigin) => setDealOrigin(v)}
                          >
                            <SelectTrigger className="h-8 text-xs border-[#E5E9F0] rounded-lg">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(LEAD_ORIGIN_LABELS).map(([k, label]) => (
                                <SelectItem key={k} value={k}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600 font-normal">
                            Data da Visita
                          </Label>
                          <Input
                            type="date"
                            value={dealVisitDate}
                            onChange={(e) => setDealVisitDate(e.target.value)}
                            className="h-8 text-xs font-mono border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs text-slate-600 font-normal">
                            Condutor da Visita
                          </Label>
                          <Input
                            value={dealVisitConductor}
                            onChange={(e) => setDealVisitConductor(e.target.value)}
                            placeholder="Ex: Profa. Ana Paula"
                            className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <Label className="text-xs text-slate-600 font-normal">
                            Observações Pedagógicas
                          </Label>
                          <Textarea
                            value={dealVisitNotes}
                            onChange={(e) => setDealVisitNotes(e.target.value)}
                            placeholder="Pontos de interesse da família, acolhimento, dúvidas..."
                            className="text-xs min-h-[70px] border-[#E5E9F0] rounded-lg"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Botão Salvar Perfil */}
                    <Button
                      onClick={handleSaveDealProfile}
                      disabled={savingDeal}
                      className="w-full h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg shadow-2xs"
                    >
                      {savingDeal ? 'Salvando informações...' : 'Salvar Informações no CRM'}
                    </Button>
                  </div>
                </TabsContent>

                {/* ========================================================= */}
                {/* ABA 3: ATIVIDADES & HISTÓRICO                            */}
                {/* ========================================================= */}
                <TabsContent
                  value="atividades"
                  className="flex-1 overflow-y-auto p-5 space-y-4 m-0 data-[state=inactive]:hidden bg-white"
                >
                  <div className="max-w-2xl mx-auto space-y-4">
                    {/* Form de nova tarefa */}
                    <form
                      onSubmit={handleAddActivity}
                      className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#E5E9F0] space-y-2.5"
                    >
                      <span className="text-xs font-semibold text-slate-800 block">
                        Agendar Nova Tarefa ou Follow-up
                      </span>
                      <Input
                        value={newActivityTitle}
                        onChange={(e) => setNewActivityTitle(e.target.value)}
                        placeholder="Ex: Ligar para confirmar envio do comprovante..."
                        className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg"
                      />
                      <div className="flex items-center gap-2">
                        <Select
                          value={newActivityType}
                          onValueChange={(v: any) => setNewActivityType(v)}
                        >
                          <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="follow-up">Follow-up</SelectItem>
                            <SelectItem value="call">Ligação</SelectItem>
                            <SelectItem value="meeting">Reunião</SelectItem>
                            <SelectItem value="note">Anotação</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input
                          type="date"
                          value={newActivityDate}
                          onChange={(e) => setNewActivityDate(e.target.value)}
                          className="h-8 text-xs font-mono bg-white border-[#E5E9F0] rounded-lg w-36"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="h-8 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium ml-auto rounded-lg px-3"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          Agendar
                        </Button>
                      </div>
                    </form>

                    {/* Lista de atividades */}
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-slate-700 block">
                        Histórico & Tarefas da Família ({dealActivities.length})
                      </span>

                      {dealActivities.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400 border border-dashed border-[#E5E9F0] rounded-xl">
                          Nenhuma tarefa agendada para este contato ainda.
                        </div>
                      ) : (
                        dealActivities.map((act) => (
                          <div
                            key={act.id}
                            onClick={() => handleToggleActivity(act)}
                            className={`p-3 rounded-xl border flex items-center justify-between text-xs cursor-pointer transition-all ${
                              act.completed
                                ? 'bg-[#F8FAFC] border-[#E5E9F0] text-slate-400 line-through'
                                : 'bg-white border-[#E5E9F0] hover:border-teal-400 shadow-2xs'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <button
                                type="button"
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                  act.completed
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 hover:border-teal-600'
                                }`}
                              >
                                {act.completed && <Check className="w-3 h-3" />}
                              </button>
                              <span className="truncate text-slate-800">{act.title}</span>
                            </div>
                            {act.due_at && (
                              <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-2">
                                {formatDateBR(act.due_at)}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-[#F8FAFC] text-teal-600 border border-[#E5E9F0] flex items-center justify-center">
                <MessageSquare className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Selecione uma conversa para visualizar
              </h3>
              <p className="text-xs text-slate-500 max-w-sm">
                Escolha um contato na lista à esquerda para interagir pelo WhatsApp Oficial,
                consultar o perfil da família e agendar follow-ups.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* ========================================================= */}
      {/* MODAL: NOVA CONVERSA NO WHATSAPP                          */}
      {/* ========================================================= */}
      <Dialog open={isNewConvModalOpen} onOpenChange={setIsNewConvModalOpen}>
        <DialogContent className="max-w-lg bg-white border-[#E5E9F0] p-5 rounded-2xl shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 border border-[#c7ede6] flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <span>Enviar mensagem da escola</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {/* Para quem */}
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={modoDestino === 'carteira' ? 'default' : 'outline'}
                onClick={() => setModoDestino('carteira')}
                className={`h-8 text-xs rounded-lg flex-1 ${
                  modoDestino === 'carteira'
                    ? 'bg-teal-600 hover:bg-teal-700 text-white'
                    : 'border-[#E5E9F0]'
                }`}
              >
                Por carteira de contato
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modoDestino === 'avulso' ? 'default' : 'outline'}
                onClick={() => {
                  setModoDestino('avulso')
                  setPreviaTotal(null)
                  setPreviaAmostra([])
                }}
                className={`h-8 text-xs rounded-lg flex-1 ${
                  modoDestino === 'avulso'
                    ? 'bg-teal-600 hover:bg-teal-700 text-white'
                    : 'border-[#E5E9F0]'
                }`}
              >
                Um número só
              </Button>
            </div>

            {modoDestino === 'avulso' ? (
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">WhatsApp da família (com DDD)</Label>
                <Input
                  value={avulsoPhone}
                  onChange={(e) => setAvulsoPhone(e.target.value)}
                  placeholder="Ex: (61) 99888-0026"
                  className="h-9 text-xs font-mono border-[#E5E9F0] rounded-lg"
                />
              </div>
            ) : (
              <>
                {/* Carteira de contato */}
                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">Carteira de contato</Label>
                  {wallets.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Nenhuma carteira cadastrada. Selecione por série ou turno abaixo.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {wallets.map((w) => {
                        const ativa = selWallets.indexOf(w.id) !== -1
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => {
                              setSelWallets((prev) =>
                                prev.indexOf(w.id) !== -1
                                  ? prev.filter((x) => x !== w.id)
                                  : [...prev, w.id],
                              )
                              setPreviaTotal(null)
                            }}
                            className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
                              ativa
                                ? 'bg-teal-600 text-white border-teal-600'
                                : 'bg-white text-slate-600 border-[#E5E9F0] hover:border-teal-300'
                            }`}
                          >
                            {w.name}
                            {w.code ? ` · ${w.code}` : ''}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Série e turno */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Série / turma</Label>
                    <Select
                      value={selGrade || 'todas'}
                      onValueChange={(v) => {
                        setSelGrade(v === 'todas' ? '' : v)
                        setPreviaTotal(null)
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs border-[#E5E9F0] rounded-lg">
                        <SelectValue placeholder="Todas" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todas">Todas as séries</SelectItem>
                        {grades.map((g: any) => (
                          <SelectItem key={g.id || g.name} value={g.name}>
                            {g.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Turno</Label>
                    <Select
                      value={selShift || 'todos'}
                      onValueChange={(v) => {
                        setSelShift(v === 'todos' ? '' : v)
                        setPreviaTotal(null)
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs border-[#E5E9F0] rounded-lg">
                        <SelectValue placeholder="Todos" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos os turnos</SelectItem>
                        <SelectItem value="matutino">Matutino</SelectItem>
                        <SelectItem value="vespertino">Vespertino</SelectItem>
                        <SelectItem value="integral">Integral</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Prévia: quem receberia */}
                <div className="rounded-lg border border-[#E5E9F0] bg-[#F8FAFC] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-600">
                      {contandoPrevia
                        ? 'Contando...'
                        : previaTotal === null
                          ? 'Confira quem vai receber'
                          : `${previaTotal} contato(s) selecionado(s)`}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={contarDestinatarios}
                      disabled={contandoPrevia}
                      className="h-7 text-[11px] border-[#E5E9F0] rounded-md"
                    >
                      <Filter className="w-3 h-3 mr-1" />
                      Conferir
                    </Button>
                  </div>
                  {previaAmostra.length > 0 && (
                    <div className="mt-2 space-y-0.5 max-h-24 overflow-y-auto">
                      {previaAmostra.map((c, i) => (
                        <div key={i} className="text-[10px] text-slate-500 flex justify-between">
                          <span className="truncate">{c.nome}</span>
                          <span className="font-mono">{c.telefone}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ---------------------------------------------------------
                COMO ENVIAR: template ou texto livre
                --------------------------------------------------------- */}
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={modoEnvio === 'template' ? 'default' : 'outline'}
                onClick={() => setModoEnvio('template')}
                className={`h-8 text-xs rounded-lg flex-1 ${
                  modoEnvio === 'template'
                    ? 'bg-teal-600 hover:bg-teal-700 text-white'
                    : 'border-[#E5E9F0]'
                }`}
              >
                <FileText className="w-3 h-3 mr-1" />
                Template aprovado
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modoEnvio === 'texto' ? 'default' : 'outline'}
                onClick={() => setModoEnvio('texto')}
                className={`h-8 text-xs rounded-lg flex-1 ${
                  modoEnvio === 'texto'
                    ? 'bg-teal-600 hover:bg-teal-700 text-white'
                    : 'border-[#E5E9F0]'
                }`}
              >
                <MessageSquare className="w-3 h-3 mr-1" />
                Texto livre
              </Button>
            </div>

            {modoEnvio === 'template' ? (
              <div className="space-y-2">
                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">Template aprovado na Meta</Label>
                  <Select
                    value={selTemplateId || 'nenhum'}
                    onValueChange={(v) => {
                      const id = v === 'nenhum' ? '' : v
                      setSelTemplateId(id)
                      // Ao escolher, prepara um campo por variável {{1}} {{2}}...
                      const t = templates.find((x) => x.id === id)
                      const qtd = (t?.body || '').match(/\{\{\d+\}\}/g)?.length || 0
                      setTplValues(new Array(qtd).fill('{primeiro_nome}'))
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs border-[#E5E9F0] rounded-lg">
                      <SelectValue placeholder="Escolha o template" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nenhum">Escolha o template</SelectItem>
                      {templates
                        .filter((t: any) => !t.status || t.status === 'approved')
                        .map((t: any) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[10px] text-slate-400">
                    O template chega mesmo para quem não falou com a escola nas últimas 24h. Texto
                    livre não.
                  </p>
                </div>

                {tplValues.length > 0 && (
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">
                      Variáveis do template ({tplValues.length})
                    </Label>
                    {tplValues.map((v, i) => (
                      <Input
                        key={i}
                        value={v}
                        onChange={(e) => {
                          const copia = [...tplValues]
                          copia[i] = e.target.value
                          setTplValues(copia)
                        }}
                        placeholder={`{{${i + 1}}} — ex: {primeiro_nome}`}
                        className="h-8 text-xs border-[#E5E9F0] rounded-lg"
                      />
                    ))}
                    <p className="text-[10px] text-slate-400">
                      Use <strong>{'{primeiro_nome}'}</strong> ou <strong>{'{nome}'}</strong> para
                      preencher com o nome de cada família.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Mensagem que a escola vai enviar</Label>
                <Textarea
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Ex: Olá! Aqui é a secretaria da escola. Podemos falar sobre a matrícula?"
                  className="text-xs min-h-[80px] border-[#E5E9F0] rounded-lg"
                />
                <p className="text-[10px] text-amber-600">
                  Texto livre só chega a quem falou com a escola nas últimas 24 horas.
                </p>
              </div>
            )}

            {/* ---------------------------------------------------------
                TESTE: envia só para um número, sem tocar na carteira
                --------------------------------------------------------- */}
            <div className="rounded-lg border border-[#E5E9F0] p-2.5 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={modoTeste}
                  onChange={(e) => setModoTeste(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span className="text-[11px] text-slate-600">
                  Modo teste — envia só para um número
                </span>
              </label>
              {modoTeste && (
                <Input
                  value={testePhone}
                  onChange={(e) => setTestePhone(e.target.value)}
                  placeholder="Ex: (61) 99928-8607"
                  className="h-9 text-xs font-mono border-[#E5E9F0] rounded-lg"
                />
              )}
            </div>

            <p className="text-[10px] text-slate-400">
              O bot não responde por cima: a conversa fica com a secretaria.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsNewConvModalOpen(false)}
              className="h-9 text-xs border-[#E5E9F0] rounded-lg"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={() => handleCreateNewThread()}
              disabled={sendingNewConv || !newMessage.trim()}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white rounded-lg shadow-2xs font-medium"
            >
              <Send className="w-3 h-3 mr-1" />
              {sendingNewConv ? 'Enviando...' : 'Enviar para a família'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL: TRANSFERIR ATENDIMENTO                             */}
      {/* ========================================================= */}
      <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
        <DialogContent className="max-w-md bg-white border-[#E5E9F0] p-5 rounded-2xl shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 border border-[#c7ede6] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <span>Transferir Atendimento</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs text-slate-500">
              Selecione o atendente ou setor da escola para repassar a conversa de{' '}
              <strong className="text-slate-800">{selectedConv?.family_name}</strong>:
            </p>

            <div className="space-y-1">
              <Label className="text-xs text-slate-600">Novo Atendente Responsável</Label>
              <Select value={transferTargetUserId} onValueChange={setTransferTargetUserId}>
                <SelectTrigger className="h-9 text-xs border-[#E5E9F0] rounded-lg">
                  <SelectValue placeholder="Selecione um atendente" />
                </SelectTrigger>
                <SelectContent>
                  {teamMembers.map((m) => (
                    <SelectItem key={m.id} value={m.user}>
                      {m.expand?.user?.name || m.expand?.user?.email} ({m.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsTransferModalOpen(false)}
              className="h-9 text-xs border-[#E5E9F0] rounded-lg"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleTransferConversation}
              disabled={!transferTargetUserId}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white rounded-lg shadow-2xs font-medium"
            >
              Confirmar Transferência
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação discreta antes do teste com o bot ativo: o clique
          acidental não vira conversa real com a família. */}
      <AlertDialog
        open={pendingBotTest !== null}
        onOpenChange={(open) => {
          if (!open) setPendingBotTest(null)
        }}
      >
        <AlertDialogContent className="max-w-md rounded-xl border-[#E5E9F0]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-sm font-semibold text-slate-900">
              Teste: o agente vai responder e enviar pela API oficial. Continuar?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              A mensagem entra como se fosse a família e a resposta do agente sai de verdade pelo
              WhatsApp da escola para {selectedConv?.family_name || 'o contato'}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="h-9 text-xs border-[#E5E9F0] rounded-lg">
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-medium"
              onClick={() => {
                const texto = pendingBotTest
                setPendingBotTest(null)
                if (texto) handleSendMessage(texto)
              }}
            >
              Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default WhatsAppSimulator
