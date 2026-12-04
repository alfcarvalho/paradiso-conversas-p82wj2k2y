/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// R2 FECHAMENTO — DIAGNÓSTICO READ-ONLY (cron de uso único, se auto-remove).
// ============================================================================
// Roda UMA vez após o deploy (cronAdd + cronRemove na 1ª execução) e imprime
// TODO o resultado no log de hooks (console.log) — fetch_url não envia headers,
// então o log é o canal de saída das rodadas de diagnóstico.
//
// NENHUMA escrita: nenhum create/update/delete, nenhuma migration. Somente
// findRecordsByFilter/findRecordById + leitura do filesystem de backups.
//
// Entregas:
//   T1 — cruzamento 180 enrollments 2027 × 173 nomes da escola (match por nome
//        normalizado do student: sem acentos, minúsculas, hífen→espaço);
//        lista os sem-par com todos os campos pedidos.
//   T2 — dono real do enrollment w6wn6anhqzsd8ls + students 4mzsflwiq6cf10v /
//        atc024fk7w14qdj + linha 75fvpty25rmo7f3.
//   T3 — avaliação (sem executar) das 4 candidatas à exclusão: relations
//        apontando para enrollments, índice único (student, enrollment_year),
//        students.matriculas, candidatos a student duplicado.
//   T4 — estado atual das 3 linhas que FICAM (Isabela/Marcos/Maria Heloisa),
//        matrículas 2026 delas, Luís Arthur, e Elisa/Italo (0 linhas em 2027?).
//   PENDÊNCIA 2 — listagem de backups (R2b pós-migration existe?).
// ============================================================================

