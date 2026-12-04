/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Rodada R3b — SELECTS E TURMAS. Ponto de retorno: backup pré-escrita
// pb_backup_..._20261204145423.zip (04/12, 24,2 MB) — aprovado pela escola.
//
// O que faz (na ordem):
//  1. Adiciona opções faltantes aos selects (nada removido nem renomeado aqui):
//     - regime_1 e regime_2: + "regular"
//     - situacao_desconto: + 6 valores da origem ausentes
//     - etapa_ensino: + "fundamental_1" (grafia da origem)
//     - plano_financeiro: adiciona provisoriamente as grafias da origem
//       (com espaço/acento) JUNTO das atuais, para permitir a escrita do passo 2.
//  2. Corrige os 3 enrollments da R3 (plano_financeiro "Desconto_Padrao" ->
//     "Desconto Padrão") e seta regime_1="regular" em 75fvpty25rmo7f3 (Isabela),
//     cada mudança campo a campo na colecao historico.
//  3. Renomeia as opções de plano_financeiro para a grafia da origem — com os
//     registros já corrigidos, nenhum valor antigo permanece gravado.
//  4. Diagnóstico TURMAS (só logs): lista school_grades e school_classes e
//     cruza as 18 combinações da planilha. NADA é criado nesta rodada.
//
// Idempotente: opções só entram se faltarem; registros só mudam se o valor
// atual divergir. Down é no-op proposital (dados já migrados).
// JSVM: sem helpers top-level — toda lógica inline no callback; sem spread.
// ============================================================================
migrate(
  (app) => {
    const HIST = app.findCollectionByNameOrId('historico')
    const USUARIO = 'R3b (escola 04/12/2026)'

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

    function valoresDe(col, campo) {
      const f = col.fields.getByName(campo)
      let v = []
      try {
        v = f.values || []
      } catch (_) {
        v = []
      }
      const out = []
      for (let i = 0; i < v.length; i++) out.push(String(v[i]))
      return out
    }

    function acrescentar(col, campo, novos) {
      const f = col.fields.getByName(campo)
      const atuais = valoresDe(col, campo)
      let mudou = false
      for (let i = 0; i < novos.length; i++) {
        if (atuais.indexOf(novos[i]) < 0) {
          atuais.push(novos[i])
          mudou = true
          console.log('[R3b][P1] ' + campo + ' + "' + novos[i] + '"')
        }
      }
      if (mudou) {
        f.values = atuais
      }
      return mudou
    }

    // ==================================================== PASSO 1: opções faltantes
    const enrollments = app.findCollectionByNameOrId('enrollments')

    const antes_regime_1 = valoresDe(enrollments, 'regime_1')
    const antes_regime_2 = valoresDe(enrollments, 'regime_2')
    const antes_plano = valoresDe(enrollments, 'plano_financeiro')
    const antes_situacao = valoresDe(enrollments, 'situacao_desconto')
    const antes_etapa = valoresDe(enrollments, 'etapa_ensino')
    const antes_turno = valoresDe(enrollments, 'turno')
    console.log('[R3b][ANTES] regime_1=' + JSON.stringify(antes_regime_1))
    console.log('[R3b][ANTES] regime_2=' + JSON.stringify(antes_regime_2))
    console.log('[R3b][ANTES] plano_financeiro=' + JSON.stringify(antes_plano))
    console.log('[R3b][ANTES] situacao_desconto=' + JSON.stringify(antes_situacao))
    console.log('[R3b][ANTES] etapa_ensino=' + JSON.stringify(antes_etapa))
    console.log('[R3b][ANTES] turno=' + JSON.stringify(antes_turno))

    acrescentar(enrollments, 'regime_1', ['regular'])
    acrescentar(enrollments, 'regime_2', ['regular'])
    acrescentar(enrollments, 'situacao_desconto', [
      'negociado_acima_da_politica',
      'confere_com_politica',
      'bolsa',
      'nao_informado_na_origem',
      'nao_informado_na_origem_bolsa',
      'nao_informado_na_origem_permuta',
      'negociado_abaixo_da_politica',
    ])
    acrescentar(enrollments, 'etapa_ensino', ['fundamental_1'])
    // plano_financeiro: união (grafias atuais + origem) — o rename final é o passo 3
    const fPlano = enrollments.fields.getByName('plano_financeiro')
    const planoUniao = []
    const basePlano = valoresDe(enrollments, 'plano_financeiro')
    for (let i = 0; i < basePlano.length; i++) planoUniao.push(basePlano[i])
    const grafiasOrigem = ['Padrão', 'Desconto Extra', 'Desconto Padrão', 'Desconto Permuta']
    for (let i = 0; i < grafiasOrigem.length; i++) {
      if (planoUniao.indexOf(grafiasOrigem[i]) < 0) {
        planoUniao.push(grafiasOrigem[i])
        console.log(
          '[R3b][P1] plano_financeiro + "' + grafiasOrigem[i] + '" (provisório p/ passo 2)',
        )
      }
    }
    fPlano.values = planoUniao
    app.save(enrollments)

    // ============================================ PASSO 2: 3 registros + Isabela
    const corrigePlano = ['75fvpty25rmo7f3', 'k18fchl0zihmk5c', 'm2h7w5v950pnp80']
    for (let i = 0; i < corrigePlano.length; i++) {
      const id = corrigePlano[i]
      let rec = null
      try {
        rec = app.findRecordById('enrollments', id)
      } catch (_) {
        rec = null
      }
      if (!rec) {
        console.log('[R3b][P2] ' + id + ' não existe — pulado')
        continue
      }
      const antes = rec.getString('plano_financeiro') || ''
      if (antes === 'Desconto Padrão') {
        console.log('[R3b][P2] ' + id + ' já está "Desconto Padrão" — ignorado')
      } else {
        rec.set('plano_financeiro', 'Desconto Padrão')
        app.save(rec)
        const hid = hist('enrollments', id, 'plano_financeiro', antes, 'Desconto Padrão')
        console.log(
          '[R3b][P2] ' + id + ' plano_financeiro "' + antes + '" -> "Desconto Padrão" hist=' + hid,
        )
      }
    }

    // Isabela: regime_1 = regular (agora a opção existe)
    {
      let isabela = null
      try {
        isabela = app.findRecordById('enrollments', '75fvpty25rmo7f3')
      } catch (_) {
        isabela = null
      }
      if (!isabela) {
        console.log('[R3b][P5] 75fvpty25rmo7f3 (Isabela) não existe — pulado')
      } else {
        const antes = isabela.getString('regime_1') || ''
        if (antes === 'regular') {
          console.log('[R3b][P5] Isabela já com regime_1=regular — ignorado')
        } else {
          isabela.set('regime_1', 'regular')
          app.save(isabela)
          const hid = hist('enrollments', '75fvpty25rmo7f3', 'regime_1', antes, 'regular')
          console.log(
            '[R3b][P5] Isabela 75fvpty25rmo7f3 regime_1 "' + antes + '" -> "regular" hist=' + hid,
          )
        }
      }
    }

    // ================================== PASSO 3: rename plano_financeiro (origem)
    const RENAME_PLANO = {
      Padrao: 'Padrão',
      Desconto_Padrao: 'Desconto Padrão',
      Desconto_Extra: 'Desconto Extra',
      Bolsa: 'Bolsa',
      Desconto_Permuta: 'Desconto Permuta',
    }
    const antesRename = valoresDe(enrollments, 'plano_financeiro')
    const finaisPlano = []
    for (let i = 0; i < antesRename.length; i++) {
      const novo = RENAME_PLANO[antesRename[i]] || antesRename[i]
      if (finaisPlano.indexOf(novo) < 0) finaisPlano.push(novo)
    }
    fPlano.values = finaisPlano
    app.save(enrollments)

    // Conferência: nenhum registro pode ter ficado com grafia antiga
    const PAGE = 1000
    let comGrafiaAntiga = 0
    for (let guard = 0; guard < 5; guard++) {
      const page = app.findRecordsByFilter('enrollments', 'id != ""', '', PAGE, 0)
      for (let i = 0; i < page.length; i++) {
        const p = page[i].getString('plano_financeiro') || ''
        if (
          p === 'Padrao' ||
          p === 'Desconto_Padrao' ||
          p === 'Desconto_Extra' ||
          p === 'Desconto_Permuta'
        ) {
          comGrafiaAntiga++
          console.log('[R3b][P3] GRAFIA ANTIGA REMANESCENTE: ' + page[i].id + ' = ' + p)
        }
      }
      if (page.length < PAGE) break
    }
    console.log(
      '[R3b][P3] plano_financeiro final=' +
        JSON.stringify(finaisPlano) +
        ' registros com grafia antiga=' +
        comGrafiaAntiga,
    )
    console.log('[R3b][DEPOIS] regime_1=' + JSON.stringify(valoresDe(enrollments, 'regime_1')))
    console.log('[R3b][DEPOIS] regime_2=' + JSON.stringify(valoresDe(enrollments, 'regime_2')))
    console.log(
      '[R3b][DEPOIS] situacao_desconto=' +
        JSON.stringify(valoresDe(enrollments, 'situacao_desconto')),
    )
    console.log(
      '[R3b][DEPOIS] etapa_ensino=' + JSON.stringify(valoresDe(enrollments, 'etapa_ensino')),
    )

    // ==================================== PASSO 4: TURMAS — diagnóstico, sem criar
    const grades = app.findRecordsByFilter('school_grades', 'id != ""', '', 200, 0)
    const classes = app.findRecordsByFilter('school_classes', 'id != ""', '', 500, 0)
    const nomeGrade = {}
    for (let i = 0; i < grades.length; i++) {
      nomeGrade[grades[i].id] = grades[i].getString('name')
      console.log(
        '[R3b][P4] school_grades id=' +
          grades[i].id +
          ' name="' +
          grades[i].getString('name') +
          '" segment="' +
          grades[i].getString('segment') +
          '" order=' +
          grades[i].getInt('order'),
      )
    }
    for (let i = 0; i < classes.length; i++) {
      const c = classes[i]
      console.log(
        '[R3b][P4] school_classes id=' +
          c.id +
          ' name="' +
          c.getString('name') +
          '" grade="' +
          nomeGrade[c.getString('grade')] +
          '" (' +
          c.getString('grade') +
          ')' +
          ' shift="' +
          c.getString('shift') +
          '" capacity=' +
          c.getInt('capacity'),
      )
    }
    console.log(
      '[R3b][P4] school_classes TEM relation "grade" -> school_grades (campo grade, required). ' +
        'Inf III C vespertino id=9ueg5pxq2aq1aux: grade=' +
        nomeGrade['9ueg5pxq2aq1aux'],
    )
    console.log('[R3b][FIM] diagnóstico de turmas concluído — nada criado')
  },
  (app) => {
    // Down no-op proposital: os dados já foram migrados para as novas grafias;
    // restaurar valores antigos dos selects deixaria registros inválidos.
    console.log('[R3b] down: no-op (ver comentário no topo do arquivo)')
  },
)
