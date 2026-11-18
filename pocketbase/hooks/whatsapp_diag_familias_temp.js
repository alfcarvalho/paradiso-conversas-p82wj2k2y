// DIAGNÓSTICO — NEUTRALIZAR depois.
//
// Responde duas coisas:
// 1. O cancelamento da Paula ficou certo? (etapa e data do negócio)
// 2. Quantas FAMÍLIAS QUE JÁ SÃO DA ESCOLA estão entrando no funil como lead
//    novo? Cruza o telefone dos alunos ativos com os negócios abertos.
//
// Só lê. Não grava, não apaga, não envia nada.
// Telefone mascarado nos 4 últimos dígitos: a rota é pública.

routerAdd('POST', '/backend/v1/whatsapp/diag-familias-escola-z2w9', (e) => {
  try {
    const teamId = '3oa9s5vp8qv4wsu'
    const body = e.requestInfo().body || {}

    // ---------------------------------------------------------------- etapas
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
    } catch (_) {}
    const nomeDaEtapa = (id) => {
      for (let i = 0; i < etapas.length; i++) if (etapas[i].id === id) return etapas[i].nome
      return '(desconhecida)'
    }

    // ------------------------------------------------- 1. caso da Paula
    const casoPaula = []
    try {
      const alvo = ('' + (body.telefone || '5561999288607')).replace(/\D/g, '')
      const a8 = alvo.slice(-8)
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-updated', 4000, 0, {
        t: teamId,
      })
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const tel = (d.getString('contact_phone') || '').replace(/\D/g, '')
        if (!tel || tel.slice(-8) !== a8) continue
        casoPaula.push({
          titulo: (d.getString('title') || '').slice(0, 30),
          aluno: (d.getString('child_name') || '').slice(0, 24),
          etapa: nomeDaEtapa(d.getString('stage')),
          visit_date: d.getString('visit_date'),
          atualizado: d.getString('updated').substring(0, 16),
        })
      }
    } catch (_) {}

    // --------------------------------- 2. famílias da escola dentro do funil
    //
    // Telefones dos responsáveis de alunos ATIVOS. É a definição de "já é da
    // escola": matrícula ativa no cadastro de alunos.
    const telEscola = {}
    let alunosAtivos = 0
    try {
      const alunos = $app.findRecordsByFilter(
        'students',
        'team = {:t} && status = "ativo"',
        '',
        5000,
        0,
        { t: teamId },
      )
      alunosAtivos = alunos.length
      for (let i = 0; i < alunos.length; i++) {
        const mae = (alunos[i].getString('mother_phone') || '').replace(/\D/g, '')
        const pai = (alunos[i].getString('father_phone') || '').replace(/\D/g, '')
        // O campo do aluno é `full_name` — não `name`. Com o nome errado a
        // leitura vinha vazia e o cruzamento acusava ZERO famílias da escola,
        // que foi exatamente o resultado falso da primeira tentativa.
        const nome = alunos[i].getString('full_name') || ''
        if (mae.length >= 8) telEscola[mae.slice(-8)] = nome
        if (pai.length >= 8) telEscola[pai.slice(-8)] = nome
      }
    } catch (errA) {
      return e.json(200, { ok: false, erro: 'students: ' + errA.message })
    }

    const porEtapa = {}
    const amostra = []
    let totalNoFunil = 0
    let jaDaEscola = 0
    try {
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 5000, 0, {
        t: teamId,
      })
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        const etapaId = d.getString('stage')
        const et = etapas.filter((x) => x.id === etapaId)[0]
        if (et && et.encerra) continue
        totalNoFunil++

        const tel = (d.getString('contact_phone') || '').replace(/\D/g, '')
        if (tel.length < 8) continue
        const aluno = telEscola[tel.slice(-8)]
        if (!aluno) continue

        jaDaEscola++
        const nomeEt = nomeDaEtapa(etapaId)
        if (!porEtapa[nomeEt]) porEtapa[nomeEt] = 0
        porEtapa[nomeEt]++

        if (amostra.length < 20) {
          amostra.push({
            titulo: (d.getString('title') || '').slice(0, 28),
            aluno_matriculado: aluno.slice(0, 24),
            telefone: '****' + tel.slice(-4),
            etapa: nomeEt,
            origem: d.getString('origin') || '(vazio)',
            criado: d.getString('created').substring(0, 10),
          })
        }
      }
    } catch (errD) {
      return e.json(200, { ok: false, erro: 'deals: ' + errD.message })
    }

    return e.json(200, {
      ok: true,
      caso_do_telefone_informado: casoPaula,
      alunos_ativos: alunosAtivos,
      telefones_de_responsaveis: Object.keys(telEscola).length,
      negocios_abertos_no_funil: totalNoFunil,
      negocios_de_familia_ja_matriculada: jaDaEscola,
      por_etapa: porEtapa,
      amostra: amostra,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
