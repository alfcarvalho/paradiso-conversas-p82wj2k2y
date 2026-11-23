/// 0102 — Run B: desliga o motor de tags automáticas + cruzamento em massa de famílias.
///
/// DIRETRIZ DO USUÁRIO: tags pertencem a PESSOAS (contacts.tags / students.tags),
/// nunca a deals; o motor de tags automáticas fica DESLIGADO exceto as 2 exceções
/// já definidas na configuração ("anuncio" e "lead_novo"). Nada além delas calcula
/// ou grava tag automaticamente. Nenhuma nova regra de tags é criada aqui.
///
/// O que faz (idempotente — rodar 2× não duplica vínculo nem tag):
///   [1/6] tags_regras: liga APENAS as 2 exceções; desliga todas as demais.
///   [2/6] Índices: tags (id→nome/escopo), contatos por chave de telefone
///         (completa + últimos 8 dígitos — tolerante a DDD, mesma regra de
///         src/lib/telefone.ts usada em /contatos).
///   [3/6] Cruzamento: cada aluno ganha em students.parents os contatos que
///         casam por telefone com father_phone/mother_phone (reusa SEMPRE o
///         registro canônico — nada é criado), e o contato ganha o aluno em
///         contacts.children. União apenas: nunca remove vínculo existente.
///   [4/6] Espelho de tags da família na pessoa: contato → filhos copia tags de
///         escopo student/both; filho → pais copia tags de escopo contact/both.
///         Tags ocultas (mescladas pela 0076) nunca são copiadas.
///   [5/6] Relatório de ausentes: pessoas das planilhas (students com telefone
///         de responsável) sem casamento na base canônica, listadas no log.
///   [6/6] RESUMO + provas: Paula 3lue1gpv7gkewif, José pjrsqohpcoy1mfx,
///         aluno 4mzsflwiq6cf10v, Alfredo i6w04h65nqdnzwt, Vanessa ckb7io9k77zzh7j.
///
/// Limitações JSVM respeitadas: leitura SEMPRE por findRecordsByFilter (nunca
/// SQL bruto nem .all()); filtro de RELAÇÃO com !='' não é usado (varre e pula
/// em JS); helpers são locais deste callback (pool do JSVM não vê topo de arquivo).

