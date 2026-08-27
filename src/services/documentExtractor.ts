// Extrai texto de arquivos .docx, .pdf, .xlsx, .txt usando bibliotecas do navegador

export async function extractTextFromFile(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  const arrayBuffer = await file.arrayBuffer()

  if (ext === 'txt') {
    const decoder = new TextDecoder('utf-8')
    return decoder.decode(arrayBuffer)
  }

  if (ext === 'docx') {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ arrayBuffer })
    return result.value || ''
  }

  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' })
    const rows: string[] = []
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName]
      if (sheet) {
        const csvText = XLSX.utils.sheet_to_csv(sheet)
        if (csvText?.trim()) {
          rows.push(`--- ${sheetName} ---\n${csvText}`)
        }
      }
    }
    return rows.join('\n\n')
  }

  if (ext === 'pdf') {
    const pdfjsLib = await import('pdfjs-dist')
    // Set standard unpkg or CDN worker to prevent web worker issues in browser Vite bundles
    if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version || '4.10.38'}/build/pdf.worker.min.mjs`
    }

    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      useWorkerFetch: false,
      isEvalSupported: false,
      useSystemFonts: true,
    })
    const pdf = await loadingTask.promise
    const textParts: string[] = []

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const pageText = content.items
        .map((item: any) => (item && typeof item.str === 'string' ? item.str : ''))
        .filter(Boolean)
        .join(' ')
      if (pageText.trim()) {
        textParts.push(`--- Página ${i} ---\n${pageText}`)
      }
    }

    return textParts.join('\n\n')
  }

  throw new Error(`Formato de arquivo não suportado: .${ext}`)
}
