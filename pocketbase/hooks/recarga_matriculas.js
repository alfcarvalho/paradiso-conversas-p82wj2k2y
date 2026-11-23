// Recarga da aba Matrícula a partir da planilha enviada no request (multipart, campo "arquivo").
// Os dados da planilha NUNCA ficam no código: são lidos do upload e gravados em students.
// Uso: POST /backend/v1/recarga-matriculas?aplicar=1  (sem aplicar=1 é simulação)

routerAdd(
  'POST',
  '/backend/v1/recarga-matriculas',
  (e) => {
    const files = e.findUploadedFiles('arquivo')
    if (!files || files.length === 0) throw new BadRequestError('envie a planilha no campo arquivo')
    const aplicar = e.request.url.query().get('aplicar') === '1'
    const ANO = 2026
    const TEAM = e.request.url.query().get('team') || '3oa9s5vp8qv4wsu'

    const semAcento = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/[áàâã]/g, 'a')
        .replace(/[éê]/g, 'e')
        .replace(/[íî]/g, 'i')
        .replace(/[óôõ]/g, 'o')
        .replace(/[úû]/g, 'u')
        .replace(/ç/g, 'c')
        .replace(/\s+/g, ' ')
        .trim()
    const digitos8 = (s) => {
      const d = String(s || '').replace(/\D/g, '')
      return d.length >= 8 ? d.slice(-8) : ''
    }

    const { markdown } = $documents.toMarkdown({ file: files[0] })
    // Primeira tabela = aba Matrícula; cabeçalho é a linha que contém "Nome Completo".
    const linhas = markdown
      .split('\n')
      .filter((l) => l.trim().startsWith('|'))
      .map((l) =>
        l
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim()),
      )
    const iCab = linhas.findIndex((c) => c.some((x) => semAcento(x) === 'nome completo'))
    if (iCab < 0)
      throw new BadRequestError("cabeçalho 'Nome Completo' não encontrado na primeira aba")
    const cab = linhas[iCab]
    const iNome = cab.findIndex((x) => semAcento(x) === 'nome completo')
    const telIdx = []
    cab.forEach((x, i) => {
      if (semAcento(x) === 'telefone') telIdx.push(i)
    })
    const iTurma = iNome + 1

    // Turma -> série, letra e turno. Ex.: "Inf II B - Vesp", "Inf V - Mat", "1º ano - Mat"
    const ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 }
    const interpretaTurma = (texto) => {
      const t = semAcento(texto).replace(/[º°ª]/g, 'o')
      const turno = /vesp/.test(t)
        ? 'vespertino'
        : /mat/.test(t)
          ? 'matutino'
          : /integral/.test(t)
            ? 'integral'
            : ''
      // letra da turma só vem depois de " - " ou espaço e não pode ser início do turno ("vesp")
      const inf = t.match(/^(?:infantil|inf)\s+([ivx]+)(?:\s*[-\s]\s*([a-z])(?![a-z]))?/)
      if (inf && ROMANOS[inf[1]]) {
        return {
          grade: 'Infantil ' + inf[1].toUpperCase(),
          classe: (inf[2] || '').toUpperCase(),
          shift: turno,
        }
      }
      const fund = t.match(/^(\d)o?\s*ano/)
      if (fund) return { grade: fund[1] + 'º ano Fundamental', classe: '', shift: turno }
      return null
    }

    const alunos = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: TEAM })
    const relatorio = {
      lidos: 0,
      casados: 0,
      atualizados: 0,
      ja_ok: 0,
      ambiguos: [],
      nao_casados: [],
      turma_nao_entendida: [],
    }

    for (let i = iCab + 1; i < linhas.length; i++) {
      const c = linhas[i]
      const nome = c[iNome] || ''
      if (!nome) continue
      relatorio.lidos++
      const info = interpretaTurma(c[iTurma])
      if (!info) {
        relatorio.turma_nao_entendida.push(nome)
        continue
      }
      const tel = [digitos8(c[telIdx[0]]), digitos8(c[telIdx[1]])].filter((x) => x)
      const nomeK = semAcento(nome)
      const cand = alunos.filter((a) => {
        if (semAcento(a.getString('full_name')) !== nomeK) return false
        const telsAluno = [a.getString('mother_phone'), a.getString('father_phone')]
          .map(digitos8)
          .filter((x) => x)
        return tel.length === 0 || tel.some((t) => telsAluno.indexOf(t) >= 0)
      })
      if (cand.length === 0) {
        relatorio.nao_casados.push(nome)
        continue
      }
      if (cand.length > 1) {
        relatorio.ambiguos.push(nome)
        continue
      }
      relatorio.casados++
      const a = cand[0]
      const mudou =
        a.getInt('enrollment_year') !== ANO ||
        a.getString('grade') !== info.grade ||
        a.getString('class') !== info.classe ||
        a.getString('shift') !== info.shift
      if (!mudou) {
        relatorio.ja_ok++
        continue
      }
      if (aplicar) {
        a.set('enrollment_year', ANO)
        a.set('grade', info.grade)
        a.set('class', info.classe)
        if (info.shift) a.set('shift', info.shift)
        $app.save(a)
      }
      relatorio.atualizados++
    }

    // Revalidação das tags de turma (só após aplicar=1). Mesma regra da migration 0111:
    // garante a tag da série+turma atual e remove tags de turma antigas do próprio aluno.
    let tags = null
    if (aplicar) {
      const chaveNome = (n) =>
        String(n || '')
          .trim()
          .toLowerCase()
          .replace(/\s+/g, ' ')
      const romanoParaNum = (grade) => {
        const s = String(grade || '')
          .trim()
          .toLowerCase()
          .replace(/\s+/g, ' ')
        const m = s.match(/^(.*\S)\s+([ivx]+)$/)
        const R = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 }
        return m && R[m[2]] ? m[1] + ' ' + R[m[2]] : s
      }
      const porChave = {}
      const infoPorId = {}
      for (const tag of $app.findRecordsByFilter('tags', '', '', 5000, 0)) {
        const id = String(tag.id)
        const scope = String(tag.getString('scope') || 'both')
        const nome = chaveNome(tag.getString('name'))
        infoPorId[id] = { scope: scope, nome: nome }
        porChave[String(tag.getString('team') || '') + '|' + nome] = { id: id, scope: scope }
      }
      const tagsCriadas = []
      const tagsRemovidas = []
      let alterados = 0
      const alunosAtuais = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, {
        t: TEAM,
      })
      for (const aluno of alunosAtuais) {
        const serie = romanoParaNum(aluno.getString('grade'))
        const turno = String(aluno.getString('shift') || '')
          .trim()
          .toLowerCase()
        if (!serie || !turno) continue
        const letra = String(aluno.getString('class') || '')
          .trim()
          .toLowerCase()
        const candidatos = []
        if (letra) candidatos.push(serie + '-' + letra + ' (' + turno + ')')
        candidatos.push(serie + ' (' + turno + ')')
        let tagId = null
        for (const nomeCand of candidatos) {
          const achou = porChave[TEAM + '|' + chaveNome(nomeCand)]
          if (achou && achou.scope !== 'contact') {
            tagId = achou.id
            break
          }
        }
        if (!tagId) {
          const coll = $app.findCollectionByNameOrId('tags')
          const rec = new Record(coll)
          rec.set('team', TEAM)
          rec.set('name', candidatos[0])
          rec.set('color', '#64748B')
          rec.set('scope', 'student')
          rec.set('created_by_name', 'Recarga matrículas')
          rec.set('updated_by_name', 'Recarga matrículas')
          rec.set('clients_count', 0)
          $app.save(rec)
          tagId = String(rec.id)
          infoPorId[tagId] = { scope: 'student', nome: candidatos[0] }
          porChave[TEAM + '|' + candidatos[0]] = { id: tagId, scope: 'student' }
          tagsCriadas.push(candidatos[0])
        }
        const atuais = (aluno.getStringSlice('tags') || []).map((t) => String(t))
        const mantidas = []
        let mudou = false
        for (const id of atuais) {
          const info = infoPorId[id]
          const turmaErrada =
            info &&
            (info.scope === 'student' || info.scope === 'both') &&
            /^(infantil \d|\d+\s*[º°o]\s*ano)/.test(info.nome) &&
            /\((matutino|vespertino|integral)\)$/.test(info.nome) &&
            id !== tagId
          if (turmaErrada) {
            mudou = true
            tagsRemovidas.push(aluno.getString('full_name') + ' ← ' + info.nome)
            continue
          }
          mantidas.push(id)
        }
        if (mantidas.indexOf(tagId) === -1) {
          mantidas.push(tagId)
          mudou = true
        }
        if (mudou) {
          aluno.set('tags', mantidas)
          $app.save(aluno)
          alterados++
        }
      }
      tags = {
        students_alterados: alterados,
        tags_criadas: tagsCriadas,
        tags_removidas: tagsRemovidas,
      }
    }

    return e.json(200, { aplicado: aplicar, ...relatorio, tags: tags })
  },
  $apis.requireSuperuserAuth(),
)
