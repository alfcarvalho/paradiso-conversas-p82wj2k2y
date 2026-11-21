/// <reference path="../pb_data/types.d.ts" />

// 0080 — Corretiva pontual: garante a tag "Vespertino" em todo time.
//
// POR QUE EXISTE: a 0079 aplicou na versão que pulava o rename case-only
// ("vespertino"→"Vespertino" colidia consigo mesma no mapa em minúsculas) —
// o time principal (3oa9s5vp8qv4wsu) ficou com a tag só em minúscula e sem a
// canônica. A 0079 já está marcada como aplicada no runner, então a correção
// vem aqui. Ela é IDEMPOTENTE e NARROW: só toca no nome "vespertino/Vespertino".
//
// Por time:
//  - já tem "Vespertino" exata → no-op;
//  - tem "vespertino" (minúscula) → RENOMEIA mantendo o MESMO id (deals.tags
//    são relations por id: contagem preservada, nada recriado);
//  - não tem nenhuma variante → CRIA com a cor do turno (#F59E0B).
// Nunca apaga registro, nunca funde dois.

migrate(
  (app) => {
    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    let renomeadas = 0
    let criadas = 0

    const existeNome = function (teamId, nome) {
      const recs = app.findRecordsByFilter('tags', 'team = {:t} && name = {:n}', '', 1, 0, {
        t: teamId,
        n: nome,
      })
      return recs.length > 0
    }

    for (let i = 0; i < times.length; i++) {
      const teamId = times[i].id

      // já tem a canônica: nada a fazer
      if (existeNome(teamId, 'Vespertino')) continue

      // variante minúscula do RD: renomeia mantendo o id
      const minusculas = app.findRecordsByFilter('tags', 'team = {:t} && name = {:n}', '', 1, 0, {
        t: teamId,
        n: 'vespertino',
      })
      if (minusculas.length > 0) {
        const rec = minusculas[0]
        rec.set('name', 'Vespertino')
        rec.set('updated_by_name', 'Corretiva 0080')
        app.save(rec)
        renomeadas++
        continue
      }

      // nenhuma variante: cria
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

    console.log('0080: ' + renomeadas + ' renomeadas, ' + criadas + ' Vespertino criadas')
  },
  (app) => {
    // Nada a desfazer (mesma política da 0076/0077/0079).
    try {
      app.findCollectionByNameOrId('tags')
    } catch (_) {}
  },
)
