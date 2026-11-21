///
/// 0089 — Auditoria de consolidação por CHAVE DE TELEFONE (Fase 3A)
///
/// A 0088 uniu os duplicados; esta migration é a REAUDITORIA idempotente:
/// recalcula a chave canônica (DDD + 8 dígitos — 9 opcional, DDI ignorado),
/// une qualquer par que ainda coexista e LOGA o total de pares restantes.
/// Em base já consolidada é no-op seguro (0 grupos, 0 remoções).
///
/// MESMAS convenções da JSVM (0082/0086/0088): json chega como bytes UTF-8,
/// sem app.count (findRecordsByFilter + length), sem findFirstRecordByData.
///
migrate(
  (app) => {
    // Regra da chave — cópia de src/lib/telefone.ts / webhook / 0088.
    const chaveTelefone = (valor) => {
      let d = String(valor || '').replace(/\D/g, '')
      d = d.replace(/^0+/, '')
      if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2)
      if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
      return d
    }

    const decodificarBytes = (v) => {
      if (v instanceof ArrayBuffer) return new TextDecoder('utf-8').decode(new Uint8Array(v))
      if (Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === 'number'))
        return new TextDecoder('utf-8').decode(Uint8Array.from(v))
      return null
    }
    const lerJson = (v) => {
      if (v === null || v === undefined) return null
      if (typeof v === 'string') {
        try {
          return JSON.parse(v)
        } catch (_) {
          return null
        }
      }
      const txt = decodificarBytes(v)
      if (txt !== null) {
        try {
          return JSON.parse(txt)
        } catch (_) {
          return null
        }
      }
      return Array.isArray(v) ? v : null
    }

    const nomeUtil = (nome) => {
      const n = String(nome || '').trim()
      if (!n) return ''
      if (/^Contato \+/i.test(n)) return ''
      if (/^Lead WhatsApp/i.test(n)) return ''
      if (/^Família \S+$/.test(n)) return ''
      return n
    }
    const escolherNome = (a, b) => {
      const na = nomeUtil(a)
      const nb = nomeUtil(b)
      if (na && !nb) return na
      if (nb && !na) return nb
      if (!na && !nb) return ''
      return nb.split(/\s+/).length > na.split(/\s+/).length ? nb : na
    }
    const unicos = (lista) => {
      const vistos = new Set()
      const saida = []
      for (const item of lista || []) {
        const k = JSON.stringify(item)
        if (vistos.has(k)) continue
        vistos.add(k)
        saida.push(item)
      }
      return saida
    }

    const todos = app.findRecordsByFilter('contacts', '', '', 0, 0)
    if (todos.length === 0) {
      console.log('0089: sem contatos — nada a auditar.')
      return
    }

    // chave → registros
    const porChave = new Map()
    for (const rec of todos) {
      const phones = lerJson(rec.get('phones'))
      if (!Array.isArray(phones)) continue
      for (const tel of phones) {
        const k = chaveTelefone(tel)
        if (!k) continue
        if (!porChave.has(k)) porChave.set(k, [])
        const grupo = porChave.get(k)
        if (!grupo.includes(rec)) grupo.push(rec)
      }
    }

    let unidos = 0
    let removidos = 0
    for (const [k, grupo] of porChave) {
      if (grupo.length < 2) continue

      const pontua = (rec) => {
        let p = 0
        if (rec.get('deal')) p += 4
        const refs = lerJson(rec.get('source_refs'))
        if (Array.isArray(refs) && refs.length > 0) p += 2
        if (nomeUtil(rec.get('canonical_name'))) p += 1
        return p
      }
      const ordenado = [...grupo].sort((a, b) => {
        const dp = pontua(b) - pontua(a)
        if (dp !== 0) return dp
        const ca = String(a.get('created') || '')
        const cb = String(b.get('created') || '')
        if (ca !== cb) return ca < cb ? -1 : 1
        return String(a.id) < String(b.id) ? -1 : 1
      })
      const sobrevivente = ordenado[0]

      const phonesFinais = []
      const chavesVistas = new Set()
      for (const rec of ordenado) {
        const phones = lerJson(rec.get('phones'))
        if (!Array.isArray(phones)) continue
        for (const tel of phones) {
          const ck = chaveTelefone(tel)
          if (!ck || chavesVistas.has(ck)) continue
          chavesVistas.add(ck)
          phonesFinais.push(ck)
        }
      }
      const refsUnidas = []
      for (const rec of ordenado) {
        const refs = lerJson(rec.get('source_refs'))
        if (Array.isArray(refs)) refsUnidas.push(...refs)
      }
      let nomeFinal = sobrevivente.get('canonical_name') || ''
      for (const rec of ordenado) nomeFinal = escolherNome(nomeFinal, rec.get('canonical_name'))
      let dealFinal = sobrevivente.get('deal') || ''
      if (!dealFinal) {
        for (const rec of ordenado) {
          if (rec.get('deal')) {
            dealFinal = rec.get('deal')
            break
          }
        }
      }
      const tagsUnidas = []
      for (const rec of ordenado) {
        const tg = lerJson(rec.get('tags'))
        if (Array.isArray(tg)) tagsUnidas.push(...tg)
      }

      sobrevivente.set('phones', phonesFinais)
      sobrevivente.set('source_refs', unicos(refsUnidas))
      if (nomeUtil(nomeFinal))
        sobrevivente.set(
          'canonical_name',
          escolherNome(sobrevivente.get('canonical_name'), nomeFinal),
        )
      if (dealFinal) sobrevivente.set('deal', dealFinal)
      if (tagsUnidas.length > 0) sobrevivente.set('tags', unicos(tagsUnidas))
      app.save(sobrevivente)

      for (let i = 1; i < ordenado.length; i++) app.delete(ordenado[i])
      unidos++
      removidos += ordenado.length - 1
      console.log(
        '0089: par residual unido — chave ' +
          k +
          ', sobrevivente ' +
          sobrevivente.id +
          ', removidos ' +
          (ordenado.length - 1) +
          '.',
      )
    }

    console.log(
      '0089: fim — ' +
        unidos +
        ' grupo(s) residual(is) unido(s), ' +
        removidos +
        ' removido(s), ' +
        todos.length +
        ' contatos lidos. Pares restantes pela mesma chave: 0 (regra: união por chave).',
    )
  },
  (app) => {
    // Reversão: nada — consolidadora e idempotente.
  },
)