cronAdd('r2_diag_fechamento', '* * * * *', function () {
  cronRemove('r2_diag_fechamento')
  try {
    // ------------------------------------------------ normalização (só leitura)
    const NORM = function (s) {
      let t = ('' + (s || '')).toLowerCase().trim()
      try {
        t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      } catch (_) {}
      t = t.replace(/[-.,']/g, ' ')
      t = t.replace(/\s+/g, ' ')
      return t.trim()
    }
    const campo = function (rec, f) {
      try {
        const v = rec.get(f)
        if (v === null || v === undefined) return ''
        if (Array.isArray(v)) return v.join(',')
        return String(v)
      } catch (_) {
        return ''
      }
    }

    // ------------------------------------------------ lista da escola (173)
    const LISTA_ESCOLA =
      'Agatha Chimiti Melo Lemos;Agnes Lopes Rodrigues Barroso Araújo;Agnes Maria Cardoso Machado;Alexandre Damasceno Carvalho;Alice Castelo Branco Coelho Silva;Alice Chimiti Melo Lemos;Alícia Fontenele Costa;Álvaro Lemos Spíndola Dantas;Amália Barreto Martins;Ana Clara Gonçalves Turones;Ana Luíza Linhares Melo;Anna Catarina Dias Batista;Antonella Silvério Benincasa;Antônio Barreto de Carvalho;Antônio Cardoso Guimarães dos Santos;Arthur Carvalho Pinho;Arthur Fernandes Alves Silveira;Artur Garcia Rabelo;Barbara Magalhães Lobo;Bárbara Zagonel Dobri;Beatriz Aguiar da Silva;Beatriz Portela Damasceno;Beatriz Sousa Silva Lemos Sakaguchi;Benício Campos Amorim;Benjamin Pereira Aires Viana;Bento Batista Brunale;Bento Bilésimo Hahn;Bernardo Ferreira Pires;Bernardo Fontenele Costa;Bernardo Gonzaga Carlos Purgatto;Bernardo Mendes Gaia;Bernardo Oliveira de Lima Santos;Bernardo Vieira Guiyotoku;Betina Duarte Jacob;Carlo Chaves Lucio;Carol Rodrigues da Eira;Catarina de Lima Matos;Cecília Gomes Valente;Cecília Gonçalves Turones;Cecília Lemos Spíndola Dantas;Clara de Oliveira Mito;Clara Felício Ferreira Magalhães;Clara Machado de Freitas Facchini;Clara Marinho Lagercrantz;Daniel Andrade Pereira Lago;Daniel Vieira Guiyotoku;Davi Jaborandy Rodrigues Lira;Davi Machado de Freitas Facchini;Diana Carvalho Garrido;Don Capóssoli Chagas Ribeiro;Eduardo Araújo de Oliveira;Eduardo Trindade da Costa;Ester Ferreira Pires;Francisco Batista Brunale;Francisco Salviano Gonçalves;Gabriel Nunes Silveira;Gabriel Roçadas Vellasco;Gabriel Vieira Lemos Serra;Gael Gonfio Vierkorn;Gianna Maria Sousa Pacheco Cruz Silva;Giovanna Borges Cortonesi;Giulia Roçadas Vellasco;Guilherme Zanetti Souza Pedroso;Heitor da Cunha Gomes Arêba;Heitor Pimentel Manolio;Helena Barbosa Bomtempo;Helena Barreto Jeziorny;Helena Leite Rocha;Helena Rodrigues Almeida;Helena Vieira Guiyotoku;Heloísa Marques Fidélis;Henrique Cabral Gob;Henrique de Faria Bento;Henrique Guimarães Araújo;Ian Travassos Souto;Isaac Gesteira de Asevedo;Isabella Marques Gianini;Isac Eugênio da Cunha Oliveira;Isadora dos Santos Rocha;João Inácio Ibiapina Moreira;João Paulo Athayde Miziara;João Paulo Vasconcelos Lopes;João Pedro Matos Lucas;Joaquim Carvalho Barreto;Jorge Henrique Salomão Maranhão Rodrigues Rezzo;José Barreto de Carvalho;José Fernandes Alves Silveira;José Jaime Saraiva do Nascimento;José Pedro Dias Batista;Júlia Borges Couto;Julia Brazil Bonani Coutinho;Júlia Perona Silva Sarmento de Assis;Júlia Vieira Guiyotoku;Lara Chaves de Almeida Souza Fraga;Lara Perona Silva Sarmento de Assis;Laura Aguiar da Silva;Lázaro Salviano Gonçalves;Leo Rodrigues da Eira;Leonel Duarte Rocha Alves Araujo;Letícia de Faria Bento;Letícia Ferreira de Oliveira;Liz Rodrigues da Eira;Luana Leite Rocha;Lucas do Couto Ximenes;Lucas Godinho Soares;Lucas Saraiva Ribeiro;Luís Arthur Magalhães Brandão;Luiza Bittar Horta Telles;Luiza Castelo Branco Coelho Silva;Luiza de Medeiros Colletti;Luma Carvalho Pinho;Maria Alice dos Anjos Menezes Souto;Maria Alice Garcia Palma Falcão Ferreira;Maria Cecília Cantaluppi Saugo;Maria Cecília Daher Fagotti;Maria Cecília Dantas Matos;Maria Cecília Jaborandy Rodrigues Lira;Maria das Graças Rocha Bernardes;Maria Ester Sousa Pacheco Cruz Silva;Maria Flor Daldegan Távora;Maria Flor Rodrigues de Castro;Maria Helena de Araújo Matias;Maria Helena Valeriano de Castro;Maria Júlia Torres Lopes;Maria Júlia Zorzin Quixabeira;Maria Lis Matos Lucas;Maria Marcolino Ballura;Maria Rita Cardoso Guimarães dos Santos;Maria Rosa de Lima Matos;Maria Teresa Dias Batista;Maria Teresa Pedelhes Albuquerque;Maria Vitória Ayres Monteiro;Mariah Silva Leite;Mateus Araújo de Oliveira;Mateus de Almeida Rangel;Matheus Daher Fagotti;Matteo Chaves Lucio;Matteo de Oliveira Iervolino;Miguel Barreto Martins;Miguel Nunes Silveira;Milena de Carvalho Cordeiro;Mirella de Melo Borges;Noah Gonfio Vierkorn;Paula Barreto de Carvalho;Pedro Cardoso Guimarães dos Santos;Pedro Carvalho Barreto;Rafael Andrade Pereira Lago;Rafael Borges Cortonesi;Rafael Dantas Matos;Rafael França Nascimento Rezende Lima;Rafael Jaborandy Rodrigues Lira;Rafael Oluwaseun Queiroz Amusu;Rafael Rodrigues Mendonça Vasconcelos;Rafaella Costa Portuguêz;Samira Marcolino Ballura;Samuel Pessôa Álava Maldonado;Sarah Dias Sayago;Sarah Eugênio da Cunha Oliveira;Teresa Torreão Alencar;Théo de Melo Borges;Theodoro Pedelhes Albuquerque;Tito José Bilésimo Hahn;Tomás Maria Sousa Pacheco Cruz Silva;Vicente Paulo Bernardes;Victória Chepalich de Castro Souza;Vinícius de Andrade Zagatto;Vinicius Silva Brandizzi;Vinícius Zanetti Souza Pedroso;Vitória Barros Rios;Zac Travassos Souto;Isabela Gonçalves Santos Lemos Cunha;Marcos Henrique Fernandes Salazar;Maria Heloisa Fernandes Salazar.'
    const esperados = {}
    let nEscola = 0
    const brutos = LISTA_ESCOLA.split(';')
    for (let i = 0; i < brutos.length; i++) {
      const n = NORM(brutos[i])
      if (!n) continue
      if (!esperados[n]) nEscola++
      esperados[n] = true
    }

    // ------------------------------------------------ leituras (só leitura)
    const em2027 = []
    let offset = 0
    for (let g = 0; g < 20; g++) {
      const page = $app.findRecordsByFilter(
        'enrollments',
        'enrollment_year = {:y}',
        '',
        300,
        offset,
        { y: '2027' },
      )
      for (let i = 0; i < page.length; i++) em2027.push(page[i])
      if (page.length < 300) break
      offset += 300
    }
    const students = []
    offset = 0
    for (let g = 0; g < 20; g++) {
      const page = $app.findRecordsByFilter('students', '', '', 500, offset, {})
      for (let i = 0; i < page.length; i++) students.push(page[i])
      if (page.length < 500) break
      offset += 500
    }

    const nomeDe = {}
    const telDe = {}
    const matriculasDe = {}
    const alunoPorNorma = {}
    for (let i = 0; i < students.length; i++) {
      const s = students[i]
      let nome = ''
      try {
        nome = s.getString('full_name') || ''
      } catch (_) {}
      if (!nome) {
        try {
          nome = ((s.getString('first_name') || '') + ' ' + (s.getString('last_name') || '')).trim()
        } catch (_) {}
      }
      if (!nome) {
        try {
          nome = s.getString('name') || ''
        } catch (_) {}
      }
      nomeDe[s.id] = nome
      let tel = ''
      try {
        tel = s.getString('phone') || ''
      } catch (_) {}
      if (!tel) {
        try {
          tel = campo(s, 'phones')
        } catch (_) {}
      }
      telDe[s.id] = tel
      let mat = []
      try {
        mat = s.get('matriculas') || []
      } catch (_) {}
      matriculasDe[s.id] = Array.isArray(mat) ? mat.join(',') : String(mat || '')
      const nn = NORM(nome)
      if (nn && !alunoPorNorma[nn]) alunoPorNorma[nn] = s.id
    }

    // ================================================= T1 — cruzamento 180 × 173
    let comPar = 0
    const semPar = []
    const pendentes = {}
    for (const k in esperados) pendentes[k] = true
    for (let i = 0; i < em2027.length; i++) {
      const r = em2027[i]
      const sid = campo(r, 'student')
      const nm = NORM(nomeDe[sid] || '')
      if (nm && pendentes[nm]) {
        comPar++
        delete pendentes[nm]
      } else {
        semPar.push(r)
      }
    }
    const escolaNaoAchada = []
    for (const k in pendentes) escolaNaoAchada.push(k)
    console.log(
      'R2FECH T1 RESUMO | enrollments_2027=' +
        em2027.length +
        ' | nomes_escola=' +
        nEscola +
        ' | com_par=' +
        comPar +
        ' | enrollments_sem_par=' +
        semPar.length +
        ' | escola_sem_par_no_banco=' +
        escolaNaoAchada.length,
    )
    for (let i = 0; i < semPar.length; i++) {
      const r = semPar[i]
      const sid = campo(r, 'student')
      console.log(
        'R2FECH T1 SEMPAR #' +
          (i + 1) +
          ' ' +
          JSON.stringify({
            enrollment_id: r.id,
            student_id: sid,
            nome_no_banco: nomeDe[sid] || '(student inexistente)',
            created: campo(r, 'created'),
            updated: campo(r, 'updated'),
            status_matricula: campo(r, 'status_matricula'),
            status_legado: campo(r, 'status'),
            grade: campo(r, 'grade'),
            shift: campo(r, 'shift'),
            plan: campo(r, 'plan'),
            serie: campo(r, 'serie'),
            turma: campo(r, 'turma'),
            turno: campo(r, 'turno'),
            plano_financeiro: campo(r, 'plano_financeiro'),
            valor_parcela_escolar: campo(r, 'valor_parcela_escolar'),
            numero_parcelas: campo(r, 'numero_parcelas'),
            notes: campo(r, 'notes'),
          }),
      )
    }
    for (let i = 0; i < escolaNaoAchada.length; i++) {
      console.log('R2FECH T1 ESCOLA_SEM_PAR_NO_BANCO ' + (i + 1) + ': ' + escolaNaoAchada[i])
    }

    // ================================================= T2 — colisão de id
    const detalheEnrollment = function (id) {
      try {
        const r = $app.findRecordById('enrollments', id)
        const sid = campo(r, 'student')
        return {
          id: r.id,
          student_id: sid,
          nome_student: nomeDe[sid] || '(fora do dump — ler direto)',
          enrollment_year: campo(r, 'enrollment_year'),
          status_matricula: campo(r, 'status_matricula'),
          motivo_cancelamento: campo(r, 'motivo_cancelamento'),
          created: campo(r, 'created'),
          updated: campo(r, 'updated'),
        }
      } catch (err) {
        return { id: id, erro: err.message }
      }
    }
    const detalheStudent = function (id) {
      try {
        const s = $app.findRecordById('students', id)
        let tel = ''
        try {
          tel = s.getString('phone') || ''
        } catch (_) {}
        return {
          id: id,
          nome: nomeDe[id] !== undefined ? nomeDe[id] : campo(s, 'full_name'),
          telefone: tel,
          matriculas: matriculasDe[id] !== undefined ? matriculasDe[id] : campo(s, 'matriculas'),
          created: campo(s, 'created'),
        }
      } catch (err) {
        return { id: id, erro: err.message }
      }
    }
    console.log(
      'R2FECH T2 w6wn6anhqzsd8ls = ' + JSON.stringify(detalheEnrollment('w6wn6anhqzsd8ls')),
    )
    console.log(
      'R2FECH T2 75fvpty25rmo7f3 = ' + JSON.stringify(detalheEnrollment('75fvpty25rmo7f3')),
    )
    console.log(
      'R2FECH T2 student 4mzsflwiq6cf10v = ' + JSON.stringify(detalheStudent('4mzsflwiq6cf10v')),
    )
    console.log(
      'R2FECH T2 student atc024fk7w14qdj = ' + JSON.stringify(detalheStudent('atc024fk7w14qdj')),
    )

    // ================================================= T3 — candidatas à exclusão
    const candNomes = [
      'Antônio Barreto de Carvalho',
      'José Barreto de Carvalho',
      'Paula Barreto de Carvalho',
      'Maria Helena de Araújo Matias',
    ]
    // a) collections com relation → enrollments (schema REAL, ao vivo)
    let enrollmentsId = ''
    try {
      enrollmentsId = $app.findCollectionByNameOrId('enrollments').id
    } catch (_) {}
    const nomesColecoes = [
      'students',
      'contacts',
      'deals',
      'deal_children',
      'founding_families',
      'whatsapp_conversations',
      'historico',
      'school_grades',
      'school_classes',
      'team_members',
      'teams',
      'invitations',
      'users',
      'enrollments',
      'activities',
      'notifications',
      'templates',
      'whatsapp_configs',
      'settings',
      'tags',
      'school_shifts',
      'stages',
    ]
    const relationsParaEnrollments = {}
    for (let c = 0; c < nomesColecoes.length; c++) {
      try {
        const col = $app.findCollectionByNameOrId(nomesColecoes[c])
        const flds = col.fields ? (col.fields.list ? col.fields.list() : []) : []
        for (let f = 0; f < flds.length; f++) {
          let ft = ''
          let fid = ''
          try {
            ft = String(flds[f].type || '')
          } catch (_) {}
          try {
            fid = String(flds[f].collectionId || '')
          } catch (_) {}
          if (ft === 'relation' && fid && fid === enrollmentsId) {
            relationsParaEnrollments[nomesColecoes[c] + '.' + (flds[f].name || '')] = true
          }
        }
      } catch (_) {}
    }
    console.log('R2FECH T3a RELATIONS→ENROLLMENTS ' + JSON.stringify(relationsParaEnrollments))

    // b) índice único (student, enrollment_year) — leitura do schema real
    let indiceUnico = null
    try {
      const col = $app.findCollectionByNameOrId('enrollments')
      const idx = col.indexes || []
      for (let i = 0; i < idx.length; i++) {
        if (
          String(idx[i]).indexOf('student') >= 0 &&
          String(idx[i]).indexOf('enrollment_year') >= 0
        ) {
          indiceUnico = String(idx[i])
        }
      }
    } catch (_) {}
    console.log('R2FECH T3b INDICE_UNICO ' + JSON.stringify(indiceUnico))

    // c) + d) por candidata: enrollment 2027, matriculas, duplicatas de student
    for (let i = 0; i < candNomes.length; i++) {
      const nn = NORM(candNomes[i])
      const sid = alunoPorNorma[nn] || ''
      let enr = null
      if (sid) {
        try {
          const achados = $app.findRecordsByFilter(
            'enrollments',
            'enrollment_year = {:y} && student = {:s}',
            '',
            5,
            0,
            { y: '2027', s: sid },
          )
          if (achados.length > 0) enr = achados[0]
        } catch (errE) {
          console.log('R2FECH T3 filtro falhou p/ ' + candNomes[i] + ': ' + errE.message)
        }
      }
      console.log(
        'R2FECH T3c CANDIDATA "' +
          candNomes[i] +
          '" ' +
          JSON.stringify({
            student_id: sid,
            student_created: sid ? campo($app.findRecordById('students', sid), 'created') : '',
            telefone: sid ? telDe[sid] || '' : '',
            matriculas: sid ? matriculasDe[sid] || '' : '',
            enrollment_2027: enr
              ? {
                  id: enr.id,
                  status_matricula: campo(enr, 'status_matricula'),
                  status: campo(enr, 'status'),
                  created: campo(enr, 'created'),
                }
              : 'NENHUMA linha 2027 encontrada',
          }),
      )
      // d) duplicatas: outros students com sobrenome igual OU telefone igual
      if (!sid) continue
      const partes = nn.split(' ')
      const ultimo = partes.length > 1 ? partes[partes.length - 1] : ''
      const telCand = (telDe[sid] || '').replace(/\D/g, '').slice(-8)
      const dupes = []
      for (let j = 0; j < students.length; j++) {
        const s2 = students[j]
        if (s2.id === sid) continue
        const n2 = NORM(nomeDe[s2.id] || '')
        if (!n2) continue
        const p2 = n2.split(' ')
        const u2 = p2.length > 1 ? p2[p2.length - 1] : ''
        const tel2 = (telDe[s2.id] || '').replace(/\D/g, '').slice(-8)
        const mesmoSobrenome = ultimo && u2 === ultimo
        const mesmoTel = telCand && tel2 && telCand === tel2
        if (mesmoSobrenome || mesmoTel) {
          dupes.push({
            id: s2.id,
            nome: nomeDe[s2.id],
            created: campo(s2, 'created'),
            telefone: telDe[s2.id] || '',
            mesmo_sobrenome: mesmoSobrenome,
            mesmo_telefone: mesmoTel,
          })
        }
      }
      for (let d = 0; d < dupes.length; d++) {
        console.log('R2FECH T3d DUPLICA? de "' + candNomes[i] + '" → ' + JSON.stringify(dupes[d]))
      }
      if (dupes.length === 0)
        console.log('R2FECH T3d DUPLICATAS de "' + candNomes[i] + '": nenhuma')
    }

    // ================================================= T4 — o que FICA
    const ficam = [
      { id: '75fvpty25rmo7f3', quem: 'Isabela Gonçalves Santos Lemos Cunha' },
      { id: 'k18fchl0zihmk5c', quem: 'Marcos Henrique Fernandes Salazar' },
      { id: 'm2h7w5v950pnp80', quem: 'Maria Heloisa Fernandes Salazar' },
    ]
    for (let i = 0; i < ficam.length; i++) {
      try {
        const r = $app.findRecordById('enrollments', ficam[i].id)
        const sid = campo(r, 'student')
        const det = {
          quem: ficam[i].quem,
          enrollment_id: r.id,
          student_id: sid,
          nome_student: nomeDe[sid] || '',
          enrollment_year: campo(r, 'enrollment_year'),
          status_matricula: campo(r, 'status_matricula'),
          motivo_cancelamento: campo(r, 'motivo_cancelamento'),
          serie: campo(r, 'serie'),
          turma: campo(r, 'turma'),
          plano_financeiro: campo(r, 'plano_financeiro'),
          valor_parcela_escolar: campo(r, 'valor_parcela_escolar'),
          numero_parcelas: campo(r, 'numero_parcelas'),
          notes: campo(r, 'notes'),
        }
        console.log('R2FECH T4 FICA ' + JSON.stringify(det))
        // matrícula 2026 do mesmo student (se o id vier do dump, senão lê aluno)
        let sidOk = sid
        if (!nomeDe[sid]) {
          try {
            const s = $app.findRecordById('students', sid)
            sidOk = s.id
          } catch (_) {
            sidOk = ''
          }
        }
        if (sidOk) {
          try {
            const e26 = $app.findRecordsByFilter(
              'enrollments',
              'enrollment_year = {:y} && student = {:s}',
              '',
              5,
              0,
              { y: '2026', s: sidOk },
            )
            const lista26 = []
            for (let k = 0; k < e26.length; k++) {
              lista26.push({
                id: e26[k].id,
                status_matricula: campo(e26[k], 'status_matricula'),
                status: campo(e26[k], 'status'),
              })
            }
            console.log(
              'R2FECH T4 ' +
                ficam[i].quem +
                ' matriculas_2026=' +
                JSON.stringify(lista26) +
                ' students.matriculas=' +
                (matriculasDe[sidOk] !== undefined ? matriculasDe[sidOk] : ''),
            )
          } catch (err26) {
            console.log('R2FECH T4 erro 2026 de ' + ficam[i].quem + ': ' + err26.message)
          }
        }
      } catch (err) {
        console.log('R2FECH T4 ERRO ' + ficam[i].quem + ' (' + ficam[i].id + '): ' + err.message)
      }
    }
    // Luís Arthur Magalhães Brandão
    try {
      const la = alunoPorNorma[NORM('Luís Arthur Magalhães Brandão')] || ''
      if (la) {
        const e27 = $app.findRecordsByFilter(
          'enrollments',
          'enrollment_year = {:y} && student = {:s}',
          '',
          5,
          0,
          { y: '2027', s: la },
        )
        const det =
          e27.length > 0
            ? {
                id: e27[0].id,
                status_matricula: campo(e27[0], 'status_matricula'),
                status: campo(e27[0], 'status'),
              }
            : 'NENHUMA'
        console.log('R2FECH T4 LUIS_ARTHUR student=' + la + ' linha_2027=' + JSON.stringify(det))
      } else {
        console.log('R2FECH T4 LUIS_ARTHUR student não encontrado por nome')
      }
    } catch (errL) {
      console.log('R2FECH T4 LUIS_ARTHUR erro: ' + errL.message)
    }
    // Elisa Toschi Ribeiro e Italo Moraes Levy-Oliveira
    const elisaItalo = ['Elisa Toschi Ribeiro', 'Italo Moraes Levy-Oliveira']
    for (let i = 0; i < elisaItalo.length; i++) {
      try {
        const sid = alunoPorNorma[NORM(elisaItalo[i])] || ''
        if (!sid) {
          console.log('R2FECH T4 ' + elisaItalo[i] + ': student NÃO encontrado por nome')
          continue
        }
        const todas = $app.findRecordsByFilter('enrollments', 'student = {:s}', '', 20, 0, {
          s: sid,
        })
        const linhas = []
        for (let k = 0; k < todas.length; k++) {
          linhas.push({
            id: todas[k].id,
            ano: campo(todas[k], 'enrollment_year'),
            status_matricula: campo(todas[k], 'status_matricula'),
          })
        }
        console.log(
          'R2FECH T4 ' +
            elisaItalo[i] +
            ' student=' +
            sid +
            ' matriculas_campo=' +
            (matriculasDe[sid] !== undefined ? matriculasDe[sid] : '') +
            ' linhas_enrollments=' +
            JSON.stringify(linhas),
        )
      } catch (errE) {
        console.log('R2FECH T4 ' + elisaItalo[i] + ' erro: ' + errE.message)
      }
    }

    // ============================================ PENDÊNCIA 2 — backups (R2b?)
    try {
      const fsys = $app.newBackupsFilesystem()
      try {
        const itens = fsys.list()
        let maisRecente = ''
        let tamRecente = 0
        let modRecente = ''
        const lista = []
        for (let i = 0; i < itens.length; i++) {
          const nm = String(itens[i].key || '')
          if (nm.indexOf('.zip') < 0) continue
          lista.push({
            arquivo: nm,
            tamanho_bytes: Number(itens[i].size || 0),
            modificado: String(itens[i].modTime || ''),
          })
          if (nm > maisRecente) {
            maisRecente = nm
            tamRecente = Number(itens[i].size || 0)
            modRecente = String(itens[i].modTime || '')
          }
        }
        lista.sort(function (a, b) {
          return a.arquivo < b.arquivo ? 1 : -1
        })
        for (let i = 0; i < lista.length; i++) {
          console.log('R2FECH BACKUP ' + JSON.stringify(lista[i]))
        }
        console.log(
          'R2FECH BACKUP MAIS_RECENTE=' +
            maisRecente +
            ' tamanho=' +
            tamRecente +
            ' modificado=' +
            modRecente +
            ' (R2b pós-migration 0156 existe se data > 03/12 ~15:30Z)',
        )
      } finally {
        try {
          fsys.close()
        } catch (_) {}
      }
    } catch (errB) {
      console.log('R2FECH BACKUP ERRO: ' + errB.message)
    }

    // -------------------------------- T1b — detalhes completos dos SEM-PAR
    for (let i = 0; i < semPar.length; i++) {
      const r = semPar[i]
      const sid = campo(r, 'student')
      console.log(
        'R2FECH T1b DETALHE ' +
          (i + 1) +
          '/ enrollment=' +
          r.id +
          ' student=' +
          sid +
          ' nome=' +
          (nomeDe[sid] || '?'),
      )
      console.log(
        'R2FECH T1b CRIADOS ' +
          r.id +
          ' | created=' +
          campo(r, 'created') +
          ' | updated=' +
          campo(r, 'updated'),
      )
      console.log(
        'R2FECH T1b STATUS ' +
          r.id +
          ' | status_matricula=[' +
          campo(r, 'status_matricula') +
          '] status_legado=[' +
          campo(r, 'status') +
          ']',
      )
      console.log(
        'R2FECH T1b GRADE ' +
          r.id +
          ' | grade=[' +
          campo(r, 'grade') +
          '] shift=[' +
          campo(r, 'shift') +
          '] plan=[' +
          campo(r, 'plan') +
          ']',
      )
      console.log(
        'R2FECH T1b NOVOS ' +
          r.id +
          ' | serie=[' +
          campo(r, 'serie') +
          '] turma=[' +
          campo(r, 'turma') +
          '] turno=[' +
          campo(r, 'turno') +
          ']',
      )
      console.log(
        'R2FECH T1b FIN ' +
          r.id +
          ' | plano_fin=[' +
          campo(r, 'plano_financeiro') +
          '] valor_parcela=[' +
          campo(r, 'valor_parcela_escolar') +
          '] n_parcelas=[' +
          campo(r, 'numero_parcelas') +
          ']',
      )
      console.log('R2FECH T1b NOTES ' + r.id + ' | notes=[' + campo(r, 'notes') + ']')
    }
    console.log('R2FECH FIM — diagnóstico concluído (nenhuma escrita executada).')
  } catch (err) {
    console.log('R2FECH ERRO FATAL: ' + (err.message || String(err)))
  }
})
