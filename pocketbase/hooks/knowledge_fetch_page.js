routerAdd(
  'POST',
  '/backend/v1/knowledge/fetch-page',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      let targetUrl = (body.url || '').trim()

      if (!targetUrl) {
        return e.badRequestError('URL é obrigatória')
      }

      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        targetUrl = 'https://' + targetUrl
      }

      // Restringir a apenas http ou https
      if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: 'Apenas URLs com protocolo http:// ou https:// são permitidas.',
        })
      }

      // Validação SSRF: extrair host e verificar IPs privados / metadata / localhost
      let hostname = ''
      try {
        const afterProto = targetUrl.replace(/^https?:\/\//i, '')
        const hostPort = afterProto.split('/')[0].split('?')[0].split('#')[0]
        if (hostPort.startsWith('[') && hostPort.indexOf(']') !== -1) {
          // IPv6 literal syntax [::1] or [fe80::1]
          hostname = hostPort.substring(1, hostPort.indexOf(']')).toLowerCase()
        } else {
          hostname = hostPort.split(':')[0].toLowerCase()
        }
      } catch (_) {
        hostname = ''
      }

      if (!hostname) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: 'URL inválida ou formato de host não reconhecido.',
        })
      }

      // 1. Bloquear nomes reservados e cloud metadata
      const blockedHostnames = [
        'localhost',
        'ip6-localhost',
        'ip6-loopback',
        'instance-data',
        'metadata.google.internal',
        'metadata',
      ]
      if (
        blockedHostnames.indexOf(hostname) !== -1 ||
        hostname.endsWith('.localhost') ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal')
      ) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: 'Acesso bloqueado por segurança: host local ou de metadados não permitido.',
        })
      }

      // 2. Bloquear endereços IPv6 restritos (::1, loopback, link-local, etc.)
      if (
        hostname === '::1' ||
        hostname === '0000:0000:0000:0000:0000:0000:0000:0001' ||
        hostname === '::' ||
        hostname.startsWith('fe80:') ||
        hostname.startsWith('fc00:') ||
        hostname.startsWith('fd00:')
      ) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: 'Acesso bloqueado por segurança: endereço IPv6 privado ou de loopback.',
        })
      }

      // 3. Bloquear endereços IPv4 privados, loopback, link-local e metadata
      const ipv4Regex = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
      const match = hostname.match(ipv4Regex)
      if (match) {
        const o1 = parseInt(match[1], 10)
        const o2 = parseInt(match[2], 10)
        const o3 = parseInt(match[3], 10)
        const o4 = parseInt(match[4], 10)

        const isPrivateOrLoopback =
          o1 === 0 || // 0.0.0.0/8
          o1 === 127 || // 127.0.0.0/8 (Loopback / 127.0.0.1)
          o1 === 10 || // 10.0.0.0/8 (Private Class A)
          (o1 === 172 && o2 >= 16 && o2 <= 31) || // 172.16.0.0/12 (Private Class B)
          (o1 === 192 && o2 === 168) || // 192.168.0.0/16 (Private Class C)
          (o1 === 169 && o2 === 254) || // 169.254.0.0/16 (Link-local & AWS/GCP/Azure Metadata 169.254.169.254)
          (o1 === 100 && o2 >= 64 && o2 <= 127) || // 100.64.0.0/10 (Carrier-grade NAT)
          (o1 === 198 && (o2 === 18 || o2 === 19)) || // 198.18.0.0/15 (Benchmarking)
          (o1 === 192 && o2 === 0 && o3 === 2) || // TEST-NET-1
          (o1 === 198 && o2 === 51 && o3 === 100) || // TEST-NET-2
          (o1 === 203 && o2 === 0 && o3 === 113) || // TEST-NET-3
          o1 >= 224 // 224.0.0.0+ (Multicast / Reserved)

        if (isPrivateOrLoopback) {
          return e.json(200, {
            success: false,
            url: targetUrl,
            title: '',
            content: '',
            error:
              'Acesso bloqueado por segurança: endereço IP restrito (privado, loopback ou de metadados).',
          })
        }
      }

      let res = null
      try {
        res = $http.send({
          url: targetUrl,
          method: 'GET',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 NexoBot/1.0',
            Accept:
              'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.7',
          },
          timeout: 15,
        })
      } catch (reqErr) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: 'Não foi possível ler a página: ' + reqErr.message,
        })
      }

      if (!res || res.statusCode < 200 || res.statusCode >= 300) {
        const code = res ? res.statusCode : 'sem resposta'
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: `Não foi possível ler a página (HTTP ${code})`,
        })
      }

      const rawHtml = res.raw || ''
      if (!rawHtml) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: '',
          content: '',
          error: 'Página retornou conteúdo vazio',
        })
      }

      // 1. Extrair title da tag <title>
      let pageTitle = ''
      const titleMatch = rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i)
      if (titleMatch && titleMatch[1]) {
        pageTitle = titleMatch[1].replace(/\s+/g, ' ').trim()
      }

      // 2. Limpeza do HTML: remover scripts, styles, noscript, svg, nav, footer, header
      let cleaned = rawHtml
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
        .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
        .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
        .replace(/<!--[\s\S]*?-->/g, '')

      // Tentar isolar <main> ou <article> ou <body> se existir
      const mainMatch = cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i)
      const articleMatch = cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i)
      if (mainMatch && mainMatch[1] && mainMatch[1].length > 200) {
        cleaned = mainMatch[1]
      } else if (articleMatch && articleMatch[1] && articleMatch[1].length > 200) {
        cleaned = articleMatch[1]
      } else {
        const bodyMatch = cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
        if (bodyMatch && bodyMatch[1]) {
          cleaned = bodyMatch[1]
        }
      }

      // Converter tags semânticas para quebras de linha e estrutura
      cleaned = cleaned
        .replace(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi, '\n\n### $1\n')
        .replace(/<li[^>]*>(.*?)<\/li>/gi, '\n• $1')
        .replace(/<p[^>]*>(.*?)<\/p>/gi, '\n\n$1\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<hr\s*\/?>/gi, '\n---\n')
        .replace(/<div[^>]*>/gi, '\n')
        .replace(/<\/div>/gi, '')

      // Remover quaisquer outras tags HTML
      cleaned = cleaned.replace(/<[^>]+>/g, ' ')

      // Decodificar entidades HTML comuns
      cleaned = cleaned
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&bull;/g, '•')

      // Normalizar espaços e quebras
      const lines = cleaned.split('\n')
      const goodLines = []
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i].replace(/\s+/g, ' ').trim()
        if (l.length > 0) {
          goodLines.push(l)
        }
      }

      let finalText = goodLines.join('\n\n')

      // Limitar tamanho razoável para contexto da base
      if (finalText.length > 15000) {
        finalText = finalText.substring(0, 15000) + '... [conteúdo truncado]'
      }

      if (!finalText || finalText.length < 30) {
        return e.json(200, {
          success: false,
          url: targetUrl,
          title: pageTitle || targetUrl,
          content: '',
          error:
            'Não foi possível extrair texto legível da página (pode exigir JavaScript do navegador)',
        })
      }

      return e.json(200, {
        success: true,
        url: targetUrl,
        title: pageTitle || targetUrl,
        content: finalText,
      })
    } catch (err) {
      console.log('Error in fetch-page hook:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro no servidor ao ler a página: ' + err.message,
      })
    }
  },
  $apis.requireAuth(),
)
