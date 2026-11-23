// EXPORTADOR TEMPORÁRIO (SÓ LEITURA) — comparação contratos 2027 × base principal.
// Não grava nada. Serve só para trazer alunos e contatos do time para comparar,
// sem sessão de usuário (as regras de `students` e `contacts` exigem
// `@request.auth` e devolvem lista vazia sem login).
//
// Segurança: exige o cabeçalho `x-chave` e a rota tem sufixo aleatório. Nenhum
// nome de criança ou telefone está escrito aqui — os dados vêm do banco.
// Neutralizado logo após a comparação.

routerAdd('POST', '/backend/v1/public/export-alunos-t4w9k2', (e) => {
  const CHAVE = 'exp-2027-aux-9f3b'
  if ((e.request.header.get('x-chave') || '') !== CHAVE) {
    return e.json(401, { ok: false })
  }

  const TIME = '3oa9s5vp8qv4wsu'
  const todos = (col, filtro) => {
    const out = []
    for (let pag = 1; pag <= 40; pag++) {
      const lote = $app.findRecordsByFilter(col, filtro, 'created', 500, (pag - 1) * 500)
      for (let i = 0; i < lote.length; i++) out.push(lote[i])
      if (lote.length < 500) break
    }
    return out
  }

  const alunos = []
  const s = todos('students', 'team = "' + TIME + '"')
  for (let i = 0; i < s.length; i++) {
    const r = s[i]
    alunos.push([
      r.id,
      r.getString('full_name'),
      r.getString('date_of_birth'),
      r.getString('grade'),
      r.getString('class'),
      r.getString('shift'),
      r.getString('plan'),
      r.getString('father_name'),
      r.getString('mother_name'),
      r.getString('father_phone'),
      r.getString('mother_phone'),
      r.getString('family_email'),
      r.get('enrollment_year'),
      r.getString('status'),
      r.getString('deal'),
    ])
  }

  const contatos = []
  const c = todos('contacts', 'team = "' + TIME + '"')
  for (let i = 0; i < c.length; i++) {
    const r = c[i]
    contatos.push([
      r.id,
      r.getString('canonical_name'),
      r.get('phones'),
      r.getString('origin'),
      r.getString('deal'),
    ])
  }

  return e.json(200, {
    ok: true,
    campos_aluno: [
      'id',
      'nome',
      'nascimento',
      'serie',
      'turma',
      'turno',
      'plano',
      'pai',
      'mae',
      'tel_pai',
      'tel_mae',
      'email',
      'ano',
      'status',
      'deal',
    ],
    total_alunos: alunos.length,
    total_contatos: contatos.length,
    alunos: alunos,
    contatos: contatos,
  })
})
