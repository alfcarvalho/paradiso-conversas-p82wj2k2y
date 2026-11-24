// TEMPORÁRIO — Run 7: backfill de `students.matriculas` (anos com matrícula
// conhecida) + tags de situação 2027. Fonte: base_aux_contratos_2027 (só
// leitura) + enrollment_year=2026. enrollment_year de NINGUÉM muda.
//
// GET /backend/v1/public/matriculas-2027-run7           → simulação (não grava)
// GET /backend/v1/public/matriculas-2027-run7?aplicar=1 → grava
// 2ª execução com ?aplicar=1 → zero mudanças (idempotente).
//
// Regras:
//   • todos com enrollment_year=2026 ganham "2026";
//   • os 153 contratos com student_id (situacao rematricula/novo/retorno)
//     ganham "2027" — ATENÇÃO: os contratos de Elisa Toschi Ribeiro e Italo
//     Moraes Levy-Oliveira (contraturno) ficaram SEM student_id na carga da
//     run 6, então não entram e ficam só com "2026" (sem matrícula 2027).
//   • tags (uma vez pela carga; motor automático segue desligado):
//       dois anos  → tag "rematrícula 2027" (escopo student)
//       só 2027    → tag "novo aluno 2027"  (escopo student)
//     Idempotente: nunca duplica tag já presente; tag que não bate mais com a
//     situação é removida (auto-corretiva).
//   • NÃO mexe em grade/class/shift/parents/telefones/datas/enrollments.
//
// Lógica toda inline no callback (JSVM não enxerga escopo top-level).

