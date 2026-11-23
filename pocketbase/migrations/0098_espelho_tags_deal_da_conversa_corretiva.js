///
/// 0098 — Corretiva da 0097: espelho das tags do deal-da-conversa.
///
/// A 0097 rodou como no-op silencioso: o filtro "deal != ''" no
/// findRecordsByFilter de whatsapp_conversations THROWS (relação com !=''
/// dá erro de filtro no PocketBase — o mesmo padrão que já quebrou consultas
/// de students.parent_contact), e o try/catch da época engoliu o erro,
/// deixando a lista de conversas vazia.
///
/// Esta corretiva varre TODAS as conversas (sem filtro de relação; conversa
/// sem deal é pulada em JS) e aplica a MESMA regra da 0097:
///   - resolve o contato canônico pelo TELEFONE da conversa, tolerante
///     (chave canônica OU últimos 8 dígitos — contatos importados sem DDD);
///   - aplica em contacts.tags as tags de escopo contact/both do deal
///     (união, sem duplicar id já presente; NUNCA copia tags ocultas —
///     description com "Oculta");
///   - alunos via students.parent_contact = contato recebem student/both.
///
/// Idempotente: segunda execução é no-op (união por id). Os deals duplicados
/// em si NÃO são mesclados nem apagados — isso é da Run B.
///
/// MEMÓRIA DE JSVM (padrão das 0095–0097): sem app.count; sem spread;
/// sem destruturação; findRecordsByFilter sem filtro de relação com !='';
/// helpers declarados DENTRO do callback.
///
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. Índice de tags: id → { escopo, oculta }
    // ------------------------------------------------------------------
    const infoTag = new Map()
    let todasTags = []
    try {
      todasTags = app.findRecordsByFilter('tags', '', '', 0, 0)
    } catch (_) {}
    for (const t of todasTags) {
      const desc = String(t.get('description') || '').toLowerCase()
      const oculta = desc.indexOf('oculta') !== -1
      infoTag.set(String(t.id), { escopo: String(t.get('scope') || 'both'), oculta: oculta })
    }

    // ------------------------------------------------------------------
    // 2. Helpers de telefone (mesma regra de src/lib/telefone.ts)
    // ------------------------------------------------------------------
    const soDigitos = (v) => String(v == null ? '' : v).replace(/\D/g, '')
    const chaveTelefone = (v) => {
      let d = soDigitos(v)
      if (d.indexOf('55') === 0 && d.length > 11) d = d.substring(2)
      while (d.charAt(0) === '0') d = d.substring(1)
      if (d.length === 11 && d.charAt(2) === '9') d = d.substring(0, 2) + d.substring(3)
      return d
    }
    const ultimos8 = (v) => {
      const d = soDigitos(v)
      return d.length > 8 ? d.substring(d.length - 8) : d
    }

    // ------------------------------------------------------------------
    // 3. Contatos indexados por TODAS as chaves de telefone
    // ------------------------------------------------------------------
    const contatosPorChave = new Map()
    const contatos = app.findRecordsByFilter('contacts', '', '', 0, 0)
    for (const c of contatos) {
      const phones = c.get('phones') || []
      for (const tel of phones) {
        const chaves = [chaveTelefone(tel), ultimos8(tel)]
        for (const k of chaves) {
          if (!k) continue
          if (!contatosPorChave.has(k)) contatosPorChave.set(k, [])
          const lista = contatosPorChave.get(k)
          let jaTem = false
          for (const x of lista) {
            if (String(x.id) === String(c.id)) {
              jaTem = true
              break
            }
          }
          if (!jaTem) lista.push(c)
        }
      }
    }

    // ------------------------------------------------------------------
    // 4. União de ids de tag num registro canônico, sem duplicar.
    // ------------------------------------------------------------------
    const aplicarTags = (registro, idsCandidatos) => {
      if (idsCandidatos.length === 0) return 0
      const atuais = registro.get('tags') || []
      const presentes = new Map()
      for (const id of atuais) presentes.set(String(id), true)
      let incluiu = 0
      for (const idTag of idsCandidatos) {
        if (presentes.has(String(idTag))) continue
        presentes.set(String(idTag), true)
        atuais.push(idTag)
        incluiu++
      }
      if (incluiu > 0) {
        registro.set('tags', atuais)
        app.save(registro)
      }
      return incluiu
    }

    // ------------------------------------------------------------------
    // 5. Deals COM tags indexados por id
    // ------------------------------------------------------------------
    const dealsPorId = new Map()
    const deals = app.findRecordsByFilter('deals', '', '', 0, 0)
    for (const d of deals) {
      const ids = d.get('tags') || []
      if (ids && ids.length > 0) dealsPorId.set(String(d.id), d)
    }

    // ------------------------------------------------------------------
    // 6. Alunos por contato (parent_contact) — SEM filtro !='' (throws)
    // ------------------------------------------------------------------
    const alunosPorContato = new Map()
    const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
    for (const s of alunos) {
      const pc = String(s.get('parent_contact') || '')
      if (!pc) continue
      if (!alunosPorContato.has(pc)) alunosPorContato.set(pc, [])
      alunosPorContato.get(pc).push(s)
    }

    // ------------------------------------------------------------------
    // 7. Varre TODAS as conversas (sem filtro de relação) e espelha
    // ------------------------------------------------------------------
    let conversas = []
    try {
      conversas = app.findRecordsByFilter('whatsapp_conversations', '', '', 0, 0)
    } catch (_) {}

    let conversasComTags = 0
    let tagsContatos = 0
    let tagsAlunos = 0

    for (const conv of conversas) {
      const dealId = String(conv.get('deal') || '')
      if (!dealId) continue
      const deal = dealsPorId.get(dealId)
      if (!deal) continue

      const idsDeal = deal.get('tags') || []
      if (!idsDeal || idsDeal.length === 0) continue

      const idsContato = []
      const idsAluno = []
      for (const idTag of idsDeal) {
        const info = infoTag.get(String(idTag))
        if (!info || info.oculta) continue
        if (info.escopo === 'contact' || info.escopo === 'both') idsContato.push(String(idTag))
        if (info.escopo === 'student' || info.escopo === 'both') idsAluno.push(String(idTag))
      }
      if (idsContato.length === 0 && idsAluno.length === 0) continue
      conversasComTags++

      const tel = conv.get('phone_number') || ''
      const chaves = [chaveTelefone(tel), ultimos8(tel)]
      let vistos = new Map()
      for (const k of chaves) {
        if (!k) continue
        for (const c of contatosPorChave.get(k) || []) {
          if (vistos.has(String(c.id))) continue
          vistos.set(String(c.id), c)
        }
      }
      for (const par of vistos) {
        const c = par[1]
        tagsContatos += aplicarTags(c, idsContato)

        for (const s of alunosPorContato.get(String(c.id)) || []) {
          tagsAlunos += aplicarTags(s, idsAluno)
        }
      }
      vistos = null
    }

    console.log(
      '0098: espelho deal-da-conversa — conversas com tags aplicáveis: ' +
        conversasComTags +
        '; ids aplicados em contacts: ' +
        tagsContatos +
        '; em students: ' +
        tagsAlunos +
        '.',
    )
  },
  (app) => {
    // down: no-op — espelho de dados não tem reverso seguro.
  },
)
