/// 0103 — Run B (continuação): cruzamento de famílias que a 0102 não casou.
///
/// Causa-raiz: o chavesDe da 0102 não remove o NONO DÍGITO e não gera o
/// fallback ultimos8 a partir da chave canônica — o telefone do responsável
/// "(61) 98172-7328" (chave 6181727328) não casava com o contato "81727328".
/// A 0103 repete o cruzamento com a MESMA regra de src/lib/telefone.ts
/// (chaveTelefone + ultimos8 nos DOIS lados), união apenas, nada é criado.
///
/// Também espelha para os alunos as tags da família com escopo compatível
/// (student/both) que os pais têm e o aluno ainda não (nunca duplicar id;
/// tags ocultas — descrição "Oculta — ..." — nunca são copiadas).
///
/// NÃO mexe em: hook familia_relacoes, dedup por telefone, crons, pausa de
/// automações, motor do bot, editor do agente IA, bases de conhecimento,
/// enrollments, permissões, demais telas. Deals não são mesclados nem tocados.
///
/// Idempotente: rodar 2× não muda nada (união de vínculos; tag só se ausente).
/// Limitações JSVM: leitura SEMPRE por findRecordsByFilter; filtro de RELAÇÃO
/// com !='' não é usado; helpers são locais do callback.

migrate(
  (app) => {
    const TIME = '3oa9s5vp8qv4wsu'

    // ------------------------------------------------------------------
    // Regra de telefone — idêntica a src/lib/telefone.ts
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
    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]
      contatoPorId[c.id] = c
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
      '[0103][1/4] fontes: ' +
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
    // ------------------------------------------------------------------
    let vinculados = 0
    let jaOk = 0
    let semTelefone = 0
    let ausentes = 0
    for (let i = 0; i < alunos.length; i++) {
      const a = alunos[i]
      const telPai = a.getString('father_phone') || ''
      const telMae = a.getString('mother_phone') || ''
      if (!telPai && !telMae) {
        semTelefone++
        continue
      }

      const chaves = []
      const addChaves = (tel) => {
        const chs = chavesDe(tel)
        for (let k = 0; k < chs.length; k++) {
          if (chaves.indexOf(chs[k]) === -1) chaves.push(chs[k])
        }
      }
      addChaves(telPai)
      addChaves(telMae)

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
        ausentes++
        console.log(
          '[0103][2/4] SEM CASAMENTO: ' +
            (a.getString('full_name') || a.id) +
            ' (' +
            a.id +
            ') | pai: ' +
            (telPai || '—') +
            ' | mãe: ' +
            (telMae || '—'),
        )
        continue
      }

      // Contato → children (união, sem duplicar)
      for (let p = 0; p < paisAchados.length; p++) {
        const c = paisAchados[p]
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
      for (let p = 0; p < paisAchados.length; p++) {
        if (paisAtuais.indexOf(paisAchados[p].id) === -1) novos.push(paisAchados[p].id)
      }
      if (novos.length > 0) {
        const finais = paisAtuais.concat(novos)
        a.set('parents', finais)
        app.save(a)
        vinculados++
        console.log(
          '[0103][2/4] vínculo: ' +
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
      '[0103][2/4] cruzamento: ' +
        vinculados +
        ' alunos com vínculo novo, ' +
        jaOk +
        ' já ok (idempotência), ' +
        ausentes +
        ' sem casamento, ' +
        semTelefone +
        ' sem telefone de responsável',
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
          '[0103][3/4] PROVA TAGS: ' +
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
      console.log('[0103][3/4] tag copiada: ' + logProvas[i])
    }
    console.log(
      '[0103][3/4] espelho de tags: ' +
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
          '[0103][PROVA] ' +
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
          '[0103][PROVA] ' +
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
      '[0103][RESUMO] vínculos novos=' +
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
    console.log('[0103] down: no-op')
  },
)
