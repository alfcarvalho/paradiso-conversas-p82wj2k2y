/// <reference path="../pb_data/types.d.ts" />

// 0026 — Ajustes de atendimento pedidos pela direção (11/11)
//
// 1. REMATRÍCULA: a família já é da casa. Não convidar para visita, não
//    perguntar se quer conhecer a escola, não mandar vídeo de apresentação.
//    Ir direto a prazos, valores e condições.
//
// 2. DESCONTO DE 12% DA ANUIDADE: REMOVIDO. O prazo (30/09/2026) já passou.
//    Sobra apenas o de 10% a partir de 01/10/2026.
//
// 3. ANUIDADE: só falar de pagamento de anuidade se a família PERGUNTAR
//    sobre descontos. Não oferecer espontaneamente.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'
    const kbCol = app.findCollectionByNameOrId('knowledge_base')

    const troca = (txt) => {
      let t = txt
      t = t.replace(/- \*\*Anualidade:\*\* 12% pagando até 30\/09 e 10% após essa data\./g, '')
      t = t.replace(
        /- \*\*Antecipação de anuidade\*\*\n- Quitação integral até \*\*30\/09\/2026: 12%\*\* de desconto\.\n- A partir de \*\*01\/10\/2026: 10%\*\*\./g,
        '',
      )
      t = t.replace(
        '### Antecipação de anuidade\n- Quitação integral até **30/09/2026: 12%** de desconto.\n- A partir de **01/10/2026: 10%**.',
        '### Antecipação de anuidade\nQuitação integral da anuidade em pagamento único: **10%** de desconto.\nFale disso apenas se a família perguntar sobre descontos.',
      )
      return t
    }

    // -----------------------------------------------------------------
    // 1. practical_info — tira os 12%
    // -----------------------------------------------------------------
    try {
      const sec = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = 'practical_info'`,
        '-updated',
        1,
        0,
      )
      if (sec.length > 0) {
        const rec = sec[0]
        let t = rec.getString('content') || ''

        // Remove a linha antiga de anualidade, se existir
        t = t.replace(/[^\n]*Anualidade[^\n]*12%[^\n]*\n?/gi, '')

        if (t.indexOf('### Antecipação de anuidade') === -1) {
          t +=
            '\n\n### Antecipação de anuidade\n' +
            'Quitação integral da anuidade em pagamento único: **10%** de desconto.\n' +
            'IMPORTANTE: só mencione isso se a família perguntar sobre descontos. Não ofereça espontaneamente.'
        } else {
          t = t.replace(
            /### Antecipação de anuidade[\s\S]*?(?=\n###|$)/,
            '### Antecipação de anuidade\n' +
              'Quitação integral da anuidade em pagamento único: **10%** de desconto.\n' +
              'IMPORTANTE: só mencione isso se a família perguntar sobre descontos. Não ofereça espontaneamente.\n',
          )
        }
        rec.set('content', t)
        app.save(rec)
      }
    } catch (err1) {
      console.log('0026: erro practical_info:', err1.message)
    }

    // -----------------------------------------------------------------
    // 2. faq — tira os 12% do texto da seção e das P&R
    // -----------------------------------------------------------------
    try {
      const sec = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = 'faq'`,
        '-updated',
        1,
        0,
      )
      if (sec.length > 0) {
        const rec = sec[0]
        let t = rec.getString('content') || ''
        t = t.replace(
          /### Antecipação de anuidade\n- Quitação integral até \*\*30\/09\/2026: 12%\*\* de desconto\.\n- A partir de \*\*01\/10\/2026: 10%\*\*\./,
          '### Antecipação de anuidade\nQuitação integral em pagamento único: **10%** de desconto. Só falar disso se a família perguntar.',
        )
        t = t.replace(/12% até 30\/09\/2026 e 10% depois/gi, '10% na quitação integral da anuidade')
        rec.set('content', t)
        app.save(rec)

        // P&R que citam 12%
        const items = app.findRecordsByFilter(
          'knowledge_base_items',
          `team = '${TEAM}' && knowledge_base = '${rec.id}'`,
          'order',
          300,
          0,
        )
        for (let i = 0; i < items.length; i++) {
          const it = items[i]
          const a = it.getString('answer') || ''
          const q = it.getString('question') || ''
          if (a.indexOf('12%') !== -1 || a.indexOf('30/09/2026') !== -1) {
            let novo = a
            novo = novo.replace(
              /Antecipação de anuidade[\s\S]*?10%[^.]*\./i,
              'Quitação integral da anuidade em pagamento único tem 10% de desconto.',
            )
            novo = novo.replace(/12% até 30\/09\/2026 e 10% depois/gi, '10% na quitação integral')
            novo = novo.replace(/12%\s*(de desconto)?\s*(até|pagando até)\s*30\/09[^.,;]*/gi, '')
            novo = novo.replace(
              /até 30\/09\/2026:?\s*12%\s*(de desconto)?/gi,
              '10% de desconto na quitação integral',
            )
            it.set('answer', novo)
            app.save(it)
          }
        }
      }
    } catch (err2) {
      console.log('0026: erro faq:', err2.message)
    }

    // -----------------------------------------------------------------
    // 3. P&R específica de descontos: reescrever sem os 12%
    // -----------------------------------------------------------------
    try {
      const faq = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = 'faq'`,
        '-updated',
        1,
        0,
      )
      if (faq.length > 0) {
        const itens = app.findRecordsByFilter(
          'knowledge_base_items',
          `knowledge_base = '${faq[0].id}' && item_type = 'qa'`,
          'order',
          300,
          0,
        )
        for (let i = 0; i < itens.length; i++) {
          const q = itens[i].getString('question') || ''
          if (/desconto/i.test(q) && /quais|que descontos|quais descontos/i.test(q)) {
            itens[i].set(
              'answer',
              'Temos três formas de desconto: pontualidade de 5% para pagamento até o 3º dia útil, ' +
                'desconto progressivo para irmãos (10% no filho mais velho, subindo conforme a quantidade) ' +
                'e 10% na quitação integral da anuidade. Quer que eu simule para a sua família?',
            )
            app.save(itens[i])
          }
        }
      }
    } catch (err3) {
      console.log('0026: erro P&R descontos:', err3.message)
    }

    // -----------------------------------------------------------------
    // 4. Agente: rematrícula sem visita + anuidade só sob pergunta
    // -----------------------------------------------------------------
    try {
      const ags = app.findRecordsByFilter(
        'ai_agents',
        `team = '${TEAM}'`,
        '-is_default,-created',
        1,
        0,
      )
      if (ags.length > 0) {
        const ag = ags[0]
        let p = ag.getString('purpose_instructions') || ''

        // Remove blocos anteriores desta regra (idempotência)
        const marcas = ['REMATRÍCULA (REGRA ESPECÍFICA)', 'ANUIDADE (REGRA ESPECÍFICA)']
        for (let m = 0; m < marcas.length; m++) {
          const pos = p.indexOf(marcas[m])
          if (pos !== -1) {
            const fim = p.indexOf('\n\n', pos + marcas[m].length)
            p = p.substring(0, pos) + (fim !== -1 ? p.substring(fim) : '')
          }
        }
        // Remove qualquer menção a 12%
        p = p.replace(/12%\s*(até|pagando até)[^.\n]*/gi, '')
        p = p.replace(/12%\/10%/g, '10%')
        p = p.replace(/12% ou 10%[^.\n]*/gi, '10% na quitação integral')

        p += `

REMATRÍCULA (REGRA ESPECÍFICA)
Quando a família for de aluno já matriculado (disser "rematrícula", "meu filho já estuda aqui", "sou mãe de aluno", "veterano"), o atendimento é OUTRO:
- NAO convide para visita.
- NAO pergunte se ela quer conhecer a escola.
- NAO envie o vídeo de apresentação.
- NAO apresente a escola: ela já conhece.
- Vá direto ao que interessa: prazos, valores, condições e documentos da rematrícula.
- Só ofereça simulação de valores e, se ela quiser formalizar, transfira para a secretaria.

ANUIDADE (REGRA ESPECÍFICA)
- NAO ofereça nem mencione pagamento de anuidade por iniciativa própria.
- Só fale de quitação de anuidade se a família PERGUNTAR sobre descontos.
- O desconto de 12% NAO existe mais (prazo venceu). O único desconto de anuidade é 10% na quitação integral.`
        ag.set('purpose_instructions', p)
        app.save(ag)
      }
    } catch (err4) {
      console.log('0026: erro agente:', err4.message)
    }
  },
  (app) => {
    // Regras de atendimento: mantém.
  },
)
