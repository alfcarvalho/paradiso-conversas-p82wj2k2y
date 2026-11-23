// Agendamento de visita — formulário público + calendário de horários.
//
// IMPORTANTE: todo o código vive DENTRO de cada callback. Hooks do PocketBase
// rodam cada callback numa VM separada e não enxergam função nem constante de
// topo (o pipeline de QA reprova com "Hook scoping error"). Por isso os helpers
// são repetidos dentro de cada rota — parece redundante, mas é o único jeito.
//
// JORNADA (pedido da direção em 14/11/2026)
// -----------------------------------------
//   visita marcada         → confirmação já no agendamento
//   véspera                → confirmação da visita
//   1 hora antes           → lembrete com endereço
//   depois da visita       → "o que achou?", dúvidas e link da pré-matrícula
// As três últimas ficam em `acompanhamento_visitas.js` (cron).

// ---------------------------------------------------------------------------
// GET /backend/v1/public/horarios-visita/{slug}
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/public/horarios-visita/{slug}', (e) => {
  try {
    // ATENÇÃO: o roteador usa `{nome}` para parâmetro. Com `:nome` o caminho é
    // casado literalmente e a rota devolve 404.
    const slug = ('' + (e.request.pathValue('slug') || '')).trim().toLowerCase()

    // Resolve a escola comparando em memória: filtrar por campo de texto
    // recém-criado não resolveu no runtime do hook (ver public_pre_matricula.js).
    let teamId = ''
    try {
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        let apelido = ''
        try {
          apelido = (times[i].getString('public_slug') || '').trim().toLowerCase()
        } catch (_) {
          apelido = ''
        }
        if ((apelido && apelido === slug) || times[i].id === slug) {
          teamId = times[i].id
          break
        }
      }
    } catch (_) {}
    if (!teamId) return e.json(404, { ok: false, erro: 'Escola não encontrada' })

    // Quantas visitas já existem por horário (cada slot aceita 1 família).
    const ocupados = {}
    try {
      const deals = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && visit_date != ""',
        'visit_date',
        5000,
        0,
        { t: teamId },
      )
      for (let i = 0; i < deals.length; i++) {
        const vd = deals[i].getDateTime('visit_date')
        if (!vd) continue
        const iso = vd.string()
        if (!iso) continue
        const k = iso.substring(0, 16)
        ocupados[k] = (ocupados[k] || 0) + 1
      }
    } catch (errOc) {
      console.log('horarios-visita: erro ao contar ocupados: ' + errOc.message)
    }

    // GRADE PADRÃO DE VISITAS (informada pelo Alfredo em 14/11/2026, a partir
    // da agenda que a escola já usa). Repete toda semana:
    //   segunda, quarta e sexta → manhã (sexta sem o horário das 15h)
    //   terça e quinta          → tarde
    //   sábado e domingo        → não há visita
    // Cada horário recebe UMA família: é assim que a agenda funciona hoje, e é
    // o que faz o horário desaparecer da página quando alguém marca.
    //
    // ISTO É SÓ O PADRÃO. A grade que vale é a da coleção `visit_schedule`,
    // que a secretaria edita pelo CRM. O padrão só responde por dia que nunca
    // foi mexido — assim a página nunca fica sem horário por falta de registro.
    const PADRAO = {
      0: [], // domingo
      1: ['08:15', '09:15', '10:15', '15:00'], // segunda
      2: ['13:00', '14:00', '15:00', '16:00'], // terça
      3: ['08:15', '09:15', '10:15', '15:00'], // quarta
      4: ['13:00', '14:00', '15:00', '16:00'], // quinta
      5: ['08:15', '09:15', '10:15'], // sexta
      6: [], // sábado
    }
    const NOMES_DIA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

    const lerHoras = (txt) => {
      try {
        const arr = JSON.parse('' + (txt || '[]'))
        if (Object.prototype.toString.call(arr) !== '[object Array]') return []
        const saida = []
        for (let i = 0; i < arr.length; i++) {
          const h = ('' + arr[i]).trim()
          if (/^\d{2}:\d{2}$/.test(h) && saida.indexOf(h) === -1) saida.push(h)
        }
        saida.sort()
        return saida
      } catch (_) {
        return []
      }
    }

    // Grade editada pela secretaria (dia da semana → horários)
    const grade = {}
    try {
      const regs = $app.findRecordsByFilter('visit_schedule', 'team = {:t}', 'weekday', 20, 0, {
        t: teamId,
      })
      for (let i = 0; i < regs.length; i++) {
        grade[regs[i].getInt('weekday')] = lerHoras(regs[i].getString('hours'))
      }
    } catch (errG) {
      console.log('horarios-visita: grade do painel indisponível: ' + errG.message)
    }
    const horariosDoDia = (dow) =>
      grade[dow] !== undefined && grade[dow] !== null ? grade[dow] : PADRAO[dow] || []

    // Bloqueios pontuais: dia inteiro e horário avulso
    const diaBloqueado = {}
    const horaBloqueada = {}
    try {
      const bl = $app.findRecordsByFilter('visit_blocks', 'team = {:t}', 'date', 500, 0, {
        t: teamId,
      })
      for (let i = 0; i < bl.length; i++) {
        const d = bl[i].getDateTime('date')
        if (!d) continue
        const iso = d.string()
        if (!iso) continue
        const soData = iso.substring(0, 10)
        const hora = (bl[i].getString('hour') || '').trim()
        if (hora) horaBloqueada[soData + ' ' + hora] = true
        else diaBloqueado[soData] = true
      }
    } catch (errB) {
      console.log('horarios-visita: bloqueios indisponíveis: ' + errB.message)
    }

    const agora = new Date()
    const dias = []
    for (let d = 0; d < 21 && dias.length < 12; d++) {
      const dia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + d)
      const dow = dia.getDay()
      const lista = horariosDoDia(dow)
      if (lista.length === 0) continue // sem visita nesse dia da semana

      const mesNum = String(dia.getMonth() + 1).padStart(2, '0')
      const diaNum = String(dia.getDate()).padStart(2, '0')
      const dataIso = dia.getFullYear() + '-' + mesNum + '-' + diaNum
      if (diaBloqueado[dataIso]) continue // dia inteiro bloqueado pela escola

      const slots = []
      for (let s = 0; s < lista.length; s++) {
        const hora = lista[s]
        const quando = new Date(
          dia.getFullYear(),
          dia.getMonth(),
          dia.getDate(),
          parseInt(hora.substring(0, 2), 10),
          parseInt(hora.substring(3, 5), 10),
        )
        // 2 horas de antecedência mínima
        if (quando.getTime() - agora.getTime() < 2 * 60 * 60 * 1000) continue
        // horário bloqueado avulso (feriado à tarde, reunião, formação)
        if (horaBloqueada[dataIso + ' ' + hora]) continue
        // a chave tem de estar no mesmo formato gravado no banco (UTC)
        const chaveIso = quando.toISOString().substring(0, 16)
        if ((ocupados[chaveIso] || 0) >= 1) continue
        slots.push(hora)
      }
      if (slots.length === 0) continue

      dias.push({
        data: dataIso,
        dia_semana: dow,
        rotulo: NOMES_DIA[dow] + ' · ' + diaNum + '/' + mesNum,
        horarios: slots,
      })
    }

    return e.json(200, { ok: true, dias: dias })
  } catch (err) {
    console.log('horarios-visita erro: ' + err.message)
    return e.json(500, { ok: false, erro: 'Não foi possível carregar os horários.' })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/public/agendar-visita
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/public/agendar-visita', (e) => {
  const erros = []
  try {
    const b = (e.requestInfo() || {}).body || {}

    const limpar = (v) => ('' + (v || '')).replace(/\s+/g, ' ').trim()
    const soDigitos = (v) => ('' + (v || '')).replace(/\D/g, '')

    // anti-bot: humano não vê este campo
    if (limpar(b._gotcha) !== '') return e.json(200, { ok: true })

    const slug = limpar(b.school_slug).toLowerCase()
    if (!slug) return e.badRequestError('school_slug é obrigatório')

    let teamId = ''
    let teamName = ''
    let urlPreMatricula = ''
    let modoTeste = false
    try {
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      // (lê o interruptor de teste junto com o cadastro da escola)
      for (let i = 0; i < times.length; i++) {
        let apelido = ''
        try {
          apelido = (times[i].getString('public_slug') || '').trim().toLowerCase()
        } catch (_) {
          apelido = ''
        }
        if ((apelido && apelido === slug) || times[i].id === slug) {
          teamId = times[i].id
          teamName = times[i].getString('name') || ''
          try {
            urlPreMatricula = (times[i].getString('pre_matricula_url') || '').trim()
          } catch (_) {}
          try {
            modoTeste = times[i].getBool('visit_test_mode') === true
          } catch (_) {
            modoTeste = false
          }
          break
        }
      }
    } catch (_) {}
    if (!teamId) return e.badRequestError('Escola não encontrada')

    // ------------------------------------------------------------- dados
    const mae = limpar(b.mae)
    const pai = limpar(b.pai)
    const crianca = limpar(b.crianca_nome)
    const nascimento = limpar(b.crianca_nascimento)
    const periodo = limpar(b.periodo)
    const comoConheceu = limpar(b.como_conheceu)
    const observacoes = ('' + (b.observacoes || '')).trim().slice(0, 1000)
    const consentimento = b.consentimento === true

    let telefone = soDigitos(b.telefone)
    if (telefone.length === 10 || telefone.length === 11) telefone = '55' + telefone

    const data = limpar(b.data)
    const hora = limpar(b.hora)

    if (!mae && !pai) erros.push('Informe o nome da mãe ou do pai.')
    if (telefone.length < 12 || telefone.length > 15)
      erros.push('Informe um WhatsApp válido com DDD.')
    if (crianca.length < 3) erros.push('Informe o nome completo da criança.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento))
      erros.push('Informe a data de nascimento da criança.')
    if (!consentimento) erros.push('É necessário autorizar o uso dos dados.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora)) {
      erros.push('Escolha o dia e o horário da visita.')
    }

    const PERIODOS = ['Semi-integral', 'Integral', 'Regular', 'Ainda não sei']
    const periodoFinal = PERIODOS.indexOf(periodo) !== -1 ? periodo : 'Ainda não sei'

    if (erros.length > 0) return e.json(400, { ok: false, erros: erros })

    // -------------------------------------------------- horário é válido?
    const quando = new Date(data + 'T' + hora + ':00')
    if (isNaN(quando.getTime())) return e.json(400, { ok: false, erros: ['Data inválida.'] })
    if (quando.getTime() - Date.now() < 60 * 60 * 1000) {
      return e.json(400, {
        ok: false,
        erros: ['Escolha um horário com pelo menos 1 hora de antecedência.'],
      })
    }
    // Mesma grade do calendário (ver rota GET): padrão da escola + o que a
    // secretaria editou no CRM. Se as duas fontes divergissem, a página
    // ofereceria um horário que o agendamento recusa — o pior tipo de erro,
    // porque acontece com a família já preenchendo tudo.
    const PADRAO = {
      0: [],
      1: ['08:15', '09:15', '10:15', '15:00'],
      2: ['13:00', '14:00', '15:00', '16:00'],
      3: ['08:15', '09:15', '10:15', '15:00'],
      4: ['13:00', '14:00', '15:00', '16:00'],
      5: ['08:15', '09:15', '10:15'],
      6: [],
    }
    const lerHorasPost = (txt) => {
      try {
        const arr = JSON.parse('' + (txt || '[]'))
        if (Object.prototype.toString.call(arr) !== '[object Array]') return []
        const saida = []
        for (let i = 0; i < arr.length; i++) {
          const h = ('' + arr[i]).trim()
          if (/^\d{2}:\d{2}$/.test(h) && saida.indexOf(h) === -1) saida.push(h)
        }
        return saida
      } catch (_) {
        return []
      }
    }

    const dow = quando.getDay()
    let permitidos = PADRAO[dow] || []
    try {
      const reg = $app.findRecordsByFilter(
        'visit_schedule',
        'team = {:t} && weekday = {:d}',
        '',
        1,
        0,
        { t: teamId, d: dow },
      )
      if (reg.length > 0) permitidos = lerHorasPost(reg[0].getString('hours'))
    } catch (_) {}

    if (permitidos.indexOf(hora) === -1) {
      return e.json(400, {
        ok: false,
        erros: ['Este horário não está disponível para visita. Escolha outro.'],
      })
    }

    // Bloqueio lançado pela escola (feriado, reunião, formação):
    // dia inteiro ou só aquele horário.
    try {
      // usa o dia do formulário, exatamente como a página montou — evita
      // divergência de fuso entre o que a família viu e o que é validado
      const diaIso = data
      const bls = $app.findRecordsByFilter('visit_blocks', 'team = {:t}', 'date', 500, 0, {
        t: teamId,
      })
      for (let i = 0; i < bls.length; i++) {
        const d = bls[i].getDateTime('date')
        if (!d) continue
        const iso = d.string()
        if (!iso || iso.substring(0, 10) !== diaIso) continue
        const h = (bls[i].getString('hour') || '').trim()
        if (!h || h === hora) {
          return e.json(409, {
            ok: false,
            erros: ['A escola não tem visita nesse horário. Escolha outro dia ou horário.'],
          })
        }
      }
    } catch (_) {}

    // ------------------------------------------------------- vaga livre?
    try {
      const doTime = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && visit_date != ""',
        'visit_date',
        5000,
        0,
        { t: teamId },
      )
      for (let i = 0; i < doTime.length; i++) {
        const vd = doTime[i].getDateTime('visit_date')
        if (!vd) continue
        if (Math.abs(vd.unix() * 1000 - quando.getTime()) < 60 * 1000) {
          return e.json(409, {
            ok: false,
            erros: ['Esse horário acabou de ser ocupado. Escolha outro.'],
          })
        }
      }
    } catch (_) {}

    // -------------------------------------------------- etapa do funil
    let stageVisita = ''
    try {
      const etapas = $app.findRecordsByFilter(
        'pipeline_stages',
        'team = {:t}',
        'position',
        100,
        0,
        {
          t: teamId,
        },
      )
      for (let i = 0; i < etapas.length; i++) {
        if ((etapas[i].getString('name') || '').toLowerCase().indexOf('visita agendada') !== -1) {
          stageVisita = etapas[i].id
          break
        }
      }
      if (!stageVisita) {
        for (let i = 0; i < etapas.length; i++) {
          if (!etapas[i].getBool('is_closed')) {
            stageVisita = etapas[i].id
            break
          }
        }
      }
    } catch (_) {}
    if (!stageVisita)
      return e.json(500, { ok: false, erros: ['Funil da escola sem etapa aberta.'] })

    // --------------------------------------- família já está no funil?
    // Comparação pelos últimos 8 dígitos: telefone gravado com formatação
    // ("(11) 98765-1122") não casa com filtro por texto. Já causou duplicata.
    const chave = telefone.slice(-8)
    let deal = null
    try {
      const todos = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 20000, 0, {
        t: teamId,
      })
      for (let i = 0; i < todos.length; i++) {
        const p = soDigitos(todos[i].getString('contact_phone'))
        if (p && p.slice(-8) === chave) {
          deal = todos[i]
          break
        }
      }
    } catch (_) {}

    const agoraPb = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'
    const nomeContato = mae || pai
    const dataBr = data.substring(8, 10) + '/' + data.substring(5, 7) + '/' + data.substring(0, 4)

    // -----------------------------------------------------------------
    // MODO TESTE — RETORNA ANTES DE QUALQUER ESCRITA
    //
    // Na primeira versão este bloco ficou DEPOIS do trecho que grava o negócio.
    // Resultado: a página dizia "nada foi gravado" e o CRM recebia a visita.
    // Um teste que grava e mente é pior que não ter teste.
    // -----------------------------------------------------------------
    if (modoTeste) {
      return e.json(200, {
        ok: true,
        modo_teste: true,
        escola: teamName,
        data: dataBr,
        hora: hora,
        crianca: crianca,
        confirmacao: 'nao_enviado_modo_teste',
        criado: false,
        pre_matricula_url: urlPreMatricula,
      })
    }

    // O banco guarda a visita no formato do PocketBase; `quando` está no fuso do
    // navegador do servidor (UTC), que é o mesmo usado pelo agendamento.
    const visitaIso = quando.toISOString().replace('T', ' ').substring(0, 19) + 'Z'

    let linhaRastro =
      '[Agendamento de visita] ' +
      dataBr +
      ' às ' +
      hora +
      ' · ' +
      crianca +
      ' (' +
      nascimento.split('-').reverse().join('/') +
      ') · período pretendido: ' +
      periodoFinal +
      (comoConheceu ? ' · como conheceu: ' + comoConheceu : '') +
      (observacoes ? ' · obs: ' + observacoes : '')

    let criadoAgora = false
    if (deal) {
      if (!deal.getString('contact_name')) deal.set('contact_name', nomeContato)
      if (!deal.getString('contact_phone')) deal.set('contact_phone', telefone)
      if (mae && !deal.getString('mother_name')) deal.set('mother_name', mae)
      if (pai && !deal.getString('father_name')) deal.set('father_name', pai)

      // A FAMÍLIA NÃO PERDE A VISITA QUE JÁ TINHA.
      //
      // Este era o defeito mais caro da tela. Quando a família já estava no
      // funil, o código fazia `deal.set('visit_date', visitaIso)` sem olhar o
      // que havia antes: a SEGUNDA marcação sobrescrevia a PRIMEIRA. O dado
      // parecia certo (havia uma visita gravada), então nem o log nem a tela
      // denunciavam — a família simplesmente aparecia na agenda no dia errado,
      // e a primeira visita desaparecia sem ninguém ter cancelado.
      //
      // Visto em 14/11/2026 no cadastro da família do Alfredo: 4 marcações
      // feitas, 1 sobrevivente.
      //
      // Agora: se já existe visita marcada para OUTRO dia/hora, esta é uma
      // segunda visita. A anterior vira registro em `activities` (para a
      // secretaria não perder o compromisso) e a nova entra no negócio, que é
      // o que a agenda lê hoje.
      const visitaAnterior = deal.getString('visit_date')
      if (visitaAnterior) {
        const anteriorMs = new Date(String(visitaAnterior).replace(' ', 'T')).getTime()
        const novaMs = new Date(String(visitaIso).replace(' ', 'T')).getTime()
        const mesmoHorario =
          !isNaN(anteriorMs) && !isNaN(novaMs) && Math.abs(anteriorMs - novaMs) < 60 * 1000
        if (!mesmoHorario) {
          // Guarda a anterior no histórico antes de sobrescrever.
          try {
            const actCol = $app.findCollectionByNameOrId('activities')
            const act = new Record(actCol)
            act.set('deal', deal.id)
            act.set('type', 'meeting')
            act.set(
              'title',
              'Visita anterior registrada pela família: ' +
                String(visitaAnterior).substring(8, 10) +
                '/' +
                String(visitaAnterior).substring(5, 7) +
                ' às ' +
                String(visitaAnterior).substring(11, 16) +
                ' — substituída por novo agendamento',
            )
            act.set('completed', true)
            act.set('completed_at', agoraPb)
            $app.save(act)
            linhaRastro =
              linhaRastro +
              ' · havia visita anterior em ' +
              String(visitaAnterior).substring(8, 10) +
              '/' +
              String(visitaAnterior).substring(5, 7) +
              ' às ' +
              String(visitaAnterior).substring(11, 16)
          } catch (errAnt) {
            console.log('agendar-visita: falha ao registrar visita anterior: ' + errAnt.message)
          }
        }
      }
      deal.set('visit_date', visitaIso)
      const notasAntigas = deal.getString('notes') || ''
      if (notasAntigas.indexOf(linhaRastro) === -1) {
        deal.set('notes', (notasAntigas ? notasAntigas + '\n' : '') + linhaRastro)
      }
      // Avança o funil só para frente: nunca volta uma etapa já conquistada.
      const etapaAtual = deal.getString('stage')
      let avancar = !etapaAtual
      if (etapaAtual && etapaAtual !== stageVisita) {
        try {
          const posAtual = $app.findRecordById('pipeline_stages', etapaAtual).getInt('position')
          const posVisita = $app.findRecordById('pipeline_stages', stageVisita).getInt('position')
          avancar = posAtual < posVisita
        } catch (_) {
          avancar = false
        }
      }
      if (avancar) deal.set('stage', stageVisita)

      // A CRIANÇA PRECISA APARECER NO NEGÓCIO JÁ EXISTENTE.
      //
      // Quando a família já está no funil, o código só mexia na etapa e na
      // data: `child_name` e `child_dob` continuavam vazios. Resultado prático
      // (visto em 14/11/2026 no cadastro da própria família do Alfredo): a
      // visita aparecia na agenda sem dizer de qual criança se tratava, e a
      // secretaria tinha que abrir as observações para descobrir.
      //
      // Não sobrescreve quando já há criança gravada: o negócio é da FAMÍLIA,
      // e uma segunda visita pode ser de outro filho. Nesse caso a criança
      // nova entra em `deal_children`, que suporta várias.
      // Data de nascimento NÃO é gravada (diretriz: datas fora das bases —
      // virão por carga específica); o nome da criança continua sendo gravado.
      if (!deal.getString('child_name')) {
        deal.set('child_name', crianca)
      }
      deal.set('last_activity_at', agoraPb)
      $app.save(deal)
    } else {
      const col = $app.findCollectionByNameOrId('deals')
      const novo = new Record(col)
      novo.set('team', teamId)
      novo.set('title', nomeContato + ' — visita agendada')
      novo.set('contact_name', nomeContato)
      novo.set('contact_phone', telefone)
      if (mae) novo.set('mother_name', mae)
      if (pai) novo.set('father_name', pai)
      novo.set('child_name', crianca)
      // child_dob nasce vazio (diretriz: datas fora das bases)
      novo.set('visit_date', visitaIso)
      novo.set('stage', stageVisita)
      novo.set('origin', 'site')
      novo.set('outcome', 'em_andamento')
      novo.set('last_activity_at', agoraPb)
      novo.set('notes', linhaRastro + ' · consentimento LGPD registrado')
      $app.save(novo)
      deal = novo
      criadoAgora = true
    }

    // (o retorno do modo teste fica ANTES de qualquer escrita — ver acima)

    // ------------------------------------------------------ criança
    try {
      const norm = (s) =>
        ('' + (s || ''))
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      const ja = $app.findRecordsByFilter('deal_children', 'deal = {:d}', 'position', 50, 0, {
        d: deal.id,
      })
      let existe = false
      for (let i = 0; i < ja.length; i++) {
        if (norm(ja[i].getString('full_name')) === norm(crianca)) existe = true
      }
      if (!existe) {
        const colFilhos = $app.findCollectionByNameOrId('deal_children')
        const f = new Record(colFilhos)
        f.set('team', teamId)
        f.set('deal', deal.id)
        f.set('full_name', crianca)
        // birth_date nasce vazio (diretriz: datas fora das bases)
        f.set('notes', 'período pretendido: ' + periodoFinal + ' · visita agendada pelo site')
        f.set('position', Math.min(ja.length + 1, 5))
        $app.save(f)
      }
    } catch (errFilho) {
      console.log('agendar-visita: erro ao gravar criança: ' + errFilho.message)
    }

    // ------------------------------------- mensagem de confirmação (inline)
    let confirmacao = 'pendente'
    // PAUSA GLOBAL DE AUTOMAÇÕES (0073): enquanto automations_enabled=false no
    // time, a confirmação de visita NÃO sai pela Meta — mesmo caminho do modo
    // teste (`confirmacao: 'nao_enviado'`). O agendamento em si continua
    // gravando negócio, criança e conversa; só o envio é cortado.
    let automacoesLigadas = false
    try {
      automacoesLigadas =
        $app.findRecordById('teams', teamId).getBool('automations_enabled') === true
    } catch (_) {
      automacoesLigadas = false
    }
    if (!automacoesLigadas) {
      confirmacao = 'nao_enviado'
      console.log(
        'agendar-visita: confirmação não enviada — automations_enabled=false (pausa global) no time ' +
          teamId,
      )
    }
    if (confirmacao === 'pendente') {
      try {
        let token = ''
        let phoneId = ''
        try {
          token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
          // A confirmação de visita vai para a FAMÍLIA: sai pelo celular
          // (61 9888-0026), o número que ela conhece e reconhece.
          phoneId =
            ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
            ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
        } catch (_) {}
        if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
        if (!phoneId) phoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

        if (!token || !phoneId) {
          confirmacao = 'sem credencial da Meta'
        } else {
          const primeiro = (nomeContato || '').split(' ')[0]
          const texto =
            'Olá, ' +
            primeiro +
            '! Sua visita à ' +
            (teamName || 'nossa escola') +
            ' está marcada para ' +
            dataBr +
            ' às ' +
            hora +
            '. A visita dura cerca de 40 minutos e é acompanhada pela nossa equipe. ' +
            'Endereço: QE 26, Conjunto A, casa 1 — Guará II. ' +
            'Se precisar remarcar, é só responder aqui.'

          const res = $http.send({
            url: 'https://graph.facebook.com/v21.0/' + phoneId + '/messages',
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + token,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: telefone,
              type: 'text',
              text: { preview_url: false, body: texto },
            }),
            timeout: 20,
          })

          if (res.statusCode >= 200 && res.statusCode < 300) {
            confirmacao = 'enviada'
            // grava no histórico da conversa, para a secretaria ver na Central
            try {
              const ck = telefone.length > 9 ? telefone.slice(-9) : telefone
              let conv = null
              const achadas = $app.findRecordsByFilter(
                'whatsapp_conversations',
                'team = {:t}',
                '-created',
                300,
                0,
                { t: teamId },
              )
              for (let i = 0; i < achadas.length; i++) {
                const tel = (achadas[i].getString('phone_number') || '').replace(/\D/g, '')
                const c = tel.length > 9 ? tel.slice(-9) : tel
                if (c && c === ck) {
                  conv = achadas[i]
                  break
                }
              }
              if (!conv) {
                const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
                conv = new Record(convCol)
                conv.set('team', teamId)
                conv.set('phone_number', '+' + telefone)
                conv.set('family_name', 'Contato +' + telefone)
                // O select `status` só aceita bot_active / human_takeover /
                // closed / waiting_family. Aqui estava 'bot', que NÃO existe:
                // o save estourava "Invalid value bot" e o histórico da
                // confirmação nunca era gravado — a visita ficava no funil, mas
                // a Central de Conversas não mostrava que a família foi avisada.
                conv.set('status', 'bot_active')
              }
              // ---------------------------------------------------------------
              // LEITURA CORRETA DO HISTÓRICO (corrigido 17/11/2026)
              //
              // O campo json chega como BYTES. `JSON.parse(JSON.stringify(raw))`
              // com bytes devolve array de NÚMEROS; gravar isso inflava a
              // conversa a cada confirmação de visita, enchendo a tela de
              // bolhas vazias com tique.
              // ---------------------------------------------------------------
              const decodificarBytesUtf8 = (h) => {
                let s = ''
                for (let i = 0; i < h.length; i++) {
                  const b = h[i]
                  if (b < 0x80) s += String.fromCharCode(b)
                  else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
                    s += String.fromCharCode(((b & 0x1f) << 6) | (h[i + 1] & 0x3f))
                    i += 1
                  } else if (b >= 0xe0 && b < 0xf0 && i + 2 < h.length) {
                    s += String.fromCharCode(
                      ((b & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
                    )
                    i += 2
                  } else if (b >= 0xf0 && i + 3 < h.length) {
                    const cp =
                      ((b & 0x07) << 18) |
                      ((h[i + 1] & 0x3f) << 12) |
                      ((h[i + 2] & 0x3f) << 6) |
                      (h[i + 3] & 0x3f)
                    const c2 = cp - 0x10000
                    s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
                    i += 3
                  } else i += 1
                }
                return s
              }
              const lerHistorico = (bruto) => {
                const saida = []
                const absorver = (valor) => {
                  if (valor === null || valor === undefined) return
                  if (typeof valor === 'string') {
                    try {
                      absorver(JSON.parse(valor))
                    } catch (_) {}
                    return
                  }
                  if (!Array.isArray(valor)) {
                    if (typeof valor === 'object' && (valor.text || valor.sender)) saida.push(valor)
                    return
                  }
                  let bloco = []
                  const despejar = () => {
                    if (!bloco.length) return
                    const copia = bloco
                    bloco = []
                    try {
                      absorver(JSON.parse(decodificarBytesUtf8(copia)))
                    } catch (_) {}
                  }
                  for (let i = 0; i < valor.length; i++) {
                    const item = valor[i]
                    if (typeof item === 'number') {
                      bloco.push(item)
                      continue
                    }
                    despejar()
                    if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
                    else if (typeof item === 'string') {
                      try {
                        absorver(JSON.parse(item))
                      } catch (_) {}
                    } else if (Array.isArray(item)) absorver(item)
                  }
                  despejar()
                }
                absorver(bruto)

                const limpo = []
                for (let i = 0; i < saida.length; i++) {
                  const m = saida[i]
                  if (!m || typeof m !== 'object') continue
                  const txt = ('' + (m.text || '')).trim()
                  if (!txt) continue
                  const quem = m.sender === 'family' || m.sender === 'bot' ? m.sender : 'human'
                  const anterior = limpo.length ? limpo[limpo.length - 1] : null
                  if (anterior && anterior.text === txt && anterior.sender === quem) continue
                  limpo.push({ sender: quem, text: txt, timestamp: m.timestamp || '' })
                }
                return limpo
              }

              const hist = lerHistorico(conv.get('messages_history'))
              const agoraHist = new Date().toISOString()
              hist.push({ sender: 'bot', text: texto, timestamp: agoraHist })
              const cortadoHist = hist.length > 60 ? hist.slice(hist.length - 60) : hist
              conv.set('last_message', texto)
              conv.set('last_message_at', agoraHist)
              conv.set('message_count', cortadoHist.length)
              // Array de objetos: formato correto do campo json.
              conv.set('messages_history', cortadoHist)
              try {
                conv.set('deal', deal.id)
              } catch (_) {}
              $app.save(conv)
            } catch (errHist) {
              console.log('agendar-visita: histórico falhou: ' + errHist.message)
            }
          } else {
            const j = res.json || {}
            const motivo = (j.error && j.error.message) || 'falha na Meta'
            confirmacao = 'falhou: ' + motivo
          }
        }
      } catch (errMsg) {
        confirmacao = 'falhou: ' + errMsg.message
      }
    }

    // ------------------------------------- avisa a equipe dentro do CRM
    try {
      const colNotif = $app.findCollectionByNameOrId('notifications')
      const membros = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 50, 0, {
        t: teamId,
      })
      const primeiro = (nomeContato || '').split(' ')[0] || 'família'
      for (let i = 0; i < membros.length && i < 10; i++) {
        const u = membros[i].getString('user')
        if (!u) continue
        const n = new Record(colNotif)
        n.set('user', u)
        n.set('title', 'Visita agendada: ' + primeiro)
        n.set('message', dataBr + ' às ' + hora + ' — ' + crianca + '. Confira na agenda.')
        try {
          n.set('team', teamId)
        } catch (_) {}
        $app.save(n)
      }
    } catch (_) {}

    return e.json(200, {
      ok: true,
      escola: teamName,
      data: dataBr,
      hora: hora,
      crianca: crianca,
      confirmacao: confirmacao,
      criado: criadoAgora,
      pre_matricula_url: urlPreMatricula,
    })
  } catch (err) {
    console.log('agendar-visita erro: ' + err.message + ' | ' + erros.join('; '))
    return e.json(500, { ok: false, erros: ['Não foi possível agendar agora. Tente novamente.'] })
  }
})
