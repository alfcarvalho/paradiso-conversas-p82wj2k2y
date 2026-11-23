// Recarga da aba Matrícula — FONTE: coleção base_aux_matricula_2026 (base auxiliar
// carregada pelo Maestro, migration 0115). A leitura via Google Sheets (conector +
// RECARGA_SHEETS_ID/config_carga) foi REMOVIDA deste fluxo e não volta.
//
// GET /backend/v1/recarga-matriculas?aplicar=1  → grava;  sem ?aplicar=1 → só simulação.
// O relatório completo é gravado em diag_carga_tmp (payload json, fase 'recarga').
// Nenhum dado de linha da base vive no código: tudo vem da leitura viva da coleção.
// Toda a lógica fica inline no callback (callbacks do JSVM não enxergam o escopo top-level).
//
// Regras mantidas:
//   • casamento por nome normalizado (sem acento) + telefone de 8 dígitos (ignora
//     "9" e prefixos, nunca inventa DDD);
//   • parser de turma flexível: "Inf II B - Vesp" → Infantil II / B / vespertino;
//     "1º ano - Vesp" → 1º ano Fundamental / vespertino;
//   • nunca criar aluno novo; ambíguos e não-casados só entram no relatório;
//   • idempotente (2ª execução = 0 mudanças);
//   • revalidação de tags de turma com aplicar=1, mesma regra da migration 0111.

routerAdd(
  'GET',
  '/backend/v1/recarga-matriculas',
  (e) => {
    const ROMANOS = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 }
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
    // "Inf II B - Vesp" → Infantil II / B / vespertino; "1º ano - Vesp" → 1º ano Fundamental
    const interpretaTurma = (texto) => {
      const t = semAcento(texto).replace(/[º°ª]/g, 'o')
      const turno = /vesp/.test(t)
        ? 'vespertino'
        : /mat/.test(t)
          ? 'matutino'
          : /integral/.test(t)
            ? 'integral'
            : ''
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

    const aplicar = e.request.url.query().get('aplicar') === '1'
    const ANO = 2026
    const TEAM = e.request.url.query().get('team') || '3oa9s5vp8qv4wsu'
    const saida = { aplicado: aplicar, origem: 'base_aux_matricula_2026' }
    try {
      // ---------- leitura da base auxiliar (coleção, sem Google Sheets) ----------
      const linhas = $app.findRecordsByFilter('base_aux_matricula_2026', '', 'ordem', 0, 0)
      if (!linhas.length) throw new BadRequestError('base_aux_matricula_2026 vazia')

      // --- contagem ANTES (alunos do time com/sem ano preenchido) ---
      const alunos = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: TEAM })
      let comAnoAntes = 0
      for (const a of alunos) if (a.getInt('enrollment_year') > 0) comAnoAntes++
      saida.contagem = {
        alunos_time: alunos.length,
        com_ano_antes: comAnoAntes,
        sem_ano_antes: alunos.length - comAnoAntes,
      }

      // --- casamento por nome + telefone de 8 dígitos; nunca cria aluno ---
      const relatorio = {
        lidos: 0,
        casados: 0,
        atualizados: 0,
        ja_ok: 0,
        ambiguos: [],
        nao_casados: [],
        turma_nao_entendida: [],
      }
      for (const linha of linhas) {
        const nome = String(linha.getString('aluno') || '').trim()
        if (!nome) continue
        relatorio.lidos++
        const info = interpretaTurma(linha.getString('turma'))
        if (!info) {
          relatorio.turma_nao_entendida.push(nome)
          continue
        }
        const tel = [
          digitos8(linha.getString('mae_tel')),
          digitos8(linha.getString('pai_tel')),
        ].filter((x) => x)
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

      // --- tags de turma (só com aplicar=1), mesma regra da migration 0111 ---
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
          return m && ROMANOS[m[2]] ? m[1] + ' ' + ROMANOS[m[2]] : s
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

      // --- contagem DEPOIS ---
      const alunosDepois = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, {
        t: TEAM,
      })
      let comAnoDepois = 0
      for (const a of alunosDepois) if (a.getInt('enrollment_year') > 0) comAnoDepois++
      saida.contagem.com_ano_depois = comAnoDepois
      saida.contagem.sem_ano_depois = alunosDepois.length - comAnoDepois

      const resultado = Object.assign({}, saida, {
        linhas_lidas: linhas.length,
        aplicado: aplicar,
        lidos: relatorio.lidos,
        casados: relatorio.casados,
        atualizados: relatorio.atualizados,
        ja_ok: relatorio.ja_ok,
        ambiguos: relatorio.ambiguos,
        nao_casados: relatorio.nao_casados,
        turma_nao_entendida: relatorio.turma_nao_entendida,
        tags: tags,
      })
      // Relatório completo em diag_carga_tmp (não depende de o operador pegar a resposta)
      try {
        const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
        const diag = new Record(coll)
        diag.set('fase', 'recarga')
        diag.set('ok', true)
        diag.set('http_status', 200)
        diag.set('erro', '')
        diag.set('payload', resultado)
        $app.save(diag)
      } catch (errDiag) {
        console.log('recarga-matriculas: falha ao gravar diag: ' + String(errDiag))
      }
      return e.json(200, resultado)
    } catch (errGeral) {
      const msg = String((errGeral && errGeral.message) || errGeral)
      console.log('recarga-matriculas ERRO: ' + msg)
      try {
        const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
        const diag = new Record(coll)
        diag.set('fase', 'recarga')
        diag.set('ok', false)
        diag.set('http_status', 200)
        diag.set('erro', msg)
        diag.set('payload', saida)
        $app.save(diag)
      } catch (errDiag) {
        console.log('recarga-matriculas: falha ao gravar diag: ' + String(errDiag))
      }
      return e.json(200, Object.assign({}, saida, { etapa: 'erro_tratado', erro: msg }))
    }
  },
  $apis.requireSuperuserAuth(),
)
