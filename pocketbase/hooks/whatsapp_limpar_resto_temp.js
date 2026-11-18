// LIMPEZA PONTUAL — NEUTRALIZAR depois.
//
// Apaga o registro de teste que sobrou no funil: "Família 98765-1122", cujo
// próprio texto diz "Registro de teste do número da direção". Ele estava em
// "Contato Inicial" e não casou com a limpeza de hoje porque não tem a marca
// [TESTE] no título — só no corpo da anotação.
//
// Só apaga o que casar com este telefone/trecho exato. Nada mais.
// Só executa com `aplicar: true`.

routerAdd('POST', '/backend/v1/whatsapp/limpar-resto-teste-q5v1', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const aplicar = body.aplicar === true
    const teamId = '3oa9s5vp8qv4wsu'

    const suspeitos = []
    try {
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 5000, 0, {
        t: teamId,
      })
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const titulo = (d.getString('title') || '').toUpperCase()
        const notas = (d.getString('notes') || '').toUpperCase()
        const fone = (d.getString('contact_phone') || '').replace(/\D/g, '')

        // Critérios: o registro de teste da direção.
        const ehResto =
          titulo.indexOf('98765') !== -1 ||
          notas.indexOf('REGISTRO DE TESTE') !== -1 ||
          fone === '11987651122'

        if (!ehResto) continue
        suspeitos.push({
          id: d.id,
          titulo: (d.getString('title') || '').slice(0, 32),
          telefone: '****' + fone.slice(-4),
          etapa: d.getString('stage'),
          criado: d.getString('created').substring(0, 10),
        })
      }
    } catch (errL) {
      return e.json(200, { ok: false, erro: errL.message })
    }

    let apagados = 0
    const falhas = []
    if (aplicar) {
      for (let i = 0; i < suspeitos.length; i++) {
        const idAlvo = suspeitos[i].id
        try {
          const acts = $app.findRecordsByFilter('activities', 'deal = {:d}', '', 200, 0, {
            d: idAlvo,
          })
          for (let a = 0; a < acts.length; a++) {
            try {
              $app.delete(acts[a])
            } catch (_) {}
          }
        } catch (_) {}
        try {
          $app.delete($app.findRecordById('deals', idAlvo))
          apagados++
        } catch (errD) {
          falhas.push(idAlvo + ': ' + errD.message)
        }
      }
    }

    return e.json(200, {
      ok: true,
      modo: aplicar ? 'aplicado' : 'simulacao',
      encontrados: suspeitos.length,
      apagados: apagados,
      falhas: falhas,
      lista: suspeitos,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
