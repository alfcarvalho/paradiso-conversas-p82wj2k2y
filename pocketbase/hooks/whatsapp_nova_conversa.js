// ============================================================================
// NOVA CONVERSA — A ESCOLA INICIA O CONTATO COM A FAMÍLIA
//
// O QUE ESTAVA ERRADO (17/11/2026, reclamação do Alfredo)
//
// O botão "Iniciar Nova Conversa WhatsApp" chamava
// /backend/v1/whatsapp/simulate-incoming — o motor que processa mensagem QUE
// A FAMÍLIA ENVIOU. A secretaria escrevia, o sistema gravava como se a família
// tivesse escrito, o bot respondia, e a conversa caía na caixa da escola como
// atendimento RECEBIDO. Não era envio: era simulação de recebimento.
//
// SEGUNDA CORREÇÃO (mesmo dia): "fiz seleção de carteira, série e turno e não
// veio nenhum contato". Causa: a seleção lia SÓ `deals`. Na base desta escola
// os negócios são quase todos importados do RD — sem `wallet`, `grade` e
// `shift` preenchidos. A carteira de contato de verdade de uma escola são os
// ALUNOS matriculados (students), que têm telefone do pai e da mãe, série e
// turno. Agora a busca cobre as DUAS fontes e diz de onde veio cada contato.
//
// O QUE ESTE ARQUIVO FAZ
//
//   POST /backend/v1/whatsapp/contatos-elegiveis  → só conta, não envia
//   POST /backend/v1/whatsapp/nova-conversa       → envia de verdade
//
//   Fontes: alunos (matriculados) + negócios (leads e candidatos).
//   Filtros: carteira de contato, série, turno, busca por nome, número avulso.
//   Modos de envio: texto livre (24h) ou TEMPLATE aprovado (sempre chega).
//   Canal de teste: `teste_phone` envia para UM número e ignora a seleção.
//
// DE ONDE VEM O TELEFONE
//   alunos  → mother_phone / father_phone
//   negócios → contact_phone
//
// REGRA DA META
//   Texto livre só chega a quem falou com a escola nas últimas 24h. Fora
//   disso a Meta recusa (131047) e nada é entregue. Para "iniciar conversa"
//   com quem não falou, o caminho é TEMPLATE aprovado — por isso ele é o modo
//   recomendado na tela.
//
// NOTA TÉCNICA: os auxiliares são declarados DENTRO de cada handler. No JSVM
// do PocketBase os callbacks rodam em pool separado e não enxergam funções de
// nível de arquivo — usá-las daria "is not a function" em produção.
// ============================================================================

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/contatos-elegiveis — só conta, não envia
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/contatos-elegiveis', (e) => {
  try {
    // Autorização: usuário logado OU chamada interna (chave do servidor).
    let internalKey = ''
    try {
      internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    const cab = e.requestInfo().headers || {}
    const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const normTexto = (s) =>
      ('' + (s || ''))
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    const chaveTelefone = (tel) => {
      const d = ('' + (tel || '')).replace(/\D/g, '')
      return d.length > 9 ? d.slice(-9) : d
    }
    const normalizarTelefone = (bruto) => {
      let d = ('' + (bruto || '')).replace(/\D/g, '')
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.length > 13) d = d.slice(-13)
      return d
    }
    // Série "bate" quando uma contém a outra: a tela lista "Infantil 4" e o
    // banco pode guardar "Inf 4" ou "Infantil IV". Comparação exata aqui
    // devolvia zero e parecia que a seleção estava quebrada.
    const serieCombina = (doRegistro, daTela) => {
      const a = normTexto(doRegistro)
      const b = normTexto(daTela)
      if (!b) return true
      if (!a) return false
      if (a === b) return true
      if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return true
      // Compara só os números/romano final ("infantil 4" x "infantil iv")
      const numA = (a.match(/\d+/) || [''])[0]
      const numB = (b.match(/\d+/) || [''])[0]
      if (numA && numB && numA === numB) {
        const raizA = a.replace(/[\d]+.*$/, '').trim()
        const raizB = b.replace(/[\d]+.*$/, '').trim()
        if (raizA && raizB && (raizA.indexOf(raizB) !== -1 || raizB.indexOf(raizA) !== -1))
          return true
      }
      return false
    }

    const body = e.requestInfo().body || {}
    const teamId = ('' + (body.team_id || '')).trim()
    if (!teamId) return e.json(400, { success: false, error: 'team_id é obrigatório.' })

    const carteiras = Array.isArray(body.carteiras) ? body.carteiras : []
    const serie = ('' + (body.serie || '')).trim()
    const turno = ('' + (body.turno || '')).trim().toLowerCase()
    const busca = normTexto(body.busca)
    const telefoneAvulso = ('' + (body.telefone || '')).replace(/\D/g, '')

    // --- Telefone avulso: uma família específica ------------------------
    if (telefoneAvulso) {
      const tel = normalizarTelefone(telefoneAvulso)
      const contatos = []
      if (tel) {
        let nome = ''
        const chave = chaveTelefone(tel)
        try {
          const ds = $app.findRecordsByFilter(
            'deals',
            'team = {:t} && contact_phone != ""',
            '-updated',
            500,
            0,
            { t: teamId },
          )
          for (let i = 0; i < ds.length; i++) {
            if (chaveTelefone(ds[i].getString('contact_phone')) === chave) {
              nome = ds[i].getString('contact_name') || ds[i].getString('title') || ''
              break
            }
          }
        } catch (_) {}
        if (!nome) {
          try {
            const st = $app.findRecordsByFilter('students', 'team = {:t}', '-updated', 500, 0, {
              t: teamId,
            })
            for (let i = 0; i < st.length; i++) {
              const r = st[i]
              if (
                chaveTelefone(r.getString('mother_phone')) === chave ||
                chaveTelefone(r.getString('father_phone')) === chave
              ) {
                nome = 'Responsável de ' + (r.getString('full_name') || 'aluno')
                break
              }
            }
          } catch (_) {}
        }
        contatos.push({
          nome: nome || 'Contato +' + tel,
          telefone: tel,
          serie: '',
          turno: '',
          origem: 'avulso',
        })
      }
      return e.json(200, {
        success: true,
        total: contatos.length,
        amostra: contatos.map((c) => ({
          nome: c.nome,
          telefone: '•••••' + c.telefone.slice(-4),
          serie: '',
          turno: '',
          origem: c.origem,
        })),
        tem_mais: false,
      })
    }

    const contatos = []
    const vistos = {}

    // -----------------------------------------------------------------
    // A CARTEIRA ESCOLHIDA DECIDE SE ALUNOS ENTRAM
    //
    // Aluno matriculado é família. "Currículos", "Fornecedores" e
    // "Colaboradores" não são — mandar comunicado de matrícula para eles
    // seria constrangimento e mensagem paga jogada fora.
    //
    // Regra: se a secretaria escolheu carteiras, os alunos só entram quando
    // alguma das escolhidas é de família/aluno/matrícula. Sem carteira
    // escolhida, entram (é a base principal da escola).
    // -----------------------------------------------------------------
    let incluirAlunos = carteiras.length === 0
    if (carteiras.length > 0) {
      try {
        for (let cw = 0; cw < carteiras.length; cw++) {
          const wr = $app.findRecordById('wallets', carteiras[cw])
          const nomeCarteira = normTexto(wr.getString('name'))
          if (
            nomeCarteira.indexOf('matricul') !== -1 ||
            nomeCarteira.indexOf('aluno') !== -1 ||
            nomeCarteira.indexOf('pais') !== -1 ||
            nomeCarteira.indexOf('familia') !== -1 ||
            nomeCarteira.indexOf('rematricul') !== -1
          ) {
            incluirAlunos = true
            break
          }
        }
      } catch (_) {}
    }

    // FONTE 1 — ALUNOS MATRICULADOS (a carteira real da escola)
    let alunosComFone = 0
    if (incluirAlunos)
      try {
        const st = $app.findRecordsByFilter('students', 'team = {:t}', '-updated', 5000, 0, {
          t: teamId,
        })
        for (let i = 0; i < st.length; i++) {
          const r = st[i]

          // Aluno que saiu da escola não recebe mensagem de matrícula.
          const stAluno = (r.getString('status') || '').toLowerCase()
          if (stAluno && stAluno !== 'ativo') continue

          if (serie && !serieCombina(r.getString('grade'), serie)) continue
          if (turno && (r.getString('shift') || '').toLowerCase() !== turno) continue

          const nomeAluno = r.getString('full_name') || 'aluno'
          const resp =
            r.getString('mother_name') ||
            r.getString('father_name') ||
            'Responsável de ' + nomeAluno
          if (busca) {
            const alvo = normTexto(resp + ' ' + nomeAluno)
            if (alvo.indexOf(busca) === -1) continue
          }
          if (normTexto(resp).indexOf('[teste]') !== -1) continue

          const tels = [r.getString('mother_phone'), r.getString('father_phone')]
          for (let t = 0; t < tels.length; t++) {
            const tel = normalizarTelefone(tels[t])
            if (!tel) continue
            alunosComFone++
            const chave = chaveTelefone(tel)
            if (vistos[chave]) continue
            vistos[chave] = true
            contatos.push({
              nome: resp,
              telefone: tel,
              serie: r.getString('grade') || '',
              turno: r.getString('shift') || '',
              origem: 'aluno',
            })
          }
        }
      } catch (errSt) {
        console.log('contatos-elegiveis: alunos falharam: ' + errSt.message)
      }

    // -----------------------------------------------------------------
    // FONTE 2 — NEGÓCIOS (leads, candidatos e contatos avulsos)
    //
    // É daqui que vem a carteira por `wallet`. Um negócio da escola que já
    // virou aluno é pulado: a família já entrou pela fonte 1.
    // -----------------------------------------------------------------
    let dealsComFone = 0
    try {
      const ds = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && contact_phone != ""',
        '-updated',
        5000,
        0,
        { t: teamId },
      )
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i]

        const carteiraDeal = d.getString('wallet') || ''
        if (carteiras.length > 0 && carteiras.indexOf(carteiraDeal) === -1) continue
        if (serie && !serieCombina(d.getString('grade'), serie)) continue
        if (turno && (d.getString('shift') || '').toLowerCase() !== turno) continue

        const nome =
          d.getString('contact_name') || d.getString('title') || d.getString('child_name') || ''
        if (busca) {
          const alvo = normTexto(nome + ' ' + (d.getString('child_name') || ''))
          if (alvo.indexOf(busca) === -1) continue
        }
        if (normTexto(nome).indexOf('[teste]') !== -1) continue

        const tel = normalizarTelefone(d.getString('contact_phone'))
        if (!tel) continue
        dealsComFone++

        // Um telefone, uma mensagem: irmãos costumam ter dois negócios e
        // receberiam a mesma mensagem duas vezes.
        const chave = chaveTelefone(tel)
        if (vistos[chave]) continue
        vistos[chave] = true

        contatos.push({
          nome: nome || 'Contato +' + tel,
          telefone: tel,
          serie: d.getString('grade') || '',
          turno: d.getString('shift') || '',
          origem: 'negocio',
        })
      }
    } catch (errD) {
      console.log('contatos-elegiveis: negócios falharam: ' + errD.message)
    }

    const amostra = contatos.slice(0, 15).map((c) => ({
      nome: c.nome,
      // Mascarado: a prévia serve para conferir a seleção, não para copiar
      // a carteira da escola pela tela.
      telefone: '•••••' + c.telefone.slice(-4),
      serie: c.serie,
      turno: c.turno,
      origem: c.origem,
    }))

    return e.json(200, {
      success: true,
      total: contatos.length,
      amostra: amostra,
      tem_mais: contatos.length > amostra.length,
      // De onde veio a contagem: sem isso, "zero contato" não se explica.
      fontes: {
        alunos: alunosComFone,
        negocios: dealsComFone,
      },
      aviso:
        contatos.length === 0
          ? 'Nenhum contato com esses filtros. A carteira selecionada não tem negócios com este telefone, série e turno. Tente escolher outra carteira, ou deixe a carteira vazia para usar a base de alunos matriculados.'
          : '',
    })
  } catch (err) {
    console.log('contatos-elegiveis erro: ' + err.message)
    return e.json(500, { success: false, error: err.message })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/nova-conversa — a ESCOLA envia para a família
//
// Body: team_id, mensagem | template_id (+ template_values), filtros
//       (carteiras, serie, turno, busca, telefone), teste_phone, confirmar
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/nova-conversa', (e) => {
  try {
    // Autorização: usuário logado OU chamada interna.
    let internalKey = ''
    try {
      internalKey = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!internalKey) internalKey = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    const cab = e.requestInfo().headers || {}
    const chaveRecebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
    const isInternal = Boolean(internalKey) && chaveRecebida === internalKey
    const isUser = Boolean(e.auth && e.auth.id)
    if (!isInternal && !isUser) return e.unauthorizedError('Não autorizado')

    const normTexto = (s) =>
      ('' + (s || ''))
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    const chaveTelefone = (tel) => {
      const d = ('' + (tel || '')).replace(/\D/g, '')
      return d.length > 9 ? d.slice(-9) : d
    }
    const normalizarTelefone = (bruto) => {
      let d = ('' + (bruto || '')).replace(/\D/g, '')
      if (!d) return ''
      if (d.length === 10 || d.length === 11) d = '55' + d
      else if (d.length > 13) d = d.slice(-13)
      return d
    }
    const serieCombina = (doRegistro, daTela) => {
      const a = normTexto(doRegistro)
      const b = normTexto(daTela)
      if (!b) return true
      if (!a) return false
      if (a === b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return true
      const numA = (a.match(/\d+/) || [''])[0]
      const numB = (b.match(/\d+/) || [''])[0]
      if (numA && numB && numA === numB) {
        const raizA = a.replace(/[\d]+.*$/, '').trim()
        const raizB = b.replace(/[\d]+.*$/, '').trim()
        if (raizA && raizB && (raizA.indexOf(raizB) !== -1 || raizB.indexOf(raizA) !== -1))
          return true
      }
      return false
    }

    const body = e.requestInfo().body || {}
    const teamId = ('' + (body.team_id || '')).trim()
    const mensagem = ('' + (body.mensagem || '')).trim()
    const templateId = ('' + (body.template_id || '')).trim()
    let templateName = ''
    let templateLang = 'pt_BR'
    let componenteHeader = null
    let valoresTpl = []

    if (!teamId) return e.json(400, { success: false, error: 'team_id é obrigatório.' })

    // --- Template escolhido: nome e idioma vêm do BANCO, não da tela ----
    let tpl = null
    if (templateId) {
      try {
        tpl = $app.findRecordById('message_templates', templateId)
        if (tpl.getString('team') !== teamId) {
          return e.json(400, { success: false, error: 'O template não é desta escola.' })
        }
        templateName = tpl.getString('meta_template_name') || tpl.getString('name')
        templateLang = tpl.getString('language') || 'pt_BR'
        if (!templateName) {
          return e.json(400, {
            success: false,
            error: 'Este template não tem o nome da Meta. Corrija em Templates.',
          })
        }
        const stTpl = tpl.getString('status')
        if (stTpl && stTpl !== 'approved') {
          return e.json(400, {
            success: false,
            error:
              'O template "' +
              templateName +
              '" está como "' +
              stTpl +
              '" na Meta. Só template aprovado pode ser enviado.',
          })
        }
        const ht = tpl.getString('header_type')
        const hm = (tpl.getString('header_media_url') || '').trim()
        if (ht === 'image' && hm) {
          componenteHeader = {
            type: 'header',
            parameters: [{ type: 'image', image: { link: hm } }],
          }
        } else if (ht === 'video' && hm) {
          componenteHeader = {
            type: 'header',
            parameters: [{ type: 'video', video: { link: hm } }],
          }
        } else if (ht === 'document' && hm) {
          componenteHeader = {
            type: 'header',
            parameters: [{ type: 'document', document: { link: hm } }],
          }
        }
      } catch (errTpl) {
        return e.json(400, { success: false, error: 'Template não encontrado: ' + errTpl.message })
      }
    }

    try {
      const rawVals = body.template_values
      if (Array.isArray(rawVals)) {
        for (let i = 0; i < rawVals.length; i++) valoresTpl.push('' + rawVals[i])
      }
    } catch (_) {}

    if (!templateName && !mensagem) {
      return e.json(400, {
        success: false,
        error: 'Escolha um template aprovado ou escreva a mensagem.',
      })
    }
    if (mensagem.length > 4000) {
      return e.json(400, { success: false, error: 'Mensagem acima de 4.000 caracteres.' })
    }

    // --- Credenciais ------------------------------------------------------
    // RUN 21 — NÚMERO PRINCIPAL FIXO: toda conversa criada pela +nova sai
    // pelo phone_number_id do número PRINCIPAL (final 0026), nunca pelo de
    // Anúncios. Identificação robusta: o registro do time em
    // whatsapp_settings cujo display_phone_number_principal termina em 0026
    // manda; fallback é o campo phone_number_id (o principal da coleção).
    // Nada de "primeiro registro" por índice.
    let token = ''
    let phoneNumberId = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    try {
      const cfgs = $app.findRecordsByFilter('whatsapp_settings', 'team = {:t}', '-updated', 1, 0, {
        t: teamId,
      })
      if (cfgs.length > 0) {
        if (!token) token = (cfgs[0].getString('access_token') || '').trim()
        const pidPrincipal = (cfgs[0].getString('phone_number_id') || '').trim()
        const pidAnuncios = (cfgs[0].getString('phone_number_id_familia') || '').trim()
        const dispPrincipal = (cfgs[0].getString('display_phone_number_principal') || '').replace(
          /\D/g,
          '',
        )
        phoneNumberId = dispPrincipal.endsWith('0026') ? pidPrincipal : pidAnuncios
        // Segurança: o campo phone_number_id da coleção É o principal
        // (Run 19e provou: 1521…5979 = 9888-0026). Só cai no Anúncios se o
        // display desmentir isso explicitamente.
        if (!dispPrincipal && phoneNumberId !== pidPrincipal) phoneNumberId = pidPrincipal
        if (!phoneNumberId) phoneNumberId = pidPrincipal || pidAnuncios
      }
    } catch (_) {}
    if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    if (!token || !phoneNumberId) {
      return e.json(400, {
        success: false,
        error:
          'O WhatsApp Oficial da escola não está configurado no servidor. Configure em Configurações → WhatsApp Oficial.',
      })
    }

    // --- Quem recebe ----------------------------------------------------
    const carteiras = Array.isArray(body.carteiras) ? body.carteiras : []
    const serie = ('' + (body.serie || '')).trim()
    const turno = ('' + (body.turno || '')).trim().toLowerCase()
    const busca = normTexto(body.busca)
    const telefoneAvulso = ('' + (body.telefone || '')).replace(/\D/g, '')

    const contatos = []
    const vistos = {}

    if (telefoneAvulso) {
      const tel = normalizarTelefone(telefoneAvulso)
      if (tel) contatos.push({ nome: 'Contato +' + tel, telefone: tel, deal_id: '' })
    } else {
      // FONTE 1 — alunos matriculados
      try {
        const st = $app.findRecordsByFilter('students', 'team = {:t}', '-updated', 5000, 0, {
          t: teamId,
        })
        for (let i = 0; i < st.length; i++) {
          const r = st[i]
          const stAluno = (r.getString('status') || '').toLowerCase()
          if (stAluno && stAluno !== 'ativo') continue
          if (serie && !serieCombina(r.getString('grade'), serie)) continue
          if (turno && (r.getString('shift') || '').toLowerCase() !== turno) continue

          const nomeAluno = r.getString('full_name') || 'aluno'
          const resp =
            r.getString('mother_name') ||
            r.getString('father_name') ||
            'Responsável de ' + nomeAluno
          if (busca && normTexto(resp + ' ' + nomeAluno).indexOf(busca) === -1) continue
          if (normTexto(resp).indexOf('[teste]') !== -1) continue

          const tels = [r.getString('mother_phone'), r.getString('father_phone')]
          for (let t = 0; t < tels.length; t++) {
            const tel = normalizarTelefone(tels[t])
            if (!tel) continue
            const chave = chaveTelefone(tel)
            if (vistos[chave]) continue
            vistos[chave] = true
            contatos.push({ nome: resp, telefone: tel, deal_id: r.getString('deal') || '' })
          }
        }
      } catch (errSt) {
        console.log('nova-conversa: alunos falharam: ' + errSt.message)
      }

      // FONTE 2 — negócios (carteira de contato por wallet)
      try {
        const ds = $app.findRecordsByFilter(
          'deals',
          'team = {:t} && contact_phone != ""',
          '-updated',
          5000,
          0,
          { t: teamId },
        )
        for (let i = 0; i < ds.length; i++) {
          const d = ds[i]
          const carteiraDeal = d.getString('wallet') || ''
          if (carteiras.length > 0 && carteiras.indexOf(carteiraDeal) === -1) continue
          if (serie && !serieCombina(d.getString('grade'), serie)) continue
          if (turno && (d.getString('shift') || '').toLowerCase() !== turno) continue

          const nome =
            d.getString('contact_name') || d.getString('title') || d.getString('child_name') || ''
          if (
            busca &&
            normTexto(nome + ' ' + (d.getString('child_name') || '')).indexOf(busca) === -1
          )
            continue
          if (normTexto(nome).indexOf('[teste]') !== -1) continue

          const tel = normalizarTelefone(d.getString('contact_phone'))
          if (!tel) continue
          const chave = chaveTelefone(tel)
          if (vistos[chave]) continue
          vistos[chave] = true
          contatos.push({ nome: nome || 'Contato +' + tel, telefone: tel, deal_id: d.id })
        }
      } catch (errD) {
        console.log('nova-conversa: negócios falharam: ' + errD.message)
      }
    }

    // --- Canal de TESTE: um único número, ignorando a seleção -----------
    // Pedido do Alfredo: "testar envio no meu número". Testar disparando
    // para a escola inteira seria caro e sem volta.
    const testePhone = ('' + (body.teste_phone || '')).replace(/\D/g, '')
    if (testePhone) {
      const telTeste = normalizarTelefone(testePhone)
      contatos.length = 0
      contatos.push({ nome: 'Teste ' + telTeste.slice(-4), telefone: telTeste, deal_id: '' })
    }

    if (contatos.length === 0) {
      return e.json(200, {
        success: true,
        total: 0,
        enviados: 0,
        falhas: 0,
        message:
          'Nenhum contato encontrado com esses filtros. Ajuste a carteira, a série ou o turno.',
        resultados: [],
      })
    }

    // Teto de segurança: um clique errado com milhares de famílias custa
    // caro e não tem volta. Acima do teto exige confirmação explícita.
    const limite = Number(body.limite) > 0 ? Number(body.limite) : 200
    if (!testePhone && contatos.length > limite && body.confirmar !== true) {
      return e.json(200, {
        success: true,
        requer_confirmacao: true,
        total: contatos.length,
        limite: limite,
        message:
          'A seleção tem ' +
          contatos.length +
          ' contatos, acima do teto de ' +
          limite +
          ' por envio. Confirme para enviar para todos.',
      })
    }

    const graphUrl = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages'
    const resultados = []
    let enviados = 0
    let falhas = 0
    let foraDaJanela = 0

    for (let i = 0; i < contatos.length; i++) {
      const c = contatos[i]

      // Monta o corpo: template (sempre entrega) ou texto livre (24h).
      let payload
      if (templateName) {
        const componentes = []
        if (componenteHeader) componentes.push(componenteHeader)
        if (valoresTpl.length > 0) {
          const params = []
          for (let v = 0; v < valoresTpl.length; v++) {
            let val = valoresTpl[v]
            // {nome} e {primeiro_nome} variam por contato: sem isso
            // "Olá, {{1}}" chegaria igual para a escola inteira.
            if (val === '{nome}') val = c.nome || 'família'
            else if (val === '{primeiro_nome}') {
              const primeiro = ('' + (c.nome || '')).replace(/^Fam[íi]lia\s+/i, '').split(' ')[0]
              val = primeiro || 'família'
            }
            params.push({ type: 'text', text: val })
          }
          componentes.push({ type: 'body', parameters: params })
        }
        payload = {
          messaging_product: 'whatsapp',
          to: c.telefone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLang },
            components: componentes,
          },
        }
      } else {
        payload = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: c.telefone,
          type: 'text',
          text: { preview_url: false, body: mensagem },
        }
      }

      let enviadoOk = false
      let motivo = ''
      try {
        const res = $http.send({
          url: graphUrl,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          timeout: 20,
        })
        const rj = res.json || {}
        const err = rj.error || {}
        if (res.statusCode >= 200 && res.statusCode < 300) {
          enviadoOk = true
        } else if (err.code === 131047 || err.error_subcode === 2494010) {
          motivo = 'janela de 24h fechada — use um template aprovado'
          foraDaJanela++
        } else if (err.code === 190 || res.statusCode === 401) {
          motivo = 'credencial do WhatsApp inválida'
        } else {
          motivo = err.message || 'HTTP ' + res.statusCode
        }
      } catch (errHttp) {
        motivo = errHttp.message
      }

      if (enviadoOk) {
        enviados++
        // --- Registra a conversa ---------------------------------------
        // Nasce em human_takeover: quem escreveu foi a secretaria, então o
        // bot não pode entrar respondendo por cima.
        try {
          const chave = chaveTelefone(c.telefone)
          let conv = null
          const existentes = $app.findRecordsByFilter(
            'whatsapp_conversations',
            'team = {:t}',
            '-created',
            400,
            0,
            { t: teamId },
          )
          for (let k = 0; k < existentes.length; k++) {
            if (chaveTelefone(existentes[k].getString('phone_number')) === chave) {
              conv = existentes[k]
              break
            }
          }

          const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
          if (!conv) {
            conv = new Record(convCol)
            conv.set('team', teamId)
            conv.set('phone_number', '+' + c.telefone)
            conv.set('family_name', c.nome)
            conv.set('status', 'human_takeover')
            conv.set('handoff_reason', 'Contato iniciado pela secretaria')
            // RUN 21 — nascimento no formato padrão: histórico vazio (o
            // texto de abertura entra logo abaixo, em `limpo.push`), contagem
            // coerente e last_message nulo ATÉ esta primeira mensagem.
            // Antes, sem essas chaves, o campo json nascia como [0].
            conv.set('messages_history', [])
            conv.set('message_count', 0)
          }
          if (c.deal_id && !conv.getString('deal')) conv.set('deal', c.deal_id)

          // ---------------------------------------------------------------
          // LEITURA CORRETA DO HISTÓRICO (corrigido 17/11/2026)
          //
          // O campo json chega como BYTES. `JSON.parse(JSON.stringify(raw))`
          // com bytes devolve array de NÚMEROS, e gravar isso inflava a
          // conversa a cada envio — origem das bolhas vazias com tique.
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

          const textoGravado = mensagem || '[template] ' + templateName
          const agora = new Date().toISOString()

          // -----------------------------------------------------------------
          // ANTI-DUPLICATA (reclamação "apareceu um monte de tique")
          //
          // A mesma mensagem estava sendo gravada MAIS DE UMA VEZ: o envio
          // grava aqui e a tela também regravava o histórico inteiro depois.
          // Cada gravação repetida virava uma bolha nova, e a conversa
          // enchia de bolhas iguais com tique de enviado.
          //
          // Aqui: se a última entrada é a MESMA mensagem (mesmo texto, mesmo
          // remetente, há menos de 2 minutos), não grava de novo.
          // Também descarta entradas vazias antigas, que apareciam como
          // bolha sem texto — só o tique.
          // -----------------------------------------------------------------
          const limpo = []
          for (let h = 0; h < hist.length; h++) {
            const m = hist[h] || {}
            const txt = ('' + (m.text || '')).trim()
            if (!txt) continue // bolha vazia: só o tique, sem conteúdo
            limpo.push(m)
          }
          const ultima = limpo.length > 0 ? limpo[limpo.length - 1] : null
          let repetida = false
          if (
            ultima &&
            ('' + (ultima.text || '')).trim() === textoGravado &&
            ultima.sender === 'human'
          ) {
            try {
              const tUlt = new Date(ultima.timestamp || 0).getTime()
              if (tUlt > 0 && Date.now() - tUlt < 120000) repetida = true
            } catch (_) {}
          }
          if (!repetida) {
            limpo.push({ sender: 'human', text: textoGravado, timestamp: agora })
          }
          const cortado = limpo.length > 60 ? limpo.slice(limpo.length - 60) : limpo

          conv.set('last_message', textoGravado)
          conv.set('last_message_at', agora)
          conv.set('message_count', cortado.length)
          // ARRAY DE OBJETOS: é o formato do campo json. Antes ia
          // JSON.stringify(hist), que virava texto e, na leitura seguinte,
          // lista de bytes — a causa da conversa inflada.
          conv.set('messages_history', cortado)
          $app.save(conv)
        } catch (errConv) {
          console.log('nova-conversa: falha ao gravar conversa: ' + errConv.message)
        }
      } else {
        falhas++
      }

      resultados.push({
        nome: c.nome,
        telefone: '•••••' + c.telefone.slice(-4),
        ok: enviadoOk,
        motivo: motivo,
      })
    }

    return e.json(200, {
      success: true,
      total: contatos.length,
      enviados: enviados,
      falhas: falhas,
      fora_da_janela: foraDaJanela,
      via: templateName ? 'template:' + templateName : 'texto_livre',
      message:
        enviados +
        ' de ' +
        contatos.length +
        ' enviada(s).' +
        (foraDaJanela > 0
          ? ' ' +
            foraDaJanela +
            ' não recebeu(aram) porque a janela de 24h do WhatsApp está fechada — para essas famílias use um template aprovado.'
          : ''),
      resultados: resultados.slice(0, 40),
    })
  } catch (err) {
    console.log('nova-conversa erro: ' + err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
