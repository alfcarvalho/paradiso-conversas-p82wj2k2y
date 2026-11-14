// Calcula o desconto de irmãos por família e grava em cada criança.
//
// A REGRA (manual homologado 08/09/2026, base consolidada da escola):
//
//   Progressivo POR IDADE: o filho MAIS VELHO recebe o maior percentual.
//     1 filho ...................... 0%
//     2 filhos ... 1º 10% | 2º  0%
//     3 filhos ... 1º 20% | 2º 10% | 3º 0%
//     4 filhos ... 1º 30% | 2º 20% | 3º 10% | 4º 0%
//     5 ou mais .. 1º 40% | 2º 30% | 3º 20% | 4º 10% | 5º 0%
//
//   Com 5 ou mais filhos, o manual diz "cada irmão recebe 10% cumulativos por
//   irmão mais novo matriculado" — que é o mesmo que a escada 40/30/20/10/0.
//   O sexto filho em diante fica em 0%, porque a escada termina no quinto.
//
//   Se restar apenas UM filho ativo, o desconto é extinto (0%).
//
// O cálculo olha apenas crianças ATIVAS (sem data de saída): filho que saiu da
// escola não segura desconto para o irmão.

routerAdd(
  'POST',
  '/backend/v1/deals/recalc-siblings',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const dealId = (body.deal_id || '').trim()
      if (!dealId) return e.json(400, { success: false, error: 'deal_id é obrigatório' })

      let deal = null
      try {
        deal = $app.findRecordById('deals', dealId)
      } catch (_) {
        return e.json(404, { success: false, error: 'Negócio não encontrado' })
      }

      const teamId = deal.getString('team')

      // Autorização: membro do time daquele negócio.
      let ehMembro = false
      try {
        const vincs = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < vincs.length; i++) {
          if (vincs[i].getString('user') === e.auth.id) {
            ehMembro = true
            break
          }
        }
      } catch (_) {}
      if (!ehMembro) return e.forbiddenError('Você não é membro desta escola')

      // Escada oficial. Índice 0 = filho mais velho.
      const escada = (qtd) => {
        if (qtd <= 1) return [0]
        if (qtd === 2) return [10, 0]
        if (qtd === 3) return [20, 10, 0]
        if (qtd === 4) return [30, 20, 10, 0]
        return [40, 30, 20, 10, 0]
      }

      let criancas = []
      try {
        criancas = $app.findRecordsByFilter('deal_children', 'deal = {:d}', 'birth_date', 20, 0, {
          d: dealId,
        })
      } catch (errC) {
        return e.json(500, { success: false, error: 'Falha ao ler as crianças: ' + errC.message })
      }

      // Ativas: sem data de saída (campo pode não existir na base antiga).
      const ativas = []
      for (let i = 0; i < criancas.length; i++) {
        const c = criancas[i]
        let saiu = ''
        try {
          saiu = c.getString('left_at')
        } catch (_) {}
        if (!saiu) ativas.push(c)
      }

      // Ordena do mais velho para o mais novo. Sem data de nascimento, vai
      // para o fim: não dá para afirmar quem é mais velho, e chutar aqui muda
      // o percentual de alguém.
      ativas.sort((a, b) => {
        const da = a.getString('birth_date')
        const db = b.getString('birth_date')
        if (!da && !db) return 0
        if (!da) return 1
        if (!db) return -1
        return da < db ? -1 : da > db ? 1 : 0
      })

      const percentuais = escada(ativas.length)
      const aplicados = []

      for (let i = 0; i < ativas.length; i++) {
        const percentual = percentuais[i] !== undefined ? percentuais[i] : 0
        try {
          ativas[i].set('sibling_position', i + 1)
          ativas[i].set('sibling_discount_percent', percentual)
          $app.save(ativas[i])
        } catch (errSave) {
          console.log('recalc-siblings: falha ao salvar criança: ' + errSave.message)
        }
        aplicados.push({
          id: ativas[i].id,
          nome: ativas[i].getString('full_name'),
          nascimento: ativas[i].getString('birth_date'),
          posicao: i + 1,
          desconto_percentual: percentual,
        })
      }

      // Guarda o total no negócio, para a tela não precisar somar de novo.
      try {
        deal.set('sibling_children_count', ativas.length)
        deal.set('sibling_discount_max_percent', percentuais[0] || 0)
        $app.save(deal)
      } catch (errDeal) {
        console.log('recalc-siblings: falha ao salvar o negócio: ' + errDeal.message)
      }

      return e.json(200, {
        success: true,
        deal_id: dealId,
        criancas_ativas: ativas.length,
        criancas_com_desconto: aplicados.filter((x) => x.desconto_percentual > 0).length,
        detalhe: aplicados,
        aviso:
          ativas.length > 5
            ? 'A escada oficial termina no 5º filho: do 6º em diante o desconto é 0%. Confirme com a secretaria.'
            : '',
        regra:
          'Progressivo por idade (o mais velho ganha mais). Somar com fundadora sobre o valor cheio, nunca em cascata. Os 5% de pontualidade incidem sobre a base já reduzida. Alimentação não recebe este desconto.',
      })
    } catch (err) {
      console.log('recalc-siblings: ' + err.message)
      return e.json(500, { success: false, error: err.message })
    }
  },
  $apis.requireAuth(),
)
