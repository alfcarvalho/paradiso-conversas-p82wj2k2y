/// <reference path="../pb_data/types.d.ts" />

/**
 * 0169 — regime: semi_integral vira semi-integral.
 *
 * A norma do português vigente escreve com hífen. O valor antigo foi gravado
 * pela 0155 com underscore e está no select de três campos.
 *
 * ORDEM OBRIGATÓRIA (três passos, não dois):
 *   1. ACRESCENTA 'semi-integral' à lista de valores, mantendo o antigo.
 *      Sem isso, gravar o valor novo num select que não o conhece devolve 400.
 *   2. MIGRA os registros que têm a grafia antiga.
 *   3. SÓ ENTÃO REMOVE 'semi_integral' da lista.
 *
 * Idempotente: rodar de novo em base já migrada não altera nada.
 */
migrate(
  (app) => {
    const CAMPOS = [
      { colecao: 'students', campo: 'regime' },
      { colecao: 'enrollments', campo: 'regime_1' },
      { colecao: 'enrollments', campo: 'regime_2' },
    ]

    // ---------- PASSO 1: aceitar as duas grafias ----------
    for (let i = 0; i < CAMPOS.length; i++) {
      const alvo = CAMPOS[i]
      app.log('[0169] passo 1 ' + alvo.colecao + '.' + alvo.campo)
      const col = app.findCollectionByNameOrId(alvo.colecao)
      const f = col.fields.getByName(alvo.campo)
      if (!f) continue
      const atuais = f.values || []
      if (atuais.indexOf('semi-integral') < 0) {
        f.values = atuais.concat(['semi-integral'])
        app.save(col)
      }
    }

    // ---------- PASSO 2: migrar os registros ----------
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

    // ---------- PASSO 3: remover a grafia antiga do select ----------
    for (let i = 0; i < CAMPOS.length; i++) {
      const alvo = CAMPOS[i]
      const col = app.findCollectionByNameOrId(alvo.colecao)
      const f = col.fields.getByName(alvo.campo)
      if (!f) continue
      const atuais = f.values || []
      const novas = []
      for (let j = 0; j < atuais.length; j++) {
        if (atuais[j] !== 'semi_integral') novas.push(atuais[j])
      }
      if (novas.length !== atuais.length) {
        f.values = novas
        app.save(col)
      }
    }

    app.log('[0169] concluido. Registros migrados: ' + migrados)
  },
  (app) => {
    // DOWN: volta a grafia antiga nos registros e no select.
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

    for (let i = 0; i < CAMPOS.length; i++) {
      const alvo = CAMPOS[i]
      const col = app.findCollectionByNameOrId(alvo.colecao)
      const f = col.fields.getByName(alvo.campo)
      if (!f) continue
      const atuais = f.values || []
      const novas = []
      for (let j = 0; j < atuais.length; j++) {
        if (atuais[j] !== 'semi-integral') novas.push(atuais[j])
      }
      if (novas.length !== atuais.length) {
        f.values = novas
        app.save(col)
      }
    }
  },
)
