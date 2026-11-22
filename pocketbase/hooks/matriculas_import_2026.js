// Carga da base de matrículas 2026 — FONTE: planilha enviada pelo usuário.
//
// STATUS: a carga 2026 JÁ FOI EXECUTADA (211 alunos 2026, 2ª execução idempotente
// com 0 criados). A tela temporária de disparo (/carga-2026) foi REMOVIDA do app.
// Este endpoint continua deployado apenas como rota autenticada, sem interface;
// não é chamado pelo app. Não há mais caminho de interface para carga de planilha.
//
// REGRA INEGOCIÁVEL: este hook NÃO contém NENHUM dado da planilha. Ele só é a
// LÓGICA de importação (executada sob demanda). Os dados chegariam no body da
// requisição, vindos do navegador (a antiga tela lia o arquivo .xlsx local
// e enviava as linhas das abas "Matrícula" e "Cancelamento").
//
// ⚠ JSVM (goja): este arquivo é JS PURO, escrito para NÃO gerar auxiliares de
// transpilação (__spreadValues / __spreadArrays / __assign etc.), que NÃO
// existem na JSVM e derrubam a carga com "ReferenceError" no meio da execução.
// Regras do arquivo: NENHUM spread de objeto/array ({...a, ...b}), NENHUMA
// desestruturação (const [a, b] = ...), nenhum parâmetro rest. Objetos são
// montados campo a campo com Object.assign simples.
//
// DECISÃO DO USUÁRIO (prescritiva): as colunas de MENOR CONFIABILIDADE são
// IGNORADAS por completo — aba "Matrícula": "Período Integral", "Plano
// Integral", "Valor"; aba "Cancelamento": "Plano", "Valor". O hook não lê,
// mapeia nem grava nada delas. `students.plan` é SEMPRE derivado da turma.
//
// POST /backend/v1/matriculas/import-2026
// Body: {
//   team_id, ano_letivo (default 2026),
//   matriculas: [{ nome, turma, mae, tel_mae, pai, tel_pai }],
//   cancelamentos: [{ nome, turma, observacoes, mae, tel_mae, pai, tel_pai }],
//   dry_run?: bool
// } — periodo/plano/valor podem chegar no body mas são descartados aqui.
//
// Schema REAL do banco (respeitado em cada gravação):
//   students.status: select ativo|transferido|concluiu|desistente (nunca
//     'matriculado'/'cancelado'); students.plan: select OBRIGATÓRIO
//     integral|semi_integral|medio|fundamental_1|fundamental_2|infantil,
//     derivado SEMPRE da turma — nunca blank, nunca texto cru;
//   students.shift: select OBRIGATÓRIO matutino|vespertino|integral;
//   students NÃO TEM period nem monthly_fee; contacts NÃO TEM tags
//     (tag "Ex-aluno" é do motor de tags automáticas — aqui só se APURA a
//     lista de responsáveis ex-aluno e devolve no relatório).
//
// Idempotência: casamento por nome completo normalizado (acentos/espaços)
// + enrollment_year — nunca duplica aluno. Contatos casam por chaveTelefone
// (mesma regra de src/lib/telefone.ts: DDD + 8, ignora 9 do celular e 55/zeros;
// contato antigo sem DDD casa pelos 8 últimos). Nunca sobrescreve
// canonical_name que já existe (nome da base prevalece).
//
// Anti-gravação parcial: cada linha é validada/normalizada ANTES de salvar e
// processada em try/catch próprio — falha em 1 linha pula a linha e reporta o
// motivo, nunca derruba a carga inteira com 500.

