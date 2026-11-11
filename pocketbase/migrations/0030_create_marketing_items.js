// Ações de Marketing — espelha as entregas do RD Station (Atrair, Converter,
// Relacionar, Analisar) num registro único e simples.
//
// tipo: post_social | anuncio | landing_page | formulario | email | automacao
//       | palavras_chave | link_bio

migrate(
  (app) => {
    const teamsId = app.findCollectionByNameOrId('teams').id

    if (!app.hasTable('marketing_items')) {
      const col = new Collection({
        name: 'marketing_items',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'team',
            type: 'relation',
            required: true,
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'titulo', type: 'text', required: true },
          {
            name: 'tipo',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: [
              'post_social',
              'anuncio',
              'landing_page',
              'formulario',
              'email',
              'automacao',
              'palavras_chave',
              'link_bio',
            ],
          },
          { name: 'canal', type: 'text' },
          {
            name: 'status',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['planejado', 'em_producao', 'publicado', 'pausado', 'encerrado'],
          },
          { name: 'responsavel', type: 'text' },
          { name: 'inicio', type: 'date' },
          { name: 'fim', type: 'date' },
          { name: 'investimento', type: 'number', min: 0 },
          { name: 'leads_gerados', type: 'number', onlyInt: true, min: 0 },
          { name: 'url', type: 'text' },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_mkt_team ON marketing_items (team)',
          'CREATE INDEX idx_mkt_tipo ON marketing_items (tipo)',
          'CREATE INDEX idx_mkt_status ON marketing_items (status)',
        ],
      })
      app.save(col)
    }

    // Semeia as ações que a escola JÁ tem hoje, para a área não nascer vazia
    let teamId = ''
    try {
      const times = app.findRecordsByFilter('teams', '', '', 100, 0)
      let maior = -1
      for (let i = 0; i < times.length; i++) {
        let qtd = 0
        try {
          qtd = app.countRecords('deals', 'team = {:t}', { t: times[i].id })
        } catch (_) {
          qtd = 0
        }
        if (qtd > maior) {
          maior = qtd
          teamId = times[i].id
        }
      }
    } catch (_) {}
    if (!teamId) return

    const itens = [
      {
        titulo: 'Campanha Berçário 1 ano — Instagram',
        tipo: 'anuncio',
        canal: 'Instagram',
        status: 'publicado',
        responsavel: 'Direção',
        investimento: 20,
        leads_gerados: 0,
        observacoes: 'R$20/dia, foco em pais de bebês no Guará (25 km).',
      },
      {
        titulo: 'Campanha WhatsApp Guará — tráfego',
        tipo: 'anuncio',
        canal: 'Instagram',
        status: 'publicado',
        responsavel: 'Direção',
        investimento: 40,
        leads_gerados: 0,
        observacoes: 'R$40/dia, link direto para o WhatsApp da escola.',
      },
      {
        titulo: 'Reel tour da escola (27/10)',
        tipo: 'post_social',
        canal: 'Instagram',
        status: 'publicado',
        responsavel: 'Direção',
        leads_gerados: 0,
        url: 'https://www.facebook.com/reel/1110949175021977',
        observacoes: '891 mil visualizações. Vídeo oficial de apresentação usado pelo bot.',
      },
      {
        titulo: 'Formulário de leads — Matrículas 2027',
        tipo: 'formulario',
        canal: 'Facebook',
        status: 'publicado',
        responsavel: 'Direção',
        observacoes: 'Nome, telefone, e-mail, idade do filho e região. Filtra lead fora do DF.',
      },
      {
        titulo: 'Site institucional escolaparadiso.com.br',
        tipo: 'landing_page',
        canal: 'Site',
        status: 'publicado',
        responsavel: 'Direção',
        url: 'https://escolaparadiso.com.br/contato/#matriculas',
        observacoes: 'Falta página de Berçário e rastreamento de conversão.',
      },
      {
        titulo: 'Bot de atendimento no WhatsApp',
        tipo: 'automacao',
        canal: 'WhatsApp',
        status: 'publicado',
        responsavel: 'Direção',
        observacoes:
          'Apresenta a escola, envia o vídeo, convida para visita e só depois fala de valores.',
      },
      {
        titulo: 'Agenda de visitas no Google Calendar',
        tipo: 'link_bio',
        canal: 'Site',
        status: 'publicado',
        responsavel: 'Secretaria',
        url: 'https://calendar.app.google/11vQWHvHEu2J43MT8',
        observacoes: 'Horários: 8h, 9h10, 10h20, 12h, 13h, 14h.',
      },
    ]

    const col = app.findCollectionByNameOrId('marketing_items')
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i]
      try {
        const existe = app.findRecordsByFilter(
          'marketing_items',
          'team = {:t} && titulo = {:ti}',
          '',
          1,
          0,
          { t: teamId, ti: it.titulo },
        )
        if (existe.length > 0) continue
        const rec = new Record(col)
        rec.set('team', teamId)
        rec.set('titulo', it.titulo)
        rec.set('tipo', it.tipo)
        rec.set('canal', it.canal || '')
        rec.set('status', it.status)
        rec.set('responsavel', it.responsavel || '')
        rec.set('investimento', it.investimento || 0)
        rec.set('leads_gerados', it.leads_gerados || 0)
        rec.set('url', it.url || '')
        rec.set('observacoes', it.observacoes || '')
        app.save(rec)
      } catch (e) {
        console.log('0030 seed: ' + it.titulo + ' — ' + e.message)
      }
    }

    console.log('0030: marketing_items criada e semeada')
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('marketing_items'))
    } catch (_) {}
  },
)
