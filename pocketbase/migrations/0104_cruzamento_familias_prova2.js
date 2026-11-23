/// 0104 — Run B (fechamento): cruzamento de famílias que a 0103 pulou.
///
/// Casos de prova: Paula (3lue1gpv7gkewif) e José (pjrsqohpcoy1mfx) — família
/// Carvalho Barreto, pais Alfredo (i6w04h65nqdnzwt) e Vanessa (ckb7io9k77zzh7j).
/// Causa-raiz provável do pulo: casamento por telefone ineficaz na 0103 para
/// estes dois. A 0104 casa por DUAS vias independentes:
///   (i) telefone — MESMA regra de src/lib/telefone.ts: strip de não-dígitos +
///       ultimos8 nos DOIS lados (pai/mãe do aluno vs. phones dos contatos);
///  (ii) nome canônico — full_name do contato === father_name/mother_name do
///       aluno, sem acentos, minúsculas, espaços colapsados.
/// União apenas — NENHUM registro é criado; só reuso dos contatos canônicos.
///
/// Espelha também para o aluno as tags da família (as gravadas em
/// contacts.tags dos pais — lidas do registro na execução, nunca hardcode)
/// com escopo student/both, ignorando ocultas ("Oculta — ...", mais a lista
/// da mescla 0076). União idempotente: nunca duplicar id já presente.
///
/// NÃO mexe em: hook familia_relacoes, dedup por telefone, crons, pausa de
/// automações, motor do bot, editor do agente IA, bases de conhecimento,
/// enrollments, permissões. Deals não são tocados.
///
/// Idempotente: rodar 2× não muda nada. Limitações JSVM: leitura SEMPRE por
/// findRecordsByFilter (nunca SQL bruto); helpers são locais do callback.