routerAdd('POST', '/backend/v1/matriculas/import-2026', (e) => {
  try {
    const body = (e.requestInfo() || {}).body || {}
    const teamId = (body.team_id || '').trim()
    if (!teamId) return e.badRequestError('team_id é obrigatório')

    // Só a equipe logada (ou a chave interna usada pelas telas do app) importa.
    const keyConf = (() => {
      // Regra do projeto: segredo via $os.getenv (não $secrets.get)
      try {
        const v = $os.getenv('BOT_INTERNAL_KEY')
        if (v) return v
      } catch (_) {}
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

    // students.plan (select OBRIGATÓRIO) — SEMPRE derivado da turma. As colunas
    // de plano da planilha foram descartadas por decisão do usuário.
    const PLANOS_VALIDOS = [
      'integral',
      'semi_integral',
      'medio',
      'fundamental_1',
      'fundamental_2',
      'infantil',
    ]
    const planDaTurma = (rawTurma) => {
      const g = ('' + (rawTurma || '')).toLowerCase()
      if (g.indexOf('berç') === 0 || g.indexOf('berc') === 0 || g.indexOf('inf') === 0)
        return 'infantil'
      if (g.indexOf('médio') === 0 || g.indexOf('medio') === 0) return 'medio'
      const m = g.match(/(\d+)\s*[ºo°]?\s*ano/)
      if (m) return Number(m[1]) <= 5 ? 'fundamental_1' : 'fundamental_2'
      if (g.indexOf('fundamental') !== -1) {
        const m2 = g.match(/(\d+)/)
        if (m2 && Number(m2[1]) >= 6) return 'fundamental_2'
        return 'fundamental_1'
      }
      // Fallback seguro (plan é obrigatório — nunca blank, nunca texto cru)
      return 'fundamental_1'
    }
    const planValido = (v) => PLANOS_VALIDOS.indexOf(('' + (v || '')).trim()) !== -1

    // students.shift (select OBRIGATÓRIO) — sai da turma ("- Mat"/"- Vesp");
    // sem turno na turma, grava vespertino (turno predominante da planilha)
    // em vez de falhar por blank.
    const shiftValido = (v) => v === 'matutino' || v === 'vespertino' || v === 'integral'
    const SHIFT_PADRAO = 'vespertino'

    // status válido — nunca 'matriculado'/'cancelado'/'rematriculado'
    const STATUS_ATIVO = 'ativo'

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
      linhas_ignoradas: [],
      nao_casados: [],
    }
    const naoCasados = stats.nao_casados
    const linhasIgnoradas = stats.linhas_ignoradas
    let contador_contatos_criados = 0
    let contador_contatos_enriquecidos = 0
    let contador_contatos_casados = 0

    // ------------------------------------------------------------------
    // Responsável: casa/cria contato (nunca sobrescreve canonical_name).
    // Devolve { contato, status, motivo } — SEM desestruturação (JSVM).
    // ------------------------------------------------------------------
    const resolverContato = (nome, tel, papel) => {
      const semNada = { contato: null, status: 'sem_dados', motivo: '' }
      if (!nome && !tel) return semNada
      const chaveNum = chaveTelefone(tel)
      if (!nome && !chaveNum) return semNada

      let contato = null
      if (chaveNum) {
        // Map.forEach em vez de for..of com desestruturação (JSVM).
        contatosPorChave.forEach((c, kc) => {
          if (!contato && casaChave(kc, chaveNum)) {
            contato = c
          }
        })
        if (contato) contador_contatos_casados++
      }
      if (!contato && nome) {
        contato = contatosPorNome.get(normalizarNome(nome)) || null
      }

      if (contato) {
        // Enriquecer: só ADD de telefone novo + source_refs. Nome NUNCA muda.
        let mudou = false
        const phonesAtuais = lerJson(contato.get('phones')) || []
        if (chaveNum && !phonesJaTem(phonesAtuais, chaveNum)) {
          phonesAtuais.push(('' + tel).trim())
          contato.set('phones', phonesAtuais)
          mudou = true
        }
        const refs = lerJson(contato.get('source_refs')) || []
        const refTxt = 'matriculas-' + ANO
        if (!refsJaTem(refs, refTxt)) {
          refs.push(refTxt)
          contato.set('source_refs', refs)
          mudou = true
        }
        if (mudou && !dryRun) $app.save(contato)
        if (mudou) contador_contatos_enriquecidos++
        return { contato: contato, status: mudou ? 'enriquecido' : 'ja_casado', motivo: '' }
      }

      // Não existe — criar contato novo (só se tiver nome E telefone).
      if (!nome || !tel) {
        return { contato: null, status: 'nao_criado', motivo: 'sem par nome+telefone completo' }
      }
      if (dryRun) return { contato: null, status: 'criaria', motivo: '' }
      const novo = new Record(colContacts)
      novo.set('team', teamId)
      novo.set('canonical_name', ('' + nome).trim())
      novo.set('phones', [('' + tel).trim()])
      novo.set('origin', 'import')
      novo.set('source_refs', ['matriculas-' + ANO])
      $app.save(novo)
      const kv = chaveNum || chaveTelefone(tel)
      if (kv && !contatosPorChave.has(kv)) contatosPorChave.set(kv, novo)
      const nChave = normalizarNome(nome)
      if (!contatosPorNome.has(nChave)) contatosPorNome.set(nChave, novo)
      contador_contatos_criados++
      return { contato: novo, status: 'criado', motivo: '' }
    }

    // Auxiliares HOISTED (function declaration) — usados dentro de resolverContato.
    function phonesJaTem(phones, chaveNum) {
      for (let i = 0; i < phones.length; i++) {
        if (casaChave(chaveTelefone(phones[i]), chaveNum)) return true
      }
      return false
    }
    function refsJaTem(refs, refTxt) {
      for (let i = 0; i < refs.length; i++) {
        const r = refs[i]
        if (typeof r === 'string' ? r === refTxt : !!(r && r.ref === refTxt)) return true
      }
      return false
    }

    // ------------------------------------------------------------------
    // Passada 1 — Matrícula (criar/atualizar students 2026 + contatos).
    // Nomes que estão na aba Cancelamento — a passada 1 NÃO reativa esses
    // (senão a 2ª execução conta "atualizado" para quem já foi cancelado).
    // ------------------------------------------------------------------
    const nomesCancelados = new Set()
    for (const linha of cancelamentos) {
      const n = normalizarNome(linha && linha.nome)
      if (n) nomesCancelados.add(n)
    }

    for (let i = 0; i < matriculas.length; i++) {
      const linha = matriculas[i]
      const nome = ('' + (linha && linha.nome ? linha.nome : '')).trim()
      const chaveNome = normalizarNome(nome)
      if (!chaveNome) continue
      try {
        const conv = converterTurma(linha.turma)
        const telMae = ('' + (linha.tel_mae || '')).trim()
        const telPai = ('' + (linha.tel_pai || '')).trim()
        const mae = ('' + (linha.mae || '')).trim()
        const pai = ('' + (linha.pai || '')).trim()

        // Contatos primeiro (o student liga neles)
        const respMae = resolverContato(mae, telMae, 'mãe')
        const respPai = resolverContato(pai, telPai, 'pai')
        const contatoMae = respMae.contato
        const contatoPai = respPai.contato
        if (respMae.status === 'nao_criado' || respPai.status === 'nao_criado') {
          naoCasados.push({
            nome: nome,
            motivo: 'responsável sem contato: ' + (respMae.motivo || respPai.motivo),
          })
        }

        const existente = alunosPorNome.get(chaveNome)
        if (existente) {
          // Atualização idempotente: só campos que mudaram de valor.
          let mudou = false
          const gradeNova = conv.grade || ('' + (linha.turma || '')).trim()
          if (gradeNova && existente.getString('grade') !== gradeNova) {
            existente.set('grade', gradeNova)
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
          // plan obrigatório: deriva da turma (colunas de plano descartadas)
          if (!planValido(existente.getString('plan'))) {
            existente.set('plan', planDaTurma(linha.turma))
            mudou = true
          }
          // shift obrigatório: nunca deixa blank
          if (!shiftValido(existente.getString('shift'))) {
            existente.set('shift', conv.shift || SHIFT_PADRAO)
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
          // status: se antes era cancelado e agora voltou à Matrícula, reativa
          // (exceto se estiver na aba Cancelamento desta mesma carga).
          const statusAtual = existente.getString('status')
          const naListaCancelamento = nomesCancelados.has(chaveNome)
          if (
            !naListaCancelamento &&
            statusAtual !== STATUS_ATIVO &&
            (statusAtual === 'transferido' ||
              statusAtual === 'desistente' ||
              statusAtual === 'concluiu')
          ) {
            existente.set('status', STATUS_ATIVO)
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
          novo.set('status', STATUS_ATIVO)
          novo.set('grade', conv.grade || ('' + (linha.turma || '')).trim() || 'A classificar')
          novo.set('plan', planDaTurma(linha.turma))
          novo.set('shift', shiftValido(conv.shift) ? conv.shift : SHIFT_PADRAO)
          if (conv.classe) novo.set('class', conv.classe)
          if (mae) novo.set('mother_name', mae)
          if (telMae) novo.set('mother_phone', telMae)
          if (pai) novo.set('father_name', pai)
          if (telPai) novo.set('father_phone', telPai)
          if (contatoMae) novo.set('parent_contact', contatoMae.id)
          $app.save(novo)
          alunosPorNome.set(chaveNome, novo)
          stats.alunos_criados++
        }
      } catch (errLinha) {
        linhasIgnoradas.push({
          linha: i + 1,
          nome: nome,
          motivo: errLinha && errLinha.message ? errLinha.message : String(errLinha),
        })
      }
    }

    // ------------------------------------------------------------------
    // Passada 2 — Cancelamento (status por ALUNO, nunca por família).
    // Sem registro 2026: CRIAR o aluno já como transferido/desistente
    // (a planilha é a fonte da verdade do ano letivo 2026).
    // ------------------------------------------------------------------
    const statusPelaObservacao = (obs) => {
      const o = ('' + (obs || '')).toLowerCase()
      if (o.indexOf('conclu') !== -1) return 'concluiu'
      if (o.indexOf('conseguiu vaga') !== -1 || o.indexOf('transfer') !== -1) return 'transferido'
      return 'desistente'
    }
    for (let i = 0; i < cancelamentos.length; i++) {
      const linha = cancelamentos[i]
      const nome = ('' + (linha && linha.nome ? linha.nome : '')).trim()
      const chaveNome = normalizarNome(nome)
      if (!chaveNome) continue
      try {
        const aluno = alunosPorNome.get(chaveNome)
        if (!aluno) {
          if (dryRun) {
            stats.cancelamentos_aplicados++
            continue
          }
          const convC = converterTurma(linha.turma)
          const maeC = ('' + (linha.mae || '')).trim()
          const telMaeC = ('' + (linha.tel_mae || '')).trim()
          const paiC = ('' + (linha.pai || '')).trim()
          const telPaiC = ('' + (linha.tel_pai || '')).trim()
          const respMaeC = resolverContato(maeC, telMaeC, 'mãe')
          const respPaiC = resolverContato(paiC, telPaiC, 'pai')
          const contatoMaeC = respMaeC.contato
          if ((!maeC || !telMaeC) && (!paiC || !telPaiC)) {
            naoCasados.push({
              nome: nome,
              motivo: 'cancelamento criado sem contato de responsável (sem nome+telefone)',
            })
          } else if (respMaeC.status === 'nao_criado' || respPaiC.status === 'nao_criado') {
            naoCasados.push({
              nome: nome,
              motivo: 'responsável do cancelamento sem par nome+telefone',
            })
          }
          const novo = new Record(colStudents)
          novo.set('team', teamId)
          novo.set('full_name', nome)
          novo.set('enrollment_year', ANO)
          novo.set('status', statusPelaObservacao(linha.observacoes))
          novo.set('grade', convC.grade || ('' + (linha.turma || '')).trim() || 'A classificar')
          novo.set('plan', planDaTurma(linha.turma))
          novo.set('shift', shiftValido(convC.shift) ? convC.shift : SHIFT_PADRAO)
          if (convC.classe) novo.set('class', convC.classe)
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
      } catch (errLinha) {
        linhasIgnoradas.push({
          linha: i + 1,
          nome: nome,
          motivo: errLinha && errLinha.message ? errLinha.message : String(errLinha),
        })
      }
    }

    // ------------------------------------------------------------------
    // Passada 3 — APURAR famílias ex-aluno (SÓ relatório — contacts NÃO TEM
    // tags; a tag "Ex-aluno" é do motor de tags automáticas, nunca daqui).
    // Família ex-aluno = TODOS os filhos 2026/2027 em status
    // transferido/desistente/concluiu (nenhum ativo).
    // ------------------------------------------------------------------
    const STATUS_SAIU = ['transferido', 'desistente', 'concluiu']
    const alunosGeral = $app.findRecordsByFilter(
      'students',
      'enrollment_year >= 2026 && enrollment_year <= 2027',
      '',
      0,
      0,
    )
    const familias = new Map() // chave → { temAtivo, temSaida, nomeResp, contatoId }
    for (const s of alunosGeral) {
      try {
        const ano = Number(s.get('enrollment_year') || 0)
        if (ano !== 2026 && ano !== 2027) continue
        const contatoId = s.getString('parent_contact') || ''
        const nomeResp = s.getString('mother_name') || s.getString('father_name') || ''
        const k = contatoId ? 'c:' + contatoId : 'n:' + normalizarNome(nomeResp)
        if (!k || k === 'n:') continue
        if (!familias.has(k))
          familias.set(k, {
            temAtivo: false,
            temSaida: false,
            nomeResp: nomeResp,
            contatoId: contatoId,
          })
        const f = familias.get(k)
        const st = s.getString('status')
        if (st === STATUS_ATIVO) f.temAtivo = true
        if (STATUS_SAIU.indexOf(st) !== -1) f.temSaida = true
        if (!f.nomeResp && nomeResp) f.nomeResp = nomeResp
        if (!f.contatoId && contatoId) f.contatoId = contatoId
      } catch (_) {
        // aluno fora do padrão não derruba a apuração
      }
    }
    const exAlunoResponsaveis = []
    familias.forEach((f, k) => {
      if (f.temAtivo || !f.temSaida) return
      let nomeExibicao = f.nomeResp
      let telefones = []
      if (f.contatoId) {
        try {
          const c = $app.findRecordById('contacts', f.contatoId)
          nomeExibicao = c.getString('canonical_name') || nomeExibicao
          telefones = lerJson(c.get('phones')) || []
        } catch (_) {
          // contato sumiu — mantém o nome do responsável do student
        }
      } else {
        const c = f.nomeResp ? contatosPorNome.get(normalizarNome(f.nomeResp)) : null
        if (c) {
          nomeExibicao = c.getString('canonical_name') || nomeExibicao
          telefones = lerJson(c.get('phones')) || []
        }
      }
      exAlunoResponsaveis.push({
        familia: k,
        responsavel: nomeExibicao || '(responsável não identificado)',
        telefone: telefones.length > 0 ? String(telefones[0]) : '',
      })
    })
    exAlunoResponsaveis.sort((a, b) => (a.responsavel || '').localeCompare(b.responsavel || ''))
    stats.ex_aluno_familias = exAlunoResponsaveis.length
    stats.ex_aluno_responsaveis = exAlunoResponsaveis

    console.log(
      'import-2026: ' +
        'alunos criados=' +
        stats.alunos_criados +
        ', atualizados=' +
        stats.alunos_atualizados +
        ', cancelamentos=' +
        stats.cancelamentos_aplicados +
        ', contatos criados=' +
        contador_contatos_criados +
        ', enriquecidos=' +
        contador_contatos_enriquecidos +
        ', ex-aluno (relatório)=' +
        exAlunoResponsaveis.length +
        ', linhas ignoradas=' +
        linhasIgnoradas.length +
        ', não casados=' +
        naoCasados.length +
        (dryRun ? ' [DRY RUN]' : ''),
    )

    stats.contatos_criados = contador_contatos_criados
    stats.contatos_enriquecidos = contador_contatos_enriquecidos
    stats.contatos_casados_por_telefone = contador_contatos_casados

    // Resposta montada campo a campo — SEM spread ({...stats} viraria
    // __spreadValues na JSVM e derrubava a carga com 500).
    const resposta = {
      ok: true,
      dry_run: dryRun,
      ano: ANO,
      alunos_criados: stats.alunos_criados,
      alunos_atualizados: stats.alunos_atualizados,
      cancelamentos_aplicados: stats.cancelamentos_aplicados,
      contatos_criados: stats.contatos_criados,
      contatos_enriquecidos: stats.contatos_enriquecidos,
      contatos_casados_por_telefone: stats.contatos_casados_por_telefone,
      linhas_ignoradas: stats.linhas_ignoradas,
      nao_casados: stats.nao_casados,
      ex_aluno_familias: stats.ex_aluno_familias,
      ex_aluno_responsaveis: stats.ex_aluno_responsaveis,
    }
    return e.json(200, resposta)
  } catch (err) {
    console.log('import-2026: ERRO: ' + (err && err.message ? err.message : err))
    return e.json(500, { ok: false, erro: err && err.message ? err.message : String(err) })
  }
})
