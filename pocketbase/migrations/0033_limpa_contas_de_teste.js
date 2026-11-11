// Limpeza: remove a conta de teste usada para provar o furo de isolamento.
//
// Criada em 11/11/2026 para validar que um usuário de uma escola não via os
// dados de outra. Cumpriu o papel; sai do banco.
//
// `users.deleteRule` é null (ninguém apaga conta pela API), então isto precisa
// rodar como migração. Se a conta não existir, não faz nada.

migrate(
  (app) => {
    const alvos = ['teste.seguranca@paradiso.test', 'teste.atendente@paradiso.test']
    for (let i = 0; i < alvos.length; i++) {
      try {
        const u = app.findAuthRecordByEmail('_pb_users_auth_', alvos[i])
        if (u) {
          // remove vínculos antes (caso existam)
          try {
            const vinculos = app.findRecordsByFilter('team_members', 'user = {:u}', '', 50, 0, {
              u: u.id,
            })
            for (let v = 0; v < vinculos.length; v++) {
              app.delete(vinculos[v])
            }
          } catch (_) {}
          app.delete(u)
          console.log('limpeza: removido ' + alvos[i])
        }
      } catch (_) {
        // conta não existe — nada a fazer
      }
    }
  },
  (app) => {
    // irreversível por desenho: não recria conta de teste
  },
)
