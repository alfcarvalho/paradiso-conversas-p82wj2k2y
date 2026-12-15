/// <reference path="../pb_data/types.d.ts" />

/**
 * 0169 — regime padronizado + turno com fonte única na turma.
 *
 * DUAS MUDANÇAS DE SCHEMA, UMA VEZ SÓ:
 *   A) REGIME: lista definitiva + migração da grafia semi_integral.
 *   B) TURNO:  remove de enrollments os campos shift e turno (D82).
 *
 * SEM app.log: esta versão do runtime não expõe esse membro em migrations.
 *
 * SEM FILTRO NA GRAMÁTICA DO POCKETBASE sobre campo de vocabulário.
 *   Os registros são lidos com o filtro "id != ''" (id sempre existe) e o
 *   valor é comparado em JavaScript. Campo ausente não gera erro: getString
 *   devolve vazio e nada é migrado.
 *
 * ORDEM DO REGIME (obrigatória):
 *   A1 aceitar o valor novo -> A2 migrar registros -> A3 fixar lista definitiva.
 *   Gravar antes de aceitar devolve 400; fixar antes de migrar deixa registro
 *   apontando para valor inexistente.
 *
 * Roda em transação: ou tudo aplica, ou nada.
 */
migrate(
  (app) => {
    const CAMPOS = [
      { colecao: 'students', campo: 'regime' },
      { colecao: 'enrollments', campo: 'regime_1' },
      { colecao: 'enrollments', campo: 'regime_2' },
    ]
    const DEFINITIVO = ['regular', 'estendido', 'semi-integral', 'integral']

    // ---------- A1: aceitar 'semi-integral' mantendo o valor antigo ----------
    for (let i = 0; i < CAMPOS.length; i++) {
      const alvo = CAMPOS[i]
      const col = app.findCollectionByNameOrId(alvo.colecao)
      if (!col) continue
      const f = col.fields.getByName(alvo.campo)
      if (!f) continue
      const atuais = f.values || []
      if (atuais.indexOf('semi-integral') < 0) {
        f.values = atuais.concat(['semi-integral'])
        app.save(col)
      }
    }

    // ---------- A2: migrar os registros, sem filtro de vocabulário ----------
    for (let i = 0; i < CAMPOS.length; i++) {
      const alvo = CAMPOS[i]
      const col = app.findCollectionByNameOrId(alvo.colecao)
      if (!col) continue
      if (!col.fields.getByName(alvo.campo)) continue
      const lista = app.findRecordsByFilter(col, "id != ''", '', 0, 0)
      for (let j = 0; j < lista.length; j++) {
        const rec = lista[j]
        if (rec.getString(alvo.campo) === 'semi_integral') {
          rec.set(alvo.campo, 'semi-integral')
          app.save(rec)
        }
      }
    }

    // ---------- A3: fixar a lista definitiva ----------
    for (let i = 0; i < CAMPOS.length; i++) {
      const alvo = CAMPOS[i]
      const col = app.findCollectionByNameOrId(alvo.colecao)
      if (!col) continue
      const f = col.fields.getByName(alvo.campo)
      if (!f) continue
      f.values = DEFINITIVO
      app.save(col)
    }

    // ---------- B) TURNO: remover a duplicação ----------
    const colEnroll = app.findCollectionByNameOrId('enrollments')
    if (colEnroll.fields.getByName('shift')) colEnroll.fields.removeByName('shift')
    if (colEnroll.fields.getByName('turno')) colEnroll.fields.removeByName('turno')
    app.save(colEnroll)
  },
  (app) => {
    // DOWN: recria turno VAZIO e volta a grafia antiga do regime.
    // A remoção é destrutiva: os valores de shift/turno não retornam por aqui.
    const colEnroll = app.findCollectionByNameOrId('enrollments')
    if (!colEnroll.fields.getByName('shift')) {
      colEnroll.fields.add({
        name: 'shift',
        type: 'select',
        required: false,
        maxSelect: 1,
        values: ['matutino', 'vespertino'],
      })
    }
    if (!colEnroll.fields.getByName('turno')) {
      colEnroll.fields.add({
        name: 'turno',
        type: 'select',
        required: false,
        maxSelect: 1,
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
      if (!col) continue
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
      const col = app.findCollectionByNameOrId(alvo.colecao)
      if (!col) continue
      if (!col.fields.getByName(alvo.campo)) continue
      const lista = app.findRecordsByFilter(col, "id != ''", '', 0, 0)
      for (let j = 0; j < lista.length; j++) {
        const rec = lista[j]
        if (rec.getString(alvo.campo) === 'semi-integral') {
          rec.set(alvo.campo, 'semi_integral')
          app.save(rec)
        }
      }
    }
  },
)
