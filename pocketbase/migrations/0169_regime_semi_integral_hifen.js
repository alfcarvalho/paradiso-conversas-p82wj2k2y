/// <reference path="../pb_data/types.d.ts" />

/**
 * 0169 — regime padronizado + turno com fonte única na turma.
 *
 * FAZ DUAS COISAS, UMA VEZ SÓ, PORQUE AS DUAS MEXEM NO MESMO SCHEMA:
 *   A) REGIME: define a lista definitiva de valores e migra as grafias antigas.
 *   B) TURNO:  remove de enrollments os campos shift e turno (D82).
 *
 * A) REGIME
 *    Lista definitiva, conforme a regra 5.12: regular, estendido,
 *    semi-integral, integral.
 *    Grafia a migrar: semi_integral -> semi-integral.
 *    Ordem obrigatória: aceitar o valor novo, migrar os registros, fixar a
 *    lista definitiva. Inverter isso faz o save falhar por valor inexistente.
 *
 * B) TURNO (D82)
 *    Turma é a fonte do turno. Medido em 15/12/2026: 377 matrículas com shift,
 *    zero divergência contra a turma; turno preenchido em 4. A tela de Alunos
 *    já lê somente school_classes.shift. Remover os dois campos não perde dado.
 *
 * Roda em transação: ou tudo aplica, ou nada.
 */
migrate((app) => {
  // ================= A) REGIME =================
  const CAMPOS = [
    { colecao: 'students', campo: 'regime' },
    { colecao: 'enrollments', campo: 'regime_1' },
    { colecao: 'enrollments', campo: 'regime_2' },
  ]
  const DEFINITIVO = ['regular', 'estendido', 'semi-integral', 'integral']

  // A1: aceitar o valor novo mantendo o antigo
  for (let i = 0; i < CAMPOS.length; i++) {
    const alvo = CAMPOS[i]
    const col = app.findCollectionByNameOrId(alvo.colecao)
    const f = col.fields.getByName(alvo.campo)
    if (!f) continue
    const atuais = f.values || []
    if (atuais.indexOf('semi-integral') < 0) {
      f.values = atuais.concat(['semi-integral'])
      app.save(col)
    }
  }

  // A2: migrar os registros que usam a grafia antiga
  let migrados = 0
  for (let i = 0; i < CAMPOS.length; i++) {
    const alvo = CAMPOS[i]
    const filtro = alvo.campo + " = 'semi_integral'"
    const lista = app.findRecordsByFilter(alvo.colecao, filtro, '', 0, 0)
    for (let j = 0; j < lista.length; j++) {
      lista[j].set(alvo.campo, 'semi-integral')
      app.save(lista[j])
      migrados++
    }
  }

  // A3: fixar a lista definitiva (remove semi_integral e qualquer outro valor)
  for (let i = 0; i < CAMPOS.length; i++) {
    const alvo = CAMPOS[i]
    const col = app.findCollectionByNameOrId(alvo.colecao)
    const f = col.fields.getByName(alvo.campo)
    if (!f) continue
    f.values = DEFINITIVO
    app.save(col)
  }

  // ================= B) TURNO =================
  const colEnroll = app.findCollectionByNameOrId('enrollments')
  if (colEnroll.fields.getByName('shift')) colEnroll.fields.removeByName('shift')
  if (colEnroll.fields.getByName('turno')) colEnroll.fields.removeByName('turno')
  app.save(colEnroll)

  app.log('[0169] regime migrado: ' + migrados
    + ' registro(s); shift e turno removidos de enrollments')
}, (app) => {
  // DOWN: recria os campos de turno VAZIOS e volta a grafia antiga do regime.
  // A remoção é destrutiva: os valores de shift/turno não voltam por aqui.
  const colEnroll = app.findCollectionByNameOrId('enrollments')
  if (!colEnroll.fields.getByName('shift')) {
    colEnroll.fields.add({
      name: 'shift', type: 'select', required: false, maxSelect: 1,
      values: ['matutino', 'vespertino'],
    })
  }
  if (!colEnroll.fields.getByName('turno')) {
    colEnroll.fields.add({
      name: 'turno', type: 'select', required: false, maxSelect: 1,
      values: ['matutino', 'vespertino'],
    })
  }
  app.save(colEnroll)

  const CAMPOS = [
    { colecao: 'students', campo: 'regime' },
    { colecao: 'enrollments', campo: 'regime_1' },
    { colecao: 'enrollments', campo: 'regime_2' },
  ]
  for (let i = 0; i < CAMPOS.length; i++) {
    const alvo = CAMPOS[i]
    const col = app.findCollectionByNameOrId(alvo.colecao)
    const f = col.fields.getByName(alvo.campo)
    if (!f) continue
    const atuais = f.values || []
    if (atuais.indexOf('semi_integral') < 0) {
      f.values = atuais.concat(['semi_integral'])
      app.save(col)
    }
  }
  for (let i = 0; i < CAMPOS.length; i++) {
    const alvo = CAMPOS[i]
    const filtro = alvo.campo + " = 'semi-integral'"
    const lista = app.findRecordsByFilter(alvo.colecao, filtro, '', 0, 0)
    for (let j = 0; j < lista.length; j++) {
      lista[j].set(alvo.campo, 'semi_integral')
      app.save(lista[j])
    }
  }
})
