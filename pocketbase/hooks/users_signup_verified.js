// Toda conta criada pelo cadastro público (self-signup) já nasce verificada.
//
// POR QUÊ: o PocketBase recusa authWithPassword em conta não verificada
// ("Failed to authenticate"), então quem criava conta pela tela de login não
// conseguia entrar — a conta ficava "meia-nascida": sem conseguir logar e sem
// vínculo com escola. Este app não usa e-mail de confirmação no cadastro (o
// convite, o caminho oficial de entrada de funcionárias, já marca verified
// true no hook de invites). Aqui garantimos o mesmo para o cadastro direto.
//
// Roda no REQUEST de criação da coleção users (o caminho que o SDK chama no
// register), antes de gravar: basta setar no record e seguir.
//
// Usuários criados internamente por hooks ($app.save, ex: invites/accept) não
// passam por este handler — e lá o verified já é setado explicitamente.

onRecordCreateRequest('users', (e) => {
  try {
    if (!e.record.getBool('verified')) {
      e.record.set('verified', true)
    }
  } catch (err) {
    console.log('users signup verified erro:', err.message)
  }
  e.next()
})
