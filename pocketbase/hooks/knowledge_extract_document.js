routerAdd(
  'POST',
  '/backend/v1/knowledge/extract-document',
  (e) => {
    try {
      let file = null
      try {
        if (typeof $request !== 'undefined' && typeof $request.file === 'function') {
          file = $request.file('file')
        }
      } catch (_) {}

      if (!file) {
        try {
          const reqInfo = e.requestInfo()
          if (reqInfo && reqInfo.files && reqInfo.files.file) {
            file = reqInfo.files.file
          }
        } catch (_) {}
      }

      if (!file) {
        return e.badRequestError('Arquivo não enviado')
      }

      const fileName = file.originalName || file.name || 'documento'
      const ext = fileName.split('.').pop().toLowerCase()

      // Extract raw bytes/buffer
      let buffer = file.rawBytes
      if (!buffer && typeof file.bytes === 'function') {
        buffer = file.bytes()
      }
      if (!buffer && file.buffer) {
        buffer = file.buffer
      }

      if (!buffer) {
        return e.badRequestError('Não foi possível ler os bytes do arquivo')
      }

      let text = ''

      if (ext === 'txt') {
        if (typeof TextDecoder !== 'undefined') {
          text = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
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
            rawStr = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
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
            rawStr = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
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
            rawStr = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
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
          text = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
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
