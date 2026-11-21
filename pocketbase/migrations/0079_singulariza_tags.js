/// <reference path="../pb_data/types.d.ts" />

// 0079 — Singularização das tags RD + tag "Vespertino" no time principal.
//
// O QUE FAZ (por time, IDEMPOTENTE — no-op em banco vazio e na 2ª execução)
// 1. RENOMEIA as tags RD no plural para o singular MANTENDO O MESMO ID
//    (deals.tags são relations por id — nada muda nos deals, contagens
//    preservadas): mães→Mãe, pais→Pai, responsáveis financeiros→Responsável
//    financeiro, colaboradores→Colaborador, curriculos→Currículo,
//    agendamentos→Agendamento, sócios→Sócio, tutorias→Tutoria,
//    visitas realizadas→Visita realizada.
// 2. RENOMEIA "vespertino" (minúscula, RD) → "Vespertino" — mesmo id e mesma
//    contagem; com isso o time principal passa a ter a tag de turno no nome
//    canônico usado pelo cálculo automático (hoje só o time secundário tem).
// 3. GARANTE a tag "Vespertino" em todo time que não tenha NENHUMA variante
//    do nome (cria com a cor do turno; alunos do vespertino ficam sem chip).
//
// Segurança: se o nome-alvo já pertence a OUTRO registro do mesmo time, o
// rename é pulado (nunca funde dois registros silenciosamente). NÃO apaga
// tags, NÃO toca em deals, crons, agente, tags_regras nem conversas.
//
// POR QUE SEM findFirstRecordByData: nessa versão do JSVM o guard por
// findFirstRecordByData não é confiável (throw em falha de filtro pode ser
// confundido com "não achou") — foi o que deixou a 1ª tentativa tentar criar
// "Vespertino" já existente e violar o índice único (team, name). Aqui TODA
// existência é verificada por findRecordsByFilter + length (a mesma chamada
// que já usa para listar os times), e o mapa `porNome` (em minúsculas) é a
// primeira barreira de idempotência.

migrate(
  (app) => {
    const RENOMEACOES = [
      ['mães', 'Mãe'],
      ['pais', 'Pai'],
      ['responsáveis financeiros', 'Responsável financeiro'],
      ['colaboradores', 'Colaborador'],
      ['curriculos', 'Currículo'],
      ['agendamentos', 'Agendamento'],
      ['sócios', 'Sócio'],
      ['tutorias', 'Tutoria'],
      ['visitas realizadas', 'Visita realizada'],
      ['vespertino', 'Vespertino'],
    ]

    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    let renomeadas = 0
    let criadas = 0

    /**
     * Existe ALGUM registro em tags deste time com esse nome EXATO (sem
     * case-fold) OU variante case-insensitive? findRecordsByFilter com bind
     * param é a única via de leitura usada aqui — nunca lança "não achou".
     */
    const existeNome = function (teamId, nome) {
      const recs = app.findRecordsByFilter('tags', 'team = {:t} && name = {:n}', '', 1, 0, {
        t: teamId,
        n: nome,
      })
      return recs.length > 0
    }

    for (let i = 0; i < times.length; i++) {
      const teamId = times[i].id
      const tags = app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
      if (tags.length === 0) continue

      // mapa nome (minúsculas) → registro
      const porNome = {}
      for (let t = 0; t < tags.length; t++) {
        porNome[(tags[t].getString('name') || '').toLowerCase()] = tags[t]
      }

      // 1 + 2. renomeia mantendo o id (nunca recria registro, nunca funde dois)
      for (let r = 0; r < RENOMEACOES.length; r++) {
        const antigo = RENOMEACOES[r][0]
        const novo = RENOMEACOES[r][1]
        const rec = porNome[antigo]
        if (!rec) continue // não existe (ou já renomeada): no-op
        // idempotência: o próprio registro já tem o nome novo (2ª execução) —
        // pula sem tocar. Colisão com OUTRO registro do mesmo time também pula
        // (nunca funde dois). Rename case-only ("vespertino"→"Vespertino")
        // colide consigo mesmo no mapa em minúsculas: por isso o teste é por id.
        if ((rec.getString('name') || '') === novo) continue
        const colisor = porNome[novo.toLowerCase()]
        if (colisor && colisor.id !== rec.id) continue
        if (existeNome(teamId, novo)) continue
        rec.set('name', novo)
        rec.set('updated_by_name', 'Singularização 0079')
        app.save(rec)
        porNome[novo.toLowerCase()] = rec
        delete porNome[antigo]
        renomeadas++
      }

      // 3. garante "Vespertino" no time — só quando NENHUMA variante existir
      //    (a renomeação acima já cobre o caso "vespertino" minúscula — a checagem
      //    abaixo aceita o próprio registro renomeado como presença da tag).
      if (!porNome['vespertino'] && !existeNome(teamId, 'Vespertino')) {
        const rec = new Record(app.findCollectionByNameOrId('tags'))
        rec.set('team', teamId)
        rec.set('name', 'Vespertino')
        rec.set('color', '#F59E0B')
        rec.set('created_by_name', 'Automática')
        rec.set('updated_by_name', 'Automática')
        rec.set('clients_count', 0)
        app.save(rec)
        criadas++
      }
    }

    console.log('0079: ' + renomeadas + ' tags renomeadas, ' + criadas + ' Vespertino criadas')
  },
  (app) => {
    // Reversível só na estrutura: renomear de volta perderia dados novos —
    // nada a desfazer (mesma política da 0076/0077).
    try {
      app.findCollectionByNameOrId('tags')
    } catch (_) {}
  },
)
