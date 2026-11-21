// Carga da base de matrículas 2026 — FONTE: planilha enviada pelo usuário.
//
// REGRA INEGOCIÁVEL: este hook NÃO contém NENHUM dado da planilha. Ele só é a
// LÓGICA de importação (executada sob demanda). Os dados chegam no body da
// requisição, vindos do navegador (a tela /carga-2026 lê o arquivo .xlsx local
// e envia as linhas das abas "Matrícula" e "Cancelamento").
//
// POST /backend/v1/matriculas/import-2026
// Body: {
//   team_id, ano_letivo (default 2026),
//   matriculas: [{ nome, turma, periodo, plano, valor, mae, tel_mae, pai, tel_pai }],
//   cancelamentos: [{ nome, turma, observacoes }],
//   dry_run?: bool
// }
//
// Idempotência: casamento por nome completo normalizado (acentos/espaços)
// + enrollment_year — nunca duplica aluno. Contatos casam por chaveTelefone
// (mesma regra de src/lib/telefone.ts: DDD + 8, ignora 9 do celular e 55/zeros;
// contato antigo sem DDD casa pelos 8 últimos). Nunca sobrescreve
// canonical_name que já existe (nome da base prevalece).

routerAdd('POST', '/backend/v1/matriculas/import-2026', (e) => {
  try {
    const body = (e.requestInfo() || {}).body || {}
    const teamId = (body.team_id || '').trim()
    if (!teamId) return e.badRequestError('team_id é obrigatório')

    // Só a equipe logada (ou a chave interna usada pelas telas do app) importa.
    const keyConf = (() => {
      try {
        return $secrets.get('BOT_INTERNAL_KEY') || ''
      } catch (_) {
        return ''
      }
    })()
    const hdrs = (e.requestInfo() || {}).headers || {}
    const chave = hdrs['x_internal_key'] || hdrs['x-internal-key'] || ''
    if (!(e.auth && e.auth.id) && !(keyConf && chave === keyConf)) {
      return e.unauthorizedError('Não autorizado')
    }

    const ANO = Number(body.ano_letivo || 2026) || 2026
    const dryRun = body.dry_run === true
    const matriculas = Array.isArray(body.matriculas) ? body.matriculas : []
    const cancelamentos = Array.isArray(body.cancelamentos) ? body.cancelamentos : []
    if (!matriculas.length && !cancelamentos.length) {
      return e.badRequestError('Nada para importar (matriculas e cancelamentos vazios)')
    }

    // ------------------------------------------------------------------
    // Utilidades de nome/telefone (cópia fiel das regras do projeto)
    // ------------------------------------------------------------------
    const normalizarNome = (n) =>
      ('' + (n || ''))
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')

    const chaveTelefone = (valor) => {
      let d = String(valor || '').replace(/\D/g, '')
      d = d.replace(/^0+/, '')
      if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2)
      if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
      return d
    }
    const casaChave = (kc, k) =>
      !!kc && !!k && (kc === k || (kc.length === 8 && k.length >= 8 && k.slice(-8) === kc))

    // A JSVM nem sempre expõe TextDecoder (outros hooks usam fallback manual
    // com String.fromCharCode) — usar o mesmo padrão do projeto.
    const decodificarBytes = (v) => {
      let bytes = null
      if (v instanceof ArrayBuffer) bytes = new Uint8Array(v)
      else if (Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === 'number'))
        bytes = Uint8Array.from(v)
      if (!bytes) return null
      try {
        if (typeof TextDecoder !== 'undefined')
          return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
      } catch (_) {}
      // Fallback manual UTF-8 (mesma técnica de whatsapp_reparar_historico.js)
      let s = ''
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]
        if (b < 0x80) s += String.fromCharCode(b)
        else if (b < 0xe0) {
          const h = bytes
          s += String.fromCharCode(((b & 0x1f) << 6) | (h[i + 1] & 0x3f))
          i++
        } else if (b < 0xf0) {
          const h = bytes
          s += String.fromCharCode(
            ((b & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
          )
          i += 2
        } else {
          const h = bytes
          const cp =
            ((b & 0x07) << 18) |
            ((h[i + 1] & 0x3f) << 12) |
            ((h[i + 2] & 0x3f) << 6) |
            (h[i + 3] & 0x3f)
          s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
          i += 3
        }
      }
      return s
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

    // ------------------------------------------------------------------
    // "Turma" da planilha → grade/class/shift do projeto.
    //   "Inf II B - Vesp" → Infantil II + turma B + vespertino
    //   "2º ano"          → 2º ano (fundamental), sem turma/shift
    //   "Inf IV A - Mat"  → Infantil IV + turma A + matutino
    // ------------------------------------------------------------------
    const segmentoDaGrade = (nomeGrade) => {
      const g = ('' + (nomeGrade || '')).toLowerCase()
      if (g.indexOf('infantil') === 0 || g.indexOf('berç') === 0) return 'Infantil'
      if (g.indexOf('fundamental') === 0) {
        const m = g.match(/(\d+)/)
        return m && Number(m[1]) <= 5 ? 'Fundamental 1' : 'Fundamental 2'
      }
      if (g.indexOf('médio') === 0) return 'Médio'
      return 'Fundamental 1'
    }
    const converterTurma = (raw) => {
      const t = ('' + (raw || '')).trim()
      const out = { grade: '', classe: '', shift: '' }
      if (!t) return out
      const shiftM = t.match(/(vesp|mat|integral)/i)
      if (shiftM) {
        const s = shiftM[1].toLowerCase()
        out.shift = s === 'vesp' ? 'vespertino' : s === 'mat' ? 'matutino' : 'integral'
      }
      let base = t.replace(/\s*-\s*(vesp|mat|integral)\s*$/i, '').trim()
      base = base.replace(/\s*-\s*mat(utino)?\s*$/i, '')
      const infM = base.match(/(ber[cç]?\w*|inf(?:antil)?)\s*(i{1,3}|iv|v|vi|vii)\b/i)
      if (infM) {
        const numRomano = infM[2].toUpperCase()
        const nomes = { I: 'I', II: 'II', III: 'III', IV: 'IV', V: 'V', VI: 'VI', VII: 'VII' }
        const prefixo = /ber/i.test(infM[1]) ? 'Berçário' : 'Infantil'
        out.grade = numRomano ? prefixo + ' ' + (nomes[numRomano] || numRomano) : prefixo
      } else {
        const anoM = base.match(/(\d+)\s*[ºo°]?\s*ano/i)
        if (anoM) out.grade = anoM[1] + 'º ano'
        else out.grade = base
      }
      const claM = base.match(/(?:^|\s)([A-Z])\s*$/)
      if (claM) out.classe = claM[1]
      return out
    }

    // ------------------------------------------------------------------
    // Cache de alunos existentes do ano (por nome normalizado)
    // ------------------------------------------------------------------
    const alunosPorNome = new Map()
    const alunosExistentes = $app.findRecordsByFilter(
      'students',
      'enrollment_year = {:ano}',
      '',
      0,
      0,
      {
        ano: ANO,
      },
    )
    for (const s of alunosExistentes) {
      const n = normalizarNome(s.getString('full_name'))
      if (n && !alunosPorNome.has(n)) alunosPorNome.set(n, s)
    }

    // Cache de contatos (por chave de telefone e por nome normalizado)
    const contatosPorChave = new Map()
    const contatosPorNome = new Map()
    const contatos = $app.findRecordsByFilter('contacts', 'team = {:team}', '', 0, 0, {
      team: teamId,
    })
    for (const c of contatos) {
      const phones = lerJson(c.get('phones')) || []
      for (const tel of phones) {
        const k = chaveTelefone(tel)
        if (!k) continue
        if (!contatosPorChave.has(k)) contatosPorChave.set(k, c)
        if (k.length > 8) {
          const k8 = k.slice(-8)
          if (!contatosPorChave.has(k8)) contatosPorChave.set(k8, c)
        }
      }
      const n = normalizarNome(c.getString('canonical_name'))
      if (n && !contatosPorNome.has(n)) contatosPorNome.set(n, c)
    }

    const colStudents = $app.findCollectionByNameOrId('students')
    const colContacts = $app.findCollectionByNameOrId('contacts')

    const stats = {
      alunos_criados: 0,
      alunos_atualizados: 0,
      cancelamentos_aplicados: 0,
      contatos_criados: 0,
      contatos_enriquecidos: 0,
      contatos_casados_por_telefone: 0,
      nao_casados: [],
    }
    const naoCasados = stats.nao_casados
    let contador_contatos_criados = 0
    let contador_contatos_enriquecidos = 0
    let contador_contatos_casados = 0

    // ------------------------------------------------------------------
    // Responsável: casa/cria contato (nunca sobrescreve canonical_name).
    // Devolve [contato, 'casado'|'enriquecido'|'criado'|'nao_criado', motivo]
    // ------------------------------------------------------------------
    const resolverContato = (nome, tel, papel) => {
      if (!nome && !tel) return [null, 'sem_dados', '']
      const chave = chaveTelefone(tel)
      if (!nome && !chave) return [null, 'sem_dados', '']

      let contato = null
      if (chave) {
        for (const [kc, c] of contatosPorChave) {
          if (casaChave(kc, chave)) {
            contato = c
            contador_contatos_casados++
            break
          }
        }
      }
      if (!contato && nome) {
        contato = contatosPorNome.get(normalizarNome(nome)) || null
      }

      if (contato) {
        // Enriquecer: só ADD de telefone novo + source_refs. Nome NUNCA muda.
        let mudou = false
        const phonesAtuais = lerJson(contato.get('phones')) || []
        if (chave) {
          const jaTem = phonesAtuais.some((p) => casaChave(chaveTelefone(p), chave))
          if (!jaTem) {
            phonesAtuais.push(('' + tel).trim())
            contato.set('phones', phonesAtuais)
            mudou = true
          }
        }
        const refs = lerJson(contato.get('source_refs')) || []
        const refTxt = 'matriculas-' + ANO
        const jaTemRef = refs.some((r) =>
          typeof r === 'string' ? r === refTxt : (r && r.ref) === refTxt,
        )
        if (!jaTemRef) {
          refs.push(refTxt)
          contato.set('source_refs', refs)
          mudou = true
        }
        if (mudou && !dryRun) $app.save(contato)
        contador_contatos_enriquecidos++
        return [contato, mudou ? 'enriquecido' : 'ja_casado', '']
      }

      // Não existe — criar contato novo (só se tiver nome E telefone).
      if (!nome || !tel) {
        return [null, 'nao_criado', 'sem par nome+telefone completo']
      }
      if (dryRun) return [null, 'criaria', '']
      const novo = new Record(colContacts)
      novo.set('team', teamId)
      novo.set('canonical_name', ('' + nome).trim())
      novo.set('phones', [('' + tel).trim()])
      novo.set('origin', 'import')
      novo.set('source_refs', ['matriculas-' + ANO])
      $app.save(novo)
      contatosPorChave.set(chave, novo)
      const nChave = normalizarNome(nome)
      if (!contatosPorNome.has(nChave)) contatosPorNome.set(nChave, novo)
      contador_contatos_criados++
      return [novo, 'criado', '']
    }

    // ------------------------------------------------------------------
    // Passada 1 — Matrícula (criar/atualizar students 2026 + contatos)
    // Nomes que estão na aba Cancelamento — a passada 1 NÃO reativa esses
    // (senão a 2ª execução conta "atualizado" para quem já foi cancelado).
    const nomesCancelados = new Set()
    for (const linha of cancelamentos) {
      const n = normalizarNome(linha && linha.nome)
      if (n) nomesCancelados.add(n)
    }

    // ------------------------------------------------------------------
    for (const linha of matriculas) {
      const nome = ('' + (linha.nome || '')).trim()
      const chaveNome = normalizarNome(nome)
      if (!chaveNome) continue

      const conv = converterTurma(linha.turma)
      const telMae = ('' + (linha.tel_mae || '')).trim()
      const telPai = ('' + (linha.tel_pai || '')).trim()
      const mae = ('' + (linha.mae || '')).trim()
      const pai = ('' + (linha.pai || '')).trim()

      // Contatos primeiro (o student liga neles)
      const [contatoMae, stMae, motivoMae] = resolverContato(mae, telMae, 'mãe')
      const [contatoPai, stPai, motivoPai] = resolverContato(pai, telPai, 'pai')
      if (stMae === 'nao_criado' || stPai === 'nao_criado') {
        naoCasados.push({
          nome,
          motivo: 'responsável sem contato: ' + (motivoMae || motivoPai),
        })
      }

      const existente = alunosPorNome.get(chaveNome)
      if (existente) {
        // Atualização idempotente: só campos que mudaram de valor.
        let mudou = false
        if (conv.grade && existente.getString('grade') !== conv.grade) {
          existente.set('grade', conv.grade)
          mudou = true
        }
        if (conv.classe && existente.getString('class') !== conv.classe) {
          existente.set('class', conv.classe)
          mudou = true
        }
        if (conv.shift && existente.getString('shift') !== conv.shift) {
          existente.set('shift', conv.shift)
          mudou = true
        }
        if (mae && existente.getString('mother_name') !== mae) {
          existente.set('mother_name', mae)
          mudou = true
        }
        if (telMae && existente.getString('mother_phone') !== telMae) {
          existente.set('mother_phone', telMae)
          mudou = true
        }
        if (pai && existente.getString('father_name') !== pai) {
          existente.set('father_name', pai)
          mudou = true
        }
        if (telPai && existente.getString('father_phone') !== telPai) {
          existente.set('father_phone', telPai)
          mudou = true
        }
        if (contatoMae && existente.getString('parent_contact') !== contatoMae.id) {
          existente.set('parent_contact', contatoMae.id)
          mudou = true
        }
        // periodo/plano/valor: menor confiabilidade → gravam, nunca propagam p/ tags
        if (linha.periodo && existente.getString('period') !== ('' + linha.periodo).trim()) {
          existente.set('period', ('' + linha.periodo).trim())
          mudou = true
        }
        if (
          linha.plano !== undefined &&
          ('' + linha.plano).trim() &&
          existente.getString('plan') !== ('' + linha.plano).trim()
        ) {
          existente.set('plan', ('' + linha.plano).trim())
          mudou = true
        }
        if (
          linha.valor !== undefined &&
          linha.valor !== null &&
          ('' + linha.valor).trim() !== '' &&
          Number(existente.get('monthly_fee')) !== Number(linha.valor)
        ) {
          existente.set('monthly_fee', Number(linha.valor))
          mudou = true
        }
        // status: se antes era cancelado e agora voltou à Matrícula, reativa
        // (exceto se estiver na aba Cancelamento desta mesma carga).
        const statusAtual = existente.getString('status')
        const naListaCancelamento = nomesCancelados.has(chaveNome)
        if (
          !naListaCancelamento &&
          (statusAtual === 'cancelado' ||
            statusAtual === 'desistente' ||
            statusAtual === 'transferido')
        ) {
          existente.set('status', 'matriculado')
          mudou = true
        }
        if (mudou && !dryRun) $app.save(existente)
        if (mudou) stats.alunos_atualizados++
      } else {
        if (dryRun) {
          stats.alunos_criados++
          continue
        }
        const novo = new Record(colStudents)
        novo.set('team', teamId)
        novo.set('full_name', nome)
        novo.set('enrollment_year', ANO)
        novo.set('status', 'matriculado')
        novo.set('grade', conv.grade)
        if (conv.classe) novo.set('class', conv.classe)
        if (conv.shift) novo.set('shift', conv.shift)
        if (mae) novo.set('mother_name', mae)
        if (telMae) novo.set('mother_phone', telMae)
        if (pai) novo.set('father_name', pai)
        if (telPai) novo.set('father_phone', telPai)
        if (contatoMae) novo.set('parent_contact', contatoMae.id)
        if (linha.periodo) novo.set('period', ('' + linha.periodo).trim())
        if (linha.plano && ('' + linha.plano).trim()) novo.set('plan', ('' + linha.plano).trim())
        if (linha.valor !== undefined && linha.valor !== null && ('' + linha.valor).trim() !== '')
          novo.set('monthly_fee', Number(linha.valor))
        $app.save(novo)
        alunosPorNome.set(chaveNome, novo)
        stats.alunos_criados++
      }
    }

    // ------------------------------------------------------------------
    // Passada 2 — Cancelamento (status por ALUNO, nunca por família)
    // ------------------------------------------------------------------
    const statusPelaObservacao = (obs) => {
      const o = ('' + (obs || '')).toLowerCase()
      if (o.indexOf('conseguiu vaga') !== -1 || o.indexOf('transfer') !== -1) return 'transferido'
      return 'desistente'
    }
    for (const linha of cancelamentos) {
      const nome = ('' + (linha.nome || '')).trim()
      const chaveNome = normalizarNome(nome)
      if (!chaveNome) continue
      const aluno = alunosPorNome.get(chaveNome)
      if (!aluno) {
        // Sem registro 2026: CRIAR o aluno já como transferido/desistente
        // (a planilha é a fonte da verdade do ano letivo 2026).
        if (dryRun) {
          stats.cancelamentos_aplicados++
          continue
        }
        const convC = converterTurma(linha.turma)
        const maeC = ('' + (linha.mae || '')).trim()
        const telMaeC = ('' + (linha.tel_mae || '')).trim()
        const paiC = ('' + (linha.pai || '')).trim()
        const telPaiC = ('' + (linha.tel_pai || '')).trim()
        const [contatoMaeC, , motivoMaeC] = resolverContato(maeC, telMaeC, 'mãe')
        const [contatoPaiC, , motivoPaiC] = resolverContato(paiC, telPaiC, 'pai')
        if ((!maeC || !telMaeC) && (!paiC || !telPaiC)) {
          naoCasados.push({
            nome,
            motivo: 'cancelamento criado sem contato de responsável (sem nome+telefone)',
          })
        } else if (motivoMaeC === 'nao_criado' || motivoPaiC === 'nao_criado') {
          naoCasados.push({
            nome,
            motivo: 'responsável do cancelamento sem par nome+telefone',
          })
        }
        const novo = new Record(colStudents)
        novo.set('team', teamId)
        novo.set('full_name', nome)
        novo.set('enrollment_year', ANO)
        novo.set('status', statusPelaObservacao(linha.observacoes))
        if (convC.grade) novo.set('grade', convC.grade)
        if (convC.classe) novo.set('class', convC.classe)
        if (convC.shift) novo.set('shift', convC.shift)
        if (maeC) novo.set('mother_name', maeC)
        if (telMaeC) novo.set('mother_phone', telMaeC)
        if (paiC) novo.set('father_name', paiC)
        if (telPaiC) novo.set('father_phone', telPaiC)
        if (contatoMaeC) novo.set('parent_contact', contatoMaeC.id)
        const obsC = ('' + (linha.observacoes || '')).trim()
        if (obsC) novo.set('notes', obsC)
        $app.save(novo)
        alunosPorNome.set(chaveNome, novo)
        stats.cancelamentos_aplicados++
        continue
      }
      const status = statusPelaObservacao(linha.observacoes)
      let mudou = false
      if (aluno.getString('status') !== status) {
        aluno.set('status', status)
        mudou = true
      }
      const obs = ('' + (linha.observacoes || '')).trim()
      if (obs) {
        const notasAtuais = ('' + (aluno.getString('notes') || '')).trim()
        if (notasAtuais.indexOf(obs) === -1) {
          aluno.set('notes', notasAtuais ? notasAtuais + '\n' + obs : obs)
          mudou = true
        }
      }
      if (mudou && !dryRun) $app.save(aluno)
      if (mudou) stats.cancelamentos_aplicados++
    }

    // ------------------------------------------------------------------
    // Passada 3 — Tag "Ex-aluno" (família cujo ÚLTIMO aluno ativo saiu).
    // Ativo = registro 2026/2027 em status matriculado/rematriculado.
    // ------------------------------------------------------------------
    const tagExAluno = (() => {
      const tags = $app.findRecordsByFilter(
        'tags',
        'team = {:team} && name = "Ex-aluno"',
        '',
        1,
        0,
        {
          team: teamId,
        },
      )
      return tags.length ? tags[0] : null
    })()

    let tagAplicadas = 0
    let tagRemovidas = 0
    if (tagExAluno) {
      // Pega todos os alunos (2026 e 2027) e agrupa por parent_contact (ou por
      // par mãe+telefone quando não tem contato ligado).
      const chavesAtivos = new Map() // chave da família → tem ativo?
      const alunosGeral = $app.findRecordsByFilter(
        'students',
        'enrollment_year >= 2026 && enrollment_year <= 2027',
        '',
        0,
        0,
      )
      const familias = new Map() // chave → [student]
      for (const s of alunosGeral) {
        const ano = Number(s.get('enrollment_year') || 0)
        if (ano !== 2026 && ano !== 2027) continue
        const contatoId = s.getString('parent_contact') || ''
        const k = contatoId
          ? 'c:' + contatoId
          : 'n:' + normalizarNome(s.getString('mother_name') || s.getString('father_name'))
        if (!k || k === 'n:') continue
        if (!familias.has(k)) familias.set(k, [])
        familias.get(k).push(s)
        const st = s.getString('status')
        const ativo = st === 'matriculado' || st === 'rematriculado'
        chavesAtivos.set(k, chavesAtivos.get(k) || false || ativo)
      }

      for (const [k, temAtivo] of chavesAtivos) {
        const alunosDaFamilia = familias.get(k) || []
        const algumCancelado = alunosDaFamilia.some((s) => {
          const st = s.getString('status')
          return st === 'transferido' || st === 'desistente' || st === 'concluido'
        })
        if (!algumCancelado) continue

        // Descobrir o contato responsável pela família
        let contato = null
        if (k.startsWith('c:')) {
          try {
            contato = $app.findRecordById('contacts', k.slice(2))
          } catch (_) {
            contato = null
          }
        }
        if (!contato) {
          // tentar casar por nome do responsável no cache de contatos
          const nomeResp =
            alunosDaFamilia[0].getString('mother_name') ||
            alunosDaFamilia[0].getString('father_name')
          contato = nomeResp ? contatosPorNome.get(normalizarNome(nomeResp)) || null : null
        }
        if (!contato) continue

        const tagsDoContato = lerJson(contato.get('tags')) || []
        const temTag = tagsDoContato.includes(tagExAluno.id)
        if (!temAtivo && !temTag) {
          tagsDoContato.push(tagExAluno.id)
          if (!dryRun) {
            contato.set('tags', tagsDoContato)
            $app.save(contato)
          }
          tagAplicadas++
        } else if (temAtivo && temTag) {
          const novas = tagsDoContato.filter((t) => t !== tagExAluno.id)
          if (!dryRun) {
            contato.set('tags', novas)
            $app.save(contato)
          }
          tagRemovidas++
        }
      }
    }
    stats.exaluno_tag_aplicadas = tagAplicadas
    stats.exaluno_tag_removidas = tagRemovidas

    console.log(
      'import-2026: ' +
        'alunos criados=' +
        stats.alunos_criados +
        ', atualizados=' +
        stats.alunos_atualizados +
        ', cancelamentos=' +
        stats.cancelamentos_aplicados +
        ', contatos criados=' +
        stats.contatos_criados +
        ', enriquecidos=' +
        stats.contatos_enriquecidos +
        ', tag ex-aluno +' +
        tagAplicadas +
        '/-' +
        tagRemovidas +
        ', não casados=' +
        naoCasados.length +
        (dryRun ? ' [DRY RUN]' : ''),
    )

    stats.contatos_criados = contador_contatos_criados
    stats.contatos_enriquecidos = contador_contatos_enriquecidos
    stats.contatos_casados_por_telefone = contador_contatos_casados

    return e.json(200, { ok: true, dry_run: dryRun, ano: ANO, ...stats })
  } catch (err) {
    console.log('import-2026: ERRO: ' + (err && err.message ? err.message : err))
    return e.json(500, { ok: false, erro: err && err.message ? err.message : String(err) })
  }
})
