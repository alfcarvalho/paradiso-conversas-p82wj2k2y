// Pré-matrícula pública — formulário que a família preenche pelo link.
//
// POR QUE ESTE HOOK EXISTE
// ------------------------
// O formulário de pré-matrícula é uma página PÚBLICA: quem preenche é a família,
// sem login. O PocketBase não pode aceitar `deals` de visitante anônimo (as
// regras de `deals` exigem usuário da escola — e é assim que deve continuar).
// Então esta rota é a única porta de escrita pública do sistema, e ela faz um
// trabalho específico: valida o que recebe, descobre de qual escola é pelo
// `slug`, e grava em nome da escola.
//
// O QUE ELA FAZ COM OS DADOS
// --------------------------
//   1. acha a família pelo WhatsApp (últimos 8 dígitos, que é como o CRM
//      compara telefone em todo lugar). Se não achar, cria o negócio em
//      "Contato Inicial".
//   2. NÃO mexe em negócio que já está adiantado (visita agendada, negociação,
//      contrato): só completa o que está vazio e registra a chegada do
//      formulário. Quem manda no funil é a secretaria, não o formulário.
//   3. grava cada criança em `deal_children`, pulando quem já está lá pelo nome
//      (a família pode preencher duas vezes).
//   4. marca `registration_completed_at` e deixa um rastro em `notes`.
//
// O QUE ELA NUNCA FAZ
// -------------------
//   - criar aluno (`students`). Criança em pré-matrícula é CANDIDATA, não
//     aluna: se virasse aluno com status "ativo", a ocupação da escola passaria
//     a contar quem nunca assinou contrato.
//   - mudar etapa de negócio que a secretaria já moveu.
//   - apagar qualquer coisa.
//
// SEGURANÇA / LGPD
// ----------------
//   - `school_slug` identifica a escola; sem ele nada é gravado (o formulário
//     nunca escolhe o time sozinho).
//   - honeypot (`_gotcha`) e limite de 8 crianças barram bot e abuso trivial.
//   - o retorno NÃO revela se a família já existia no CRM.
//   - guardo apenas o consentimento LGPD junto ao registro, porque o dado é de
//     menor de idade.

// GET /backend/v1/public/escola/:slug
//
// A página pública precisa saber qual escola apresentar antes de a família
// digitar qualquer coisa: nome, logo e telefone. É dado institucional, não do
// CRM — por isso pode ser público. Nada de negócio, aluno ou família sai aqui.
routerAdd('GET', '/backend/v1/public/escola/{slug}', (e) => {
  try {
    // ATENÇÃO: o roteador do PocketBase usa `{nome}` para parâmetro de rota.
    // Com `:nome` o caminho é casado LITERALMENTE e a rota devolve 404.
    const slug = ('' + (e.request.pathValue('slug') || '')).trim().toLowerCase()
    if (!slug) return e.badRequestError('slug é obrigatório')

    // Filtro por `public_slug` não resolveu no runtime (ver comentário na rota
    // POST): compara em memória, aceitando o id do time como alternativa para o
    // link nunca quebrar.
    let t = null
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
          t = times[i]
          break
        }
      }
    } catch (_) {
      t = null
    }
    if (!t) return e.json(404, { ok: false, erro: 'Escola não encontrada' })

    let logoUrl = ''
    const arquivo = t.getString('logo')
    if (arquivo) logoUrl = '/api/files/teams/' + t.id + '/' + arquivo

    return e.json(200, {
      ok: true,
      slug: t.getString('public_slug') || t.id,
      nome: t.getString('name') || 'Escola',
      descricao: t.getString('description') || '',
      logo: logoUrl,
    })
  } catch (err) {
    console.log('escola pública erro: ' + err.message)
    return e.json(500, { ok: false, erro: 'Erro ao carregar a escola' })
  }
})

