/// <reference path="../pb_data/types.d.ts" />

// 0074 — Tags automáticas de conversas: cria (uma vez) os registros das
// etiquetas calculadas na coleção `tags` de cada time.
//
// O QUE FAZ
// ---------
// Garante que os 7 nomes de etiqueta automática existam no time da escola
// (o de mais deals, mesmo critério da 0028 — não há como saber de outro jeito
// em migration). O conteúdo em si NÃO é gravado: quem calcula é o frontend
// (useTagsAutomaticas), a cada carregamento do inbox /conversas.
//
// "Bolsista" NÃO é criada aqui: já existe no RD importado ("bolsistas") e a
// calculadora casa por nome em minúsculas.
//
// IDEMPOTENTE: no-op em banco vazio (sem teams) e quando a etiqueta já existe
// (índice único tags(team,name) — sempre consultamos antes de criar).
// NÃO toca em automations_enabled, crons, agente ou conversas existentes.

migrate(
  (app) => {
    const NOMES = [
      ['Família Fundadora', '#8B5CF6'],
      ['Famílias Matriculadas', '#22C55E'],
      ['Lead novo', '#F97316'],
      ['Ex-aluno', '#64748B'],
      ['Anúncio (Meta)', '#2563EB'],
      ['Indicação', '#EC4899'],
      ['Rematrícula 2027', '#EAB308'],
    ]

    // Mesmo critério da 0028: time real da escola = o de mais deals.
    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    let alvo = null
    let maior = -1
    for (let i = 0; i < times.length; i++) {
      let qtd = 0
      try {
        qtd = app.countRecords('deals', 'team = {:t}', { t: times[i].id })
      } catch (_) {
        qtd = 0
      }
      if (qtd > maior) {
        maior = qtd
        alvo = times[i]
      }
    }
    if (!alvo) {
      console.log('0074: nenhum time — no-op.')
      return
    }
    const teamId = alvo.id

    const tagsCol = app.findCollectionByNameOrId('tags')
    let criadas = 0
    for (let i = 0; i < NOMES.length; i++) {
      const nome = NOMES[i][0]
      const cor = NOMES[i][1]
      try {
        const existe = app.findRecordsByFilter('tags', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: nome,
        })
        if (existe.length > 0) continue
        const rec = new Record(tagsCol)
        rec.set('team', teamId)
        rec.set('name', nome)
        rec.set('color', cor)
        rec.set('created_by_name', 'Automática')
        rec.set('updated_by_name', 'Automática')
        rec.set('clients_count', 0)
        app.save(rec)
        criadas++
      } catch (e) {
        console.log('0074 tag "' + nome + '": ' + e.message)
      }
    }
    console.log('0074: ' + criadas + ' tags automáticas criadas no time da escola')
  },
  (app) => {
    // Não apaga as etiquetas na volta: podem estar em uso em deals.
  },
)
