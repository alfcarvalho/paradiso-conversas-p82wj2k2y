// ARQUIVA OS NEGÓCIOS DE FAMÍLIA JÁ MATRICULADA — com etiqueta, sem apagar.
//
// NEUTRALIZAR depois (sobrescrever com comentário, sem routerAdd).
//
// O QUE FAZ
// ---------
// Cruza o telefone de cada negócio aberto com o telefone dos responsáveis de
// alunos ATIVOS. O que casar é família que já é da escola:
//   1. recebe a etiqueta "Família da escola" (criada se não existir);
//   2. o negócio é marcado como arquivado (sai do funil de captação);
//   3. fica registrado no histórico o motivo e a data.
//
// NADA É APAGADO. `dry_run` (padrão) só lista.
//
// TRAVA: só arquiva negócio ABERTO (etapa sem desfecho). Negócio já ganho ou
// perdido não é mexido — o histórico de venda fica intacto.

routerAdd('POST', '/backend/v1/whatsapp/arquivar-familias-c3n8', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const aplicar = body.aplicar === true
    const teamId = '3oa9s5vp8qv4wsu'
    const agora = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'

    // ------------------------------------------------------------ etapas
    const etapas = {}
    try {
      const st = $app.findRecordsByFilter('pipeline_stages', 'team = {:t}', 'position', 50, 0, {
        t: teamId,
      })
      for (let i = 0; i < st.length; i++) {
        let encerra = false
        try {
          encerra = st[i].getString('outcome') !== ''
        } catch (_) {}
        etapas[st[i].id] = { nome: st[i].getString('name') || '', encerra: encerra }
      }
    } catch (errE) {
      return e.json(200, { ok: false, erro: 'etapas: ' + errE.message })
    }

    // ------------------------------------------- telefones das famílias
    //
    // Aluno ATIVO é a definição de "já é da escola". Guarda os 8 últimos
    // dígitos porque o mesmo celular aparece na base com e sem o nono dígito.
    const daEscola = {}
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
        // ATENÇÃO: o campo é `full_name` (não `name`).
        const nome = alunos[i].getString('full_name') || ''
        const mae = (alunos[i].getString('mother_phone') || '').replace(/\D/g, '')
        const pai = (alunos[i].getString('father_phone') || '').replace(/\D/g, '')
        if (mae.length >= 8) daEscola[mae.slice(-8)] = nome
        if (pai.length >= 8) daEscola[pai.slice(-8)] = nome
      }
    } catch (errA) {
      return e.json(200, { ok: false, erro: 'students: ' + errA.message })
    }

    // -------------------------------------------------- garante a etiqueta
    let tagId = ''
    try {
      const tags = $app.findRecordsByFilter('tags', 'team = {:t}', '', 200, 0, { t: teamId })
      for (let i = 0; i < tags.length; i++) {
        if ((tags[i].getString('name') || '').toLowerCase() === 'família da escola') {
          tagId = tags[i].id
          break
        }
      }
      if (!tagId && aplicar) {
        const col = $app.findCollectionByNameOrId('tags')
        const tag = new Record(col)
        tag.set('team', teamId)
        tag.set('name', 'Família da escola')
        tag.set('description', 'Responsável por aluno com matrícula ativa — não é lead de captação')
        tag.set('color', '#0d9488')
        $app.save(tag)
        tagId = tag.id
        console.log('arquivar: etiqueta "Família da escola" criada')
      }
    } catch (errTag) {
      console.log('arquivar: etiqueta falhou: ' + errTag.message)
    }

    // ------------------------------------------------------------ varredura
    const alvos = []
    const porEtapa = {}
    let abertos = 0
    let jaArquivados = 0

    try {
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 5000, 0, {
        t: teamId,
      })
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]

        const tel = (d.getString('contact_phone') || '').replace(/\D/g, '')
        if (tel.length < 8) continue
        const aluno = daEscola[tel.slice(-8)]
        if (!aluno) continue

        if (d.getBool('archived')) {
          jaArquivados++
          continue
        }

        const et = etapas[d.getString('stage')]
        // Só negócio aberto: etapa com desfecho (ganho/perdido) fica intacta.
        if (et && et.encerra) continue
        abertos++

        const nomeEt = et ? et.nome : '(sem etapa)'
        if (!porEtapa[nomeEt]) porEtapa[nomeEt] = 0
        porEtapa[nomeEt]++

        alvos.push({
          id: d.id,
          titulo: (d.getString('title') || '').slice(0, 30),
          aluno: aluno.slice(0, 24),
          telefone: '****' + tel.slice(-4),
          etapa: nomeEt,
          arquivado: false,
        })
      }
    } catch (errD) {
      return e.json(200, { ok: false, erro: 'deals: ' + errD.message })
    }

    // ------------------------------------------------------------- aplicar
    let arquivados = 0
    let etiquetados = 0
    const falhas = []

    if (aplicar) {
      for (let i = 0; i < alvos.length; i++) {
        try {
          const reg = $app.findRecordById('deals', alvos[i].id)

          reg.set('archived', true)
          reg.set(
            'archived_reason',
            'Família já matriculada na escola — arquivada do funil de captação',
          )
          try {
            reg.set('archived_at', agora)
          } catch (_) {}

          // Etiqueta: preserva as que já existem.
          if (tagId) {
            let atuais = []
            try {
              const bruto = reg.get('tags')
              if (bruto) atuais = typeof bruto === 'string' ? JSON.parse(bruto) : bruto
            } catch (_) {}
            if (!Array.isArray(atuais)) atuais = []
            if (atuais.indexOf(tagId) === -1) {
              atuais.push(tagId)
              reg.set('tags', atuais)
              etiquetados++
            }
          }

          // Rastro no histórico, para quem abrir o negócio depois entender.
          const notas = reg.getString('notes') || ''
          const marca = '[arquivado:família da escola] ' + agora.substring(0, 10)
          if (notas.indexOf('[arquivado:família da escola]') === -1) {
            reg.set(
              'notes',
              (notas ? notas + '\n' : '') +
                marca +
                ' — responsável por aluno com matrícula ativa. Retirado do funil de captação, sem apagar o registro.',
            )
          }

          $app.save(reg)

          // Relê para confirmar que arquivou de verdade.
          const conf = $app.findRecordById('deals', alvos[i].id)
          if (conf.getBool('archived')) {
            arquivados++
            alvos[i].arquivado = true
          } else {
            falhas.push(alvos[i].id + ': não ficou arquivado')
          }
        } catch (errS) {
          falhas.push(alvos[i].id + ': ' + errS.message)
        }
      }
      console.log(
        'arquivar: ' +
          arquivados +
          ' de ' +
          alvos.length +
          ' arquivado(s), ' +
          etiquetados +
          ' etiquetado(s), ' +
          falhas.length +
          ' falha(s)',
      )
    }

    return e.json(200, {
      ok: true,
      modo: aplicar ? 'aplicado' : 'simulacao — nada foi alterado',
      alunos_ativos: alunosAtivos,
      telefones_de_responsaveis: Object.keys(daEscola).length,
      familias_da_escola_abertas_no_funil: abertos,
      por_etapa: porEtapa,
      ja_arquivados_antes: jaArquivados,
      etiqueta_criada: tagId ? 'ok' : 'falhou',
      arquivados: arquivados,
      etiquetados: etiquetados,
      falhas: falhas,
      lista: alvos.length <= 200 ? alvos : alvos.slice(0, 200),
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
