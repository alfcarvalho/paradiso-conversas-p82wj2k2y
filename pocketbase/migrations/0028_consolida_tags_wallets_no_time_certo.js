// Correção: a migração 0027 semeou etiquetas e carteiras no PRIMEIRO time da
// tabela, que é "Colégio Horizonte" (projeto de exemplo). O time real da escola
// é o que tem o maior volume de negócios no funil.
//
// Esta migração:
//   1. descobre o time real (o de mais deals);
//   2. move para ele as etiquetas e carteiras que foram semeadas no time errado
//      (ou apaga a duplicata, se o nome já existir no time certo);
//   3. garante que todas as etiquetas e carteiras da escola existam nele.

const PALETA = {
  laranja: '#F97316',
  vermelho: '#EF4444',
  amarelo: '#EAB308',
  verde: '#22C55E',
  azul_claro: '#38BDF8',
  azul: '#2563EB',
  roxo: '#8B5CF6',
  rosa: '#EC4899',
  cinza: '#64748B',
}

const ETIQUETAS = [
  ['leads', PALETA.roxo],
  ['pais matriculados', PALETA.roxo],
  ['mães', PALETA.rosa],
  ['pais', PALETA.azul],
  ['responsáveis financeiros', PALETA.verde],
  ['visitas realizadas', PALETA.amarelo],
  ['agendamentos', PALETA.amarelo],
  ['em negociação', PALETA.laranja],
  ['aguardando retorno', PALETA.amarelo],
  ['aguardando documentação', PALETA.amarelo],
  ['pais pex', PALETA.cinza],
  ['bolsistas', PALETA.cinza],
  ['regular', PALETA.azul],
  ['estendido', PALETA.azul],
  ['semi-integral', PALETA.azul],
  ['integral', PALETA.azul],
  ['vespertino', PALETA.azul],
  ['infantil 1 (matutino)', PALETA.azul_claro],
  ['infantil 2-a (matutino)', PALETA.azul_claro],
  ['infantil 2-b (vespertino)', PALETA.azul_claro],
  ['infantil 2-c (vespertino)', PALETA.azul_claro],
  ['infantil 3-a (matutino)', PALETA.azul_claro],
  ['infantil 3-b (matutino)', PALETA.azul_claro],
  ['infantil 3-c (vespertino)', PALETA.azul_claro],
  ['infantil 4-a (matutino)', PALETA.azul_claro],
  ['infantil 4-b (matutino)', PALETA.azul_claro],
  ['infantil 4-c (vespertino)', PALETA.azul_claro],
  ['infantil 5 (matutino)', PALETA.azul_claro],
  ['infantil 5 (vespertino)', PALETA.azul_claro],
  ['1º ano (matutino)', PALETA.azul_claro],
  ['1º ano (vespertino)', PALETA.azul_claro],
  ['2º ano (matutino)', PALETA.azul_claro],
  ['família fundadora a', PALETA.laranja],
  ['família fundadora b', PALETA.laranja],
  ['família fundadora c', PALETA.laranja],
  ['colaboradores', PALETA.vermelho],
  ['direção', PALETA.vermelho],
  ['curriculos', PALETA.rosa],
  ['tutorias', PALETA.rosa],
  ['colônia de férias', PALETA.azul],
  ['ballet', PALETA.roxo],
  ['fornecedores', PALETA.cinza],
  ['matrículas 2026', PALETA.verde],
]

const CARTEIRAS = [
  { name: 'Pais matriculados', responsible: 'ESCOLA PARADISO', code: '1' },
  { name: 'LEADS', responsible: 'ESCOLA PARADISO', code: '2' },
  { name: 'MATRÍCULAS 2026', responsible: 'Ranny', code: '3' },
  { name: 'Fornecedores', responsible: 'ESCOLA PARADISO', code: '4' },
  { name: 'Currículos', responsible: 'ESCOLA PARADISO', code: '5' },
  { name: 'Colaboradores', responsible: 'Ranny', code: '6' },
  { name: 'Ballet', responsible: 'ESCOLA PARADISO', code: '7' },
]

