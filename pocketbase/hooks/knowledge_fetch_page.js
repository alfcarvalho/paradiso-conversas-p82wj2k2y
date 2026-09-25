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
