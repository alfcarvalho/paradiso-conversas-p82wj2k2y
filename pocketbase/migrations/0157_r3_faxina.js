/// <reference path="../pb_data/types.d.ts" />
// R3 — FAXINA (escrita). Ponto de retorno: backup pb_backup_..._20261204145423.zip (04/12, 24,2 MB).
// Passos (na ordem, todos idempotentes):
//  1. Notes de bolsa em 11 students (A nos 3 Barreto, B nos 8) + historico.
//  2. Excluir 12 enrollments 2027 com cópia integral em historico ANTES; nota de
//     Maria Helena (51jpuc...) copiada p/ a matrícula 2026 dela antes de excluir.
//  3. Excluir student esparso 483ryqxgox6i8s1 SÓ se nada apontar para ele (prova por leitura).
//  4. Preencher 3 matrículas canceladas de 2027, campo a campo em historico.
//  5. students.matriculas de Elisa e Italo: ["2026","2027"] → ["2026"].
//  6. school_classes: Inf III C vespertino (criar se faltar) + cruzamento das
//     matrículas 2027/2026 contra school_classes; criar só o que for provável;
//     reportar (logs) o que não pôde ser verificado sem a planilha.
// JSVM: helpers definidos DENTRO do callback (top-level falha no deploy).
migrate(
  (app) => {
    const HIST = app.findCollectionByNameOrId('historico')
    const USUARIO = 'R3 faxina (escola 04/12/2026)'

    function hist(colecao, registroId, campo, antes, novo) {
      const h = new Record(HIST)
      h.set('colecao', colecao)
      h.set('registro_id', registroId)
      h.set('campo', campo)
      if (antes !== null && antes !== undefined) h.set('valor_anterior', String(antes))
      if (novo !== null && novo !== undefined) h.set('valor_novo', String(novo))
      h.set('origem', 'manual')
      h.set('usuario', USUARIO)
      app.save(h)
      return h.id
    }

    function dump(rec, campos) {
      const o = { id: rec.id }
      for (let i = 0; i < campos.length; i++) o[campos[i]] = rec.get(campos[i])
      return JSON.stringify(o)
    }

    const CAMPOS_ENROLL = [
      'team',
      'deal',
      'student_name',
      'student_dob',
      'grade',
      'shift',
      'father_name',
      'mother_name',
      'contact_phone',
      'contact_email',
      'enrollment_type',
      'status',
      'documents_status',
      'cancellation_reason',
      'cancellation_notes',
      'risk_flags',
      'intention',
      'student',
      'enrollment_year',
      'parent_contact',
      'plan',
      'notes',
      'mother_phone',
      'father_phone',
      'etapa_ensino',
      'serie',
      'turma',
      'turno',
      'regime_1',
      'dias_regime_1',
      'regime_2',
      'dias_regime_2',
      'plano_financeiro',
      'situacao_desconto',
      'desconto_fundador',
      'desconto_irmaos',
      'desconto_adicional',
      'desconto_antecipacao',
      'desconto_total',
      'valor_matricula_escolar',
      'valor_parcela_escolar',
      'numero_parcelas',
      'alimentacao_tipo',
      'alimentacao_dias',
      'valor_parcela_alimentacao',
      'desconto_alimentacao',
      'status_matricula',
      'motivo_cancelamento',
      'data_matricula',
      'dia_vencimento',
      'responsavel_financeiro',
      'responsavel_financeiro_nome',
      'arquivada',
    ]
    const CAMPOS_STUDENT = [
      'team',
      'deal',
      'full_name',
      'date_of_birth',
      'grade',
      'class',
      'shift',
      'plan',
      'additional_meals',
      'father_name',
      'mother_name',
      'father_phone',
      'mother_phone',
      'family_email',
      'enrollment_year',
      'status',
      'notes',
      'grade_override',
      'grade_override_reason',
      'tags',
      'parents',
      'matriculas',
      'etapa_ensino',
      'regime',
      'alergias',
      'autorizados_buscar',
      'autorizados_avulsos',
      'contato_emergencia',
      'data_contrato',
      'motivo_saida',
      'cpf',
      'sexo',
    ]

    // ----------------------------------------------------------- PASSO 1: notes
    const TEXTO_A = 'Bolsa por vínculo societário (filho de sócio). Matrícula 2027 a formalizar.'
    const TEXTO_B = 'Bolsa por vínculo empregatício. Matrícula 2027 a formalizar.'
    const alunosA = ['4mzsflwiq6cf10v', 'pjrsqohpcoy1mfx', '3lue1gpv7gkewif']
    const alunosB = [
      'or1pdk054ksl0vo',
      'x1ywy2w2y2ueygj',
      '4zdd5k6le1ta94u',
      'ap1m3n28zk99893',
      'ng9hgspif5cv4fj',
      'i4kyd1tdkxi4h7o',
      'gi94n82ccee8sjv',
      'p74v5vlha3ed3ik',
    ]
    let notasGravadas = 0
    for (let i = 0; i < alunosA.length; i++) {
      try {
        const s = app.findRecordById('students', alunosA[i])
        const atual = s.getString('notes') || ''
        if (atual.indexOf(TEXTO_A) >= 0) {
          console.log('[R3][P1] já presente ' + alunosA[i])
          continue
        }
        const novo = atual ? atual + ' | ' + TEXTO_A : TEXTO_A
        s.set('notes', novo)
        app.save(s)
        const hid = hist('students', alunosA[i], 'notes', atual, novo)
        notasGravadas++
        console.log('[R3][P1] A ' + alunosA[i] + ' ' + s.getString('full_name') + ' hist=' + hid)
      } catch (err) {
        console.log('[R3][P1] ERRO ' + alunosA[i] + ': ' + err.message)
      }
    }
    for (let i = 0; i < alunosB.length; i++) {
      try {
        const s = app.findRecordById('students', alunosB[i])
        const atual = s.getString('notes') || ''
        if (atual.indexOf(TEXTO_B) >= 0) {
          console.log('[R3][P1] já presente ' + alunosB[i])
          continue
        }
        const novo = atual ? atual + ' | ' + TEXTO_B : TEXTO_B
        s.set('notes', novo)
        app.save(s)
        const hid = hist('students', alunosB[i], 'notes', atual, novo)
        notasGravadas++
        console.log('[R3][P1] B ' + alunosB[i] + ' ' + s.getString('full_name') + ' hist=' + hid)
      } catch (err) {
        console.log('[R3][P1] ERRO ' + alunosB[i] + ': ' + err.message)
      }
    }

    // ------------------------------------- PASSO 2: excluir 12 enrollments 2027
    const idsExcluir = [
      '3y6lc7wngubpq7h',
      'svqru3nrbt934ri',
      '9qvi46gn286rzue',
      'mmget0bkqh78slj',
      '6vidsdomwfw2out',
      '7jctv7obylefyof',
      '8fzt50vx7w4m6rd',
      'rzs3t8ug9qielc4',
      'w6wn6anhqzsd8ls',
      '2it6p53iu06za54',
      '36bbjmte5zm4ywl',
      '51jpuc974i8b4vy',
    ]
    const motivoExclusao = 'excluída: sem contrato assinado, decisão da escola 04/12'
    const en2026 = app.findRecordsByFilter('enrollments', 'enrollment_year = 2026', '', 1000, 0)
    let excluidas = 0
    for (let i = 0; i < idsExcluir.length; i++) {
      let rec = null
      try {
        rec = app.findRecordById('enrollments', idsExcluir[i])
      } catch (_) {
        rec = null
      }
      if (!rec) {
        console.log('[R3][P2] ' + idsExcluir[i] + ' já não existe — ignorado')
        continue
      }
      const studentId = rec.getString('student') || ''
      // Caso especial Maria Helena: copiar a nota p/ a matrícula 2026 dela ANTES da exclusão.
      if (idsExcluir[i] === '51jpuc974i8b4vy') {
        const nota = rec.getString('notes') || ''
        let m2026 = null
        for (let j = 0; j < en2026.length; j++) {
          if (en2026[j].getString('student') === studentId) {
            m2026 = en2026[j]
            break
          }
        }
        if (m2026 && nota) {
          const atual = m2026.getString('notes') || ''
          if (atual.indexOf(nota) < 0) {
            const novo = atual ? atual + ' | ' + nota : nota
            m2026.set('notes', novo)
            app.save(m2026)
            const hid = hist('enrollments', m2026.id, 'notes', atual, novo)
            console.log(
              '[R3][P2] nota de Maria Helena copiada p/ 2026 ' + m2026.id + ' hist=' + hid,
            )
          }
        } else if (!m2026) {
          console.log(
            '[R3][P2] ATENÇÃO: matrícula 2026 de student ' +
              studentId +
              ' não encontrada — nota NÃO copiada',
          )
        }
      }
      const dumpJson = dump(rec, CAMPOS_ENROLL)
      const hid = hist('enrollments', idsExcluir[i], '_registro_integral', dumpJson, motivoExclusao)
      app.delete(rec)
      excluidas++
      console.log(
        '[R3][P2] excluída ' +
          idsExcluir[i] +
          ' (' +
          rec.getString('student_name') +
          ') hist=' +
          hid,
      )
    }

    // ---------------------------------------- PASSO 3: excluir student esparso
    const ESPARSO = '483ryqxgox6i8s1'
    let aponta = []
    const todasEnroll = app.findRecordsByFilter('enrollments', 'id != ""', '', 2000, 0)
    for (let i = 0; i < todasEnroll.length; i++) {
      if (todasEnroll[i].getString('student') === ESPARSO)
        aponta.push('enrollments:' + todasEnroll[i].id)
      const rf = todasEnroll[i].get('responsavel_financeiro')
      if (rf === ESPARSO) aponta.push('enrollments(resp_fin):' + todasEnroll[i].id)
    }
    const todosStudents = app.findRecordsByFilter('students', 'id != ""', '', 2000, 0)
    for (let i = 0; i < todosStudents.length; i++) {
      const st = todosStudents[i]
      const ab = st.get('autorizados_buscar') || []
      if (String(ab).indexOf(ESPARSO) >= 0) aponta.push('students(aut_buscar):' + st.id)
      if (st.getString('contato_emergencia') === ESPARSO) aponta.push('students(emerg):' + st.id)
    }
    const todosContatos = app.findRecordsByFilter('contacts', 'id != ""', '', 2000, 0)
    for (let i = 0; i < todosContatos.length; i++) {
      const c = todosContatos[i]
      const ch = c.get('children') || []
      if (String(ch).indexOf(ESPARSO) >= 0) aponta.push('contacts(children):' + c.id)
      if (c.getString('spouse') === ESPARSO) aponta.push('contacts(spouse):' + c.id)
    }
    if (aponta.length > 0) {
      console.log('[R3][P3] NÃO EXCLUÍDO ' + ESPARSO + ' — referências: ' + aponta.join(', '))
    } else {
      let esp = null
      try {
        esp = app.findRecordById('students', ESPARSO)
      } catch (_) {
        esp = null
      }
      if (!esp) {
        console.log('[R3][P3] esparso ' + ESPARSO + ' já não existe')
      } else {
        const dumpJson = dump(esp, CAMPOS_STUDENT)
        const hid = hist(
          'students',
          ESPARSO,
          '_registro_integral',
          dumpJson,
          'duplicata esparso, canônico p74v5vlha3ed3ik',
        )
        app.delete(esp)
        console.log(
          '[R3][P3] esparso excluído ' +
            ESPARSO +
            ' hist=' +
            hid +
            ' (prova: 0 referências em enrollments/students/contacts)',
        )
      }
    }

    const classesAntes = app.findRecordsByFilter('school_classes', 'id != ""', '', 500, 0).length
    // ------------------------------- PASSO 4: preencher 3 matrículas canceladas
    function numeralDe(nome) {
      const m = String(nome || '')
        .toUpperCase()
        .match(/([IVX]+)\s*$/)
      return m ? m[1] : ''
    }
    const grades = app.findRecordsByFilter('school_grades', 'id != ""', '', 200, 0)
    function gradeInfantilPorNumeral(numeral) {
      for (let i = 0; i < grades.length; i++) {
        const n = String(grades[i].getString('name') || '').toLowerCase()
        if (n.indexOf('inf') >= 0 && numeralDe(grades[i].getString('name')) === numeral)
          return grades[i]
      }
      return null
    }
    const classes = app.findRecordsByFilter('school_classes', 'id != ""', '', 500, 0)
    function acharClasse(gradeId, letra, shift) {
      for (let i = 0; i < classes.length; i++) {
        const c = classes[i]
        if (c.getString('grade') !== gradeId) continue
        if (shift && c.getString('shift') !== shift) continue
        const n = String(c.getString('name') || '')
          .trim()
          .toUpperCase()
        if (n === letra || n === 'TURMA ' + letra) return c
      }
      return null
    }
    function acharOuCriarClasse(gradeId, letra, shift, teamId) {
      let c = acharClasse(gradeId, letra, shift)
      if (c) return { rec: c, criada: false }
      let capacidade = 0
      for (let i = 0; i < classes.length; i++) {
        if (classes[i].getString('grade') === gradeId) {
          capacidade = classes[i].getInt('capacity') || 0
          break
        }
      }
      c = new Record(app.findCollectionByNameOrId('school_classes'))
      c.set('team', teamId)
      c.set('grade', gradeId)
      c.set('name', letra)
      c.set('shift', shift)
      c.set('capacity', capacidade)
      app.save(c)
      classes.push(c)
      console.log(
        '[R3][P6] classe criada id=' +
          c.id +
          ' grade=' +
          gradeId +
          ' nome=' +
          letra +
          ' turno=' +
          shift +
          ' cap=' +
          capacidade,
      )
      return { rec: c, criada: true }
    }
    function preencherCampo(rec, campo, valor, tipo) {
      const antes = rec.get(campo)
      if (String(antes) === String(valor)) return
      rec.set(campo, valor)
      const novo = tipo === 'num' ? String(valor) : String(valor)
      const hid = hist('enrollments', rec.id, campo, antes, novo === '' ? '(vazio)' : novo)
      console.log(
        '[R3][P4] ' +
          rec.id +
          ' ' +
          campo +
          ': ' +
          String(antes) +
          ' -> ' +
          (novo === '' ? '(vazio)' : novo) +
          ' hist=' +
          hid,
      )
    }
    const fillCfg = [
      {
        id: '75fvpty25rmo7f3',
        nome: 'Isabela',
        numeral: 'V',
        letra: 'A',
        turno: 'matutino',
        regime: 'regular',
        descAd: 20,
        descTot: 20,
        valor: 1997.04,
        motivo: '',
      },
      {
        id: 'k18fchl0zihmk5c',
        nome: 'Marcos Henrique',
        numeral: 'IV',
        letra: 'A',
        turno: 'matutino',
        regime: 'semi_integral',
        descAd: 23,
        descTot: 23,
        valor: 2484.25,
        motivo: 'mudança para outra cidade',
      },
      {
        id: 'm2h7w5v950pnp80',
        nome: 'Maria Heloisa',
        numeral: 'II',
        letra: 'A',
        turno: 'matutino',
        regime: 'semi_integral',
        descAd: 15,
        descTot: 15,
        valor: 2742.36,
        motivo: 'mudança para outra cidade',
      },
    ]
    for (let i = 0; i < fillCfg.length; i++) {
      const cfg = fillCfg[i]
      let rec = null
      try {
        rec = app.findRecordById('enrollments', cfg.id)
      } catch (_) {
        rec = null
      }
      if (!rec) {
        console.log('[R3][P4] ' + cfg.id + ' não existe — pulado')
        continue
      }
      const g = gradeInfantilPorNumeral(cfg.numeral)
      if (!g) {
        console.log(
          '[R3][P4] ERRO: série infantil ' +
            cfg.numeral +
            ' não encontrada em school_grades — ' +
            cfg.id +
            ' sem serie/turma',
        )
        continue
      }
      const par = acharOuCriarClasse(g.id, cfg.letra, cfg.turno, rec.getString('team'))
      preencherCampo(rec, 'serie', g.id)
      preencherCampo(rec, 'turma', par.rec.id)
      preencherCampo(rec, 'turno', cfg.turno)
      if (cfg.regime === 'regular') {
        console.log(
          '[R3][P4] ' +
            cfg.id +
            ' regime_1 "regular" NÃO existe no select (estendido|semi_integral|integral) — deixado vazio; registrado no relatório',
        )
        const antes = rec.get('regime_1')
        if (String(antes) !== '') {
          rec.set('regime_1', '')
          hist('enrollments', rec.id, 'regime_1', antes, '(vazio — "regular" sem opção no select)')
        }
      } else {
        preencherCampo(rec, 'regime_1', cfg.regime)
      }
      preencherCampo(rec, 'plano_financeiro', 'Desconto_Padrao')
      preencherCampo(rec, 'desconto_adicional', cfg.descAd, 'num')
      preencherCampo(rec, 'desconto_total', cfg.descTot, 'num')
      preencherCampo(rec, 'valor_parcela_escolar', cfg.valor, 'num')
      preencherCampo(rec, 'status_matricula', 'cancelada')
      preencherCampo(rec, 'motivo_cancelamento', cfg.motivo)
      app.save(rec)
      console.log('[R3][P4] preenchida ' + cfg.id + ' (' + cfg.nome + ')')
    }

    // --------------------------------- PASSO 5: matriculas de Elisa e Italo
    const corrigeMatr = [
      { id: 'onjz8pyacaf8cma', nome: 'Elisa Toschi Ribeiro' },
      { id: 'pxaqzs68lzpiaqs', nome: 'Italo Moraes Levy-Oliveira' },
    ]
    for (let i = 0; i < corrigeMatr.length; i++) {
      try {
        const s = app.findRecordById('students', corrigeMatr[i].id)
        const antes = s.get('matriculas') || []
        if (String(antes).indexOf('2027') < 0) {
          console.log('[R3][P5] ' + corrigeMatr[i].id + ' já sem 2027 — ignorado')
          continue
        }
        s.set('matriculas', ['2026'])
        app.save(s)
        const hid = hist(
          'students',
          corrigeMatr[i].id,
          'matriculas',
          JSON.stringify(antes),
          '["2026"]',
        )
        console.log('[R3][P5] ' + corrigeMatr[i].nome + ' matriculas -> ["2026"] hist=' + hid)
      } catch (err) {
        console.log('[R3][P5] ERRO ' + corrigeMatr[i].id + ': ' + err.message)
      }
    }

    // ------------------------------------------------ PASSO 6: school_classes
    // (a) Inf III C vespertino — school_classes NÃO tem ano; vale para 2026 e 2027.
    const g3 = gradeInfantilPorNumeral('III')
    if (!g3) {
      console.log(
        '[R3][P6a] ERRO: série infantil III não encontrada em school_grades — Inf III C vespertino NÃO criado; reportar',
      )
    } else {
      const par = acharOuCriarClasse(g3.id, 'C', 'vespertino', g3.getString('team'))
      console.log(
        '[R3][P6a] Inf III C vespertino: id=' +
          par.rec.id +
          (par.criada ? ' (CRIADO)' : ' (já existia)') +
          ' grade=' +
          g3.getString('name'),
      )
    }
    // (b)/(c) cruzamento matrículas × school_classes — o arquivo de carga v8
    // NÃO está no projeto (docs/ tem só DESCRIÇÃO.md, REGRAS.md e deploy notes),
    // então o cruzamento é feito pelo BANCO: cada linha 2027/2026 tem
    // (serie, turma, turno) e a combinação existe se o school_class referenciado
    // existe e casa com série+turno. Linha sem turma OU apontando para classe
    // de outra série/turno = combinação faltante (letra só com a planilha).
    function cruzar(ano) {
      const rows = app.findRecordsByFilter('enrollments', 'enrollment_year = ' + ano, '', 1000, 0)
      const faltando = {}
      const divergentes = []
      let ok = 0
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]
        const turmaId = r.getString('turma') || ''
        const serieId = r.getString('serie') || '(sem série)'
        const turno = r.getString('turno') || '(sem turno)'
        let cl = null
        if (turmaId) {
          for (let j = 0; j < classes.length; j++) {
            if (classes[j].id === turmaId) {
              cl = classes[j]
              break
            }
          }
        }
        if (!cl) {
          const chave = serieId + ' + (sem turma) + ' + turno
          faltando[chave] = (faltando[chave] || 0) + 1
          continue
        }
        if (
          cl.getString('grade') !== serieId ||
          (turno !== '(sem turno)' && cl.getString('shift') !== turno)
        ) {
          divergentes.push(
            r.id +
              ' ' +
              cl.getString('name') +
              '/' +
              cl.getString('shift') +
              ' série=' +
              serieId +
              ' turno=' +
              turno,
          )
          continue
        }
        ok++
      }
      console.log(
        '[R3][P6] ' +
          ano +
          ': ' +
          rows.length +
          ' matrículas; ' +
          ok +
          ' com par (série+turma+turno) EXISTENTE em school_classes',
      )
      const chaves = Object.keys(faltando)
      if (chaves.length === 0) console.log('[R3][P6] ' + ano + ': nenhuma combinação faltante')
      for (let k = 0; k < chaves.length; k++) {
        console.log(
          '[R3][P6] ' +
            ano +
            ' FALTANTE: ' +
            chaves[k] +
            ' x' +
            faltando[chaves[k]] +
            ' — letra da turma só com a planilha v8; reportado, não inferido',
        )
      }
      if (divergentes.length > 0)
        console.log(
          '[R3][P6] ' +
            ano +
            ' DIVERGENTES (turma existe mas série/turno não casam): ' +
            divergentes.join(', '),
        )
      return { total: rows.length, ok: ok, faltando: chaves.length }
    }
    const cx27 = cruzar(2027)
    const cx26 = cruzar(2026)
    const classesDepois = app.findRecordsByFilter('school_classes', 'id != ""', '', 500, 0).length
    console.log('[R3][P6d] school_classes antes=' + classesAntes + ' depois=' + classesDepois)

    // --------------------------------------------------- estado final (logs)
    const fin2027 = app.findRecordsByFilter(
      'enrollments',
      'enrollment_year = 2027',
      '',
      1000,
      0,
    ).length
    const fin2026 = app.findRecordsByFilter(
      'enrollments',
      'enrollment_year = 2026',
      '',
      1000,
      0,
    ).length
    const finStudents = app.findRecordsByFilter('students', 'id != ""', '', 2000, 0).length
    const finContacts = app.findRecordsByFilter('contacts', 'id != ""', '', 2000, 0).length
    console.log(
      '[R3][FIM] notes=' +
        notasGravadas +
        ' excluidas=' +
        excluidas +
        ' | enrollments 2027=' +
        fin2027 +
        ' (esperado 168) 2026=' +
        fin2026 +
        ' (esperado 210)' +
        ' | students=' +
        finStudents +
        ' contacts=' +
        finContacts +
        ' school_classes=' +
        classesDepois +
        ' | cruzamento 2027 ok=' +
        cx27.ok +
        '/' +
        cx27.total +
        ' faltantes=' +
        cx27.faltando +
        ' | cruzamento 2026 ok=' +
        cx26.ok +
        '/' +
        cx26.total +
        ' faltantes=' +
        cx26.faltando,
    )
  },
  (app) => {
    // Data-only (histórico preserva tudo); down é no-op proposital.
    console.log('[R3] down: no-op (exclusões irreversíveis por design; historico guarda cópias)')
  },
)
