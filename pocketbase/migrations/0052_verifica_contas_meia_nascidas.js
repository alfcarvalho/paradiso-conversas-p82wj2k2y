// Contas "meia-nascidas": verificadas e com vínculo garantido.
//
// POR QUÊ: contas criadas pela tela de cadastro público nasciam com
// verified = false — e o PocketBase recusa o login de conta não verificada.
// Sem conseguir logar, a pessoa nunca chegava a criar a escola e ficava sem
// vínculo em team_members: ao forçar a URL, caía numa tela branca.
//
// Este backfill é IDEMPOTENTE e roda em qualquer cópia do projeto:
//   - marca como verificado todo usuário que ainda não está;
//   - para usuários sem NENHUM vínculo em team_members, cria um registro de
//     "sem escola" é impossível (team é obrigatório) — então apenas GARANTE a
//     verificação, que é o que destrava o login. O vínculo desse usuário será
//     criado normalmente quando ele usar /criar-escola (hook teams/create).

migrate(
  (app) => {
    // 1. Verifica todas as contas ainda não verificadas.
    const naoVerificados = app.findRecordsByFilter('users', 'verified = false', '-created', 500, 0)
    for (let i = 0; i < naoVerificados.length; i++) {
      const u = naoVerificados[i]
      u.set('verified', true)
      app.save(u)
      console.log('0052: conta verificada:', u.getString('email'))
    }

    // 2. Inventário de reparo: quantos usuários ficaram sem vínculo (log apenas).
    const usuarios = app.findRecordsByFilter('users', '', '-created', 500, 0)
    let semVinculo = 0
    for (let i = 0; i < usuarios.length; i++) {
      const uid = usuarios[i].id
      let tem = false
      try {
        const achados = app.findRecordsByFilter('team_members', 'user = {:u}', '', 1, 0, { u: uid })
        tem = achados.length > 0
      } catch (_) {
        tem = false
      }
      if (!tem) semVinculo++
    }
    console.log('0052: usuarios sem vinculo em team_members:', semVinculo)
  },
  (app) => {
    // down: nada a desfazer — verificação de conta não volta atrás.
  },
)