migrate(
  (app) => {
    const TIME = '3oa9s5vp8qv4wsu'
    const EXCECOES = ['anuncio', 'lead_novo']

    const HIDDEN = {
      'famílias matriculadas': 1,
      'família da escola': 1,
      'pais matriculados': 1,
      bolsistas: 1,
    }

    const idsDe = (valor) => {
      if (valor === null || valor === undefined || valor === '') return []
      const arr = Array.isArray(valor) ? valor : [valor]
      const ids = []
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        if (!v) continue
        if (typeof v === 'object') {
          if (v.id) ids.push(v.id)
        } else if (typeof v === 'string' && v.trim() !== '') {
          ids.push(v.trim())
        }
      }
      return ids
    }

    // Chaves de telefone (mesma regra de src/lib/telefone.ts): só dígitos, sem
    // DDI 55, e também os ÚLTIMOS 8 dígitos (casa números gravados sem DDD).
    const chavesDe = (tel) => {
      let d = String(tel || '').replace(/\D/g, '')
      if (!d) return []
      if (d.startsWith('55') && d.length > 11) d = d.slice(2)
      return d.length > 8 ? [d, d.slice(-8)] : [d]
    }

    // Escopo da tag aplica à pessoa? (contact | student | both; vazio = both)
    const escopoAplica = (scope, alvo) => {
      const s = String(scope || 'both')
      if (s !== 'contact' && s !== 'student') return true
      return s === alvo
    }

    // ------------------------------------------------------------------
    // [1/6] tags_regras — motor DESLIGADO, só as 2 exceções ficam ligadas
    // ------------------------------------------------------------------
    const regras = app.findRecordsByFilter('tags_regras', 'team = {:t}', '', 500, 0, { t: TIME })
    let ligadas = 0
    let desligadas = 0
    for (let i = 0; i < regras.length; i++) {
      const r = regras[i]
      const chave = r.getString('regra') || ''
      const deve = EXCECOES.indexOf(chave) !== -1
      if (r.getBool('ativa') !== deve) {
        r.set('ativa', deve)
        app.save(r)
      }
      if (deve) ligadas++
      else desligadas++
    }
    console.log(
      '[0102][1/6] tags_regras do time ' +
        TIME +
        ': ' +
        ligadas +
        ' exceções LIGADAS (anuncio, lead_novo) | ' +
        desligadas +
        ' regras DESLIGADAS',
    )

    // ------------------------------------------------------------------
    // [2/6] Índices em memória
    // ------------------------------------------------------------------
    const tagsRecs = app.findRecordsByFilter('tags', 'team = {:t}', '', 2000, 0, { t: TIME })
    const tagInfo = {}
    for (let i = 0; i < tagsRecs.length; i++) {
      tagInfo[tagsRecs[i].id] = {
        nome: tagsRecs[i].getString('name') || '',
        scope: tagsRecs[i].getString('scope') || 'both',
      }
    }

    const contatos = app.findRecordsByFilter('contacts', 'team = {:t}', '', 20000, 0, { t: TIME })
    const contatoPorChave = {}
    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]
      let phones = []
      try {
        const raw = c.get('phones')
        phones = Array.isArray(raw) ? raw : []
      } catch (_) {
        phones = []
      }
      for (let p = 0; p < phones.length; p++) {
        const chs = chavesDe(String(phones[p] || ''))
        for (let k = 0; k < chs.length; k++) {
          if (!contatoPorChave[chs[k]]) contatoPorChave[chs[k]] = c
        }
      }
    }

    const alunos = app.findRecordsByFilter('students', 'team = {:t}', '', 20000, 0, { t: TIME })
    let parentsVaziosAntes = 0
    for (let i = 0; i < alunos.length; i++) {
      if (idsDe(alunos[i].get('parents')).length === 0) parentsVaziosAntes++
    }
    console.log(
      '[0102][2/6] fontes: ' +
        contatos.length +
        ' contatos, ' +
        alunos.length +
        ' alunos, ' +
        Object.keys(tagInfo).length +
        ' tags | parents vazios ANTES: ' +
        parentsVaziosAntes,
    )

    // ------------------------------------------------------------------
    // [3/6] Cruzamento de famílias: aluno ↔ contatos pelo telefone
    // ------------------------------------------------------------------
    let vinculados = 0
    let jaOk = 0
    const ausentes = []
    for (let i = 0; i < alunos.length; i++) {
      const a = alunos[i]
      const telPai = a.getString('father_phone') || ''
      const telMae = a.getString('mother_phone') || ''
      const chaves = []
      const chavesPai = chavesDe(telPai)
      const chavesMae = chavesDe(telMae)
      for (let k = 0; k < chavesPai.length; k++)
        if (chaves.indexOf(chavesPai[k]) === -1) chaves.push(chavesPai[k])
      for (let k = 0; k < chavesMae.length; k++)
        if (chaves.indexOf(chavesMae[k]) === -1) chaves.push(chavesMae[k])

      const paisAchados = []
      const vistos = {}
      for (let k = 0; k < chaves.length; k++) {
        const c = contatoPorChave[chaves[k]]
        if (c && !vistos[c.id]) {
          vistos[c.id] = 1
          paisAchados.push(c)
        }
      }

      if (paisAchados.length === 0) {
        if (telPai || telMae) {
          ausentes.push({
            nome: a.getString('full_name') || a.id,
            id: a.id,
            telPai: telPai,
            telMae: telMae,
          })
        }
        continue
      }

      // Contato → children (lado do contato; união, sem duplicar)
      for (let p = 0; p < paisAchados.length; p++) {
        const c = paisAchados[p]
        const filhos = idsDe(c.get('children'))
        if (filhos.indexOf(a.id) === -1) {
          filhos.push(a.id)
          c.set('children', filhos)
          app.save(c)
        }
      }

      // Aluno → parents (união, sem duplicar)
      const paisAtuais = idsDe(a.get('parents'))
      const novos = []
      for (let p = 0; p < paisAchados.length; p++) {
        if (paisAtuais.indexOf(paisAchados[p].id) === -1) novos.push(paisAchados[p].id)
      }
      if (novos.length > 0) {
        const finais = paisAtuais.concat(novos)
        a.set('parents', finais)
        app.save(a)
        vinculados++
        const nome = a.getString('full_name') || a.id
        console.log(
          '[0102][3/6] vínculo: ' + nome + ' (' + a.id + ') → parents=[' + finais.join(', ') + ']',
        )
      } else {
        jaOk++
      }
    }
    console.log(
      '[0102][3/6] cruzamento: ' +
        vinculados +
        ' alunos receberam vínculo novo, ' +
        jaOk +
        ' já estavam ok (idempotência)',
    )

    // ------------------------------------------------------------------
    // [4/6] Espelho de tags da família na pessoa (escopo compatível)
    // ------------------------------------------------------------------
    // Recarrega: os saves acima (e o hook familia_relacoes) mudaram registros.
    const contatos2 = app.findRecordsByFilter('contacts', 'team = {:t}', '', 20000, 0, { t: TIME })
    const alunos2 = app.findRecordsByFilter('students', 'team = {:t}', '', 20000, 0, { t: TIME })
    const contatoPorId = {}
    for (let i = 0; i < contatos2.length; i++) contatoPorId[contatos2[i].id] = contatos2[i]
    const alunoPorId = {}
    for (let i = 0; i < alunos2.length; i++) alunoPorId[alunos2[i].id] = alunos2[i]

    let tagsMovidas = 0
    const aplicarTag = (rec, tagId) => {
      const info = tagInfo[tagId]
      if (!info) return false
      if (HIDDEN[(info.nome || '').toLowerCase()]) return false
      const atuais = idsDe(rec.get('tags'))
      if (atuais.indexOf(tagId) !== -1) return false
      rec.set('tags', atuais.concat([tagId]))
      app.save(rec)
      return true
    }

    // contato → filhos: tags de escopo student/both
    for (let i = 0; i < contatos2.length; i++) {
      const c = contatos2[i]
      const tagIds = idsDe(c.get('tags'))
      const filhosIds = idsDe(c.get('children'))
      for (let t = 0; t < tagIds.length; t++) {
        const info = tagInfo[tagIds[t]]
        if (!info || !escopoAplica(info.scope, 'student')) continue
        for (let f = 0; f < filhosIds.length; f++) {
          const filho = alunoPorId[filhosIds[f]]
          if (filho && aplicarTag(filho, tagIds[t])) tagsMovidas++
        }
      }
    }
    // filho → pais: tags de escopo contact/both
    for (let i = 0; i < alunos2.length; i++) {
      const a = alunos2[i]
      const tagIds = idsDe(a.get('tags'))
      const paisIds = idsDe(a.get('parents'))
      for (let t = 0; t < tagIds.length; t++) {
        const info = tagInfo[tagIds[t]]
        if (!info || !escopoAplica(info.scope, 'contact')) continue
        for (let p = 0; p < paisIds.length; p++) {
          const pai = contatoPorId[paisIds[p]]
          if (pai && aplicarTag(pai, tagIds[t])) tagsMovidas++
        }
      }
    }
    console.log('[0102][4/6] espelho de tags na família: ' + tagsMovidas + ' tag(s) copiada(s)')

    // ------------------------------------------------------------------
    // [5/6] Relatório de ausentes (planilha sem casamento na base canônica)
    // ------------------------------------------------------------------
    console.log('[0102][5/6] AUSENTES (' + ausentes.length + ' alunos sem casamento de telefone):')
    for (let i = 0; i < ausentes.length; i++) {
      const x = ausentes[i]
      console.log(
        '[0102][5/6]   - ' +
          x.nome +
          ' (' +
          x.id +
          ') | pai: ' +
          (x.telPai || '—') +
          ' | mãe: ' +
          (x.telMae || '—'),
      )
    }

    // ------------------------------------------------------------------
    // [6/6] RESUMO + provas dos casos do usuário
    // ------------------------------------------------------------------
    const prova = (rotulo, colecao, id) => {
      try {
        const r = app.findRecordById(colecao, id)
        const nome =
          colecao === 'students'
            ? r.getString('full_name') || id
            : r.getString('canonical_name') || id
        console.log(
          '[0102][PROVA] ' +
            rotulo +
            ' (' +
            nome +
            ', ' +
            id +
            '): parents=[' +
            idsDe(r.get('parents')).join(', ') +
            '] tags=[' +
            idsDe(r.get('tags')).join(', ') +
            ']',
        )
      } catch (err) {
        console.log(
          '[0102][PROVA] ' +
            rotulo +
            ' (' +
            id +
            '): ERRO ' +
            (err && err.message ? err.message : err),
        )
      }
    }
    prova('Paula (aluno)', 'students', '3lue1gpv7gkewif')
    prova('José (aluno)', 'students', 'pjrsqohpcoy1mfx')
    prova('Antônio (aluno 4mzsflwiq6cf10v)', 'students', '4mzsflwiq6cf10v')
    prova('Alfredo (contato)', 'contacts', 'i6w04h65nqdnzwt')
    prova('Vanessa (contato)', 'contacts', 'ckb7io9k77zzh7j')

    const alunos3 = app.findRecordsByFilter('students', 'team = {:t}', '', 20000, 0, { t: TIME })
    let parentsVaziosDepois = 0
    for (let i = 0; i < alunos3.length; i++) {
      if (idsDe(alunos3[i].get('parents')).length === 0) parentsVaziosDepois++
    }
    console.log(
      '[0102][RESUMO] vínculos novos=' +
        vinculados +
        ' | tags copiadas=' +
        tagsMovidas +
        ' | parents vazios antes=' +
        parentsVaziosAntes +
        ' depois=' +
        parentsVaziosDepois +
        ' | ausentes=' +
        ausentes.length +
        ' | motor de automáticas: só anuncio+lead_novo ligados',
    )
  },
  (app) => {
    // Down: nada a reverter — desligar o motor é a diretriz vigente do usuário.
    console.log('[0102] down: no-op (diretriz: motor desligado, só 2 exceções)')
  },
)
