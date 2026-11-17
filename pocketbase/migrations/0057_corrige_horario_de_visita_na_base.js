// CONSERTA A BASE DE CONHECIMENTO SOBRE VISITA, HORÁRIO E LINK.
//
// ORIGEM DO PROBLEMA
//
// A migration 0008 gravou, dentro do campo `metadata` de um registro de
// `knowledge_base`, a pergunta "Como agendar uma visita presencial?" com a
// resposta:
//
//   "Nossos horários de visita são de segunda a sexta, das 8h às 11h e das
//    14h às 17h, além de sábados pela manhã com agendamento prévio."
//
// ISSO NÃO EXISTE. A agenda real da escola é fixa e não tem nada a ver:
//   segunda, quarta e sexta → 08:15, 09:15, 10:15 e 15:00 (sexta sem 15:00)
//   terça e quinta          → 13:00, 14:00, 15:00 e 16:00
//   sábado e domingo        → fechado
// Cada horário recebe UMA família, e quem sabe o que está livre é a página
// /visita/<slug>.
//
// A mesma base ainda carrega o link morto https://calendar.app.google/... em
// dois textos ("Link oficial:" e "Como agendo uma visita?"). O Google não
// serve mais esse calendário: a família abre e não consegue marcar nada.
//
// Por que isso é grave: a IA responde com base nessa base. Enquanto a frase
// estiver lá, o bot informa horário errado com toda a convicção, a secretaria
// confirma o que a família leu, e a família aparece num horário sem vaga — ou
// num sábado com a escola fechada.
//
// O QUE ESTA MIGRATION FAZ
//
// Varre a base de conhecimento do time e:
//   1. reescreve a resposta de toda P&R que trate de agendar visita, sem
//      listar horário nenhum — quem lista é a página de agendamento;
//   2. substitui qualquer URL do Google Calendar pelo link real, por REGEX
//      (a troca simples deixava o id do calendário sobrando na frase);
//   3. não apaga pergunta nenhuma: só corrige resposta errada.
//
// Idempotente: o texto que ela grava não casa com o filtro que ela procura.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'
    const LINK = 'https://crm-de-vendas-comercial-5ac50.goskip.app/visita/paradiso'

    // Resposta nova: acolhe, encaminha, e não promete horário.
    const RESPOSTA_VISITA =
      'A melhor forma de conhecer a escola é a visita: dura cerca de 40 minutos, ' +
      'é acompanhada pela nossa equipe e pela coordenação pedagógica. ' +
      'Você escolhe o dia e o horário direto aqui, e a página mostra só o que ' +
      'está realmente livre: ' +
      LINK

    // Regex de qualquer link do Google Calendar (com ou sem id).
    const RE_GOOGLE = /https?:\/\/calendar\.app\.google\/\S*/g

    const trocaLink = (texto) => ('' + texto).replace(RE_GOOGLE, LINK)

    let perguntasCorrigidas = 0
    let linksTrocados = 0

    // ----------------------------------------------------------------
    // 1. knowledge_base — campo `metadata` (array de {question, answer})
    //    e campo `content` (texto corrido)
    // ----------------------------------------------------------------
    let bases = []
    try {
      bases = app.findRecordsByFilter('knowledge_base', 'team = {:t}', '', 200, 0, { t: TEAM })
    } catch (errLista) {
      console.log('0057: falha ao listar knowledge_base: ' + errLista.message)
    }

    for (let b = 0; b < bases.length; b++) {
      const rec = bases[b]
      let mexeu = false

      // ---- metadata ----
      // O campo pode chegar como texto JSON ou já como array; tratar os dois.
      let lista = null
      try {
        const bruto = rec.get('metadata')
        if (bruto) {
          if (Object.prototype.toString.call(bruto) === '[object Array]') {
            lista = JSON.parse(JSON.stringify(bruto))
          } else {
            lista = JSON.parse('' + bruto)
          }
        }
      } catch (errMetaParse) {
        lista = null
      }

      if (lista && Object.prototype.toString.call(lista) === '[object Array]') {
        for (let i = 0; i < lista.length; i++) {
          const item = lista[i] || {}
          const q = ('' + (item.question || '')).toLowerCase()
          const a = '' + (item.answer || '')

          // (a) P&R de visita sem o link certo → resposta nova
          const falaDeVisita = q.indexOf('visita') !== -1 || q.indexOf('agendar') !== -1
          if (falaDeVisita && a.indexOf(LINK) === -1) {
            item.answer = RESPOSTA_VISITA
            perguntasCorrigidas++
            mexeu = true
            console.log('0057: P&R reescrita — "' + (item.question || '') + '"')
          } else if (a.indexOf('calendar.app.google') !== -1) {
            // (b) qualquer link do Google → link real
            item.answer = trocaLink(a)
            linksTrocados++
            mexeu = true
          }
        }

        if (mexeu) {
          try {
            rec.set('metadata', JSON.stringify(lista))
          } catch (errSet) {
            // Se o campo for JSON nativo, gravar o array direto.
            rec.set('metadata', lista)
          }
        }
      }

      // ---- content ----
      try {
        const cont = rec.getString('content') || ''
        if (cont && cont.indexOf('calendar.app.google') !== -1) {
          rec.set('content', trocaLink(cont))
          linksTrocados++
          mexeu = true
        }
      } catch (_) {}

      if (mexeu) {
        try {
          app.save(rec)
          console.log('0057: knowledge_base atualizada (' + rec.id + ')')
        } catch (errSave) {
          console.log('0057: falha ao salvar ' + rec.id + ': ' + errSave.message)
        }
      }
    }

    // ----------------------------------------------------------------
    // 2. knowledge_base_items — uma linha por P&R
    // ----------------------------------------------------------------
    try {
      const itens = app.findRecordsByFilter('knowledge_base_items', 'team = {:t}', '', 500, 0, {
        t: TEAM,
      })
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const q = (it.getString('question') || '').toLowerCase()
        const a = it.getString('answer') || ''
        if (!a) continue

        let novo = a
        const falaDeVisita = q.indexOf('visita') !== -1 || q.indexOf('agendar') !== -1

        if (falaDeVisita && a.indexOf(LINK) === -1) {
          novo = RESPOSTA_VISITA
          perguntasCorrigidas++
          console.log('0057: item reescrito — "' + it.getString('question') + '"')
        } else if (a.indexOf('calendar.app.google') !== -1) {
          novo = trocaLink(a)
          linksTrocados++
        }

        if (novo !== a) {
          it.set('answer', novo)
          try {
            app.save(it)
          } catch (errItem) {
            console.log('0057: falha ao salvar item: ' + errItem.message)
          }
        }
      }
    } catch (errItens) {
      console.log('0057: falha em knowledge_base_items: ' + errItens.message)
    }

    // ----------------------------------------------------------------
    // 3. ai_agents — o objetivo do agente cita o link do Google
    // ----------------------------------------------------------------
    try {
      const agentes = app.findRecordsByFilter('ai_agents', 'team = {:t}', '', 100, 0, { t: TEAM })
      for (let i = 0; i < agentes.length; i++) {
        const ag = agentes[i]
        let mexeu = false
        for (const campo of ['purpose', 'system_prompt', 'fallback_message']) {
          try {
            const v = ag.getString(campo) || ''
            if (v && v.indexOf('calendar.app.google') !== -1) {
              const novo = trocaLink(v)
              try {
                ag.set(campo, novo)
                mexeu = true
                linksTrocados++
              } catch (_) {}
            }
          } catch (_) {}
        }
        if (mexeu) {
          try {
            app.save(ag)
            console.log('0057: agente atualizado (' + ag.id + ')')
          } catch (errAg) {
            console.log('0057: falha ao salvar agente: ' + errAg.message)
          }
        }
      }
    } catch (errAgentes) {
      // ai_agents pode não ter esse campo; não é bloqueante.
      console.log('0057: agentes: ' + errAgentes.message)
    }

    console.log(
      '0057: concluído — ' +
        perguntasCorrigidas +
        ' pergunta(s) sobre visita reescrita(s), ' +
        linksTrocados +
        ' link(s) do Google trocado(s)',
    )
  },
  (app) => {
    // Voltar atrás não restaura informação errada: o texto antigo estava
    // factualmente incorreto e não deve voltar.
  },
)
