// Relatórios agregados no servidor.
//
// O PROBLEMA (item 8 do diagnóstico)
//
// A tela de Relatórios baixava TODOS os negócios do time (`getFullList` sem
// limite), expandia etapa e responsável de cada um, e fazia a conta no
// navegador. Com 2.500 negócios isso é alguns megabytes por abertura de tela —
// no celular da secretaria, no 4G, trava. E o número que aparece depende da
// máquina de quem abre: navegador sem memória suficiente trunca a lista e o
// relatório mostra menos negócios sem avisar ninguém.
//
// Aqui a conta é feita onde o dado está. O navegador recebe só o resultado:
// alguns números por série, não a base inteira.
//
// GET /backend/v1/reports/funnel?team_id=...&days=30
//   days: 30 | 60 | 90 | year | all (padrão all)
//
// Devolve: total por série, por etapa, por origem, e conversão.
// Usa `outcome` quando existir (ganho/perdido de verdade) e cai no nome da
// etapa só como último recurso — para não repetir o defeito de depender de
// texto que alguém pode renomear.

routerAdd(
  'GET',
  '/backend/v1/reports/funnel',
  (e) => {
    try {
      const q = e.requestInfo().query || {}
      const teamId = (q.team_id || q.team || '').trim()
      const periodo = (q.days || 'all').trim()

      if (!teamId) {
        return e.json(400, { success: false, error: 'team_id é obrigatório' })
      }

      // Autorização: só membro do time. Relatório é dado da escola.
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
      if (!ehMembro) {
        return e.forbiddenError('Você não é membro desta escola')
      }

      // Filtro de período no SERVIDOR: o navegador não baixa o que não vai usar.
      let filtroData = ''
      const agora = new Date()
      if (periodo !== 'all') {
        if (periodo === 'year') {
          const inicioAno = new Date(agora.getFullYear(), 0, 1)
          filtroData =
            " && created >= '" + inicioAno.toISOString().replace('T', ' ').substring(0, 19) + "Z'"
        } else {
          const dias = parseInt(periodo, 10)
          if (!isNaN(dias) && dias > 0) {
            const corte = new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000)
            filtroData =
              " && created >= '" + corte.toISOString().replace('T', ' ').substring(0, 19) + "Z'"
          }
        }
      }

      // Só os campos necessários: sem histórico, sem notas, sem dado pessoal
      // que o relatório não usa (LGPD — dado pessoal só o necessário).
      const deals = $app.findRecordsByFilter('deals', 'team = {:t}' + filtroData, '', 20000, 0, {
        t: teamId,
      })

      // Etapas do time, para saber o que é final e o que é andamento.
      const etapas = {}
      try {
        const listaEtapas = $app.findRecordsByFilter('pipeline_stages', 'team = {:t}', '', 200, 0, {
          t: teamId,
        })
        for (let i = 0; i < listaEtapas.length; i++) {
          etapas[listaEtapas[i].id] = {
            nome: listaEtapas[i].getString('name'),
            posicao: listaEtapas[i].getInt('position'),
            fechada: listaEtapas[i].getBool('is_closed'),
            outcomeEtapa: listaEtapas[i].getString('outcome'),
          }
        }
      } catch (_) {}

      const norm = (s) =>
        (s || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')

      // Classifica o desfecho usando `outcome` (fonte da verdade) e caindo no
      // nome da etapa só quando o campo está vazio — para bases anteriores à
      // migration 0042.
      const desfechoDe = (deal) => {
        const out = deal.getString('outcome')
        if (out === 'ganho') return 'ganho'
        if (out === 'perdido') return 'perdido'
        const et = etapas[deal.getString('stage')]
        if (et) {
          if (et.outcomeEtapa === 'won') return 'ganho'
          if (et.outcomeEtapa === 'lost') return 'perdido'
          const n = norm(et.nome)
          if (/perdid|cancelad|desist/.test(n)) return 'perdido'
          if (/matricul|conclu|ganho|fechad/.test(n)) return 'ganho'
        }
        return 'em_andamento'
      }

      const porSerie = {}
      const porEtapa = {}
      const porOrigem = {}
      const porTurno = {}
      let ganho = 0
      let perdido = 0
      let andamento = 0
      let comVisita = 0

      // Chaves fixas, para a tela não precisar inventar série vazia.
      const seriesFixas = [
        'Berçário',
        'Maternal I',
        'Maternal II',
        'Pré I',
        'Pré II',
        '1º Ano',
        '2º Ano',
        '3º Ano',
        '4º Ano',
        '5º Ano',
        '6º Ano',
        '7º Ano',
        '8º Ano',
        '9º Ano',
      ]
      for (let i = 0; i < seriesFixas.length; i++) {
        porSerie[seriesFixas[i]] = { total: 0, ganho: 0, perdido: 0, andamento: 0 }
      }

      for (let i = 0; i < deals.length; i++) {
        const deal = deals[i]
        const desfecho = desfechoDe(deal)

        if (desfecho === 'ganho') ganho++
        else if (desfecho === 'perdido') perdido++
        else andamento++

        if (deal.getString('visit_date')) comVisita++

        // Série
        const serie = (deal.getString('grade') || 'Não informada').trim()
        if (!porSerie[serie]) porSerie[serie] = { total: 0, ganho: 0, perdido: 0, andamento: 0 }
        porSerie[serie].total++
        porSerie[serie][desfecho]++

        // Etapa
        const etapaId = deal.getString('stage')
        const nomeEtapa = (etapas[etapaId] && etapas[etapaId].nome) || 'Sem etapa'
        if (!porEtapa[nomeEtapa]) porEtapa[nomeEtapa] = { total: 0, posicao: 0 }
        porEtapa[nomeEtapa].total++
        if (etapas[etapaId]) porEtapa[nomeEtapa].posicao = etapas[etapaId].posicao

        // Origem (aqui o `anuncio_meta` finalmente aparece separado)
        const origem = deal.getString('origin') || 'nao_informada'
        porOrigem[origem] = (porOrigem[origem] || 0) + 1

        // Turno
        const turno = deal.getString('shift') || 'nao_informado'
        porTurno[turno] = (porTurno[turno] || 0) + 1
      }

      const total = deals.length
      const taxaConversao = total > 0 ? Math.round((ganho / total) * 1000) / 10 : 0
      const taxaVisita = total > 0 ? Math.round((comVisita / total) * 1000) / 10 : 0

      // Série como lista ordenada, pronta para tabela.
      const series = Object.keys(porSerie)
        .map((nome) => {
          const s = porSerie[nome]
          return {
            serie: nome,
            total: s.total,
            ganho: s.ganho,
            perdido: s.perdido,
            andamento: s.andamento,
            conversao: s.total > 0 ? Math.round((s.ganho / s.total) * 1000) / 10 : 0,
          }
        })
        .filter((s) => s.total > 0)
        .sort((a, b) => b.total - a.total)

      const etapasLista = Object.keys(porEtapa)
        .map((nome) => ({
          etapa: nome,
          total: porEtapa[nome].total,
          posicao: porEtapa[nome].posicao,
        }))
        .sort((a, b) => a.posicao - b.posicao)

      return e.json(200, {
        success: true,
        periodo: periodo,
        gerado_em: new Date().toISOString(),
        resumo: {
          total: total,
          ganho: ganho,
          perdido: perdido,
          em_andamento: andamento,
          com_visita: comVisita,
          taxa_conversao: taxaConversao,
          taxa_visita: taxaVisita,
        },
        por_serie: series,
        por_etapa: etapasLista,
        por_origem: porOrigem,
        por_turno: porTurno,
      })
    } catch (err) {
      console.log('Erro no relatório de funil:', err.message)
      return e.json(500, {
        success: false,
        error: 'Falha ao gerar relatório',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
