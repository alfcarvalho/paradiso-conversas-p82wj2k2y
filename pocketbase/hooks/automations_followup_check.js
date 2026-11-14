// Diagnóstico do follow-up automático — RODA O FILTRO DE VERDADE, SEM ENVIAR.
//
// POR QUE EXISTE
//
// O cron de follow-up quebrou duas vezes por causa do filtro:
//   1. `is_closed` não existe em `deals` — erro "unknown field".
//   2. Condição de campo vazio no filtro — "invalid filter expression".
// As duas falharam DENTRO do cron, onde o erro só aparece no log e ninguém
// percebe. Pior: filtro inválido não estoura de forma óbvia, o cron termina
// "ok" e simplesmente não faz nada.
//
// Esta rota roda exatamente o mesmo filtro do cron e devolve os números. Se
// o filtro estiver errado, o erro aparece AQUI, na hora da verificação, e não
// numa execução de hora cheia.
//
// Não envia mensagem nenhuma. Só conta.
//
// GET /backend/v1/automations/followup-check?team_id=...

routerAdd(
  'GET',
  '/backend/v1/automations/followup-check',
  (e) => {
    try {
      const q = e.requestInfo().query || {}
      const teamId = (q.team_id || q.team || '').trim()
      if (!teamId) return e.json(400, { success: false, error: 'team_id é obrigatório' })

      // Só admin/secretaria do time: o diagnóstico revela volume de contato.
      let autorizado = false
      try {
        const vincs = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < vincs.length; i++) {
          if (vincs[i].getString('user') === e.auth.id) {
            const papel = vincs[i].getString('role')
            if (papel === 'admin' || papel === 'secretaria') autorizado = true
            break
          }
        }
      } catch (_) {}
      if (!autorizado) {
        return e.forbiddenError('Apenas admin ou secretaria da escola')
      }

      const team = $app.findRecordById('teams', teamId)
      const envioLigado = Boolean(team.getBool('followup_auto_send'))
      const teto = team.getInt('followup_auto_limit') || 20

      const now = new Date()
      // `is_closed` NÃO existe em pipeline_stages — o campo é `outcome`
      // (won/lost), criado na migration 0042. Com o filtro antigo esta rota
      // estourava "unknown field" e não servia de diagnóstico nenhum: era
      // justamente a rota feita para avisar quando o cron quebrasse.
      // Etapa encerrada = outcome preenchido.
      const etapas = $app.findRecordsByFilter(
        'pipeline_stages',
        `team = '${teamId}' && outcome = '' && follow_up_after_days > 0`,
        '',
        50,
        0,
      )

      const detalhe = []
      let totalSemTelefone = 0
      let totalCandidatos = 0

      for (let s = 0; s < etapas.length; s++) {
        const stage = etapas[s]
        const days = stage.getInt('follow_up_after_days')
        if (days <= 0) continue

        const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
        const cutoffIso = cutoff.toISOString().replace('T', ' ').substring(0, 19) + 'Z'

        // MESMO filtro do cron. Se ele quebrar, quebra aqui primeiro.
        let deals = []
        let erro = ''
        try {
          deals = $app.findRecordsByFilter(
            'deals',
            `team = '${teamId}' && stage = '${stage.id}' && last_activity_at < '${cutoffIso}'`,
            '',
            100,
            0,
          )
        } catch (errFiltro) {
          erro = errFiltro.message
        }

        let semTel = 0
        let jaEnviado = 0
        let alcancaveis = 0
        for (let d = 0; d < deals.length; d++) {
          const dl = deals[d]
          if (dl.getString('followup_sent_at')) {
            jaEnviado++
            continue
          }
          const tel = (dl.getString('contact_phone') || '').replace(/\D/g, '')
          if (!tel) {
            semTel++
            continue
          }
          alcancaveis++
        }

        totalSemTelefone += semTel
        totalCandidatos += alcancaveis

        detalhe.push({
          etapa: stage.getString('name'),
          dias_sem_atividade: days,
          negocios_parados: deals.length,
          ja_receberam_followup: jaEnviado,
          sem_telefone: semTel,
          receberiam_mensagem: alcancaveis,
          erro_no_filtro: erro,
        })
      }

      // Quantos sairiam AGORA, respeitando o teto.
      const sairiamAgora = envioLigado ? Math.min(totalCandidatos, teto) : 0

      return e.json(200, {
        success: true,
        envio_automatico_ligado: envioLigado,
        teto_por_hora: teto,
        total_candidatos: totalCandidatos,
        total_sem_telefone: totalSemTelefone,
        sairiam_nesta_execucao: sairiamAgora,
        horas_para_alcancar_todos:
          envioLigado && totalCandidatos > 0 ? Math.ceil(totalCandidatos / teto) : null,
        por_etapa: detalhe,
        verificado_em: new Date().toISOString(),
        observacao: envioLigado
          ? 'O envio automático está LIGADO. Os números acima são o que sairia no próximo horário cheio.'
          : 'O envio automático está DESLIGADO: nada sai para a família. Só atividade e aviso interno.',
      })
    } catch (err) {
      console.log('followup-check: ' + err.message)
      return e.json(500, { success: false, error: err.message })
    }
  },
  $apis.requireAuth(),
)
