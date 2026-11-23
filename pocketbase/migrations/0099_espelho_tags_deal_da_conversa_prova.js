///
/// 0099 — Prova da espelhação tags do deal-da-conversa → pessoa.
///
/// A 0098 rodou como no-op silencioso (contatos salvos com tags vazias):
/// algum findRecordsByFilter engolido por try/catch deixou uma lista vazia
/// sem ninguém perceber. Esta migration repete a MESMA regra (varrer todas
/// as whatsapp_conversations sem filtro de relação; conversa sem deal é
/// pulada; deal precisa ter tags; contato canônico resolvido pelo TELEFONE
/// da conversa com chave canônica E últimos 8 dígitos, mesma normalização
/// de src/lib/telefone.ts; união por id em contacts.tags; students via
/// students.parent_contact para escopo student/both; nunca copiar tags
/// com description contendo "Oculta"), mas com DIFERENÇAS OBRIGATÓRIAS:
///   (a) NENHUM try/catch engolindo erro nas cargas principais — se
///       findRecordsByFilter throwar, a migration FALHA alto;
///   (b) console.log de contagens em CADA etapa;
///   (c) logs de PROVA para as conversas 5h5y7pf4fr54lzg (Alfredo),
///       s2pmju9f51egvft e j12wsrqgjfiee3b (Vanessa).
///
/// Idempotente: união por id; 2ª execução aplica 0.
/// Os deals duplicados em si NÃO são mesclados nem apagados (Run B).
///

migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 0. Ids-alvo para logs de prova
    // ------------------------------------------------------------------
    const PROVA = new Map()
    PROVA.set('5h5y7pf4fr54lzg', 'Alfredo')
    PROVA.set('s2pmju9f51egvft', 'Vanessa')
    PROVA.set('j12wsrqgjfiee3b', 'Vanessa')

    // ------------------------------------------------------------------
    // 1. Carga principal: tags — SEM try/catch (deve falhar alto)
    // ------------------------------------------------------------------
    const todasTags = app.findRecordsByFilter('tags', '', '', 0, 0)
    console.log('0099[1/7] tags carregadas: ' + todasTags.length)

    const infoTag = new Map()
    let tagsOcultas = 0
    for (const t of todasTags) {
      const desc = String(t.get('description') || '').toLowerCase()
      const oculta = desc.indexOf('oculta') !== -1
      if (oculta) tagsOcultas++
      infoTag.set(String(t.id), { escopo: String(t.get('scope') || 'both'), oculta: oculta })
    }
    console.log('0099[1/7] tags no índice: ' + infoTag.size + '; ocultas: ' + tagsOcultas)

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
    // 3. Carga principal: contatos — SEM try/catch
    // ------------------------------------------------------------------
    const contatos = app.findRecordsByFilter('contacts', '', '', 0, 0)
    console.log('0099[2/7] contacts carregados: ' + contatos.length)

    const contatosPorChave = new Map()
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
    console.log('0099[2/7] chaves de telefone no índice: ' + contatosPorChave.size)

    // ------------------------------------------------------------------
    // 4. Carga principal: deals — SEM try/catch
    // ------------------------------------------------------------------
    const deals = app.findRecordsByFilter('deals', '', '', 0, 0)
    console.log('0099[3/7] deals carregados: ' + deals.length)

    const dealsPorId = new Map()
    let dealsComTags = 0
    for (const d of deals) {
      const ids = d.get('tags') || []
      if (ids && ids.length > 0) {
        dealsPorId.set(String(d.id), d)
        dealsComTags++
      }
    }
    console.log('0099[3/7] deals com tags: ' + dealsComTags)

    // ------------------------------------------------------------------
    // 5. Carga principal: students — SEM try/catch
    // ------------------------------------------------------------------
    const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
    console.log('0099[4/7] students carregados: ' + alunos.length)

    const alunosPorContato = new Map()
    for (const s of alunos) {
      const pc = String(s.get('parent_contact') || '')
      if (!pc) continue
      if (!alunosPorContato.has(pc)) alunosPorContato.set(pc, [])
      alunosPorContato.get(pc).push(s)
    }

    // ------------------------------------------------------------------
    // 6. Carga principal: conversas — SEM try/catch
    // ------------------------------------------------------------------
    const conversas = app.findRecordsByFilter('whatsapp_conversations', '', '', 0, 0)
    console.log('0099[5/7] whatsapp_conversations carregadas: ' + conversas.length)

    // ------------------------------------------------------------------
    // 7. Varre todas as conversas e espelha tags (união por id)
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

    let totalConversas = 0
    let conversasSemDeal = 0
    let conversasComDeal = 0
    let conversasDealSemTags = 0
    let conversasComTagsAplicaveis = 0
    let conversasSemContatoCasado = 0
    let contatosCasados = 0
    let tagsContatos = 0
    let tagsAlunos = 0

    for (const conv of conversas) {
      totalConversas++
      const idConv = String(conv.id)
      const emProva = PROVA.has(idConv)
      const rotuloProva = emProva ? ' [PROVA ' + PROVA.get(idConv) + ' ' + idConv + ']' : ''

      const dealId = String(conv.get('deal') || '')
      if (!dealId) {
        conversasSemDeal++
        if (emProva) console.log('0099[6/7]' + rotuloProva + ' conversa SEM deal — pulada')
        continue
      }
      conversasComDeal++

      const deal = dealsPorId.get(dealId)
      if (!deal) {
        conversasDealSemTags++
        if (emProva)
          console.log(
            '0099[6/7]' + rotuloProva + ' deal ' + dealId + ' não existe ou está sem tags — pulada',
          )
        continue
      }

      const idsDeal = deal.get('tags') || []
      if (!idsDeal || idsDeal.length === 0) {
        conversasDealSemTags++
        if (emProva)
          console.log('0099[6/7]' + rotuloProva + ' deal ' + dealId + ' sem tags — pulada')
        continue
      }

      const idsContato = []
      const idsAluno = []
      for (const idTag of idsDeal) {
        const info = infoTag.get(String(idTag))
        if (!info || info.oculta) continue
        if (info.escopo === 'contact' || info.escopo === 'both') idsContato.push(String(idTag))
        if (info.escopo === 'student' || info.escopo === 'both') idsAluno.push(String(idTag))
      }
      if (idsContato.length === 0 && idsAluno.length === 0) {
        conversasDealSemTags++
        if (emProva)
          console.log(
            '0099[6/7]' +
              rotuloProva +
              ' deal ' +
              dealId +
              ' tem tags mas nenhuma aplicável (escopo/oculta) — pulada',
          )
        continue
      }
      conversasComTagsAplicaveis++

      const tel = conv.get('phone_number') || ''
      const chaves = [chaveTelefone(tel), ultimos8(tel)]
      if (emProva) {
        console.log(
          '0099[6/7]' +
            rotuloProva +
            ' phone_number cru: "' +
            String(tel) +
            '"' +
            '; chave canônica: "' +
            chaves[0] +
            '"' +
            '; últimos 8: "' +
            chaves[1] +
            '"' +
            '; deal ' +
            dealId +
            ' com ' +
            idsDeal.length +
            ' tags (contato: ' +
            idsContato.join(',') +
            ' | aluno: ' +
            idsAluno.join(',') +
            ')',
        )
      }

      const vistos = new Map()
      for (const k of chaves) {
        if (!k) continue
        for (const c of contatosPorChave.get(k) || []) {
          if (vistos.has(String(c.id))) continue
          vistos.set(String(c.id), c)
        }
      }
      if (emProva) {
        const ids = []
        for (const par of vistos) ids.push(String(par[1].id))
        console.log(
          '0099[6/7]' +
            rotuloProva +
            ' contatos casados pelo índice: ' +
            (ids.length === 0 ? 'NENHUM' : ids.join(',')),
        )
      }

      if (vistos.size === 0) {
        conversasSemContatoCasado++
        continue
      }
      contatosCasados += vistos.size

      for (const par of vistos) {
        const c = par[1]
        tagsContatos += aplicarTags(c, idsContato)
        for (const s of alunosPorContato.get(String(c.id)) || []) {
          tagsAlunos += aplicarTags(s, idsAluno)
        }
      }
    }

    console.log(
      '0099[7/7] RESUMO: conversas: ' +
        totalConversas +
        '; sem deal: ' +
        conversasSemDeal +
        '; com deal: ' +
        conversasComDeal +
        '; deal sem tags/aplicáveis: ' +
        conversasDealSemTags +
        '; com tags aplicáveis: ' +
        conversasComTagsAplicaveis +
        '; sem contato casado: ' +
        conversasSemContatoCasado +
        '; contatos casados: ' +
        contatosCasados +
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
