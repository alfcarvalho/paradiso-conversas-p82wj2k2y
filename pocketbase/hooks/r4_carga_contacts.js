// ============================================================================
// R4 — CARGA DE CONTACTS (reconciliação CPF → telefone → nome)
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
// Dois passos, como a tela pede: modo "analisar" devolve o resumo SEM escrever
// nada; modo "executar" aplica as mesmas decisões e grava o historico.
//
// Casamento (nesta ordem, regra 8.1 do briefing):
//   1. CPF normalizado (só dígitos);
//   2. telefone (chave canônica: ignora nono dígito e prefixos 55/0 — a mesma
//      regra de src/lib/telefone.ts e do webhook; fallback de 8 dígitos para
//      telefones legados sem DDD);
//   3. nome normalizado (maiúsculas, sem acentos).
// Casou → atualiza; não casou → cria. Contato do banco sem par no arquivo é
// apenas LISTADO no resultado, nunca excluído nem arquivado.
//
// Campos escritos, exatamente estes e nenhum outro: categorias,
// vinculo_familiar, cpf, email, email_2, sexo, nivel_cadastro, notes.
// familia_fundadora e faixa_fundadora NÃO são escritos nesta rodada (R6).
// nivel_cadastro recebe "completo" em todos os contatos do arquivo; notes
// recebe observacoes verbatim. Historico: um registro por campo alterado,
// origem "R4 carga v7".
//
// NOTAS JSVM (padrão das rodadas anteriores): funções top-level não são
// visíveis dentro dos callbacks (pool de VMs separado) — toda a lógica fica
// inline; sem spread de objeto; filtro relacional != '' lança erro.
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
      .replace(
        /[\u00C0-\u00C6\u00C7\u00C8-\u00CB\u00CC-\u00CF\u00D1\u00D2-\u00D6\u00D9-\u00DC]/g,
        function (c) {
          return String.fromCharCode(
            c.charCodeAt(0) & ~0x20 && c.charCodeAt(0) < 0x00e0 ? c.charCodeAt(0) : c.charCodeAt(0),
          )
        },
      )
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
  const CHAVE_FONE = function (valor) {
    let d = DIGITOS(valor)
    if (d.indexOf('55') === 0 && d.length > 11) d = d.slice(2)
    d = d.replace(/^0+/, '')
    if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
    return d
  }
  const ULT8 = function (valor) {
    const d = DIGITOS(valor)
    return d.length > 8 ? d.slice(-8) : d
  }
  const FONES_CASAM = function (a, b) {
    if (!a || !b) return false
    if (a === b) return true
    return b.length === 8 && ULT8(a) === b
  }

  // ---------------- converte uma linha em campos graváveis ------------------
  // Só os oito campos da carga; selects validados contra o domínio vigente.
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
  const porFone = {}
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
      const k = CHAVE_FONE(fones[f])
      if (k && !porFone[k]) porFone[k] = c
    }
    const nk = NOME_CHAVE(c.getString('canonical_name'))
    if (nk && !porNome[nk]) porNome[nk] = c
  }

  // ---------------- casamento de uma linha ----------------------------------
  const casar = function (linha, nome) {
    const cpfLinha = DIGITOS(linha.cpf)
    if (cpfLinha && porCpf[cpfLinha]) return { rec: porCpf[cpfLinha], criterio: 'cpf' }
    const f1 = CHAVE_FONE(linha.telefone_1)
    const f2 = CHAVE_FONE(linha.telefone_2)
    if (f1 && porFone[f1]) return { rec: porFone[f1], criterio: 'telefone_1' }
    if (f2 && porFone[f2]) return { rec: porFone[f2], criterio: 'telefone_2' }
    // telefone legado do banco sem DDD (8 dígitos) — mesmo casamento do frontend
    const kf = Object.keys(porFone)
    for (let t = 0; t < kf.length; t++) {
      if ((f1 && FONES_CASAM(kf[t], f1)) || (f2 && FONES_CASAM(kf[t], f2))) {
        return { rec: porFone[kf[t]], criterio: 'telefone (8 dígitos)' }
      }
    }
    const nk = NOME_CHAVE(nome)
    if (nk && porNome[nk]) return { rec: porNome[nk], criterio: 'nome' }
    return { rec: null, criterio: '' }
  }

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
    erros: [],
  }

  const pares = {}
  const TOCA_ATUALIZACAO = function (alvo, conv, nome, linha) {
    const atuais = {
      categorias: alvo.getString('categorias'),
      vinculo_familiar: alvo.getString('vinculo_familiar'),
      cpf: alvo.getString('cpf'),
      email: alvo.getString('email'),
      email_2: alvo.getString('email_2'),
      sexo: alvo.getString('sexo'),
      nivel_cadastro: alvo.getString('nivel_cadastro'),
      notes: alvo.getString('notes'),
    }
    const muda = DIF(atuais, conv.campos)
    const chavesMuda = Object.keys(muda)
    if (chavesMuda.length === 0) return false // nada a alterar
    if (aplicar) {
      for (let k = 0; k < chavesMuda.length; k++) {
        const campo = chavesMuda[k]
        alvo.set(campo, muda[campo].novo)
        try {
          const colH = $app.findCollectionByNameOrId('historico')
          const h = new Record(colH)
          h.set('colecao', 'contacts')
          h.set('registro_id', alvo.id)
          h.set('campo', campo)
          h.set('valor_anterior', muda[campo].anterior)
          h.set('valor_novo', muda[campo].novo)
          h.set('origem', 'importacao')
          h.set('usuario', ORIGEM + (usuario ? ' · ' + usuario : ''))
          $app.save(h)
        } catch (errH) {
          console.log('r4 contacts: falha ao gravar historico: ' + errH.message)
        }
      }
      $app.save(alvo)
    }
    return true
  }

  // ---------------- laço principal ------------------------------------------
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i]
    const nome = LIMPA(linha.nome)
    if (!nome) {
      if (resultado.erros.length < 20) {
        resultado.erros.push('Linha sem nome (' + LIMPA(linha.id_provisorio) + ')')
      }
      continue
    }
    const conv = CAMPOS_DA_LINHA(linha)
    for (let d = 0; d < conv.diverg.length; d++) {
      resultado.divergencias.push({
        id_provisorio: LIMPA(linha.id_provisorio),
        nome: nome,
        campo: conv.diverg[d].campo,
        valor_origem: conv.diverg[d].valor_origem,
        valores_vigentes: conv.diverg[d].valores_vigentes,
      })
    }

    const casamento = casar(linha, nome)
    if (!casamento.rec) {
      resultado.criados++
      resultado.criados_lista.push({ id_provisorio: LIMPA(linha.id_provisorio), nome: nome })
      continue
    }
    const alvo = casamento.rec
    pares[alvo.id] = true
    try {
      if (TOCA_ATUALIZACAO(alvo, conv, nome, linha)) resultado.atualizados++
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
    resultado.sem_par_lista.push({
      id: semPar[i].id,
      nome: LIMPA(semPar[i].getString('canonical_name')),
      criado_em: String(semPar[i].getString('created') || ''),
    })
  }

  return e.json(200, resultado)
})