const expedientePadrao = () => ({
  segunda: { enabled: true, open: '00:00', close: '23:59', all_day: true },
  terca: { enabled: true, open: '00:00', close: '23:59', all_day: true },
  quarta: { enabled: true, open: '00:00', close: '23:59', all_day: true },
  quinta: { enabled: true, open: '00:00', close: '23:59', all_day: true },
  sexta: { enabled: true, open: '00:00', close: '23:59', all_day: true },
  sabado: { enabled: false, open: '00:00', close: '23:59', all_day: false },
  domingo: { enabled: false, open: '00:00', close: '23:59', all_day: false },
})

migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. Descobre o time real da escola = o que tem mais negócios
    // ------------------------------------------------------------------
    const times = app.findRecordsByFilter('teams', '', '', 100, 0)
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
    if (!alvo) return
    const teamId = alvo.id
    console.log(
      '0028: time alvo = ' + alvo.getString('name') + ' (' + teamId + ') com ' + maior + ' deals',
    )

    const tagsCol = app.findCollectionByNameOrId('tags')
    const walletsCol = app.findCollectionByNameOrId('wallets')

    // ------------------------------------------------------------------
    // 2. Move/apaga etiquetas que ficaram em outros times
    // ------------------------------------------------------------------
    const todasTags = app.findRecordsByFilter('tags', '', '', 1000, 0)
    for (let i = 0; i < todasTags.length; i++) {
      const rec = todasTags[i]
      if (rec.getString('team') === teamId) continue

      const nome = rec.getString('name')
      let jaTem = []
      try {
        jaTem = app.findRecordsByFilter('tags', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: nome,
        })
      } catch (_) {
        jaTem = []
      }

      try {
        if (jaTem.length > 0) {
          app.delete(rec)
        } else {
          rec.set('team', teamId)
          app.save(rec)
        }
      } catch (e) {
        console.log('0028 tag: ' + nome + ' — ' + e.message)
      }
    }

    // ------------------------------------------------------------------
    // 3. Move/apaga carteiras que ficaram em outros times
    // ------------------------------------------------------------------
    const todasCarteiras = app.findRecordsByFilter('wallets', '', '', 1000, 0)
    for (let i = 0; i < todasCarteiras.length; i++) {
      const rec = todasCarteiras[i]
      if (rec.getString('team') === teamId) continue

      const nome = rec.getString('name')
      let jaTem = []
      try {
        jaTem = app.findRecordsByFilter('wallets', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: nome,
        })
      } catch (_) {
        jaTem = []
      }

      try {
        if (jaTem.length > 0) {
          app.delete(rec)
        } else {
          rec.set('team', teamId)
          app.save(rec)
        }
      } catch (e) {
        console.log('0028 carteira: ' + nome + ' — ' + e.message)
      }
    }

    // ------------------------------------------------------------------
    // 4. Garante a lista completa no time certo
    // ------------------------------------------------------------------
    for (let i = 0; i < ETIQUETAS.length; i++) {
      const nome = ETIQUETAS[i][0]
      const cor = ETIQUETAS[i][1]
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
        rec.set('created_by_name', 'Importação RD Station')
        rec.set('updated_by_name', 'Importação RD Station')
        rec.set('clients_count', 0)
        app.save(rec)
      } catch (e) {
        console.log('0028 seed tag: ' + nome + ' — ' + e.message)
      }
    }

    for (let i = 0; i < CARTEIRAS.length; i++) {
      const w = CARTEIRAS[i]
      try {
        const existe = app.findRecordsByFilter('wallets', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: w.name,
        })
        if (existe.length > 0) continue
        const rec = new Record(walletsCol)
        rec.set('team', teamId)
        rec.set('name', w.name)
        rec.set('responsible', w.responsible)
        rec.set('code', w.code)
        rec.set('employees', '')
        rec.set('waiting_queue', 0)
        rec.set('clients_count', 0)
        rec.set('business_hours', expedientePadrao())
        app.save(rec)
      } catch (e) {
        console.log('0028 seed carteira: ' + w.name + ' — ' + e.message)
      }
    }

    console.log('0028: etiquetas e carteiras consolidadas no time da escola')
  },
  (app) => {
    // não reverte — a consolidação é corretiva
  },
)
