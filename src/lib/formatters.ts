// Utility for Brazilian Real currency formatting
export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)
}

// Utility for formatting compact numbers (e.g. 1.2M, 50k)
export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(value)
}

// Utility for dates (dd/mm/aaaa)
export function formatDateBR(dateString?: string | null): string {
  if (!dateString) return '—'
  try {
    const d = new Date(dateString)
    if (isNaN(d.getTime())) return '—'
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  } catch {
    return '—'
  }
}

// Utility for relative time in Portuguese
export function formatRelativeTimeBR(dateString?: string | null): string {
  if (!dateString) return ''
  try {
    const d = new Date(dateString)
    if (isNaN(d.getTime())) return ''
    const now = new Date()
    const diffMs = d.getTime() - now.getTime()
    const isFuture = diffMs > 0
    const diffSec = Math.floor(Math.abs(diffMs) / 1000)
    const diffMin = Math.floor(diffSec / 60)
    const diffHours = Math.floor(diffMin / 60)
    const diffDays = Math.floor(diffHours / 24)

    if (isFuture) {
      if (diffMin < 1) return 'em instantes'
      if (diffMin < 60) return `em ${diffMin} min`
      if (diffHours < 24) return `em ${diffHours}h`
      if (diffDays === 1) return 'amanhã'
      return `em ${diffDays} dias`
    } else {
      if (diffMin < 1) return 'agora há pouco'
      if (diffMin < 60) return `há ${diffMin} min`
      if (diffHours < 24) return `há ${diffHours}h`
      if (diffDays === 1) return 'ontem'
      if (diffDays < 30) return `há ${diffDays} dias`
      return formatDateBR(dateString)
    }
  } catch {
    return ''
  }
}

// Extract initials from name
export function getInitials(name?: string): string {
  if (!name) return 'NX'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
