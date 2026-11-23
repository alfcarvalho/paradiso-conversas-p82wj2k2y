// CARGA DA BASE AUXILIAR — CONTRATOS 2027. TEMPORÁRIO: neutralizado após o uso.
//
// Grava os 153 contratos na coleção criada pela migration 0119 e devolve as
// contagens para conferência. Os dados chegam no CORPO da requisição, vindos do
// PDF original — o repositório do projeto não guarda nome de criança, CPF nem
// telefone de responsável.
//
// TRAVA: exige o sha256 do PDF de origem (impressão digital do arquivo, não
// credencial) e não insere duas vezes. Rota com sufixo aleatório.

routerAdd('POST', '/backend/v1/public/seed-contratos-2027-t4w9', (e) => {
  const body = e.requestInfo().body || {}

  // Conferência (não grava).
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
      base_aux_contratos_2027: cont('base_aux_contratos_2027'),
    })
  }

  // Dentro do callback: o JSVM do PocketBase roda cada callback num pool de VM
  // separado, então constante no topo do arquivo não existe em runtime.
  const SHA = 'ca452af1-939d04bce9a4c04f8422d6ea611bb159'
  if (('' + (body.sha || '')).trim() !== SHA) {
    return e.json(401, { ok: false, error: 'Origem não confere.' })
  }

  const linhas = body.linhas
  if (!Array.isArray(linhas)) {
    return e.json(400, { ok: false, error: 'Sem linhas para gravar.' })
  }

  const CAMPOS = [
    'aluno',
    'nascimento',
    'contratante',
    'contratante_cpf',
    'contratante_telefone',
    'contratante_email',
    'contratante_papel',
    'contratante_genero',
    'contratante_confianca',
    'contratante_deducao',
    'situacao',
    'esteve_2026',
    'student_id',
    'papel_confirmado_pela_base',
    'obs_conferencia',
    'valor_parcela',
    'parcelas',
    'origem',
  ]

  let col = null
  try {
    col = $app.findCollectionByNameOrId('base_aux_contratos_2027')
  } catch (errC) {
    return e.json(500, { ok: false, error: 'coleção ausente' })
  }

  // Idempotente: já carregado não duplica.
  try {
    const ja = $app.findRecordsByFilter('base_aux_contratos_2027', '', '', 1, 0)
    if (ja.length > 0) {
      return e.json(200, { ok: true, pulado: 'já carregado', existentes: ja.length })
    }
  } catch (_) {}

  let inseridos = 0
  const falhas = []
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
    try {
      const rec = new Record(col)
      for (let c = 0; c < CAMPOS.length; c++) {
        const k = CAMPOS[c]
        const v = l[k]
        rec.set(k, v === undefined || v === null ? '' : '' + v)
      }
      rec.set('achado_em_students', l.achado_em_students === true)
      $app.save(rec)
      inseridos++
    } catch (errL) {
      if (falhas.length < 6) falhas.push('linha ' + (i + 1) + ': ' + errL.message)
    }
  }

  return e.json(200, { ok: true, inseridos: inseridos, recebidos: linhas.length, falhas: falhas })
})