migrate(
  (app) => {
    const TIME = '3oa9s5vp8qv4wsu'
    const PROVAS = { '3lue1gpv7gkewif': 1, pjrsqohpcoy1mfx: 1 }

    // ------------------------------------------------------------------
    // Regras de telefone e nome — idênticas a src/lib/telefone.ts
    // ------------------------------------------------------------------
    const chaveTelefone = (valor) => {
      let d = String(valor || '').replace(/\D/g, '')
      if (d.startsWith('55') && d.length > 11) d = d.slice(2)
      d = d.replace(/^0+/, '')
      if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
      return d
    }
    const ultimos8 = (valor) => {
      const d = String(valor || '').replace(/\D/g, '')
      return d.length > 8 ? d.slice(-8) : d
    }
    const chavesDe = (tel) => {
      const d = chaveTelefone(tel)
      if (!d) return []
      return d.length > 8 ? [d, ultimos8(d)] : [d]
    }
    const nomeChave = (v) =>
      String(v || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim()

    // Tags ocultas (mescladas pela 0076 / legado RD) — nunca copiadas
    const HIDDEN = {
      'famílias matriculadas': 1,
      'família da escola': 1,
      'pais matriculados': 1,
      'família fundadora a': 1,
      'família fundadora b': 1,
      'família fundadora c': 1,
      bolsistas: 1,
      leads: 1,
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

    const escopoAplica = (scope, alvo) => {
      const s = String(scope || 'both')
      if (s !== 'contact' && s !== 'student') return true
      return s === alvo
    }

    // ------------------------------------------------------------------
    // [1/4] Fontes + índices em memória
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
    const contatoPorId = {}
    const contatoPorChave = {}
    const contatoPorNome = {}
    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]
      contatoPorId[c.id] = c

      const nome = nomeChave(c.getString('canonical_name') || '')
      if (nome && !contatoPorNome[nome]) contatoPorNome[nome] = c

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
      '[0104][1/4] fontes: ' +
        contatos.length +
        ' contatos, ' +
        alunos.length +
        ' alunos, ' +
        Object.keys(tagInfo).length +
        ' tags | students com parents vazio ANTES: ' +
        parentsVaziosAntes,
    )

    // ------------------------------------------------------------------
    // [2/4] Cruzamento: students.parents a partir de father/mother_phone
    //       + fallback por nome (duas vias independentes)
    // ------------------------------------------------------------------
    let vinculados = 0
    let jaOk = 0
    let ausentes = 0
    let semFonte = 0
    for (let i = 0; i < alunos.length; i++) {
      const a = alunos[i]
      const telPai = a.getString('father_phone') || ''
      const telMae = a.getString('mother_phone') || ''
      const nomePai = a.getString('father_name') || ''
      const nomeMae = a.getString('mother_name') || ''
      if (!telPai && !telMae && !nomePai && !nomeMae) {
        semFonte++
        continue
      }

      const achados = []
      const vistos = {}
      const add = (c) => {
        if (c && !vistos[c.id]) {
          vistos[c.id] = 1
          achados.push(c)
        }
      }

      // Via (i): telefone com a MESMA regra do projeto nos DOIS lados
      const chaves = []
      const addChaves = (tel) => {
        const chs = chavesDe(tel)
        for (let k = 0; k < chs.length; k++) {
          if (chaves.indexOf(chs[k]) === -1) chaves.push(chs[k])
        }
      }
      addChaves(telPai)
      addChaves(telMae)
      for (let k = 0; k < chaves.length; k++) add(contatoPorChave[chaves[k]])

      // Via (ii): nome canônico (normalizado) — cobre o que a via (i) não casou
      if (achados.length < 2) {
        const viaNome = nomeChave(nomePai) ? contatoPorNome[nomeChave(nomePai)] : null
        if (viaNome) add(viaNome)
        const viaNomeMae = nomeChave(nomeMae) ? contatoPorNome[nomeChave(nomeMae)] : null
        if (viaNomeMae) add(viaNomeMae)
      }

      if (achados.length === 0) {
        ausentes++
        console.log(
          '[0104][2/4] SEM CASAMENTO: ' +
            (a.getString('full_name') || a.id) +
            ' (' +
            a.id +
            ') | pai: ' +
            (nomePai || '—') +
            ' / ' +
            (telPai || '—') +
            ' | mãe: ' +
            (nomeMae || '—') +
            ' / ' +
            (telMae || '—'),
        )
        continue
      }

      // Contato → children (união, sem duplicar)
      for (let p = 0; p < achados.length; p++) {
        const c = achados[p]
        const filhos = idsDe(c.get('children'))
        if (filhos.indexOf(a.id) === -1) {
          filhos.push(a.id)
          c.set('children', filhos)
          app.save(c)
          contatoPorId[c.id] = c
        }
      }

      // Aluno → parents (união, sem duplicar)
      const paisAtuais = idsDe(a.get('parents'))
      const novos = []
      for (let p = 0; p < achados.length; p++) {
        if (paisAtuais.indexOf(achados[p].id) === -1) novos.push(achados[p].id)
      }
      if (novos.length > 0) {
        const finais = paisAtuais.concat(novos)
        a.set('parents', finais)
        app.save(a)
        vinculados++
        console.log(
          '[0104][2/4] vínculo: ' +
            (a.getString('full_name') || a.id) +
            ' (' +
            a.id +
            ') → parents=[' +
            finais.join(', ') +
            ']',
        )
      } else {
        jaOk++
      }
    }
    console.log(
      '[0104][2/4] cruzamento: ' +
        vinculados +
        ' alunos com vínculo novo, ' +
        jaOk +
        ' já ok (idempotência), ' +
        ausentes +
        ' sem casamento, ' +
        semFonte +
        ' sem telefone nem nome de responsável',
    )

    // ------------------------------------------------------------------
    // [3/4] Espelho de tags: pais → aluno (escopo student/both, sem ocultas)
    // ------------------------------------------------------------------
    const alunos2 = app.findRecordsByFilter('students', 'team = {:t}', '', 20000, 0, { t: TIME })
    let tagsCopiadas = 0
    let tagsJaOk = 0
    const logProvas = []
    for (let i = 0; i < alunos2.length; i++) {
      const a = alunos2[i]
      const paisIds = idsDe(a.get('parents'))
      if (paisIds.length === 0) continue

      const tagPais = []
      const vistos = {}
      for (let p = 0; p < paisIds.length; p++) {
        const pai = contatoPorId[paisIds[p]]
        if (!pai) continue
        const tagIds = idsDe(pai.get('tags'))
        for (let t = 0; t < tagIds.length; t++) {
          const info = tagInfo[tagIds[t]]
          if (!info) continue
          if (!escopoAplica(info.scope, 'student')) continue
          if (HIDDEN[(info.nome || '').toLowerCase()]) continue
          if (
            String(info.nome || '')
              .toLowerCase()
              .indexOf('oculta') === 0
          )
            continue
          if (vistos[tagIds[t]]) continue
          vistos[tagIds[t]] = 1
          tagPais.push(tagIds[t])
        }
      }
      if (tagPais.length === 0) continue

      const atuais = idsDe(a.get('tags'))
      const novos = []
      for (let t = 0; t < tagPais.length; t++) {
        if (atuais.indexOf(tagPais[t]) === -1) novos.push(tagPais[t])
      }
      if (novos.length === 0) {
        tagsJaOk++
        continue
      }
      const finais = atuais.concat(novos)
      a.set('tags', finais)
      app.save(a)
      tagsCopiadas += novos.length
      logProvas.push(
        (a.getString('full_name') || a.id) + ' (' + a.id + ') +[' + novos.join(', ') + ']',
      )
      if (a.id === 'pjrsqohpcoy1mfx' || a.id === '3lue1gpv7gkewif') {
        console.log(
          '[0104][3/4] PROVA TAGS: ' +
            (a.getString('full_name') || a.id) +
            ' (' +
            a.id +
            ') → [' +
            finais.join(', ') +
            ']',
        )
      }
    }
    for (let i = 0; i < logProvas.length; i++) {
      console.log('[0104][3/4] tag copiada: ' + logProvas[i])
    }
    console.log(
      '[0104][3/4] espelho de tags: ' +
        tagsCopiadas +
        ' tag(s) copiada(s) para alunos, ' +
        tagsJaOk +
        ' aluno(s) já ok (idempotência)',
    )

    // ------------------------------------------------------------------
    // [4/4] RESUMO + provas dos casos do usuário
    // ------------------------------------------------------------------
    const prova = (rotulo, colecao, id) => {
      try {
        const r = app.findRecordById(colecao, id)
        const nome =
          colecao === 'students'
            ? r.getString('full_name') || id
            : r.getString('canonical_name') || id
        console.log(
          '[0104][PROVA] ' +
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
          '[0104][PROVA] ' +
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
      '[0104][RESUMO] vínculos novos=' +
        vinculados +
        ' | tags copiadas=' +
        tagsCopiadas +
        ' | students com parents vazio antes=' +
        parentsVaziosAntes +
        ' depois=' +
        parentsVaziosDepois +
        ' | idempotente: rodar de novo não muda nada',
    )
  },
  (app) => {
    // Down: nada a reverter — união de vínculos/espelho de tags é a diretriz.
    console.log('[0104] down: no-op')
  },
)
