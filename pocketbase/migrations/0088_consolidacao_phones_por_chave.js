///
/// 0088 — Consolidação de contatos por CHAVE DE TELEFONE (Fase 3A)
///
/// Diretriz permanente: celular com 9 e sem 9 é o MESMO número
/// (6181727328 = 61981727328), e tudo antes do DDD é ignorado
/// (61981727328 = 5561981727328). A mesma regra vive em
/// src/lib/telefone.ts (frontend) e no webhook (garantirContato).
///
/// Idempotente: rodar de novo não altera nada (um grupo só se une uma vez;
/// depois da união não restam dois contatos com a mesma chave).
///
/// MEMÓRIA DE ESTA JSVM (padrão já usado nas migrations 0082/0086/0087):
/// - campo json chega como array de NÚMEROS (bytes UTF-8) → decodificar antes
///   de parsear (lerJson abaixo);
/// - NÃO existe app.count — contagem é findRecordsByFilter(...).length;
/// - findFirstRecordByData é não-confiável — sempre findRecordsByFilter.
///
migrate(
  (app) => {
    // --------------------------------------------------------------------
    // Regra da chave — CÓPIA IDÊNTICA de src/lib/telefone.ts. Se mudar lá,
    // mudar aqui.
    // --------------------------------------------------------------------
    const chaveTelefone = (valor) => {
      let d = String(valor || '').replace(/\D/g, '')
      d = d.replace(/^0+/, '')
      if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2)
      if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
      return d
    }
    // Contato antigo gravado sem DDD (8 dígitos) casa pelos 8 últimos dígitos.
    const casaChave = (kc, k) =>
      !!kc && !!k && (kc === k || (kc.length === 8 && k.length >= 8 && k.slice(-8) === kc))

    // --------------------------------------------------------------------
    // Leitor de json (bytes UTF-8 nesta JSVM) — padrão lerJson das 0082/0086.
    // --------------------------------------------------------------------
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

    // Nome válido (nunca rebaixa o nome canônico para um genérico).
    const nomeUtil = (nome) => {
      const n = String(nome || '').trim()
      if (!n) return ''
      if (/^Contato \+/i.test(n)) return ''
      if (/^Lead WhatsApp/i.test(n)) return ''
      if (/^Família \S+$/.test(n)) return ''
      return n
    }
    // Melhor nome entre dois: o válido vence o vazio/genérico; entre dois
    // válidos, o MAIS COMPLETO (mais palavras) vence — nunca se perde o nome
    // de origem melhor.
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

    // --------------------------------------------------------------------
    // Agrupa todos os contatos por chave de telefone consolidada.
    // --------------------------------------------------------------------
    const todosContatos = app.findRecordsByFilter('contacts', '', '', 0, 0)
    if (todosContatos.length === 0) {
      console.log('0088: sem contatos — nada a consolidar.')
      return
    }

    // chave → grupo de registros (um contato pode entrar em 2 grupos quando
    // tem 2 telefones de chaves diferentes — resolve por passada incremental).
    const gruposPorChave = new Map()
    for (const rec of todosContatos) {
      const phones = lerJson(rec.get('phones'))
      if (!Array.isArray(phones)) continue
      for (const tel of phones) {
        const k = chaveTelefone(tel)
        if (!k) continue
        if (!gruposPorChave.has(k)) gruposPorChave.set(k, [])
        const grupo = gruposPorChave.get(k)
        if (!grupo.includes(rec)) grupo.push(rec)
      }
    }

    // União-find simples: contatos que co-ocorrem em algum grupo viram um só.
    const pai = new Map()
    const achar = (x) => {
      while (pai.get(x) !== x) pai.set(x, pai.get(pai.get(x)))
      return pai.get(x)
    }
    for (const rec of todosContatos) pai.set(rec.id, rec.id)
    for (const [, grupo] of gruposPorChave) {
      for (let i = 1; i < grupo.length; i++) {
        const ra = achar(grupo[0].id)
        const rb = achar(grupo[i].id)
        if (ra !== rb) pai.set(rb, ra)
      }
    }

    const grupos = new Map()
    for (const rec of todosContatos) {
      const raiz = achar(rec.id)
      if (!grupos.has(raiz)) grupos.set(raiz, [])
      grupos.get(raiz).push(rec)
    }

    // --------------------------------------------------------------------
    // Unifica cada grupo com mais de 1 contato: sobrevivente = registro mais
    // rico (deal + source_refs + canonical_name preenchidos), desempate pelo
    // mais antigo (created). Os outros são fundidos e DELETADOS.
    // --------------------------------------------------------------------
    let gruposUnidos = 0
    let contatosRemovidos = 0
    for (const [, grupo] of grupos) {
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

      // Consolidação nos campos do sobrevivente:
      // - phones: todos os telefones do grupo (sem repetir chave);
      // - source_refs: união das refs;
      // - canonical_name: o melhor nome do grupo (nunca rebaixa);
      // - deal: o do mais rico já está nele; se o sobrevivente não tem e
      //   outro do grupo tem, herda;
      // - tags: união das tags do grupo.
      const phonesFinais = []
      const chavesVistas = new Set()
      for (const rec of ordenado) {
        const phones = lerJson(rec.get('phones'))
        if (!Array.isArray(phones)) continue
        for (const tel of phones) {
          const k = chaveTelefone(tel)
          if (!k || chavesVistas.has(k)) continue
          chavesVistas.add(k)
          // grava sempre no formato nacional sem DDI (padrão do webhook)
          phonesFinais.push(k.length === 11 ? k : k)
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
        const tags = lerJson(rec.get('tags'))
        if (Array.isArray(tags)) tagsUnidas.push(...tags)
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
      gruposUnidos++
      contatosRemovidos += ordenado.length - 1
      console.log(
        '0088: grupo unido — sobrevivente ' +
          sobrevivente.id +
          ' (' +
          (sobrevivente.get('canonical_name') || 'sem nome') +
          '), removidos ' +
          (ordenado.length - 1) +
          '.',
      )
    }

    console.log(
      '0088: fim — ' +
        gruposUnidos +
        ' grupo(s) unido(s), ' +
        contatosRemovidos +
        ' contato(s) removido(s), ' +
        todosContatos.length +
        ' contatos lidos.',
    )
  },
  (app) => {
    // Reversão: nada — a união é consolidadora (dados movidos ao sobrevivente).
    // Rodar de novo é no-op seguro (idempotente).
  },
)
