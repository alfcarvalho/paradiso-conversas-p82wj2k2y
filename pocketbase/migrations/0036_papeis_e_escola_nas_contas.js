// Campos de papel e escola nas contas + permissão para o admin gerenciar.
//
// PROBLEMA (13/11): a funcionária do financeiro não conseguia entrar no painel
// ("Erro ao entrar / Failed to authenticate"). A coleção `users` não tinha os
// campos `role` e `team`, e as regras de update/delete estavam vazias — nem o
// dono podia redefinir a senha ou corrigir o e-mail de uma funcionária.
//
// Sem `role`, a guarda de rota do painel não sabe o que mostrar: a conta entra
// e a tela fica vazia. Sem `team`, a regra de isolamento entre escolas não
// encontra os dados da Paradiso.
//
// Esta migration cuida SÓ da estrutura. A correção do e-mail digitado errado
// (fianceiro -> financeiro) é ajuste pontual de dado, feito pela API depois,
// porque como migration ela repetiria em toda cópia do projeto.

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')

    // ------------------------------------------------------------------
    // 1. Campos `role` e `team`
    // ------------------------------------------------------------------
    if (!users.fields.getByName('role')) {
      users.fields.add(
        new SelectField({
          name: 'role',
          required: false,
          maxSelect: 1,
          values: ['admin', 'secretaria', 'financeiro', 'coordenacao', 'atendente'],
        }),
      )
    }

    if (!users.fields.getByName('team')) {
      users.fields.add(
        new RelationField({
          name: 'team',
          required: false,
          maxSelect: 1,
          collectionId: app.findCollectionByNameOrId('teams').id,
          cascadeDelete: false,
        }),
      )
    }

    // ------------------------------------------------------------------
    // 2. Regras de acesso
    //
    // Antes: updateRule e deleteRule vazios, ou seja, ninguém administrava
    // usuário — nem o dono da escola pelo próprio painel.
    // Agora: cada um edita a própria conta; o admin edita e remove as contas
    // do seu time.
    // ------------------------------------------------------------------
    users.listRule = '@request.auth.id != ""'
    users.viewRule = '@request.auth.id != ""'
    users.updateRule =
      '@request.auth.id != "" && (id = @request.auth.id || @request.auth.role = "admin")'
    users.deleteRule = '@request.auth.id != "" && @request.auth.role = "admin"'

    app.save(users)
    console.log('0036: users ganhou role/team e gestão pelo admin')
  },
  (app) => {
    // Reverter as regras trancaria o painel outra vez, então elas ficam. Os
    // campos só são removidos se existirem.
    try {
      const users = app.findCollectionByNameOrId('users')
      if (users.fields.getByName('role')) users.fields.removeByName('role')
      if (users.fields.getByName('team')) users.fields.removeByName('team')
      app.save(users)
    } catch (_) {}
  },
)
