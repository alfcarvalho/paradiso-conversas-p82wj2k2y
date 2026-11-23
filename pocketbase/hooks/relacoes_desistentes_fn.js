// TEMPORÁRIO — função de backfill das relações familiares dos desistentes, chamada
// pelo hook relacoes_desistentes_temp.js (rota pública). Mesma lógica documentada na
// migration 0118: casar base_aux_cancelamento × students por nome, garantir contatos
// (pai/mãe, 1 registro por pessoa, casamento por telefone/nome), gravar
// father_name/mother_name/father_phone/mother_phone (só se vazios), parents e children,
// e spouse entre pai e mãe (padrão do hook familia_relacoes).
// NADA de tags. Não inventa dados (sem DDD, sem e-mail, sem data de nascimento).

globalThis.relacoesDesistentesExec = (app, aplicar) => {
  const TEAM = '3oa9s5vp8qv4wsu'

  // ---------- helpers (JSVM: sem spread, sem getArray, sem !='' relacional) ----------
  const semAcento = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[áàâã]/g, 'a')
      .replace(/[éê]/g, 'e')
      .replace(/[íî]/g, 'i')
      .replace(/[óôõ]/g, 'o')
      .replace(/[úû]/g, 'u')
      .replace(/ç/g, 'c')
      .replace(/\s+/g, ' ')
      .trim()

  const chaveTel = (valor) => {
    let d = String(valor || '').replace(/\D/g, '')
    if (d.startsWith('55') && d.length > 11) d = d.slice(2)
    d = d.replace(/^0+/, '')
    if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3)
    return d
  }
  const finais8 = (valor) => {
    const d = String(valor || '').replace(/\D/g, '')
    return d.length >= 8 ? d.slice(-8) : d
  }
  const chavesCasam = (a, b) => {
    if (!a || !b) return false
    if (a === b) return true
    return b.length === 8 && finais8(a) === b
  }
  const chavesDoContato = (c) => {
    const brutas = c.get('phones') || []
    const lista = Array.isArray(brutas) ? brutas : String(brutas).trim() ? [brutas] : []
    return lista
      .map((t) =>
        typeof t === 'object' && t !== null ? String(t.numero || t.number || '') : String(t || ''),
      )
      .map(chaveTel)
      .filter((t) => t.length >= 8)
  }
  const exibeTel = (valor) => {
    // "(61) 9XXXX-XXXX" quando tem DDD; 8 dígitos puros quando não (nunca inventa DDD)
    const d = String(valor || '').replace(/\D/g, '')
    if (d.length >= 11) {
      const sem9 = chaveTel(d)
      return '(' + sem9.slice(0, 2) + ') 9' + sem9.slice(2, 6) + '-' + sem9.slice(6)
    }
    if (d.length === 10) {
      return '(' + d.slice(0, 2) + ') 9' + d.slice(2, 6) + '-' + d.slice(6)
    }
    return d.length === 8 ? d.slice(0, 4) + '-' + d.slice(4) : String(valor || '')
  }

  // ---------- relatório (também gravado em diag_carga_tmp quando aplicar) ----------
  const relatorio = {
    modo: aplicar ? 'aplicado' : 'simulado',
    linhas_lidas: 0,
    alunos_casados: 0,
    alunos_nao_casados: [],
    alunos_ambiguos: [],
    alunos_sem_pais_na_planilha: [],
    desistentes_parents_vazio_antes: 0,
    desistentes_parents_vazio_depois: 0,
    contatos_criados: [],
    contatos_reusados_por_telefone: [],
    contatos_reusados_por_nome: [],
    alunos_preenchidos: [],
    alunos_ja_ok: [],
    spouse_gravados: [],
    erros: [],
  }

  // ---------- leitura da base auxiliar ----------
  const linhas = app.findRecordsByFilter('base_aux_cancelamento', '', 'aluno', 0, 0)
  relatorio.linhas_lidas = linhas.length

  // ---------- alunos do time (casamento por nome normalizado) ----------
  const alunos = app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: TEAM })
  const desistentes = alunos.filter((a) => a.getString('status') === 'desistente')
  for (const d of desistentes) {
    if ((d.getStringSlice('parents') || []).length === 0)
      relatorio.desistentes_parents_vazio_antes++
  }

  // índice de contatos do time: por chave de telefone e por nome normalizado
  const contatos = app.findRecordsByFilter('contacts', 'team = {:t}', '', 0, 0, { t: TEAM })
  const porTel = {}
  const porNome = {}
  for (const c of contatos) {
    for (const k of chavesDoContato(c)) {
      if (!porTel[k]) porTel[k] = []
      if (porTel[k].indexOf(c.id) === -1) porTel[k].push(c.id)
    }
    const nk = semAcento(c.getString('canonical_name'))
    if (nk && !porNome[nk]) porNome[nk] = c.id
  }

  const contatosCol = app.findCollectionByNameOrId('contacts')

  const acharContato = (nome, tels) => {
    for (const t of tels) {
      const hit = porTel[t]
      if (hit && hit.length === 1) return { id: hit[0], modo: 'telefone' }
    }
    const nk = semAcento(nome)
    if (nk && porNome[nk]) return { id: porNome[nk], modo: 'nome' }
    return null
  }

  const garantirContato = (nome, telBruto, pessoa) => {
    const chave = chaveTel(telBruto)
    const tels = chave ? [chave] : []
    const achou = acharContato(nome, tels)
    if (achou) {
      if (achou.modo === 'telefone') {
        relatorio.contatos_reusados_por_telefone.push(pessoa + ' → ' + achou.id)
      } else {
        relatorio.contatos_reusados_por_nome.push(pessoa + ' → ' + achou.id)
      }
      return achou.id
    }
    if (!aplicar) return null // simulação não cria contato
    const rec = new Record(contatosCol)
    rec.set('team', TEAM)
    rec.set('canonical_name', String(nome || '').trim())
    rec.set('origin', 'import')
    rec.set('phones', telBruto ? [exibeTel(telBruto)] : [])
    rec.set('children', [])
    rec.set('spouse', [])
    app.save(rec)
    relatorio.contatos_criados.push(pessoa + ' → ' + rec.id)
    const id = String(rec.id)
    if (chave) porTel[chave] = [id]
    if (semAcento(nome)) porNome[semAcento(nome)] = id
    return id
  }

  const pessoas = {} // pessoa normalizada → contato id (1 registro por pessoa na run toda)

  const contatoDePessoa = (nome, telBruto) => {
    const nk = semAcento(nome)
    if (!nk) return null
    if (!pessoas[nk]) pessoas[nk] = garantirContato(nome, telBruto, nk)
    return pessoas[nk]
  }

  const alunosPorNome = {}
  for (const a of alunos) {
    const k = semAcento(a.getString('full_name'))
    if (!alunosPorNome[k]) alunosPorNome[k] = []
    alunosPorNome[k].push(a)
  }

  // ---------- passos 1+2+3: por linha da base de cancelamento ----------
  for (const linha of linhas) {
    const nome = String(linha.getString('aluno') || '').trim()
    if (!nome) continue
    const mae = String(linha.getString('mae') || '').trim()
    const pai = String(linha.getString('pai') || '').trim()
    const maeTel = String(linha.getString('mae_tel') || '').trim()
    const paiTel = String(linha.getString('pai_tel') || '').trim()
    if (!mae && !pai) {
      relatorio.alunos_sem_pais_na_planilha.push(nome) // ex.: Tomás — nada a fazer
    }

    const cands = alunosPorNome[semAcento(nome)] || []
    if (cands.length === 0) {
      relatorio.alunos_nao_casados.push(nome)
      continue
    }
    if (cands.length > 1) {
      relatorio.alunos_ambiguos.push(nome)
      continue
    }
    const aluno = cands[0]
    relatorio.alunos_casados++

    if (!aplicar) continue // simulação: só o casamento e as contagens

    // contatos do pai e da mãe (podem ficar null)
    const idMae = mae ? contatoDePessoa(mae, maeTel) : null
    const idPai = pai ? contatoDePessoa(pai, paiTel) : null
    if (!idMae && !idPai) continue

    let mudou = false
    if (pai && aluno.getString('father_name') === '') {
      aluno.set('father_name', pai)
      mudou = true
    }
    if (mae && aluno.getString('mother_name') === '') {
      aluno.set('mother_name', mae)
      mudou = true
    }
    if (paiTel && aluno.getString('father_phone') === '') {
      aluno.set('father_phone', exibeTel(paiTel))
      mudou = true
    }
    if (maeTel && aluno.getString('mother_phone') === '') {
      aluno.set('mother_phone', exibeTel(maeTel))
      mudou = true
    }

    // parents (relação) — só acrescenta o que falta
    const paisAtuais = (aluno.getStringSlice('parents') || []).map((x) => String(x))
    const paisNovos = paisAtuais.slice()
    for (const id of [idPai, idMae]) {
      if (id && paisNovos.indexOf(id) === -1) {
        paisNovos.push(id)
        mudou = true
      }
    }
    if (paisNovos.length !== paisAtuais.length) aluno.set('parents', paisNovos)

    if (mudou) {
      app.save(aluno)
      relatorio.alunos_preenchidos.push(
        aluno.getString('full_name') + ' (' + aluno.getString('status') + ')',
      )
    } else {
      relatorio.alunos_ja_ok.push(
        aluno.getString('full_name') + ' (' + aluno.getString('status') + ')',
      )
    }

    // children no contato — espelha o parents gravado
    for (const id of [idPai, idMae]) {
      if (!id) continue
      let contato = null
      try {
        contato = app.findRecordById('contacts', id)
      } catch (errC) {
        relatorio.erros.push('contato ' + id + ': ' + errC.message)
        continue
      }
      const filhos = (contato.getStringSlice('children') || []).map((x) => String(x))
      if (filhos.indexOf(aluno.id) === -1) {
        filhos.push(aluno.id)
        contato.set('children', filhos)
        app.save(contato)
      }
    }

    // spouse entre pai e mãe (padrão do hook familia_relacoes)
    if (idPai && idMae) {
      let cj = null
      try {
        cj = app.findRecordById('contacts', idPai)
      } catch (errS) {
        cj = null
      }
      if (cj && (cj.getStringSlice('spouse') || []).length === 0) {
        cj.set('spouse', [idMae])
        app.save(cj)
        relatorio.spouse_gravados.push(cj.getString('canonical_name'))
      }
      let cm = null
      try {
        cm = app.findRecordById('contacts', idMae)
      } catch (errS2) {
        cm = null
      }
      if (cm && (cm.getStringSlice('spouse') || []).length === 0) {
        cm.set('spouse', [idPai])
        app.save(cm)
      }
    }
  }

  // ---------- contagem depois ----------
  const desistentesDepois = app.findRecordsByFilter(
    'students',
    'team = {:t} && status = {:s}',
    '',
    0,
    0,
    { t: TEAM, s: 'desistente' },
  )
  for (const d of desistentesDepois) {
    if ((d.getStringSlice('parents') || []).length === 0)
      relatorio.desistentes_parents_vazio_depois++
  }

  // ---------- grava o relatório em diag_carga_tmp (padrão do projeto) ----------
  if (aplicar) {
    const diagCol = app.findCollectionByNameOrId('diag_carga_tmp')
    const diag = new Record(diagCol)
    diag.set('fase', 'relacoes_desistentes')
    diag.set('http_status', 200)
    diag.set('ok', relatorio.erros.length === 0)
    diag.set('erro', relatorio.erros.join(' | '))
    diag.set('payload', relatorio)
    app.save(diag)
  }

  return relatorio
}
