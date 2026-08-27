routerAdd(
  'POST',
  '/backend/v1/knowledge/extract-document',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const fileName = (body.fileName || body.file_name || 'documento').trim()
      const base64Content = (body.content || '').trim()

      if (!base64Content) {
        return e.badRequestError('Arquivo não enviado ou conteúdo vazio')
      }

      const ext = fileName.split('.').pop().toLowerCase()

      // Decode base64 to byte array / buffer
      let buffer = null
      try {
        if (typeof $security !== 'undefined' && typeof $security.base64Decode === 'function') {
          buffer = $security.base64Decode(base64Content)
        }
      } catch (_) {}

      if (!buffer) {
        try {
          if (typeof atob === 'function') {
            const rawBinary = atob(base64Content)
            const bytes = []
            for (let i = 0; i < rawBinary.length; i++) {
              bytes.push(rawBinary.charCodeAt(i))
            }
            buffer = bytes
          }
        } catch (_) {}
      }

      if (!buffer) {
        try {
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
          let str = base64Content.replace(/[\t\n\f\r ]+/g, '')
          let len = str.length
          let placeHolders = str.charAt(len - 1) === '=' ? (str.charAt(len - 2) === '=' ? 2 : 1) : 0
          let bytes = []
          for (let i = 0; i < len; i += 4) {
            let encoded1 = chars.indexOf(str.charAt(i))
            let encoded2 = chars.indexOf(str.charAt(i + 1))
            let encoded3 = chars.indexOf(str.charAt(i + 2))
            let encoded4 = chars.indexOf(str.charAt(i + 3))

            let byte1 = (encoded1 << 2) | (encoded2 >> 4)
            let byte2 = ((encoded2 & 15) << 4) | (encoded3 >> 2)
            let byte3 = ((encoded3 & 3) << 6) | (encoded4 & 63)

            bytes.push(byte1)
            if (encoded3 !== 64 && encoded3 !== -1 && i + 2 < len - placeHolders) {
              bytes.push(byte2)
            }
            if (encoded4 !== 64 && encoded4 !== -1 && i + 3 < len - placeHolders) {
              bytes.push(byte3)
            }
          }
          buffer = bytes
        } catch (_) {}
      }

      if (!buffer || buffer.length === 0) {
        return e.badRequestError('Não foi possível ler os bytes do arquivo')
      }

      let text = ''

      if (ext === 'txt') {
        if (typeof TextDecoder !== 'undefined') {
          text = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer))
        } else {
          const chars = []
          for (let i = 0; i < buffer.length; i++) {
            chars.push(String.fromCharCode(buffer[i]))
          }
          text = chars.join('')
        }
      } else if (ext === 'docx') {
        // In Goja/JSVM runtime, mammoth or XML string extraction
        let mammoth = null
        try {
          // Check if global mammoth or module is available
          if (typeof globalThis !== 'undefined' && globalThis.mammoth) {
            mammoth = globalThis.mammoth
          }
        } catch (_) {}

        if (mammoth && typeof mammoth.extractRawText === 'function') {
          const res = mammoth.extractRawText({ buffer: buffer })
          if (res && res.value !== undefined) {
            text = res.value
          }
        } else {
          // Extract text from docx zip XML streams
          let rawStr = ''
          if (typeof TextDecoder !== 'undefined') {
            rawStr = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer))
          } else {
            const chars = []
            for (let i = 0; i < buffer.length; i++) {
              chars.push(String.fromCharCode(buffer[i]))
            }
            rawStr = chars.join('')
          }

          // Match XML text nodes <w:t>...</w:t> or <w:t xml:space="...">...</w:t>
          const matches = rawStr.match(/<w:t[^>]*>([^<]+)<\/w:t>/g)
          if (matches && matches.length > 0) {
            text = matches
              .map((m) => m.replace(/<w:t[^>]*>/, '').replace(/<\/w:t>/, ''))
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
          } else {
            // Filter non-xml clean printable content
            text = rawStr
              .replace(/<[^>]+>/g, ' ')
              .replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          }
        }
      } else if (ext === 'pdf') {
        let pdfParse = null
        try {
          if (typeof globalThis !== 'undefined' && globalThis.pdfParse) {
            pdfParse = globalThis.pdfParse
          }
        } catch (_) {}

        if (pdfParse) {
          const res = pdfParse(buffer)
          if (res && res.text) {
            text = res.text
          }
        } else {
          // Extract clean text streams from PDF objects
          let rawStr = ''
          if (typeof TextDecoder !== 'undefined') {
            rawStr = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer))
          } else {
            const chars = []
            for (let i = 0; i < buffer.length; i++) {
              chars.push(String.fromCharCode(buffer[i]))
            }
            rawStr = chars.join('')
          }

          // Look for text inside PDF streams: BT (text) ET or text strings (...) Tj
          const textMatches = []
          const tjRegex = /\(([^)]+)\)\s*Tj/g
          let match
          while ((match = tjRegex.exec(rawStr)) !== null) {
            textMatches.push(match[1])
          }

          if (textMatches.length > 0) {
            text = textMatches.join(' ').replace(/\s+/g, ' ').trim()
          } else {
            // General text cleaning
            text = rawStr
              .replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          }
        }
      } else if (ext === 'xlsx' || ext === 'xls') {
        let XLSX = null
        try {
          if (typeof globalThis !== 'undefined' && globalThis.XLSX) {
            XLSX = globalThis.XLSX
          }
        } catch (_) {}

        if (XLSX && typeof XLSX.read === 'function') {
          const workbook = XLSX.read(buffer, { type: 'buffer' })
          const sheetNames = workbook.SheetNames || []
          const rows = []
          for (let s = 0; s < sheetNames.length; s++) {
            const sheetName = sheetNames[s]
            const sheet = workbook.Sheets[sheetName]
            if (sheet) {
              const sheetText = XLSX.utils.sheet_to_txt(sheet)
              if (sheetText && sheetText.trim()) {
                rows.push(`--- Planilha: ${sheetName} ---\n` + sheetText)
              }
            }
          }
          text = rows.join('\n\n')
        } else {
          let rawStr = ''
          if (typeof TextDecoder !== 'undefined') {
            rawStr = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer))
          } else {
            const chars = []
            for (let i = 0; i < buffer.length; i++) {
              chars.push(String.fromCharCode(buffer[i]))
            }
            rawStr = chars.join('')
          }

          // XML sheet text tags <v>...</v> or <t>...</t>
          const cellMatches = rawStr.match(/<t[^>]*>([^<]+)<\/t>/g)
          if (cellMatches && cellMatches.length > 0) {
            text = cellMatches
              .map((m) => m.replace(/<t[^>]*>/, '').replace(/<\/t>/, ''))
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
          } else {
            text = rawStr
              .replace(/<[^>]+>/g, ' ')
              .replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          }
        }
      } else {
        if (typeof TextDecoder !== 'undefined') {
          text = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer))
        } else {
          const chars = []
          for (let i = 0; i < buffer.length; i++) {
            chars.push(String.fromCharCode(buffer[i]))
          }
          text = chars.join('')
        }
      }

      return e.json(200, {
        text: (text || '').trim(),
        fileName: fileName,
      })
    } catch (err) {
      console.log('Error in extract-document hook:', err.message)
      return e.json(500, {
        error: 'Erro ao extrair texto do documento',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
