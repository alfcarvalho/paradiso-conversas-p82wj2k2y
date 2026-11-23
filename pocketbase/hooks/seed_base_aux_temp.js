// BASE AUXILIAR — carga e conferência. TEMPORÁRIO: neutralizado logo após o uso.
//
// Grava as abas "Matrícula" e "Cancelamento" nas coleções auxiliares criadas
// pela migration 0115, e devolve as contagens para conferência.
//
// POR QUE OS DADOS NÃO FICAM AQUI: chegam no corpo da requisição, vindos da
// planilha original. Assim o repositório do projeto não guarda nome de criança
// nem telefone de responsável — só a estrutura.
//
// TRAVA DE USO: exige o SHA-256 do arquivo de origem (impressão digital do
// dado, não credencial) e não insere duas vezes. A rota é neutralizada assim
// que a carga terminar.

routerAdd('POST', '/backend/v1/public/seed-base-aux-t4w9', (e) => {
  const body = e.requestInfo().body || {}

  // Dentro do callback: o JSVM do PocketBase executa cada callback num pool de
  // VM separado, então constante declarada no topo do arquivo NÃO existe em
  // runtime ("Hook scoping error" no QA).
  const SHA_ARQUIVO = 'ca0b39b4c85e9700e86f34a1afccc5f0331f35006abe42c06a157c538cbf7e2a'

  // Conferência de contagens (não grava nada).
  if (body.ver === true) {
    const cont = (nome) => {
      try {
        return $app.findRecordsByFilter(nome, '', '', 0, 0).length
      } catch (err) {
        return 'ausente: ' + err.message
      }
    }
    return e.json(200, {
      verificacao: true,
      base_aux_matricula_2026: cont('base_aux_matricula_2026'),
      base_aux_cancelamento: cont('base_aux_cancelamento'),
    })
  }

  if (('' + (body.sha || '')).trim() !== SHA_ARQUIVO) {
    return e.json(401, { ok: false, error: 'Origem não confere.' })
  }

  const out = { ok: true, matricula: null, cancelamento: null }
  const ORIGEM = 'Controle_Matriculas_2026.xlsx'

  const semear = (nomeColecao, linhas, campos, rotuloAba) => {
    if (!Array.isArray(linhas)) return { pulado: 'sem dados' }
    let col = null
    try {
      col = $app.findCollectionByNameOrId(nomeColecao)
    } catch (errC) {
      return { falhou: 'coleção ausente: ' + nomeColecao }
    }
    // idempotente: já carregado não duplica
    try {
      const ja = $app.findRecordsByFilter(nomeColecao, '', '', 1, 0)
      if (ja.length > 0) return { pulado: 'já carregado' }
    } catch (_) {}

    let inseridos = 0
    const falhas = []
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i]
      try {
        const rec = new Record(col)
        for (let c = 0; c < campos.length; c++) {
          const v = l[c] === undefined || l[c] === null ? '' : '' + l[c]
          rec.set(campos[c], v)
        }
        rec.set('origem', ORIGEM + ' | aba ' + rotuloAba)
        $app.save(rec)
        inseridos++
      } catch (errL) {
        if (falhas.length < 5) falhas.push('linha ' + (i + 1) + ': ' + errL.message)
      }
    }
    return { inseridos: inseridos, recebidos: linhas.length, falhas: falhas }
  }

  if (Array.isArray(body.matricula)) {
    out.matricula = semear(
      'base_aux_matricula_2026',
      body.matricula,
      ['ordem', 'aluno', 'turma', 'periodo', 'plano', 'valor', 'mae', 'mae_tel', 'pai', 'pai_tel'],
      'Matrícula',
    )
  }
  if (Array.isArray(body.cancelamento)) {
    out.cancelamento = semear(
      'base_aux_cancelamento',
      body.cancelamento,
      [
        'aluno',
        'turma',
        'plano',
        'valor',
        'mae',
        'mae_tel',
        'pai',
        'pai_tel',
        'observacoes',
        'data_cancelamento',
      ],
      'Cancelamento',
    )
  }

  return e.json(200, out)
})
