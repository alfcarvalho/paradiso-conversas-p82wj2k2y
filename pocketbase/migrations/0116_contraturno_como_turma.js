// 0116 — Contraturno como turma: Carlo, Elisa e Italo.
//
// Os 3 ficaram fora da carga de 22/11 porque a planilha não os traz em turma
// pedagógica formal — frequentam apenas o contraturno. Tratamos "Contraturno"
// como série, com turno próprio:
//   Carlo Chaves Lucio        → Contraturno vespertino
//   Elisa Toschi Ribeiro      → Contraturno matutino
//   Italo Moraes Levy-Oliveira → Contraturno matutino
//
// Para cada um: enrollment_year = 2026, grade = 'Contraturno', class = '' e
// shift do turno acima. No catálogo `tags`, cria "contraturno (matutino)" e
// "contraturno (vespertino)" (scope student, mesmo padrão das tags de turma
// existentes) e marca a do turno de cada aluno em students.tags. Nenhum outro
// aluno recebe tag de contraturno.
//
// Casamento por nome normalizado sem acento; se o nome bater em mais de um
// registro, o aluno é listado como ambíguo e NADA é gravado para ele.
//
// Idempotente: 2ª execução não altera nenhum registro (só grava quando o
// registro diverge do estado esperado).
// Notas de plataforma: findRecordsByFilter; getStringSlice para listas; sem
// spread de objeto (Object.assign); filtro relacional com !='' lança erro.

migrate(
  (app) => {
    // ---- alunos alvo (nome normalizado → turno) ----
    const ALUNOS = {
      'carlo chaves lucio': 'vespertino',
      'elisa toschi ribeiro': 'matutino',
      'italo moraes levy-oliveira': 'matutino',
    }

    const chaveNome = (nome) =>
      String(nome || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')

    const turnoNorm = (t) => {
      const v = String(t || '')
        .trim()
        .toLowerCase()
      return v === 'matutino' || v === 'vespertino' || v === 'integral' ? v : ''
    }

    // ---------- 1. catálogo: tags de contraturno ----------
    const tagsCarga = app.findRecordsByFilter('tags', '', '', 5000, 0)
    const porNomeETeam = {}
    for (const tag of tagsCarga) {
      porNomeETeam[
        String(tag.getString('team', '') || '') + '|' + chaveNome(tag.getString('name', ''))
      ] = String(tag.id)
    }

    const garantirTagContraturno = (team, turno) => {
      const nome = 'contraturno (' + turno + ')'
      const chave = String(team || '') + '|' + nome
      if (porNomeETeam[chave]) return porNomeETeam[chave]
      const rec = new Record(app.findCollectionByNameOrId('tags'))
      rec.set('team', String(team || ''))
      rec.set('name', nome)
      rec.set('color', '#64748B')
      rec.set('scope', 'student')
      rec.set('created_by_name', 'Contraturno 0116')
      rec.set('updated_by_name', 'Contraturno 0116')
      rec.set('clients_count', 0)
      app.save(rec)
      const id = String(rec.id)
      porNomeETeam[chave] = id
      return id
    }

    // ids das tags de contraturno no catálogo (qualquer time) — para garantir
    // que cada aluno fique APENAS com a tag do seu turno.
    const idsContraturno = {}
    for (const chave in porNomeETeam) {
      const m = chave.match(/\|contraturno \((matutino|vespertino)\)$/)
      if (m) idsContraturno[porNomeETeam[chave]] = m[1]
    }

    // ---------- 2. students ----------
    const students = app.findRecordsByFilter('students', '', '', 5000, 0)

    // unicidade: nome normalizado → lista de registros
    const porNome = {}
    for (const s of students) {
      const k = chaveNome(s.getString('full_name', ''))
      if (!porNome[k]) porNome[k] = []
      porNome[k].push(s)
    }

    let atualizados = 0
    let jaOk = 0
    let ambiguos = []
    let naoAchados = []
    const relatorio = []

    for (const nomeAlvo in ALUNOS) {
      const turno = ALUNOS[nomeAlvo]
      const candidatos = porNome[nomeAlvo] || []
      if (candidatos.length === 0) {
        naoAchados.push(nomeAlvo)
        relatorio.push('NAO ACHADO: ' + nomeAlvo)
        continue
      }
      if (candidatos.length > 1) {
        for (const c of candidatos) {
          ambiguos.push(c.getString('full_name', '') + ' [' + c.id + ']')
        }
        relatorio.push('AMBIGUO: ' + nomeAlvo + ' x' + candidatos.length)
        continue
      }

      const s = candidatos[0]
      const team = String(s.getString('team', '') || '')
      const tagId = garantirTagContraturno(team, turno)

      const mudancas = []
      if (Number(s.getInt('enrollment_year', 0)) !== 2026) {
        s.set('enrollment_year', 2026)
        mudancas.push('enrollment_year=2026')
      }
      if (chaveNome(s.getString('grade', '')) !== 'contraturno') {
        s.set('grade', 'Contraturno')
        mudancas.push('grade=Contraturno')
      }
      if (String(s.getString('class', '') || '').trim() !== '') {
        s.set('class', '')
        mudancas.push('class=vazio')
      }
      if (turnoNorm(s.getString('shift', '')) !== turno) {
        s.set('shift', turno)
        mudancas.push('shift=' + turno)
      }

      const atuais = (s.getStringSlice('tags') || []).map((t) => String(t))
      const mantidas = atuais.filter(
        (t) => idsContraturno[t] === undefined || idsContraturno[t] === turno,
      )
      if (mantidas.length !== atuais.length) mudancas.push('tag-contraturno-errada')
      if (mantidas.indexOf(tagId) === -1) {
        mantidas.push(tagId)
        mudancas.push('tag+' + turno)
      }
      if (mantidas.join(',') !== atuais.join(',')) {
        s.set('tags', mantidas)
      }

      if (mudancas.length === 0) {
        jaOk++
        relatorio.push('JA OK: ' + nomeAlvo + ' [' + s.id + ']')
        continue
      }
      app.save(s)
      atualizados++
      relatorio.push('ATUALIZADO: ' + nomeAlvo + ' [' + s.id + '] → ' + mudancas.join(', '))
    }

    // Garante que NENHUM OUTRO aluno tenha tag de contraturno (idempotente).
    // Respeita os 3 alvo (se porventura já têm) — remove de todo o resto.
    const alvos = {}
    for (const nomeAlvo in ALUNOS) {
      const cand = porNome[nomeAlvo] || []
      if (cand.length === 1) alvos[cand[0].id] = true
    }
    let removidasOutros = 0
    for (const s of students) {
      if (alvos[s.id]) continue
      const atuais = (s.getStringSlice('tags') || []).map((t) => String(t))
      const mantidas = atuais.filter((t) => !idsContraturno[t])
      if (mantidas.length === atuais.length) continue
      s.set('tags', mantidas)
      app.save(s)
      removidasOutros++
    }

    console.log(
      '[0116] atualizados: ' +
        atualizados +
        '; ja ok: ' +
        jaOk +
        '; tags removidas de outros alunos: ' +
        removidasOutros +
        '; ambiguos: ' +
        ambiguos.join(', ') +
        '; nao achados: ' +
        naoAchados.join(', '),
    )
    for (const linha of relatorio) console.log('[0116] ' + linha)
  },
  (app) => {
    // down: sem reversão (dados de carga, recalcáveis pela planilha fonte).
  },
)
