// MANUTENÇÃO TEMPORÁRIA — NEUTRALIZAR depois.
//
// Corrige negócios que ficaram PRESOS na etapa de visita sem data marcada.
//
// O QUE ACONTECEU (18/11/2026, relatado pelo Alfredo: "o da Paula que pedi
// para cancelar a visita continua aparecendo como lead agendado")
//
// O cancelamento limpou `visit_date` (a agenda ficou certa: o cartão dela
// aparece sem o botão "Visita: 18/11"), mas a ETAPA do funil continuou em
// "Visita Agendada". Na tela, um negócio sem data mas na coluna de visita
// parece agendado — e o Alfredo lê exatamente isso.
//
// O recuo de etapa existe no motor do bot, mas ele só roda quando a limpeza
// passa por lá. A limpeza que eu fiz à mão pelo diagnóstico limpou a data e
// deixou a etapa. E o recuo do motor também tinha duas fragilidades: dependia
// do nome da etapa conter "visita" e não checava se a etapa anterior era de
// encerramento.
//
// Aqui: varre TODOS os negócios abertos, acha os que estão numa etapa de
// visita sem data e recua para a etapa anterior válida. Resolve a Paula e
// qualquer outro que esteja no mesmo estado.

routerAdd('POST', '/backend/v1/whatsapp/manutencao-visita-x7p3', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const aplicar = body.aplicar === true
    const teamId = '3oa9s5vp8qv4wsu'

    // Etapas do funil, em ordem.
    const etapas = []
    try {
      const st = $app.findRecordsByFilter('pipeline_stages', 'team = {:t}', 'position', 50, 0, {
        t: teamId,
      })
      for (let i = 0; i < st.length; i++) {
        let encerra = false
        try {
          encerra = st[i].getString('outcome') !== ''
        } catch (_) {}
        etapas.push({
          id: st[i].id,
          nome: st[i].getString('name') || '',
          pos: st[i].getInt('position'),
          encerra: encerra,
        })
      }
    } catch (errE) {
      return e.json(200, { ok: false, erro: 'etapas: ' + errE.message })
    }

    // A etapa de visita é a que tem "visita" no nome.
    const ehVisita = (nome) => ('' + nome).toLowerCase().indexOf('visita') !== -1

    // Etapa anterior válida: maior position menor que a atual, que não encerra.
    const anteriorDe = (pos) => {
      let melhor = null
      for (let i = 0; i < etapas.length; i++) {
        const et = etapas[i]
        if (et.encerra) continue
        if (et.pos >= pos) continue
        if (!melhor || et.pos > melhor.pos) melhor = et
      }
      return melhor
    }

    // Negócios abertos (sem desfecho).
    const presos = []
    let examinados = 0
    try {
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-updated', 4000, 0, {
        t: teamId,
      })
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const etapaId = d.getString('stage')
        if (!etapaId) continue
        const et = etapas.filter((x) => x.id === etapaId)[0]
        if (!et) continue
        if (et.encerra) continue
        if (!ehVisita(et.nome)) continue
        examinados++

        const temData = Boolean((d.getString('visit_date') || '').trim())
        if (temData) continue

        const anterior = anteriorDe(et.pos)
        const fone = (d.getString('contact_phone') || '').replace(/\D/g, '')
        const item = {
          id: d.id,
          titulo: (d.getString('title') || '').slice(0, 34),
          aluno: (d.getString('child_name') || '').slice(0, 22),
          telefone: '****' + fone.slice(-4),
          etapa_atual: et.nome,
          etapa_nova: anterior ? anterior.nome : '(nenhuma anterior)',
          atualizado: d.getString('updated').substring(0, 16),
          corrigido: false,
        }

        if (aplicar && anterior) {
          try {
            const reg = $app.findRecordById('deals', d.id)
            reg.set('stage', anterior.id)
            const notas = reg.getString('notes') || ''
            if (notas.indexOf('[funil:recuado-por-cancelamento]') === -1) {
              reg.set(
                'notes',
                (notas ? notas + '\n' : '') +
                  '[funil:recuado-por-cancelamento] visita cancelada sem data — ' +
                  'voltou de "' +
                  et.nome +
                  '" para "' +
                  anterior.nome +
                  '" em ' +
                  new Date().toISOString().substring(0, 10),
              )
            }
            $app.save(reg)
            // Relê para confirmar que a etapa realmente mudou.
            const conf = $app.findRecordById('deals', d.id)
            item.corrigido = conf.getString('stage') === anterior.id
          } catch (errC) {
            item.erro = errC.message
          }
        }
        presos.push(item)
      }
    } catch (errD) {
      return e.json(200, { ok: false, erro: 'deals: ' + errD.message })
    }

    // Restos do teste de anúncio de hoje (telefone fictício).
    if (aplicar) {
      const foneTeste = '5561900000123'
      try {
        const dsT = $app.findRecordsByFilter('deals', 'contact_phone ~ {:f}', '', 20, 0, {
          f: foneTeste.slice(-9),
        })
        for (let i = 0; i < dsT.length; i++) {
          try {
            $app.delete(dsT[i])
          } catch (_) {}
        }
      } catch (_) {}
      try {
        const csT = $app.findRecordsByFilter(
          'whatsapp_conversations',
          'phone_number ~ {:f}',
          '',
          20,
          0,
          { f: foneTeste.slice(-9) },
        )
        for (let i = 0; i < csT.length; i++) {
          try {
            $app.delete(csT[i])
          } catch (_) {}
        }
      } catch (_) {}
    }

    return e.json(200, {
      ok: true,
      modo: aplicar ? 'aplicado' : 'simulacao',
      etapas_do_funil: etapas,
      negocios_em_etapa_de_visita: examinados,
      presos_sem_data: presos.length,
      lista: presos,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
