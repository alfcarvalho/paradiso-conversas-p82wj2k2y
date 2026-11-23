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
      const inf = t.match(/^(?:infantil|inf)\s+([ivx]+)\s*([a-z])?\b/)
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

    return e.json(200, { aplicado: aplicar, ...relatorio })
  },
  $apis.requireSuperuserAuth(),
)
