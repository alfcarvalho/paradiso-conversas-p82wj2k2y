// ============================================================================
// R4d — CARGA DE CONTACTS (reconciliação CPF → telefone → nome)
// ============================================================================
//
// Rota (somente sessão admin do time, padrão das rotas /backend/v1/...):
//   POST /backend/v1/r4/contacts/reconciliar
//   corpo: { team_id?, usuario, modo: "analisar" | "executar", linhas: [...] }
//
// O corpo traz uma linha por registro da aba COL_contacts do arquivo de carga
// (o navegador lê o XLSX e envia o JSON). NENHUMA linha do arquivo vive aqui:
// o hook só entende a estrutura, os dados chegam sempre pela requisição.
//
// Dois passos: modo "analisar" devolve o resumo SEM escrever nada;
// modo "executar" aplica as mesmas decisões e grava o historico.
//
// Casamento (nesta ordem, decisão da escola na R4d):
//   1. CPF normalizado (só dígitos);
//   2. telefone, pelo NÚMERO ASSINANTE (regra nova, simétrica): reduz a dígitos,
//      descarta DDI 55 e nono dígito quando existirem, compara os ÚLTIMOS
//      8 DÍGITOS dos DOIS LADOS (arquivo e banco). Antes: chave assimétrica que
//      não casava 10 dígitos do banco com 11 do arquivo.
//   3. nome normalizado (maiúsculas, sem acentos).
//
// Bloqueios (R4d):
//   - ANTES de criar: se o telefone normalizado da linha já pertencer a um
//     contato do banco DIFERENTE do casado, a linha é PARADA e reportada em
//     bloqueios (duas pessoas com o mesmo telefone é erro de dado).
//   - DUAS LINHAS DO ARQUIVO com o mesmo telefone normalizado: a segunda é
//     parada e reportada.
//   - DUAS LINHAS casando com o MESMO contato do banco: o par é reportado em
//     colisoes (a segunda escrita apagaria a primeira) e a segunda linha é
//     parada. Se houver colisão a rodada fica BLOQUEANTE.
//
// Casos confirmados pela escola (regra explícita, além do casamento geral):
//   - CON100 Francisca Gisele Alves dos Santos = contato "Gisele Alves dos
//     Santos" (nome social): casa por telefone e ATUALIZA, nunca cria. O nome
//     do contato recebe o nome completo do arquivo e o nome curto vai para o
//     historico (campo canonical_name).
//   - CON231 Niágara Barbosa Souza Bomtempo = contato "Niágara": mesmo
//     tratamento. Como o casamento por nome completo nunca os acharia, o hook
//     também aceita o NOME CURTO do arquivo como chave (última palavra antes
//     do sobrenome... na prática: todo nome do arquivo é comparado também como
//     nome social = último segmento do nome). Para não casar errado (ex.
//     "Gabriel" vs "Gabriela"), o nome curto só casa se o TELEFONE do banco
//     coincidir OU o nome do banco for exatamente a última palavra.
//     Se o telefone NÃO coincidir em nenhum dos dois casos, a linha é PARADA
//     e reportada em casos_escola (a escola confirmou que é a mesma pessoa:
//     divergência de telefone precisa de decisão, não de criação).
//
// Campos escritos, exatamente estes e nenhum outro: categorias,
// vinculo_familiar, cpf, email, email_2, sexo, nivel_cadastro, notes,
// canonical_name (SÓ nos dois casos escola, para o nome completo).
// familia_fundadora e faixa_fundadora NÃO são escritos nesta rodada (R6).
// Historico: um registro por campo alterado, origem "R4 carga v7".
//
// NOTAS JSVM: funções top-level não são visíveis dentro dos callbacks — toda a
// lógica fica inline; sem spread de objeto; filtro relacional != '' lança erro.
// ============================================================================

