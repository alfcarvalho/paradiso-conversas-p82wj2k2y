/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Rodada R3f — TURMAS POR ANO LETIVO. Ponto de retorno: backup
// pb_backup_..._20261204145423.zip (04/12, 24,2 MB), aprovado pela escola.
//
// Modelo aprovado: cada ano letivo tem seu conjunto de turmas; name guarda só
// a letra; série permanente; turno matutino|vespertino.
//
// O que faz (na ordem):
//  1. school_classes: adiciona ano_letivo (number), primeiro opcional.
//  2. Converte name "Turma X" -> "X" e atribui ano_letivo nos 19 registros
//     existentes (16 de 2026, 3 de 2027). Cada mudança vai ao historico.
//  3. Cria as 13 turmas de 2027 com ids explícitos (capacidade copiada da
//     turma de 2026 da mesma série). Cada campo vai ao historico.
//  4. Re-aponta as 3 matrículas canceladas de 2027 (turma), campo a campo.
//  5. Normaliza school_grades.name (mesmos ids, order, capacity, cutoff, entry_age).
//  6. Torna ano_letivo obrigatório e cria índice único
//     (team, ano_letivo, grade, name).
//
// Idempotente: cada passo confere o estado atual antes de escrever.
// JSVM: sem helpers top-level — toda lógica inline no callback.
// ============================================================================
migrate(
  (app) => {
    const HIST = app.findCollectionByNameOrId('historico')
    const USUARIO = 'R3f (escola 04/12/2026)'

    function hist(colecao, registroId, campo, antes, novo) {
      const h = new Record(HIST)
      h.set('colecao', colecao)
      h.set('registro_id', registroId)
      h.set('campo', campo)
      if (antes !== null && antes !== undefined && String(antes) !== '') {
        h.set('valor_anterior', String(antes))
      }
      if (novo !== null && novo !== undefined && String(novo) !== '') {
        h.set('valor_novo', String(novo))
      }
      h.set('origem', 'manual')
      h.set('usuario', USUARIO)
      app.save(h)
      return h.id
    }

    // ============================================ PASSO 1: campo ano_letivo
    const turmas = app.findCollectionByNameOrId('school_classes')
    if (!turmas.fields.getByName('ano_letivo')) {
      turmas.fields.add(new NumberField({ name: 'ano_letivo', required: false, onlyInt: true }))
      app.save(turmas)
      console.log('[R3f][P1] school_classes.ano_letivo criado (opcional nesta etapa)')
    }

    // ============================ PASSO 2: converter name e atribuir ano (19)
    const CONVERTER = [
      ['s1ah986kb1ylapz', 'A', 2026],
      ['8o5uo8uh4t11uu8', 'A', 2026],
      ['bioh9xnnaurrbqt', 'B', 2026],
      ['6dl8kxxb2s1b7h3', 'C', 2026],
      ['w4ygdtz0eow559m', 'A', 2026],
      ['qvv6vf3lmmci9cc', 'B', 2026],
      ['9ueg5pxq2aq1aux', 'C', 2026],
      ['ijx3la1anll78i7', 'A', 2026],
      ['rub52chtq16j990', 'B', 2026],
      ['pxthu3vb6ba2a8e', 'C', 2026],
      ['mm0swg52wn454h5', 'A', 2026],
      ['3wgbzbnmvepatyi', 'B', 2026],
      ['j50a50kvggpnmcw', 'A', 2026],
      ['wvo9cttyz600iac', 'B', 2026],
      ['hx11lq9yjf1qyer', 'A', 2026],
      ['o6zcxg321ts9i3x', 'A', 2026],
      ['zjuqj0wapz31c1y', 'A', 2027],
      ['idzd7c3d8dmnr2r', 'A', 2027],
      ['f45mg6ngbohdcf0', 'A', 2027],
    ]
    for (let i = 0; i < CONVERTER.length; i++) {
      const id = CONVERTER[i][0]
      const letra = CONVERTER[i][1]
      const ano = CONVERTER[i][2]
      let rec = null
      try {
        rec = app.findRecordById('school_classes', id)
      } catch (_) {
        rec = null
      }
      if (!rec) {
        console.log('[R3f][P2] ' + id + ' não existe — pulado')
        continue
      }
      const antesName = rec.getString('name')
      const antesAno = rec.get('ano_letivo')
      let mudou = false
      if (antesName !== letra) {
        rec.set('name', letra)
        hist('school_classes', id, 'name', antesName, letra)
        mudou = true
      }
      if (String(antesAno || '') !== String(ano)) {
        rec.set('ano_letivo', ano)
        hist('school_classes', id, 'ano_letivo', antesAno, ano)
        mudou = true
      }
      if (mudou) {
        app.save(rec)
        console.log('[R3f][P2] ' + id + ' name "' + antesName + '" -> "' + letra + '" ano ' + ano)
      }
    }

    // ================================ PASSO 3: criar as 13 turmas de 2027
    const TEAM = '3oa9s5vp8qv4wsu'
    const G_INF2 = 'uu2e3htawrceun2'
    const G_INF3 = '91ot93bll4ig32b'
    const G_INF4 = '72xbukl6g5pe5s7'
    const G_INF5 = 'wld18zx8wcdkp4m'
    const G_1ANO = 'qu0olbzvwi8kolp'
    const NOVAS = [
      ['r3f27i2am000001', G_INF2, 16, 'A', 'matutino'],
      ['r3f27i2bv000002', G_INF2, 16, 'B', 'vespertino'],
      ['r3f27i3am000003', G_INF3, 16, 'A', 'matutino'],
      ['r3f27i3bm000004', G_INF3, 16, 'B', 'matutino'],
      ['r3f27i3cv000005', G_INF3, 16, 'C', 'vespertino'],
      ['r3f27i3dv000006', G_INF3, 16, 'D', 'vespertino'],
      ['r3f27i4am000007', G_INF4, 16, 'A', 'matutino'],
      ['r3f27i4bm000008', G_INF4, 16, 'B', 'matutino'],
      ['r3f27i4cv000009', G_INF4, 16, 'C', 'vespertino'],
      ['r3f27i5am000010', G_INF5, 18, 'A', 'matutino'],
      ['r3f27i5bv000011', G_INF5, 18, 'B', 'vespertino'],
      ['r3f27f1am000012', G_1ANO, 22, 'A', 'matutino'],
      ['r3f27f1bv000013', G_1ANO, 22, 'B', 'vespertino'],
    ]
    const SERIE_NOME = {}
    SERIE_NOME[G_INF2] = 'Infantil II'
    SERIE_NOME[G_INF3] = 'Infantil III'
    SERIE_NOME[G_INF4] = 'Infantil IV'
    SERIE_NOME[G_INF5] = 'Infantil V'
    SERIE_NOME[G_1ANO] = '1º ano do Fundamental'
    for (let i = 0; i < NOVAS.length; i++) {
      const nid = NOVAS[i][0]
      let existe = null
      try {
        existe = app.findRecordById('school_classes', nid)
      } catch (_) {
        existe = null
      }
      if (existe) {
        console.log('[R3f][P3] ' + nid + ' já existe — pulado')
        continue
      }
      const rec = new Record(turmas)
      rec.set('id', nid)
      rec.set('team', TEAM)
      rec.set('grade', NOVAS[i][1])
      rec.set('capacity', NOVAS[i][2])
      rec.set('name', NOVAS[i][3])
      rec.set('shift', NOVAS[i][4])
      rec.set('ano_letivo', 2027)
      app.save(rec)
      hist('school_classes', nid, 'team', null, TEAM)
      hist('school_classes', nid, 'grade', null, NOVAS[i][1])
      hist('school_classes', nid, 'capacity', null, NOVAS[i][2])
      hist('school_classes', nid, 'name', null, NOVAS[i][3])
      hist('school_classes', nid, 'shift', null, NOVAS[i][4])
      hist('school_classes', nid, 'ano_letivo', null, 2027)
      console.log(
        '[R3f][P3] criada ' +
          nid +
          ' ' +
          SERIE_NOME[NOVAS[i][1]] +
          ' ' +
          NOVAS[i][3] +
          ' ' +
          NOVAS[i][4],
      )
    }

    // ============================= PASSO 4: re-apontar 3 matrículas de 2027
    const RE_APONTAR = [
      ['75fvpty25rmo7f3', 'r3f27i5am000010'],
      ['k18fchl0zihmk5c', 'r3f27i4am000007'],
      ['m2h7w5v950pnp80', 'r3f27i2am000001'],
    ]
    for (let i = 0; i < RE_APONTAR.length; i++) {
      const eid = RE_APONTAR[i][0]
      const alvo = RE_APONTAR[i][1]
      let mat = null
      try {
        mat = app.findRecordById('enrollments', eid)
      } catch (_) {
        mat = null
      }
      if (!mat) {
        console.log('[R3f][P4] matrícula ' + eid + ' não existe — pulado')
        continue
      }
      if (mat.getInt('enrollment_year') !== 2027) {
        console.log('[R3f][P4] ' + eid + ' não é de 2027 — pulado (nada alterado)')
        continue
      }
      const antes = mat.getString('turma')
      if (antes === alvo) {
        console.log('[R3f][P4] ' + eid + ' já aponta para ' + alvo + ' — ignorado')
        continue
      }
      mat.set('turma', alvo)
      app.save(mat)
      const hid = hist('enrollments', eid, 'turma', antes, alvo)
      console.log('[R3f][P4] ' + eid + ' turma "' + antes + '" -> "' + alvo + '" hist=' + hid)
    }

    // ================================ PASSO 5: normalizar nomes de school_grades
    const GRADES_NOME = [
      ['j2oaubp6a0ubh5y', 'Infantil I'],
      ['uu2e3htawrceun2', 'Infantil II'],
      ['91ot93bll4ig32b', 'Infantil III'],
      ['72xbukl6g5pe5s7', 'Infantil IV'],
      ['wld18zx8wcdkp4m', 'Infantil V'],
      ['qu0olbzvwi8kolp', '1º ano do Fundamental'],
      ['kwgb64n6a6hymck', '2º ano do Fundamental'],
      ['anlo2y9e1b8f7k3', '3º ano do Fundamental'],
      ['kft59ex2soxcqe7', 'Contraturno'],
    ]
    for (let i = 0; i < GRADES_NOME.length; i++) {
      const gid = GRADES_NOME[i][0]
      const alvo = GRADES_NOME[i][1]
      let g = null
      try {
        g = app.findRecordById('school_grades', gid)
      } catch (_) {
        g = null
      }
      if (!g) {
        console.log('[R3f][P5] grade ' + gid + ' não existe — pulada')
        continue
      }
      const antes = g.getString('name')
      if (antes === alvo) continue
      g.set('name', alvo)
      app.save(g)
      hist('school_grades', gid, 'name', antes, alvo)
      console.log('[R3f][P5] ' + gid + ' name "' + antes + '" -> "' + alvo + '"')
    }

    // ========== PASSO 6a: turno integral — nenhum registro usa (diagnóstico R3f)
    const campoShift = turmas.fields.getByName('shift')
    const valoresShift = []
    const shiftAtuais = campoShift.values || []
    for (let i = 0; i < shiftAtuais.length; i++) valoresShift.push(String(shiftAtuais[i]))
    if (valoresShift.indexOf('integral') >= 0) {
      campoShift.values = ['matutino', 'vespertino']
      app.save(turmas)
      console.log('[R3f][P6a] "integral" removido do select school_classes.shift')
    }

    // ========== PASSO 6: ano_letivo obrigatório + índice único (team, ano, grade, name)
    const campoAno = turmas.fields.getByName('ano_letivo')
    campoAno.required = true
    const indices = turmas.indexes || []
    let temIndice = false
    for (let i = 0; i < indices.length; i++) {
      if (String(indices[i]).indexOf('idx_school_classes_ano_unica') >= 0) temIndice = true
    }
    if (!temIndice) {
      turmas.indexes.push(
        'CREATE UNIQUE INDEX idx_school_classes_ano_unica ON school_classes (team, ano_letivo, grade, name)',
      )
    }
    app.save(turmas)
    console.log('[R3f][FIM] turmas por ano letivo aplicadas')
  },
  (app) => {
    // Down: remove o índice e o campo criados por esta migration.
    // Os nomes de turma e grades normalizados permanecem (dados já migrados).
    const turmas = app.findCollectionByNameOrId('school_classes')
    turmas.indexes = (turmas.indexes || []).filter(
      (ix) => String(ix).indexOf('idx_school_classes_ano_unica') < 0,
    )
    if (turmas.fields.getByName('ano_letivo')) turmas.fields.removeByName('ano_letivo')
    app.save(turmas)
  },
)