routerAdd(
  'GET',
  '/backend/v1/public/matriculas-2027-run7',
  (e) => {
    const aplicar = e.request.url.query().get('aplicar') === '1'
    const TEAM = '3oa9s5vp8qv4wsu'
    const TAG_REMAT = 'rematrícula 2027'
    const TAG_NOVO = 'novo aluno 2027'
    const saida = { aplicado: aplicar, fase: 'matriculas_2027' }
    try {
      const alunos = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: TEAM })

      // -------- situação a partir da lista de anos --------
      const situacaoDe = (lista) => {
        const tem26 = lista.indexOf('2026') !== -1
        const tem27 = lista.indexOf('2027') !== -1
        if (tem26 && tem27) return 'dois'
        if (tem26) return 'so2026'
        if (tem27) return 'so2027'
        return 'vazio'
      }
      const contagem = (fonte) => {
        const c = { dois: 0, so2026: 0, so2027: 0, vazio: 0 }
        for (const a of alunos) c[situacaoDe(fonte(String(a.id)))]++
        return c
      }
      const matriculasAtuais = {}
      for (const a of alunos)
        matriculasAtuais[String(a.id)] = (a.getStringSlice('matriculas') || []).map(String)
      saida.contagem_antes = contagem((id) => matriculasAtuais[id] || [])

      // -------- plano de anos por aluno --------
      const anosPorId = {}
      let backfill2026 = 0
      for (const a of alunos) {
        const sid = String(a.id)
        const lista = (matriculasAtuais[sid] || []).slice()
        if (a.getInt('enrollment_year') === 2026 && lista.indexOf('2026') === -1) {
          lista.push('2026')
          backfill2026++
        }
        anosPorId[sid] = lista
      }
      saida.backfill_2026 = backfill2026

      const contratos = $app.findRecordsByFilter('base_aux_contratos_2027', '', '', 0, 0)
      const semStudent = []
      const idsCom2027 = {}
      let contrato2027 = 0
      for (const c of contratos) {
        const sid = String(c.getString('student_id') || '').trim()
        const nome = String(c.getString('aluno') || '').trim()
        if (!sid) {
          semStudent.push(nome)
          continue
        }
        if (!anosPorId[sid]) {
          semStudent.push(nome + ' (id fora do time: ' + sid + ')')
          continue
        }
        if (anosPorId[sid].indexOf('2027') === -1) anosPorId[sid].push('2027')
        idsCom2027[sid] = true
        contrato2027++
      }
      saida.contratos = {
        lidos: contratos.length,
        com_2027: contrato2027,
        sem_student_id: semStudent,
      }

      saida.contagem_depois = contagem((id) => anosPorId[id] || [])

      // -------- gravação de matriculas (só com aplicar=1) --------
      let gravados = 0
      const iguais = (a, b) => a.length === b.length && a.every((x) => b.indexOf(x) !== -1)
      if (aplicar) {
        for (const a of alunos) {
          const sid = String(a.id)
          const atuais = matriculasAtuais[sid] || []
          if (iguais(atuais, anosPorId[sid])) continue
          a.set('matriculas', anosPorId[sid])
          $app.save(a)
          gravados++
        }
      }
      saida.alunos_gravados = gravados

      // -------- tags de situação (só com aplicar=1) --------
      let tags = null
      if (aplicar) {
        const chaveNome = (n) =>
          String(n || '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ')
        const porChave = {}
        for (const tag of $app.findRecordsByFilter('tags', '', '', 5000, 0)) {
          porChave[String(tag.getString('team') || '') + '|' + chaveNome(tag.getString('name'))] =
            String(tag.id)
        }
        const garantirTag = (nome) => {
          let id = porChave[TEAM + '|' + chaveNome(nome)]
          if (id) return id
          const coll = $app.findCollectionByNameOrId('tags')
          const rec = new Record(coll)
          rec.set('team', TEAM)
          rec.set('name', nome)
          rec.set('color', nome === TAG_REMAT ? '#16A34A' : '#2563EB')
          rec.set('scope', 'student')
          rec.set('created_by_name', 'Matrículas 2027 (carga run7)')
          rec.set('updated_by_name', 'Matrículas 2027 (carga run7)')
          rec.set('clients_count', 0)
          $app.save(rec)
          id = String(rec.id)
          porChave[TEAM + '|' + chaveNome(nome)] = id
          if (!saida.tags_criadas) saida.tags_criadas = []
          saida.tags_criadas.push(nome)
          return id
        }
        const idRemat = garantirTag(TAG_REMAT)
        const idNovo = garantirTag(TAG_NOVO)

        let tagRemat = 0
        let tagNovo = 0
        let tagRemovidas = 0
        let alunosTocados = 0
        const foraDosContratos = []
        for (const a of alunos) {
          const sid = String(a.id)
          const sit = situacaoDe(anosPorId[sid] || [])
          const atuais = (a.getStringSlice('tags') || []).map(String)
          const mantidas = []
          let mudou = false
          for (const t of atuais) {
            if (t === idRemat && sit !== 'dois') {
              mudou = true
              tagRemovidas++
              continue
            }
            if (t === idNovo && sit !== 'so2027') {
              mudou = true
              tagRemovidas++
              continue
            }
            if (t === idRemat || t === idNovo) continue // nunca duplica
            mantidas.push(t)
          }
          if (sit === 'dois' && mantidas.indexOf(idRemat) === -1) {
            mantidas.push(idRemat)
            mudou = true
            tagRemat++
          }
          if (sit === 'so2027' && mantidas.indexOf(idNovo) === -1) {
            mantidas.push(idNovo)
            mudou = true
            tagNovo++
          }
          if (!mudou) continue
          alunosTocados++
          // guarda-chuva: aluno alterado por tag que NÃO veio da base 2027 nem
          // do backfill de 2026 — só pode ser correção de tag que não batia.
          if (!idsCom2027[sid] && !(matriculasAtuais[sid] || []).length) {
            foraDosContratos.push(a.getString('full_name') + ' (' + sid + ')')
          }
          a.set('tags', mantidas)
          $app.save(a)
        }
        tags = {
          tag_rematricula_marcadas: tagRemat,
          tag_novo_marcadas: tagNovo,
          tag_removidas: tagRemovidas,
          alunos_tocados: alunosTocados,
          tocados_fora_dos_contratos_e_sem_backfill: foraDosContratos,
        }
        saida.tags = tags
      }

      saida.etapa = aplicar ? 'aplicado' : 'simulado'
      return e.json(200, saida)
    } catch (err) {
      const msg = String((err && err.message) || err)
      console.log('matriculas-2027-run7 ERRO: ' + msg)
      try {
        const coll = $app.findCollectionByNameOrId('diag_carga_tmp')
        const diag = new Record(coll)
        diag.set('fase', 'matriculas_2027')
        diag.set('ok', false)
        diag.set('http_status', 200)
        diag.set('erro', msg)
        diag.set('payload', saida)
        $app.save(diag)
      } catch (_) {}
      return e.json(200, Object.assign({}, saida, { etapa: 'erro_tratado', erro: msg }))
    }
  },
  $apis.skipSuccessActivityLog(),
)