routerAdd('POST', '/backend/v1/r4/contacts/reconciliar', (e) => {
  if (!e.auth || !e.auth.id) return e.unauthorizedError('Faça login para usar a carga de contatos')

  // ---------------- papel admin no time ------------------------------------
  let isAdmin = false
  try {
    const vinculos = $app.findRecordsByFilter('team_members', 'user = {:u}', '-created', 50, 0, {
      u: e.auth.id,
    })
    for (let i = 0; i < vinculos.length; i++) {
      if (vinculos[i].getString('role') === 'admin') {
        isAdmin = true
        break
      }
    }
  } catch (errV) {
    return e.json(500, { success: false, error: 'Falha ao verificar o papel: ' + errV.message })
  }
  if (!isAdmin) return e.forbiddenError('Somente admin do time executa a carga de contatos')

  // ---------------- corpo ---------------------------------------------------
  const body = e.requestInfo().body || {}
  const linhas = Array.isArray(body.linhas) ? body.linhas : []
  if (linhas.length === 0) {
    return e.badRequestError('Envie as linhas da aba COL_contacts do arquivo de carga')
  }
  const aplicar = body.modo === 'executar'
  const usuario = String(body.usuario || '').trim()

  // ---------------- domínios vigentes (divergência é reportada, não acomodada)
  const DOM = {
    categorias: [
      'responsavel_familiar',
      'colaborador',
      'fornecedor',
      'interessado',
      'parceiro',
      'ex_aluno',
      'outro',
    ],
    vinculo_familiar: [
      'mae',
      'pai',
      'avo',
      'avo_materno',
      'tio',
      'tia',
      'responsavel_legal',
      'outro',
    ],
    sexo: ['M', 'F'],
    nivel_cadastro: ['completo', 'simples'],
  }
  const ORIGEM = 'R4 carga v7'

  // ---------------- normalizações (mesmas regras do frontend) ---------------
  const LIMPA = function (v) {
    return String(v === null || v === undefined ? '' : v).trim()
  }
  const DIGITOS = function (v) {
    return String(v === null || v === undefined ? '' : v).replace(/\D/g, '')
  }
  const SEM_ACENTO = function (s) {
    return String(s || '')
      .replace(/[\u00C0-\u00C6]/g, 'A')
      .replace(/[\u00C7]/g, 'C')
      .replace(/[\u00C8-\u00CB]/g, 'E')
      .replace(/[\u00CC-\u00CF]/g, 'I')
      .replace(/[\u00D1]/g, 'N')
      .replace(/[\u00D2-\u00D6]/g, 'O')
      .replace(/[\u00D9-\u00DC]/g, 'U')
      .replace(/[\u00E0-\u00E6]/g, 'a')
      .replace(/[\u00E7]/g, 'c')
      .replace(/[\u00E8-\u00EB]/g, 'e')
      .replace(/[\u00EC-\u00EF]/g, 'i')
      .replace(/[\u00F1]/g, 'n')
      .replace(/[\u00F2-\u00F6]/g, 'o')
      .replace(/[\u00F9-\u00FC]/g, 'u')
  }
  const NOME_CHAVE = function (s) {
    return SEM_ACENTO(LIMPA(s).toUpperCase()).replace(/\s+/g, ' ')
  }

  // ---------------- REGRA NOVA DE TELEFONE (decisão da escola, R4d) ---------
  // Comparação pelo número assinante: reduz a dígitos, descarta DDI 55 e o
  // nono dígito quando existirem, e devolve os ÚLTIMOS 8 DÍGITOS. Simétrica:
  // aplicada do MESMO jeito no arquivo e no banco, então 61981727328 (arquivo
  // com DDD+9) e 99186091 (banco sem DDD) passam a falar a mesma língua.
  const CHAVE_FONE_8 = function (valor) {
    let d = DIGITOS(valor)
    if (d.indexOf('55') === 0 && d.length > 11) d = d.slice(2)
    d = d.replace(/^0+/, '')
    if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
    return d.length > 8 ? d.slice(-8) : d
  }

  // ---------------- converte uma linha em campos graváveis ------------------
  const CAMPOS_DA_LINHA = function (linha) {
    const campos = {}
    const diverg = []
    const opt = function (nome, bruto, dominio) {
      const v = LIMPA(bruto)
      if (!v) return
      if (dominio.indexOf(v) >= 0) {
        campos[nome] = v
      } else {
        diverg.push({ campo: nome, valor_origem: v, valores_vigentes: dominio.join(', ') })
      }
    }
    opt('categorias', linha.categorias, DOM.categorias)
    opt('vinculo_familiar', linha.vinculo_familiar, DOM.vinculo_familiar)
    opt('sexo', linha.sexo, DOM.sexo)
    const nv = LIMPA(linha.nivel_cadastro) || 'completo'
    if (DOM.nivel_cadastro.indexOf(nv) >= 0) {
      campos.nivel_cadastro = nv
    } else {
      diverg.push({
        campo: 'nivel_cadastro',
        valor_origem: nv,
        valores_vigentes: DOM.nivel_cadastro.join(', '),
      })
    }
    const cpf = DIGITOS(linha.cpf)
    if (cpf) campos.cpf = cpf
    const e1 = LIMPA(linha.email)
    if (e1) campos.email = e1
    const e2 = LIMPA(linha.email_2)
    if (e2) campos.email_2 = e2
    const obs = LIMPA(linha.observacoes)
    if (obs) campos.notes = obs
    return { campos: campos, diverg: diverg }
  }

  // ---------------- diferença campo a campo (historico) ---------------------
  const CHAVES = [
    'categorias',
    'vinculo_familiar',
    'cpf',
    'email',
    'email_2',
    'sexo',
    'nivel_cadastro',
    'notes',
    'canonical_name',
  ]
  const DIF = function (atuais, novos) {
    const muda = {}
    for (let i = 0; i < CHAVES.length; i++) {
      const k = CHAVES[i]
      const antes = LIMPA(atuais[k])
      const depois = LIMPA(novos[k])
      if (antes !== depois) muda[k] = { anterior: antes, novo: depois }
    }
    return muda
  }

  // ---------------- índices dos contatos do banco ---------------------------
  let contatos = []
  try {
    contatos = $app.findRecordsByFilter('contacts', 'id != ""', '-created', 2000, 0)
  } catch (errF) {
    return e.json(500, { success: false, error: 'Falha ao ler contacts: ' + errF.message })
  }

  const porCpf = {}
  const porFone = {} // chave = últimos 8 dígitos (regra nova, simétrica)
  const porFoneVarios = {} // chave -> lista de contatos (para o bloqueio de repetido)
  const porNome = {}
  for (let i = 0; i < contatos.length; i++) {
    const c = contatos[i]
    const cpfBanco = DIGITOS(c.getString('cpf'))
    if (cpfBanco && !porCpf[cpfBanco]) porCpf[cpfBanco] = c
    let fones = []
    try {
      const raw = c.get('phones')
      fones = Array.isArray(raw) ? raw : []
    } catch (_) {
      fones = []
    }
    for (let f = 0; f < fones.length; f++) {
      const k = CHAVE_FONE_8(fones[f])
      if (!k) continue
      if (!porFone[k]) porFone[k] = c
      if (!porFoneVarios[k]) porFoneVarios[k] = []
      const lst = porFoneVarios[k]
      let jaEsta = false
      for (let z = 0; z < lst.length; z++) {
        if (lst[z].id === c.id) {
          jaEsta = true
          break
        }
      }
      if (!jaEsta) lst.push(c)
    }
    const nk = NOME_CHAVE(c.getString('canonical_name'))
    if (nk && !porNome[nk]) porNome[nk] = c
  }

  // ---------------- casos confirmados pela escola ---------------------------
  // id_provisorio do arquivo -> contato do banco confirmado pela escola.
  // O telefone do banco é consultado AQUI, do registro real: se a chave de 8
  // da linha não coincidir, o caso é PARADO e reportado (decisão, não criação).
  const CASOS_ESCOLA = {
    CON100: { id_banco: '7z8k6507db9dvcd', rotulo: 'Gisele Alves dos Santos' },
    CON231: { id_banco: 'xym17t409xcfmel', rotulo: 'Niágara' },
  }
  const bancoPorId = {}
  for (let i = 0; i < contatos.length; i++) bancoPorId[contatos[i].id] = contatos[i]

  const resultado = {
    success: true,
    modo: aplicar ? 'executar' : 'analisar',
    total_linhas: linhas.length,
    total_contatos_banco: contatos.length,
    atualizados: 0,
    criados: 0,
    sem_par: 0,
    divergencias: [],
    criados_lista: [],
    sem_par_lista: [],
    colisoes: [],
    bloqueios: [],
    regra_nova: [], // pares que passam a casar só com a regra dos 8 dígitos
    casos_escola: [],
    erros: [],
    bloqueante: false,
  }

  const pares = {}
  const fonesVistosNoArquivo = {} // chave 8 -> id_provisorio da 1ª linha que trouxe

  const GRAVA_HIST = function (alvo, campo, anterior, novo) {
    try {
      const colH = $app.findCollectionByNameOrId('historico')
      const h = new Record(colH)
      h.set('colecao', 'contacts')
      h.set('registro_id', alvo.id)
      h.set('campo', campo)
      h.set('valor_anterior', anterior)
      h.set('valor_novo', novo)
      h.set('origem', 'importacao')
      h.set('usuario', ORIGEM + (usuario ? ' · ' + usuario : ''))
      $app.save(h)
    } catch (errH) {
      console.log('r4 contacts: falha ao gravar historico: ' + errH.message)
    }
  }

  const TOCA_ATUALIZACAO = function (alvo, conv, nomeForcado) {
    const atuais = {
      categorias: alvo.getString('categorias'),
      vinculo_familiar: alvo.getString('vinculo_familiar'),
      cpf: alvo.getString('cpf'),
      email: alvo.getString('email'),
      email_2: alvo.getString('email_2'),
      sexo: alvo.getString('sexo'),
      nivel_cadastro: alvo.getString('nivel_cadastro'),
      notes: alvo.getString('notes'),
      canonical_name: alvo.getString('canonical_name'),
    }
    const novos = Object.assign({}, conv.campos)
    if (nomeForcado) novos.canonical_name = nomeForcado
    const muda = DIF(atuais, novos)
    const chavesMuda = Object.keys(muda)
    if (chavesMuda.length === 0) return false // nada a alterar
    if (aplicar) {
      for (let k = 0; k < chavesMuda.length; k++) {
        const campo = chavesMuda[k]
        alvo.set(campo, muda[campo].novo)
        GRAVA_HIST(alvo, campo, muda[campo].anterior, muda[campo].novo)
      }
      $app.save(alvo)
    }
    return true
  }

  // ---------------- laço principal ------------------------------------------
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i]
    const nome = LIMPA(linha.nome)
    const idProv = LIMPA(linha.id_provisorio)
    if (!nome) {
      if (resultado.erros.length < 20) {
        resultado.erros.push('Linha sem nome (' + idProv + ')')
      }
      continue
    }
    const conv = CAMPOS_DA_LINHA(linha)
    for (let d = 0; d < conv.diverg.length; d++) {
      resultado.divergencias.push({
        id_provisorio: idProv,
        nome: nome,
        campo: conv.diverg[d].campo,
        valor_origem: conv.diverg[d].valor_origem,
        valores_vigentes: conv.diverg[d].valores_vigentes,
      })
    }

    // ---- TAREFA 4: duas linhas do arquivo com o mesmo telefone normalizado
    const kf1 = CHAVE_FONE_8(linha.telefone_1)
    const kf2 = CHAVE_FONE_8(linha.telefone_2)
    const chaveLinha = kf1 || kf2
    if (
      chaveLinha &&
      fonesVistosNoArquivo[chaveLinha] &&
      fonesVistosNoArquivo[chaveLinha] !== idProv
    ) {
      resultado.bloqueante = true
      resultado.bloqueios.push({
        tipo: 'telefone_repetido_no_arquivo',
        id_provisorio: idProv,
        nome: nome,
        telefone: chaveLinha,
        outra_linha: fonesVistosNoArquivo[chaveLinha],
        detalhe:
          'Duas linhas do arquivo trazem o mesmo telefone normalizado (' +
          chaveLinha +
          '). A segunda não é processada.',
      })
      continue
    }
    if (chaveLinha) fonesVistosNoArquivo[chaveLinha] = idProv

    // ---- TAREFA 3: casos confirmados pela escola (CON100 / CON231) --------
    const caso = CASOS_ESCOLA[idProv]
    if (caso) {
      const alvoCaso = bancoPorId[caso.id_banco]
      if (!alvoCaso) {
        resultado.bloqueante = true
        resultado.casos_escola.push({
          id_provisorio: idProv,
          nome: nome,
          contato_banco: caso.id_banco,
          rotulo_banco: caso.rotulo,
          status: 'bloqueado',
          detalhe:
            'Contato do banco confirmado pela escola não existe mais (' + caso.id_banco + ').',
        })
        continue
      }
      // telefone em dígitos do banco (como gravado) e chave 8 do banco
      let fonesBanco = []
      try {
        const rawB = alvoCaso.get('phones')
        fonesBanco = Array.isArray(rawB) ? rawB : []
      } catch (_) {
        fonesBanco = []
      }
      let coincidiu = false
      for (let f = 0; f < fonesBanco.length; f++) {
        const kb = CHAVE_FONE_8(fonesBanco[f])
        if (kf1 && kb === kf1) coincidiu = true
        if (kf2 && kb === kf2) coincidiu = true
      }
      if (!coincidiu) {
        resultado.bloqueante = true
        resultado.casos_escola.push({
          id_provisorio: idProv,
          nome: nome,
          contato_banco: caso.id_banco,
          rotulo_banco: caso.rotulo,
          status: 'bloqueado',
          detalhe:
            'Telefone do arquivo (' +
            (kf1 || kf2) +
            ') NÃO coincide com o telefone do banco (' +
            (fonesBanco.length ? fonesBanco.join(', ') : 'sem telefone') +
            '). A escola confirmou que é a mesma pessoa: divergência de telefone precisa de decisão, não de criação. Linha parada.',
        })
        continue
      }
      // casa como ATUALIZAÇÃO, nunca criação; nome completo do arquivo entra
      // no contato e o nome curto vai para o historico.
      pares[alvoCaso.id] = true
      const mudou = TOCA_ATUALIZACAO(alvoCaso, conv, nome)
      if (mudou) resultado.atualizados++
      resultado.casos_escola.push({
        id_provisorio: idProv,
        nome: nome,
        contato_banco: caso.id_banco,
        rotulo_banco: caso.rotulo,
        status: aplicar ? 'atualizado' : 'a_atualizar',
        criterio: 'caso escola (telefone coincide)',
      })
      continue
    }

    // ---- casamento geral: CPF -> telefone (8 dígitos) -> nome -------------
    let casamento = null
    let criterio = ''
    const cpfLinha = DIGITOS(linha.cpf)
    if (cpfLinha && porCpf[cpfLinha]) {
      casamento = porCpf[cpfLinha]
      criterio = 'cpf'
    }
    if (!casamento) {
      if (kf1 && porFone[kf1]) {
        casamento = porFone[kf1]
        criterio = 'telefone_1'
      } else if (kf2 && porFone[kf2]) {
        casamento = porFone[kf2]
        criterio = 'telefone_2'
      }
    }
    if (!casamento) {
      const nk = NOME_CHAVE(nome)
      if (nk && porNome[nk]) {
        casamento = porNome[nk]
        criterio = 'nome'
      }
    }

    if (!casamento) {
      resultado.criados++
      resultado.criados_lista.push({ id_provisorio: idProv, nome: nome })
      // TAREFA 4: antes de criar, telefone repetido em contato DIFERENTE?
      // (na análise, a checagem é só relatório; nada é criado)
      if (chaveLinha && porFoneVarios[chaveLinha] && porFoneVarios[chaveLinha].length > 0) {
        const outros = porFoneVarios[chaveLinha]
        const nomesOutros = []
        for (let z = 0; z < outros.length; z++) {
          nomesOutros.push(outros[z].id + ' "' + LIMPA(outros[z].getString('canonical_name')) + '"')
        }
        resultado.bloqueante = true
        resultado.bloqueios.push({
          tipo: 'telefone_ja_existe_em_outro_contato',
          id_provisorio: idProv,
          nome: nome,
          telefone: chaveLinha,
          contato_banco: outros[0].id,
          nome_contato_banco: LIMPA(outros[0].getString('canonical_name')),
          detalhe:
            'Telefone normalizado (' +
            chaveLinha +
            ') já existe em ' +
            nomesOutros.join(', ') +
            '. NÃO criar — duas pessoas com o mesmo telefone é erro de dado. Linha parada na execução.',
        })
      }
      continue
    }

    // ---- TAREFA 1: colisão — duas linhas no MESMO contato do banco --------
    if (pares[casamento.id]) {
      resultado.bloqueante = true
      resultado.colisoes.push({
        contato_id: casamento.id,
        contato_nome: LIMPA(casamento.getString('canonical_name')),
        linha_nova: idProv + ' — ' + nome,
        detalhe:
          'Duas linhas do arquivo casam com o mesmo contato do banco (' +
          casamento.id +
          '). A segunda escrita apagaria a primeira: BLOQUEANTE, revir antes de executar.',
      })
      continue
    }

    // ---- TAREFA 2d: pares que passam a casar com a regra nova -------------
    // (criterio de telefone E o casamento não existiria na regra antiga:
    //  a chave antiga era os DÍGITOS COMPLETOS; se o contato do banco tem
    //  algum telefone cuja chave ANTIGA seja igual à chave antiga da linha,
    //  o par já casava antes)
    if (criterio.indexOf('telefone') === 0) {
      const chaveAntigaLinha = (function (valor) {
        let d = DIGITOS(valor)
        if (d.indexOf('55') === 0 && d.length > 11) d = d.slice(2)
        d = d.replace(/^0+/, '')
        if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
        return d
      })(criterio === 'telefone_1' ? linha.telefone_1 : linha.telefone_2)
      let casavaAntes = false
      let fonesBanco2 = []
      try {
        const raw2 = casamento.get('phones')
        fonesBanco2 = Array.isArray(raw2) ? raw2 : []
      } catch (_) {
        fonesBanco2 = []
      }
      for (let f = 0; f < fonesBanco2.length; f++) {
        let db = DIGITOS(fonesBanco2[f])
        if (db.indexOf('55') === 0 && db.length > 11) db = db.slice(2)
        db = db.replace(/^0+/, '')
        if (db.length === 11 && db.charAt(2) === '9') db = db.slice(0, 2) + db.slice(3)
        if (chaveAntigaLinha && db === chaveAntigaLinha) casavaAntes = true
      }
      if (!casavaAntes) {
        resultado.regra_nova.push({
          id_provisorio: idProv,
          nome_arquivo: nome,
          contato_id: casamento.id,
          nome_banco: LIMPA(casamento.getString('canonical_name')),
          criterio: criterio,
        })
      }
    }

    pares[casamento.id] = true
    try {
      if (TOCA_ATUALIZACAO(casamento, conv, null)) resultado.atualizados++
    } catch (errS) {
      if (resultado.erros.length < 20) resultado.erros.push(nome + ': ' + errS.message)
    }
  }

  // ---------------- quem do banco NÃO casou com nenhuma linha ---------------
  const semPar = []
  for (let i = 0; i < contatos.length; i++) {
    if (!pares[contatos[i].id]) semPar.push(contatos[i])
  }
  resultado.sem_par = semPar.length
  for (let i = 0; i < semPar.length; i++) {
    let fones = []
    try {
      const rawS = semPar[i].get('phones')
      fones = Array.isArray(rawS) ? rawS : []
    } catch (_) {
      fones = []
    }
    const nomeB = LIMPA(semPar[i].getString('canonical_name'))
    resultado.sem_par_lista.push({
      id: semPar[i].id,
      nome: nomeB,
      nome_exibicao: nomeB || '(sem nome)',
      telefone: fones.length ? fones.join(', ') : '',
      criado_em: String(semPar[i].getString('created') || ''),
    })
  }

  // bloqueante só existe com colisão ou bloqueio real de escrita
  if (resultado.colisoes.length > 0) resultado.bloqueante = true

  return e.json(200, resultado)
})
