// ============================================================================
// R12h — SCRIPT DE USO ÚNICO, SOMENTE LEITURA. REMOVER DO DISCO AO FIM DA RODADA.
// Rota: GET /backend/v1/r12h/censo?t=<token>&parte=meta|lixo|censo&cl=A|B|C|D1|D2&i=0
// Não escreve em nenhum registro. Varre contacts, whatsapp_conversations, deals,
// students, founding_families, enrollments e agent_audit_log com paginação
// interna (offset/500, sort -id) e devolve fatias JSON (< 12.000 caracteres).
// ============================================================================

routerAdd('GET', '/backend/v1/r12h/censo', (e) => {
  // Constantes DENTRO do callback (JSVM: const top-level em callback falha no deploy)
  const TOKEN = 'R12h-Xq84LmTz29'
  const FRAG_DEMO = [
    '[demo]',
    'anderson luciana capelania',
    'tereza mendes',
    'marina oliveira',
    'ivana ilisiane',
    'amandda souza',
    '99683232',
    '87654321',
    '76543210',
    '88882233',
    '93334455',
  ]

  // ---------------- helpers ----------------
  function textoDe(v) {
    if (v === null || v === undefined) return ''
    if (typeof v === 'string') return v
    if (typeof v === 'number' || typeof v === 'boolean') return String(v)
    if (typeof v === 'object') {
      try {
        if (typeof v.length === 'number' && typeof v.join === 'function') {
          let bytes = true
          for (let i = 0; i < v.length; i++) {
            if (typeof v[i] !== 'number' || v[i] > 255) {
              bytes = false
              break
            }
          }
          if (bytes) {
            let s = ''
            for (let i = 0; i < v.length; i++) s += String.fromCharCode(v[i])
            return s
          }
        }
      } catch (_) {}
      try {
        return JSON.stringify(v)
      } catch (_) {
        return String(v)
      }
    }
    return String(v)
  }

  function dataStr(rec, campo) {
    try {
      const v = rec.get(campo)
      if (!v) return ''
      try {
        if (v.string) return v.string()
      } catch (_) {}
      return String(v)
    } catch (_) {
      return ''
    }
  }

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  }

  function digitos(s) {
    let d = ''
    const t = String(s || '')
    for (let i = 0; i < t.length; i++) {
      const ch = t.charAt(i)
      if (ch >= '0' && ch <= '9') d += ch
    }
    return d
  }

  function listaDe(v) {
    const t = textoDe(v).trim()
    if (!t) return []
    if (t.charAt(0) === '[') {
      try {
        const arr = JSON.parse(t)
        if (arr && arr.length !== undefined) {
          const out = []
          for (let i = 0; i < arr.length; i++) out.push(textoDe(arr[i]))
          return out
        }
      } catch (_) {}
      return [t]
    }
    return [t]
  }

  function nacionalDe(d) {
    if (d.startsWith('55') && d.length >= 12) return d.slice(2)
    return d
  }

  function nomePlausivel(nome) {
    const n = norm(nome)
    if (!n || n.length < 3) return false
    if (/\[demo\]|^sem nome|^lead whatsapp|^whatsapp$|^contato$|^teste/.test(n)) return false
    let temLetra = false
    for (let i = 0; i < n.length; i++) {
      const c = n.charAt(i)
      if (c >= 'a' && c <= 'z') {
        temLetra = true
        break
      }
    }
    return temLetra
  }

  function nomeTeste(nome) {
    const n = norm(nome)
    if (!n) return false
    return (
      n === 'teste' ||
      n === 'test' ||
      n === 'asdf' ||
      n === 'abc' ||
      /^teste ?\d*$/.test(n) ||
      /^test ?\d*$/.test(n) ||
      /^asdf ?\d*$/.test(n) ||
      /^abc ?\d*$/.test(n)
    )
  }

  function telefoneImplausivel(d) {
    // recebe dígitos nacionais de conversa
    if (d.length < 8) return d.length > 0
    let todosIguais = true
    for (let i = 1; i < d.length; i++) {
      if (d.charAt(i) !== d.charAt(0)) {
        todosIguais = false
        break
      }
    }
    if (todosIguais) return true
    // sequência ascendente/descendente de 5+
    let asc = 1,
      desc = 1
    for (let i = 1; i < d.length; i++) {
      const a = d.charCodeAt(i - 1),
        b = d.charCodeAt(i)
      if (b === a + 1) {
        asc++
        if (asc >= 5) return true
      } else asc = 1
      if (b === a - 1) {
        desc++
        if (desc >= 5) return true
      } else desc = 1
    }
    // ciclo de 2 dígitos repetido 3+ vezes (121212, 343434)
    if (d.length >= 6) {
      let ciclo = true
      for (let i = 2; i < d.length; i++) {
        if (d.charAt(i) !== d.charAt(i - 2)) {
          ciclo = false
          break
        }
      }
      if (ciclo) return true
    }
    return false
  }

  function fragDemo(texto) {
    const n = String(texto || '').toLowerCase()
    if (!n) return ''
    for (let i = 0; i < FRAG_DEMO.length; i++) {
      if (n.indexOf(FRAG_DEMO[i]) !== -1) return FRAG_DEMO[i]
    }
    return ''
  }

  function listaRefs(texto) {
    // devolve { ids: [], objeto: bool, objectObject: bool }
    const t = textoDe(texto).trim()
    const r = { ids: [], objeto: false, objectObject: false }
    if (!t) return r
    if (t.indexOf('[object Object]') !== -1) r.objectObject = true
    let arr = null
    if (t.charAt(0) === '[') {
      try {
        arr = JSON.parse(t)
      } catch (_) {
        arr = null
      }
    }
    const itens = arr && arr.length !== undefined ? arr : [t]
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i]
      if (typeof it === 'string') {
        if (it.indexOf('conversa:') === 0) r.ids.push(it.slice(9))
        else if (it) r.ids.push(it)
      } else if (it && typeof it === 'object') {
        r.objeto = true
        try {
          const id = it.id !== undefined ? String(it.id) : ''
          if (id) r.ids.push(id)
        } catch (_) {}
      } else if (typeof it === 'number' || typeof it === 'boolean') {
        // nada
      } else {
        const s = textoDe(it)
        if (s.indexOf('conversa:') === 0) r.ids.push(s.slice(9))
        else if (s) r.ids.push(s)
      }
    }
    return r
  }

  // ---------------- varredura paginada ----------------
  function varrer(colecao, cb) {
    const TAM = 500
    let offset = 0
    let total = 0
    while (true) {
      let lote = null
      try {
        lote = $app.findRecordsByFilter(colecao, '', '-id', TAM, offset)
      } catch (err) {
        throw new Error('varredura ' + colecao + ' offset ' + offset + ': ' + err)
      }
      if (!lote || lote.length === 0) break
      for (let i = 0; i < lote.length; i++) {
        cb(lote[i])
        total++
      }
      offset += lote.length
      if (lote.length < TAM) break
    }
    return total
  }

  // ---------------- estado ----------------
  const contatos = [] // { id, nome, origin, criado, atualizado, phonesRaw, phonesLista, refs, deal, deleted }
  const conversas = [] // { id, tel, dn, pn, fn, criado, del }
  const deals = [] // { id, titulo, cn, cp, fn, mn, ch }
  const students = [] // { id, nome, fp, mp, par, ce, ab, deal }
  const familias = [] // { id, mn, mp, fn, fp }
  const demoHits = [] // { colecao, id, campo, frag, trecho }
  const orfaos = []

  function buscarDemo(colecao, id, campo, texto) {
    const f = fragDemo(texto)
    if (!f) return
    const t = String(texto || '')
    const pos = t.toLowerCase().indexOf(f)
    const ini = pos > 20 ? pos - 20 : 0
    let trecho = t.slice(ini, pos + f.length + 30)
    if (trecho.length > 90) trecho = trecho.slice(0, 90)
    demoHits.push({ colecao: colecao, id: id, campo: campo, frag: f, trecho: trecho })
  }

  // ---- contacts ----
  const totalContatos = varrer('contacts', (rec) => {
    const id = rec.id
    const nome = textoDe(rec.get('canonical_name'))
    const phonesRaw = textoDe(rec.get('phones')).slice(0, 160)
    const refs = listaRefs(rec.get('source_refs'))
    const c = {
      id: id,
      nome: nome,
      origin: textoDe(rec.get('origin')),
      criado: dataStr(rec, 'created'),
      atualizado: dataStr(rec, 'updated'),
      phonesRaw: phonesRaw,
      phonesLista: listaDe(rec.get('phones')),
      refsIds: refs.ids,
      refsObjeto: refs.objeto,
      refsObjectObject: refs.objectObject,
      deal: textoDe(rec.get('deal')),
      deleted: rec.getBool('deleted'),
      nivel: textoDe(rec.get('nivel_cadastro')),
    }
    contatos.push(c)
    buscarDemo('contacts', id, 'canonical_name', nome)
    buscarDemo('contacts', id, 'phones', phonesRaw)
  })

  // ---- whatsapp_conversations ----
  const totalConversas = varrer('whatsapp_conversations', (rec) => {
    const id = rec.id
    const tel = textoDe(rec.get('phone_number'))
    const dn = textoDe(rec.get('display_name'))
    const pn = textoDe(rec.get('profile_name'))
    const fn = textoDe(rec.get('family_name'))
    conversas.push({
      id: id,
      tel: tel,
      dn: dn,
      pn: pn,
      fn: fn,
      criado: dataStr(rec, 'created'),
      del: dataStr(rec, 'deleted_at'),
      d: digitos(tel),
      deal: textoDe(rec.get('deal')),
    })
    buscarDemo('whatsapp_conversations', id, 'display_name', dn)
    buscarDemo('whatsapp_conversations', id, 'profile_name', pn)
    buscarDemo('whatsapp_conversations', id, 'family_name', fn)
    buscarDemo('whatsapp_conversations', id, 'phone_number', tel)
    const mh = textoDe(rec.get('messages_history'))
    if (mh) buscarDemo('whatsapp_conversations', id, 'messages_history', mh.slice(0, 120000))
    const lm = textoDe(rec.get('last_message'))
    if (lm) buscarDemo('whatsapp_conversations', id, 'last_message', lm)
  })

  // ---- deals ----
  const totalDeals = varrer('deals', (rec) => {
    const id = rec.id
    const d = {
      id: id,
      titulo: textoDe(rec.get('title')),
      cn: textoDe(rec.get('contact_name')),
      cp: textoDe(rec.get('contact_phone')),
      fn: textoDe(rec.get('father_name')),
      mn: textoDe(rec.get('mother_name')),
      ch: textoDe(rec.get('child_name')),
      contact: textoDe(rec.get('contact')),
    }
    deals.push(d)
    buscarDemo('deals', id, 'title', d.titulo)
    buscarDemo('deals', id, 'contact_name', d.cn)
    buscarDemo('deals', id, 'contact_phone', d.cp)
    buscarDemo('deals', id, 'father_name', d.fn)
    buscarDemo('deals', id, 'mother_name', d.mn)
    buscarDemo('deals', id, 'child_name', d.ch)
    const notes = textoDe(rec.get('notes'))
    if (notes) buscarDemo('deals', id, 'notes', notes.slice(0, 5000))
  })

  // ---- students ----
  const totalStudents = varrer('students', (rec) => {
    const id = rec.id
    let par = []
    let ce = []
    let ab = []
    try {
      par = listaDe(rec.get('parents'))
    } catch (_) {}
    try {
      ce = listaDe(rec.get('contato_emergencia'))
    } catch (_) {}
    try {
      ab = listaDe(rec.get('autorizados_buscar'))
    } catch (_) {}
    const s = {
      id: id,
      nome: textoDe(rec.get('full_name')),
      fp: textoDe(rec.get('father_phone')),
      mp: textoDe(rec.get('mother_phone')),
      fn: textoDe(rec.get('father_name')),
      mn: textoDe(rec.get('mother_name')),
      par: par,
      ce: ce,
      ab: ab,
      deal: textoDe(rec.get('deal')),
    }
    students.push(s)
    buscarDemo('students', id, 'full_name', s.nome)
    buscarDemo('students', id, 'father_name', s.fn)
    buscarDemo('students', id, 'mother_name', s.mn)
    buscarDemo('students', id, 'father_phone', s.fp)
    buscarDemo('students', id, 'mother_phone', s.mp)
    const notes = textoDe(rec.get('notes'))
    if (notes) buscarDemo('students', id, 'notes', notes.slice(0, 5000))
  })

  // ---- founding_families ----
  const totalFamilias = varrer('founding_families', (rec) => {
    const id = rec.id
    familias.push({
      id: id,
      mn: textoDe(rec.get('mother_name')),
      mp: textoDe(rec.get('mother_phone')),
      fn: textoDe(rec.get('father_name')),
      fp: textoDe(rec.get('father_phone')),
    })
  })

  // ---- enrollments (só para órfãos de parent_contact e demo) ----
  const parentContactOrfaos = []
  const totalEnrollments = varrer('enrollments', (rec) => {
    const id = rec.id
    buscarDemo('enrollments', id, 'student_name', textoDe(rec.get('student_name')))
    const mn = textoDe(rec.get('mother_name'))
    const fn = textoDe(rec.get('father_name'))
    if (mn) buscarDemo('enrollments', id, 'mother_name', mn)
    if (fn) buscarDemo('enrollments', id, 'father_name', fn)
    const pc = textoDe(rec.get('parent_contact'))
    if (pc)
      parentContactOrfaos.push({ enrollment: id, nome: textoDe(rec.get('student_name')), pc: pc })
  })

  // ---- agent_audit_log ----
  const totalAudit = varrer('agent_audit_log', (rec) => {
    const id = rec.id
    const q = textoDe(rec.get('query'))
    if (q) buscarDemo('agent_audit_log', id, 'query', q.slice(0, 3000))
  })

  // ---------------- índices ----------------
  const idsContatos = {}
  for (let i = 0; i < contatos.length; i++) idsContatos[contatos[i].id] = true
  const idsDeals = {}
  for (let i = 0; i < deals.length; i++) idsDeals[deals[i].id] = true
  const idsStudents = {}
  for (let i = 0; i < students.length; i++) idsStudents[students[i].id] = true
  const convPorId = {}
  for (let i = 0; i < conversas.length; i++) convPorId[conversas[i].id] = conversas[i]

  // ---------------- órfãos de relação ----------------
  for (let i = 0; i < students.length; i++) {
    const s = students[i]
    const campos = [
      ['parents', s.par],
      ['contato_emergencia', s.ce],
      ['autorizados_buscar', s.ab],
    ]
    for (let j = 0; j < campos.length; j++) {
      const lista = campos[j][1]
      for (let k = 0; k < lista.length; k++) {
        const v = String(lista[k] || '')
        if (v && v !== 'null' && v !== '[]' && !idsContatos[v] && v.indexOf('[') !== 0) {
          orfaos.push({
            colecao: 'students',
            id: s.id,
            nome: s.nome,
            campo: campos[j][0],
            aponta: v,
          })
        }
      }
    }
    if (s.deal && !idsDeals[s.deal]) {
      orfaos.push({ colecao: 'students', id: s.id, nome: s.nome, campo: 'deal', aponta: s.deal })
    }
  }
  for (let i = 0; i < parentContactOrfaos.length; i++) {
    const p = parentContactOrfaos[i]
    if (!idsContatos[p.pc]) {
      orfaos.push({
        colecao: 'enrollments',
        id: p.enrollment,
        nome: p.nome,
        campo: 'parent_contact',
        aponta: p.pc,
      })
    }
  }
  for (let i = 0; i < contatos.length; i++) {
    const c = contatos[i]
    if (c.deal && !idsDeals[c.deal]) {
      orfaos.push({ colecao: 'contacts', id: c.id, nome: c.nome, campo: 'deal', aponta: c.deal })
    }
  }
  // deals.contact → contacts (órfãos de contato apagado)
  const dealsContactOrfaos = []
  for (let i = 0; i < deals.length; i++) {
    const dl = deals[i]
    if (dl.contact && !idsContatos[dl.contact]) {
      dealsContactOrfaos.push({ deal: dl.id, titulo: dl.titulo, cn: dl.cn, contato: dl.contact })
    }
  }
  // whatsapp_conversations.deal → deals
  const convDealOrfaos = []
  for (let i = 0; i < conversas.length; i++) {
    const cv = conversas[i]
    const dl = textoDe(cv.deal)
    if (dl && !idsDeals[dl]) convDealOrfaos.push({ conversa: cv.id, deal: dl })
  }

  // ---------------- classificação de telefone ----------------
  function principal(c) {
    const lista = c.phonesLista
    for (let i = 0; i < lista.length; i++) {
      const d = digitos(lista[i])
      if (d) return { d: d, bruto: lista[i] }
    }
    return { d: '', bruto: lista.length > 0 ? lista[0] : '' }
  }

  function classeDe(d) {
    const L = d.length
    if (L === 0) return ''
    if (L >= 12 && L <= 13 && d.startsWith('55')) return 'C'
    if (L <= 9) return 'A'
    if (L === 10) return 'B'
    if (L === 11) return d.charAt(2) === '9' ? 'E' : 'B'
    return 'B'
  }

  function obsDe(d) {
    const L = d.length
    if (L === 10 && d.charAt(2) === '9') return '10 dígitos com 3º=9 (celular truncado)'
    if (L === 11 && d.charAt(2) !== '9') return '11 dígitos sem nono dígito no 3º'
    if (L < 8) return L + ' dígitos (menos de 8)'
    if (L > 13) return L + ' dígitos (mais de 13)'
    return ''
  }

  function propor(contatoD, convD) {
    // pré-checagem: 8 últimos têm de conferir (quando ambos têm 8+)
    const n = nacionalDe(convD)
    const M = n.length
    if (M !== 10 && M !== 11)
      return { proposto: '', motivo: 'conversa sem nacional plausível (' + M + ' dígitos)' }
    if (contatoD.length >= 8 && n.length >= 8) {
      if (contatoD.slice(-8) !== n.slice(-8)) {
        return { proposto: '', motivo: '8 últimos não conferem' }
      }
    }
    const L = contatoD.length
    if (L === 8 && M === 10 && n.slice(2) === contatoD) return { proposto: n, motivo: '' }
    if (L === 8 && M === 11) return { proposto: '', motivo: 'exigiria completar nono dígito' }
    if (L === 9 && M === 11 && n.slice(2) === contatoD) return { proposto: n, motivo: '' }
    if (L === M && contatoD === n) return { proposto: '', motivo: 'já confere' }
    if (L === 10 && contatoD.charAt(2) >= '2' && contatoD.charAt(2) <= '5') {
      return { proposto: '', motivo: 'fixo no cadastro (3º dígito 2-5) — não corrigir' }
    }
    return {
      proposto: '',
      motivo: 'formatos incompatíveis (contato ' + L + 'd, conversa ' + M + 'd)',
    }
  }

  function conversasPorUltimos8(d) {
    const alvo = d.slice(-8)
    const achados = []
    for (let i = 0; i < conversas.length; i++) {
      const cv = conversas[i]
      const n = nacionalDe(cv.d)
      if (n.length >= 8 && n.slice(-8) === alvo) achados.push(cv)
    }
    return achados
  }

  function rotuloConversa(c, d, nome) {
    // por telefone, senão por nome
    if (d) {
      const ach = conversasPorUltimos8(d)
      if (ach.length > 0) return ach.length + ':' + ach[0].id
      return '0'
    }
    const n = norm(nome)
    if (!n) return '0'
    let conta = 0
    let primeiro = ''
    for (let i = 0; i < conversas.length; i++) {
      const cv = conversas[i]
      if (norm(cv.dn) === n || norm(cv.pn) === n || norm(cv.fn) === n) {
        conta++
        if (!primeiro) primeiro = cv.id
      }
    }
    return conta > 0 ? conta + ':' + primeiro : '0'
  }

  // ---------------- censo ----------------
  const grupos = { A: [], B: [], C: [], D1: [], D2: [], E: [] }
  const contagens = { A: 0, B: 0, C: 0, D1: 0, D2: 0, E: 0, vazio: 0 }
  let seloIncompleto = 0
  let comDeleted = 0
  let comDeal = 0

  function entrada(c, cls, rec, proposto, motivo) {
    return {
      id: c.id,
      nome: c.nome,
      origin: c.origin,
      criado: c.criado,
      atualizado: c.atualizado,
      phones: c.phonesRaw,
      classe: cls,
      recuperacao: rec,
      proposto: proposto,
      motivo: motivo,
      conversa: rotuloConversa(c, principal(c).d, c.nome),
    }
  }

  function telefonePorNome(nome) {
    // busca telefone por nome em students, founding_families e deals
    const n = norm(nome)
    if (!n) return { achados: [], onde: [] }
    const primeiros = n.split(' ')
    const fim = primeiros.length > 1 ? primeiros[primeiros.length - 1] : ''
    function casaNome(alvo) {
      const a = norm(alvo)
      if (!a) return false
      if (a === n) return true
      if (!fim) return false
      const at = a.split(' ')
      return at.length > 1 && at[0] === primeiros[0] && at[at.length - 1] === fim
    }
    const achados = []
    const onde = []
    const nomes = []
    function empregar(tel, ondeStr, nomeAlvo) {
      const dg = digitos(tel)
      if (!dg) return
      achados.push(dg)
      onde.push(ondeStr)
      nomes.push(String(nomeAlvo || ''))
    }
    for (let i = 0; i < students.length; i++) {
      const s = students[i]
      if (casaNome(s.fn) && s.fp) empregar(s.fp, 'students.father_phone', s.fn)
      if (casaNome(s.mn) && s.mp) empregar(s.mp, 'students.mother_phone', s.mn)
    }
    for (let i = 0; i < familias.length; i++) {
      const f = familias[i]
      if (casaNome(f.fn) && f.fp) empregar(f.fp, 'founding_families.father_phone', f.fn)
      if (casaNome(f.mn) && f.mp) empregar(f.mp, 'founding_families.mother_phone', f.mn)
    }
    for (let i = 0; i < deals.length; i++) {
      const dl = deals[i]
      if (casaNome(dl.cn) && dl.cp) empregar(dl.cp, 'deals.contact_phone', dl.cn)
      if (casaNome(dl.fn) && dl.cp) empregar(dl.cp, 'deals.father_name', dl.fn)
      if (casaNome(dl.mn) && dl.cp) empregar(dl.cp, 'deals.mother_name', dl.mn)
    }
    return { achados: achados, onde: onde, nomes: nomes }
  }

  for (let i = 0; i < contatos.length; i++) {
    const c = contatos[i]
    if (c.deleted) comDeleted++
    if (c.deal) comDeal++
    const p = principal(c)
    const d = p.d
    // régua do selo (telefoneValido): 10 ou 11 dígitos nacionais após tirar 55
    let nacionalSelo = d
    if (nacionalSelo.startsWith('55') && nacionalSelo.length >= 12)
      nacionalSelo = nacionalSelo.slice(2)
    if (nacionalSelo.length !== 10 && nacionalSelo.length !== 11) seloIncompleto++

    const cls = classeDe(d)
    if (!d) {
      contagens.vazio++
      const plaus = nomePlausivel(c.nome)
      if (plaus) {
        contagens.D1++
        const busca = telefonePorNome(c.nome)
        const distintos = []
        const nomesDistintos = []
        for (let j = 0; j < busca.achados.length; j++) {
          if (distintos.indexOf(busca.achados[j]) === -1) {
            distintos.push(busca.achados[j])
            nomesDistintos.push(busca.nomes[j])
          }
        }
        let rec = 'SEM_FONTE'
        let proposto = ''
        let motivo =
          busca.onde.length > 0
            ? 'nomes encontrados em: ' + busca.onde.slice(0, 3).join(', ')
            : 'nome não encontrado em students/founding_families/deals'
        if (distintos.length === 1) {
          rec = 'VIA_NOME_COLECOES'
          proposto = distintos[0]
          motivo =
            'origem: ' + busca.onde[0] + ' (' + (nomesDistintos[0] || 'nome em outra grafia') + ')'
        } else if (distintos.length > 1) {
          rec = 'AMBIGUO'
          motivo =
            distintos.length + ' telefones distintos em: ' + busca.onde.slice(0, 3).join(', ')
        }
        grupos.D1.push(entrada(c, 'D1', rec, proposto, motivo))
      } else {
        contagens.D2++
        grupos.D2.push(entrada(c, 'D2', 'SEM_FONTE', '', 'sem telefone e sem nome plausível'))
      }
      continue
    }
    if (cls === 'E') {
      contagens.E++
      // E = 11 dígitos com nono dígito no 3º: telefone já válido, nada a recuperar
      let motivoE = '11 dígitos com nono dígito — telefone já válido'
      const achE = conversasPorUltimos8(d)
      if (achE.length === 1) motivoE += '; conversa ' + achE[0].id + ' casa pelos 8 últimos'
      else if (achE.length > 1) motivoE += '; ' + achE.length + ' conversas casam pelos 8 últimos'
      else motivoE += '; sem conversa casada'
      grupos.E.push(entrada(c, 'E', 'JA_VALIDO', '', motivoE))
      continue
    }
    contagens[cls]++

    if (cls === 'C') {
      // começa com 55 e 12-13 dígitos: proposta = tirar o DDI
      const nac = nacionalDe(d)
      let rec = 'SEM_FONTE'
      let proposto = ''
      let motivo = 'sem nacional plausível após tirar 55'
      if (nac.length === 10 || nac.length === 11) {
        proposto = nac
        const ach = conversasPorUltimos8(d)
        if (ach.length > 0) {
          rec = 'VIA_CONVERSA_UNICA'
          motivo = 'conversa ' + ach[0].id + ' casa pelos 8 últimos'
        } else {
          motivo = 'remove DDI 55 (sem conversa casada)'
        }
      }
      grupos.C.push(entrada(c, 'C', rec, proposto, motivo))
      continue
    }

    // A e B — recuperação via source_refs ou conversa única
    let rec = 'SEM_FONTE'
    let proposto = ''
    let motivo = 'sem source_refs e sem conversa casada'
    let viaRefs = false
    for (let j = 0; j < c.refsIds.length; j++) {
      const cv = convPorId[c.refsIds[j]]
      if (!cv) continue
      viaRefs = true
      const r = propor(d, cv.d)
      if (r.proposto) {
        rec = 'VIA_SOURCE_REFS'
        proposto = r.proposto
        motivo = 'conversa ' + cv.id + ' (source_refs)'
      } else if (viaRefs && !proposto) {
        rec = 'VIA_SOURCE_REFS'
        motivo = 'conversa ' + cv.id + ' (source_refs): ' + r.motivo
      }
    }
    if (!viaRefs) {
      const ach = conversasPorUltimos8(d)
      if (ach.length === 1) {
        const r = propor(d, ach[0].d)
        rec = 'VIA_CONVERSA_UNICA'
        proposto = r.proposto
        motivo = r.proposto ? 'conversa ' + ach[0].id : 'conversa ' + ach[0].id + ': ' + r.motivo
      } else if (ach.length > 1) {
        const tels = []
        for (let j = 0; j < ach.length; j++) {
          const n = nacionalDe(ach[j].d)
          if (tels.indexOf(n) === -1) tels.push(n)
        }
        if (tels.length === 1) {
          const r = propor(d, ach[0].d)
          rec = 'VIA_CONVERSA_UNICA'
          proposto = r.proposto
          motivo = r.proposto
            ? ach.length + ' conversas, mesmo telefone'
            : ach.length + ' conversas, mesmo telefone: ' + r.motivo
        } else {
          rec = 'AMBIGUO'
          motivo = ach.length + ' conversas com telefones distintos'
        }
      }
    }
    grupos[cls].push(entrada(c, cls, rec, proposto, motivo))
  }

  // ---------------- lixo ----------------
  const lixo = []
  function empLixo(colecao, id, nome, motivo, grau, temConversa, temAluno, temDeal, categoria) {
    lixo.push({
      colecao: colecao,
      id: id,
      nome: nome,
      motivo: motivo,
      grau: grau,
      temConversa: temConversa,
      temAluno: temAluno,
      temDeal: temDeal,
      categoria: categoria,
    })
  }
  function contatoTemAluno(id) {
    for (let i = 0; i < students.length; i++) {
      const s = students[i]
      if (s.par.indexOf(id) !== -1 || s.ce.indexOf(id) !== -1 || s.ab.indexOf(id) !== -1)
        return true
    }
    return false
  }
  const contatosPor8 = {}
  for (let i = 0; i < contatos.length; i++) {
    const p = principal(contatos[i])
    if (p.d && p.d.length >= 8) {
      const k = p.d.slice(-8)
      if (!contatosPor8[k]) contatosPor8[k] = []
      contatosPor8[k].push(contatos[i])
    }
  }

  // L1 — conversas com telefone implausível
  for (let i = 0; i < conversas.length; i++) {
    const cv = conversas[i]
    if (!cv.d) continue
    const n = nacionalDe(cv.d)
    if (telefoneImplausivel(n)) {
      const cas = contatosPor8[n.slice(-8)] || []
      empLixo(
        'whatsapp_conversations',
        cv.id,
        cv.dn || cv.pn || cv.fn || cv.tel,
        'telefone não plausível (' + n + ')',
        'MÉDIO',
        'própria',
        cas.length > 0 && contatoTemAluno(cas[0].id),
        cas.length > 0 && !!cas[0].deal,
        'L1',
      )
    }
  }
  // L2 — source_refs com [object Object]
  for (let i = 0; i < contatos.length; i++) {
    const c = contatos[i]
    if (c.refsObjectObject) {
      empLixo(
        'contacts',
        c.id,
        c.nome || '(sem nome)',
        'source_refs contém "[object Object]"',
        'MÉDIO',
        rotuloConversa(c, principal(c).d, c.nome) !== '0',
        contatoTemAluno(c.id),
        !!c.deal,
        'L2',
      )
    }
  }
  // L3 — canonical_name vazio E phones vazio
  for (let i = 0; i < contatos.length; i++) {
    const c = contatos[i]
    if (!c.nome.trim() && c.phonesLista.length === 0) {
      empLixo(
        'contacts',
        c.id,
        '(sem nome e sem telefone)',
        'canonical_name vazio e phones vazio',
        'ALTO',
        '0',
        contatoTemAluno(c.id),
        !!c.deal,
        'L3',
      )
    }
  }
  // L4 — nomes de teste (contacts e conversas)
  for (let i = 0; i < contatos.length; i++) {
    const c = contatos[i]
    if (nomeTeste(c.nome)) {
      empLixo(
        'contacts',
        c.id,
        c.nome,
        'nome de teste',
        'ALTO',
        rotuloConversa(c, principal(c).d, c.nome) !== '0',
        contatoTemAluno(c.id),
        !!c.deal,
        'L4',
      )
    }
  }
  for (let i = 0; i < conversas.length; i++) {
    const cv = conversas[i]
    const nome = cv.dn || cv.pn || cv.fn
    if (nomeTeste(nome)) {
      const cas = contatosPor8[cv.d.slice(-8)] || []
      empLixo(
        'whatsapp_conversations',
        cv.id,
        nome,
        'nome de teste',
        'ALTO',
        'própria',
        cas.length > 0 && contatoTemAluno(cas[0].id),
        cas.length > 0 && !!cas[0].deal,
        'L4',
      )
    }
  }
  // L5 — conversas com nome [DEMO]
  for (let i = 0; i < conversas.length; i++) {
    const cv = conversas[i]
    const nome = cv.dn || cv.pn || cv.fn || ''
    if (nome.toLowerCase().indexOf('[demo]') === 0) {
      const cas = contatosPor8[cv.d ? cv.d.slice(-8) : ''] || []
      empLixo(
        'whatsapp_conversations',
        cv.id,
        nome,
        'conversa de demonstração (contato [DEMO] já apagado pelo usuário)',
        'ALTO',
        'própria',
        cas.length > 0 && contatoTemAluno(cas[0].id),
        cas.length > 0 && !!cas[0].deal,
        'L5',
      )
    }
  }

  // ---------------- resposta ----------------
  const info = e.requestInfo()
  const q = info.query || {}
  const parte = q.parte || 'meta'
  const i0 = parseInt(q.i || '0', 10) || 0
  const n0 = parseInt(q.n || '60', 10) || 60

  if (parte === 'meta') {
    return e.json(200, {
      script: 'R12h uso único — somente leitura',
      geradoEm: new Date().toISOString(),
      totais: {
        contacts: totalContatos,
        whatsapp_conversations: totalConversas,
        deals: totalDeals,
        students: totalStudents,
        founding_families: totalFamilias,
        enrollments: totalEnrollments,
        agent_audit_log: totalAudit,
      },
      contatos: {
        total: totalContatos,
        deleted: comDeleted,
        comDeal: comDeal,
        contagens: contagens,
        somaClasses:
          contagens.A + contagens.B + contagens.C + contagens.D1 + contagens.D2 + contagens.E,
        seloIncompleto: seloIncompleto,
      },
      orfaosRelacao: orfaos,
      dealsContactOrfaos: dealsContactOrfaos,
      convDealOrfaos: convDealOrfaos,
      demoHits: demoHits,
      convSuspeitas: (function () {
        const out = []
        for (let i = 0; i < conversas.length; i++) {
          const cv = conversas[i]
          const n = nacionalDe(cv.d)
          const nomeJunto = (cv.dn + ' ' + cv.pn + ' ' + cv.fn).toLowerCase()
          if (
            (cv.d && n.length !== 10 && n.length !== 11) ||
            nomeJunto.indexOf('demo') !== -1 ||
            nomeJunto.indexOf('[') !== -1
          ) {
            out.push({
              id: cv.id,
              tel: cv.tel,
              dn: cv.dn,
              pn: cv.pn,
              fn: cv.fn,
              criado: cv.criado,
              del: cv.del,
            })
          }
        }
        return out
      })(),
      lixoEntradas: lixo,
      censoC: grupos.C,
      censoD1: grupos.D1,
      lixoContagens: (function () {
        const m = {}
        for (let i = 0; i < lixo.length; i++) {
          m[lixo[i].categoria] = (m[lixo[i].categoria] || 0) + 1
        }
        return m
      })(),
      lixoTotal: lixo.length,
    })
  }
  if (parte === 'lixo') {
    const fatia = lixo.slice(i0, i0 + n0)
    return e.json(200, { total: lixo.length, de: i0, ate: i0 + fatia.length, entradas: fatia })
  }
  if (parte === 'censo') {
    const cl = q.cl || 'A'
    const lista = grupos[cl] || []
    const nn = cl === 'D1' ? Math.min(n0, 40) : n0
    const fatia = lista.slice(i0, i0 + nn)
    return e.json(200, {
      classe: cl,
      total: lista.length,
      de: i0,
      ate: i0 + fatia.length,
      entradas: fatia,
    })
  }
  return e.json(400, { erro: 'parte inválida' })
})