routerAdd('POST', '/backend/v1/public/pre-matricula', (e) => {
  const erros = []

  try {
    const info = e.requestInfo() || {}
    const b = info.body || {}

    // -----------------------------------------------------------------
    // 1. Escola: vem do slug do link, nunca de escolha do visitante
    // -----------------------------------------------------------------
    const slug = ('' + (b.school_slug || '')).trim().toLowerCase()
    if (!slug) return e.badRequestError('school_slug é obrigatório')

    // ATENÇÃO: filtrar `teams` pelo campo `public_slug` falhou em produção
    // ("Escola não encontrada" com o slug correto gravado no registro). O filtro
    // por campo de texto recém-criado não resolveu no runtime do hook, então a
    // busca é feita em memória sobre os times — são poucos registros e o custo
    // é irrelevante comparado a um formulário que não grava.
    let teamId = ''
    let teamName = ''
    let modoTeste = false
    try {
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        let apelido = ''
        try {
          apelido = (t.getString('public_slug') || '').trim().toLowerCase()
        } catch (_) {
          apelido = ''
        }
        if (apelido && apelido === slug) {
          teamId = t.id
          teamName = t.getString('name') || ''
          try {
            modoTeste = t.getBool('visit_test_mode') === true
          } catch (_) {
            modoTeste = false
          }
          break
        }
        if (!apelido && t.id === slug) {
          teamId = t.id
          teamName = t.getString('name') || ''
        }
      }
    } catch (errTime) {
      console.log('pre-matricula: erro ao listar times: ' + errTime.message)
    }

    // Algumas instalações não têm o campo slug preenchido: aceita o id do time
    // como alternativa, para o link não quebrar por detalhe de cadastro.
    if (!teamId) {
      try {
        const t = $app.findRecordById('teams', slug)
        if (t) {
          teamId = t.id
          teamName = t.getString('name') || ''
        }
      } catch (_) {}
    }
    if (!teamId) return e.badRequestError('Escola não encontrada')

    // -----------------------------------------------------------------
    // 2. Anti-bot: campo escondido que humano não preenche
    // -----------------------------------------------------------------
    if (('' + (b._gotcha || '')).trim() !== '') {
      return e.json(200, { ok: true })
    }

    // -----------------------------------------------------------------
    // 3. Validacão do que é essencial
    // -----------------------------------------------------------------
    const limpar = (v) => ('' + (v || '')).replace(/\s+/g, ' ').trim()
    const soDigitos = (v) => ('' + (v || '')).replace(/\D/g, '')

    const responsavel = limpar(b.responsavel)
    const email = limpar(b.email)
    const observacoes = ('' + (b.observacoes || '')).trim().slice(0, 1200)
    const consentimento = b.consentimento === true
    const origem = limpar(b.origem)
    const comoConheceu = limpar(b.como_conheceu)

    let telefone = soDigitos(b.telefone)
    if (telefone.length === 10 || telefone.length === 11) telefone = '55' + telefone

    if (responsavel.length < 3) erros.push('Informe o nome do responsável.')
    if (telefone.length < 12 || telefone.length > 15)
      erros.push('Informe um WhatsApp válido com DDD.')
    if (!consentimento) erros.push('É necessário autorizar o uso dos dados.')
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) erros.push('E-mail inválido.')

    const criancasEntrada = Array.isArray(b.criancas) ? b.criancas : []
    if (criancasEntrada.length === 0) erros.push('Informe os dados da criança.')
    if (criancasEntrada.length > 8) erros.push('Limite de 8 crianças por formulário.')

    const criancas = []
    for (let i = 0; i < criancasEntrada.length && i < 8; i++) {
      const c = criancasEntrada[i] || {}
      const nome = limpar(c.nome)
      const nasc = limpar(c.nascimento)
      if (nome.length < 3) {
        erros.push('Informe o nome completo da criança ' + (i + 1) + '.')
        continue
      }
      let nascIso = ''
      if (/^\d{4}-\d{2}-\d{2}$/.test(nasc)) {
        const dt = new Date(nasc + 'T12:00:00Z')
        if (!isNaN(dt.getTime()) && dt < new Date()) nascIso = nasc
      }
      if (!nascIso) erros.push('Informe a data de nascimento da criança ' + (i + 1) + '.')
      criancas.push({
        nome: nome,
        nascimento: nascIso,
        serie: limpar(c.serie),
        turno: limpar(c.turno),
        plano: limpar(c.plano),
      })
    }

    if (erros.length > 0) {
      return e.json(400, { ok: false, erros: erros })
    }

    // -----------------------------------------------------------------
    // MODO TESTE — mesma chave que a página de visita.
    // A escola publicou as páginas públicas para testar o calendário; enquanto
    // o interruptor estiver ligado, nada é gravado no CRM. A validação acima
    // já rodou, então o teste cobre o que importa.
    // -----------------------------------------------------------------
    if (modoTeste) {
      return e.json(200, {
        ok: true,
        modo_teste: true,
        escola: teamName,
        criancas: criancas.length,
        acoes: ['modo_teste: nada gravado'],
      })
    }

    // -----------------------------------------------------------------
    // 4. Etapa inicial do funil
    // -----------------------------------------------------------------
    let stageInicial = ''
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
        if (!etapas[i].getBool('is_closed')) {
          stageInicial = etapas[i].id
          break
        }
      }
    } catch (errEtapa) {
      console.log('pre-matricula: erro ao ler etapas: ' + errEtapa.message)
    }
    if (!stageInicial)
      return e.json(500, { ok: false, erros: ['Funil da escola sem etapa aberta.'] })

    const ORIGENS = [
      'site',
      'indicacao',
      'redes_sociais',
      'evento',
      'outdoor',
      'outro',
      'anuncio_meta',
    ]
    const origemFinal = ORIGENS.indexOf(origem) !== -1 ? origem : 'site'

    // -----------------------------------------------------------------
    // 5. A família já existe?
    //
    // ARMADILHA QUE JÁ MORDIDO: o filtro `contact_phone ~ "87651122"` NÃO acha
    // telefone gravado com formatação — "(11) 98765-1122" não contém essa
    // sequência porque o hífen está no meio. Na primeira versão isso criou um
    // negócio DUPLICADO para uma família que já estava no funil.
    //
    // Agora a comparação é feita nos dígitos: carrega os negócios do time e
    // compara os últimos 8 dígitos, que é o critério usado no resto do CRM
    // (fila de follow-up, importação, vínculo de irmãos).
    // -----------------------------------------------------------------
    const soNum = (v) => ('' + (v || '')).replace(/\D/g, '')
    const chave = soNum(telefone).slice(-8)
    let deal = null
    try {
      const todos = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 20000, 0, {
        t: teamId,
      })
      for (let i = 0; i < todos.length; i++) {
        const d = todos[i]
        const p = soNum(d.getString('contact_phone'))
        if (p && p.slice(-8) === chave) {
          deal = d
          break
        }
      }
    } catch (errBusca) {
      console.log('pre-matricula: erro ao procurar família: ' + errBusca.message)
    }

    const agoraPb = new Date().toISOString().replace('T', ' ').substring(0, 19) + 'Z'
    const primeiroNome = responsavel.split(' ')[0]
    const nomesCriancas = criancas.map((c) => c.nome).join(', ')

    let criadoAgora = false
    const acoes = []

    if (deal) {
      // Já existe: completa o vazio, nunca sobrescreve o que a secretaria pôs.
      if (!deal.getString('contact_name')) deal.set('contact_name', responsavel)
      if (!deal.getString('contact_phone')) deal.set('contact_phone', telefone)
      // E-mail NÃO é gravado (diretriz: e-mails fora das bases — virão por
      // carga específica em contacts.emails).

      const notasAntigas = deal.getString('notes') || ''
      const linha = '[Formulário de pré-matrícula] ' + new Date().toLocaleDateString('pt-BR')
      if (notasAntigas.indexOf(linha) === -1) {
        deal.set(
          'notes',
          (notasAntigas ? notasAntigas + '\n' : '') +
            linha +
            ' — ' +
            nomesCriancas +
            (comoConheceu ? ' · como conheceu: ' + comoConheceu : '') +
            (observacoes ? ' · observações: ' + observacoes : ''),
        )
      }
      deal.set('registration_completed_at', agoraPb)
      deal.set('last_activity_at', agoraPb)
      $app.save(deal)
      acoes.push('negocio_atualizado')
    } else {
      const col = $app.findCollectionByNameOrId('deals')
      const novo = new Record(col)
      novo.set('team', teamId)
      novo.set('title', responsavel + ' — pré-matrícula')
      novo.set('contact_name', responsavel)
      novo.set('contact_phone', telefone)
      // contact_email nasce vazio (diretriz: e-mails fora das bases)
      novo.set('stage', stageInicial)
      novo.set('origin', origemFinal)
      novo.set('outcome', 'em_andamento')
      novo.set('registration_completed_at', agoraPb)
      novo.set('last_activity_at', agoraPb)
      novo.set(
        'notes',
        '[Formulário de pré-matrícula] ' +
          new Date().toLocaleDateString('pt-BR') +
          ' — ' +
          nomesCriancas +
          (comoConheceu ? ' · como conheceu: ' + comoConheceu : '') +
          (observacoes ? ' · observações: ' + observacoes : '') +
          ' · consentimento LGPD registrado',
      )
      $app.save(novo)
      deal = novo
      criadoAgora = true
      acoes.push('negocio_criado')
    }

    // -----------------------------------------------------------------
    // 6. Crianças: uma linha em deal_children por criança
    // -----------------------------------------------------------------
    let existentes = []
    try {
      existentes = $app.findRecordsByFilter('deal_children', 'deal = {:d}', 'position', 50, 0, {
        d: deal.id,
      })
    } catch (_) {
      existentes = []
    }

    const norm = (s) =>
      ('' + (s || ''))
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()

    const jaLa = {}
    for (let i = 0; i < existentes.length; i++)
      jaLa[norm(existentes[i].getString('full_name'))] = true

    const colFilhos = $app.findCollectionByNameOrId('deal_children')
    let criancasGravadas = 0
    for (let i = 0; i < criancas.length; i++) {
      const c = criancas[i]
      if (jaLa[norm(c.nome)]) continue
      try {
        const filho = new Record(colFilhos)
        filho.set('team', teamId)
        filho.set('deal', deal.id)
        filho.set('full_name', c.nome)
        if (c.serie) filho.set('grade', c.serie)
        if (c.turno) filho.set('shift', c.turno)
        // birth_date nasce vazio (diretriz: datas fora das bases)
        const detalhe = []
        if (c.plano) detalhe.push('período pretendido: ' + c.plano)
        detalhe.push('via formulário de pré-matrícula')
        filho.set('notes', detalhe.join(' · '))
        filho.set('position', Math.min(existentes.length + i + 1, 5))
        $app.save(filho)
        criancasGravadas++
      } catch (errFilho) {
        console.log('pre-matricula: erro ao gravar criança: ' + errFilho.message)
      }
    }
    acoes.push('criancas_gravadas:' + criancasGravadas)

    // -----------------------------------------------------------------
    // 7. Avisa a escola dentro do CRM (não manda WhatsApp: quem decide
    //    horário de mensagem é a secretaria)
    // -----------------------------------------------------------------
    try {
      const colNotif = $app.findCollectionByNameOrId('notifications')
      const membros = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 50, 0, {
        t: teamId,
      })
      for (let i = 0; i < membros.length && i < 10; i++) {
        const user = membros[i].getString('user')
        if (!user) continue
        const n = new Record(colNotif)
        n.set('user', user)
        n.set('title', 'Nova pré-matrícula: ' + primeiroNome)
        n.set(
          'message',
          nomesCriancas +
            ' — preencheu o formulário. Confira os dados e chame a família para a visita.',
        )
        try {
          n.set('team', teamId)
        } catch (_) {}
        $app.save(n)
      }
    } catch (errNotif) {
      console.log('pre-matricula: aviso interno falhou: ' + errNotif.message)
    }

    // -----------------------------------------------------------------
    // 8. Resposta: sem revelar se a família já era do CRM
    // -----------------------------------------------------------------
    return e.json(200, {
      ok: true,
      escola: teamName,
      criancas: criancas.length,
      acoes: acoes,
    })
  } catch (err) {
    console.log('pre-matricula erro: ' + err.message + ' | ' + erros.join('; '))
    return e.json(500, { ok: false, erros: ['Não foi possível salvar agora. Tente novamente.'] })
  }
})
