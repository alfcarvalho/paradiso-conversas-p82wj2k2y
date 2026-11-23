///
/// 0100 — Espelho correivo das tags do deal-da-conversa → pessoa, com PROVA
/// de persistência em cada gravação.
///
/// A 0098 rodou e salvou (updated às 00:45/00:46) mas contacts.tags ficou []
/// em Alfredo e Vanessa; a 0099 provou por contagem; esta 0100 repete a MESMA
/// regra e, além dos logs por etapa, RELÊ cada contato logo após o save e
/// loga o array que o banco devolveu — se a leitura pós-save vier vazia, o
/// log mostra exatamente isso e a migration FALHA ALTO (nenhum try/catch
/// engolidor nas etapas principais).
///
/// Estrutura EXATA da 0098 (que aplica sem erro): findRecordsByFilter em
/// todas as leituras, SEM filtro de relação (deal != '' THROWS no JSVM e na
/// API — varre tudo e pula em JS), helpers declarados dentro do callback,
/// sem spread/destruturação de arrays Go, sem app.count, SEM SQL bruto de
/// leitura (o .all() do dbx exige um slice ponteiro e sem ele estoura
/// "Invalid variable type: must be a pointer" — foi o que quebrou a 0100
/// original).
///
/// Regra do espelho:
///   - contato canônico resolvido pelo TELEFONE da conversa (chave canônica
///     OU últimos 8 dígitos — contatos importados gravados sem DDD);
///   - contacts.tags recebe as tags de escopo contact/both do deal; students
///     ligados via students.parent_contact recebem as de escopo student/both;
///   - união por id (idempotente: 2ª execução aplica 0); NUNCA copia tags
///     ocultas (description contendo "Oculta");
///   - deals duplicados NÃO são mesclados nem apagados (Run B).
///

migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 0. Ids-alvo para logs de prova (Alfredo e Vanessa)
    // ------------------------------------------------------------------
    const PROVA = new Map()
    PROVA.set('5h5y7pf4fr54lzg', 'Alfredo')
    PROVA.set('s2pmju9f51egvft', 'Vanessa')
    PROVA.set('j12wsrqgjfiee3b', 'Vanessa')
    const idAlfredo = 'i6w04h65nqdnzwt'

    // ------------------------------------------------------------------
    // 1. Carga principal: catálogo de tags — SEM try/catch
    // ------------------------------------------------------------------
    const todasTags = app.findRecordsByFilter('tags', '', '', 0, 0)
    console.log('0100[1/7] tags carregadas: ' + todasTags.length)

    const infoTag = new Map()
    let tagsOcultas = 0
    for (const t of todasTags) {
      const desc = String(t.get('description') || '').toLowerCase()
      const oculta = desc.indexOf('oculta') !== -1
      if (oculta) tagsOcultas++
      infoTag.set(String(t.id), { escopo: String(t.get('scope') || 'both'), oculta: oculta })
    }
    console.log('0100[1/7] tags no índice: ' + infoTag.size + '; ocultas: ' + tagsOcultas)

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
    console.log('0100[2/7] contacts carregados: ' + contatos.length)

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
    console.log('0100[2/7] chaves de telefone no índice: ' + contatosPorChave.size)

    // ------------------------------------------------------------------
    // 4. Carga principal: deals — SEM try/catch
    // ------------------------------------------------------------------
    const deals = app.findRecordsByFilter('deals', '', '', 0, 0)
    console.log('0100[3/7] deals carregados: ' + deals.length)

    const dealsPorId = new Map()
    let dealsComTags = 0
    for (const d of deals) {
      const ids = d.get('tags') || []
      if (ids && ids.length > 0) {
        dealsPorId.set(String(d.id), d)
        dealsComTags++
      }
    }
    console.log('0100[3/7] deals com tags: ' + dealsComTags)

    // ------------------------------------------------------------------
    // 5. Carga principal: students — SEM try/catch
    // ------------------------------------------------------------------
    const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
    console.log('0100[4/7] students carregados: ' + alunos.length)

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
    console.log('0100[5/7] whatsapp_conversations carregadas: ' + conversas.length)

    // ------------------------------------------------------------------
    // 7. Varre todas as conversas e espelha tags (união por id), com
    //    PROVA de persistência: relê o registro do banco após cada save.
    // ------------------------------------------------------------------
    let conversasSemDeal = 0
    let conversasComDeal = 0
    let conversasDealSemTags = 0
    let conversasComTagsAplicaveis = 0
    let conversasSemContatoCasado = 0
    let contatosCasados = 0
    let tagsContatos = 0
    let tagsAlunos = 0

    for (const conv of conversas) {
      const idConv = String(conv.id)
      const emProva = PROVA.has(idConv)
      const rotuloProva = emProva ? ' [PROVA ' + PROVA.get(idConv) + ' ' + idConv + ']' : ''

      const dealId = String(conv.get('deal') || '')
      if (!dealId) {
        conversasSemDeal++
        if (emProva) console.log('0100[6/7]' + rotuloProva + ' conversa SEM deal — pulada')
        continue
      }
      conversasComDeal++

      const deal = dealsPorId.get(dealId)
      if (!deal) {
        conversasDealSemTags++
        if (emProva)
          console.log(
            '0100[6/7]' + rotuloProva + ' deal ' + dealId + ' não existe ou está sem tags — pulada',
          )
        continue
      }

      const idsDeal = deal.get('tags') || []
      if (!idsDeal || idsDeal.length === 0) {
        conversasDealSemTags++
        if (emProva)
          console.log('0100[6/7]' + rotuloProva + ' deal ' + dealId + ' sem tags — pulada')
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
            '0100[6/7]' +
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
          '0100[6/7]' +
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
          '0100[6/7]' +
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
        const ehAlfredo = String(c.id) === idAlfredo

        // união por id no array de tags do contato
        const atuais = c.get('tags') || []
        const presentes = new Map()
        for (const id of atuais) presentes.set(String(id), true)
        let incluiu = 0
        for (const idTag of idsContato) {
          if (presentes.has(String(idTag))) continue
          presentes.set(String(idTag), true)
          atuais.push(idTag)
          incluiu++
        }
        if (incluiu > 0) {
          c.set('tags', atuais)
          app.save(c)
          tagsContatos += incluiu

          // PROVA de persistência: relê o registro direto do banco
          const relido = app.findRecordById('contacts', String(c.id))
          const tagsBanco = relido.get('tags') || []
          console.log(
            '0100[6/7] contato ' +
              String(c.id) +
              ': +' +
              incluiu +
              ' tags; pós-save o banco tem ' +
              tagsBanco.length +
              ' tags: ' +
              JSON.stringify(tagsBanco),
          )
          if (tagsBanco.length === 0) {
            throw new Error(
              '0100: save em contacts.tags NÃO persistiu para ' +
                String(c.id) +
                ' — tags vazias pós-save (espelho abortado com prova)',
            )
          }
        }
        if (ehAlfredo) {
          console.log('0100[PROVA] Alfredo ' + idAlfredo + ' processado nesta conversa.')
        }

        for (const s of alunosPorContato.get(String(c.id)) || []) {
          const atuaisS = s.get('tags') || []
          const presentesS = new Map()
          for (const id of atuaisS) presentesS.set(String(id), true)
          let incluiuS = 0
          for (const idTag of idsAluno) {
            if (presentesS.has(String(idTag))) continue
            presentesS.set(String(idTag), true)
            atuaisS.push(idTag)
            incluiuS++
          }
          if (incluiuS > 0) {
            s.set('tags', atuaisS)
            app.save(s)
            tagsAlunos += incluiuS

            const relidoS = app.findRecordById('students', String(s.id))
            const tagsBancoS = relidoS.get('tags') || []
            console.log(
              '0100[6/7] student ' +
                String(s.id) +
                ': +' +
                incluiuS +
                ' tags; pós-save o banco tem ' +
                tagsBancoS.length +
                ' tags: ' +
                JSON.stringify(tagsBancoS),
            )
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // FIM — resumo com todas as contagens pedidas
    // ------------------------------------------------------------------
    console.log(
      '0100[7/7] RESUMO: conversas: ' +
        conversas.length +
        '; sem deal: ' +
        conversasSemDeal +
        '; com deal: ' +
        conversasComDeal +
        '; deals com tags: ' +
        dealsComTags +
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
