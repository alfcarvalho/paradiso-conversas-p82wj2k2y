// Teste MANUAL (descartável) do endpoint de carga 2026 — usa amostra inventada
// que exercita: criar aluno, atualizar, casar contato com 9/sem 9, criar contato
// e tag Ex-aluno. NÃO é rodado em CI; rodar com: node teste-carga-2026.mjs
//
// IMPORTANTE: este arquivo NÃO É PARTE DO APP — é descartado após o teste e
// NUNCA vai para o commit.

const BASE = process.env.PB_URL || 'http://127.0.0.1:8090'
const EMAIL = process.env.PB_EMAIL
const SENHA = process.env.PB_SENHA

const AMOSTRA = {
  // Amostra inventada — nada aqui vem da planilha do usuário
  matriculas: [
    {
      nome: 'Teste Da Silva Aluno Um',
      turma: 'Inf II B - Vesp',
      periodo: 'Regular',
      plano: 'B',
      valor: '1797.2',
      mae: 'Maria Teste Da Silva',
      tel_mae: '(61) 91111-2222',
      pai: 'João Teste Da Silva',
      tel_pai: '61911112223',
    },
    {
      nome: 'Teste Da Silva Aluno Um', // MESMO nome → idempotência
      turma: 'Inf II B - Vesp',
      mae: 'Maria Teste Da Silva',
      tel_mae: '(61) 91111-2222',
    },
    {
      nome: 'Teste Dois De Souza',
      turma: '2º ano',
      mae: 'Maria Teste Da Silva', // mesma mãe, 9 opcional no 9º dígito
      tel_mae: '61911112222', // sem o espaço, com 9 → mesma chave
    },
  ],
  cancelamentos: [
    {
      nome: 'Teste Da Silva Aluno Um',
      turma: 'Inf II B - Vesp',
      observacoes: 'Conseguiu vaga no Colégio Exemplo',
    },
  ],
}

async function main() {
  const res = await fetch(BASE + '/api/collections/users/auth-with-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: EMAIL, password: SENHA }),
  })
  const auth = await res.json()
  if (!auth.token) throw new Error('login falhou: ' + JSON.stringify(auth))

  const call = async (dry) => {
    const r = await fetch(BASE + '/backend/v1/matriculas/import-2026', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth.token,
      },
      body: JSON.stringify({ team_id: auth.record.team, dry_run: dry, ...AMOSTRA }),
    })
    return r.json()
  }

  const dry1 = await call(true)
  console.log('--- DRY RUN 1 ---')
  console.log(JSON.stringify(dry1, null, 2))

  const real1 = await call(false)
  console.log('--- CARGA 1 ---')
  console.log(JSON.stringify(real1, null, 2))

  const real2 = await call(false)
  console.log('--- CARGA 2 (idempotência) ---')
  console.log(JSON.stringify(real2, null, 2))

  if (real2.alunos_criados !== 0 || real2.contatos_criados !== 0) {
    throw new Error('FALHOU: segunda passada criou registros novos (não idempotente)')
  }
  console.log('OK — segunda passada não criou nada (idempotente).')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
