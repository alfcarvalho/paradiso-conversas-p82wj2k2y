/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Run 25 — FASE A (ADITIVA): modelo novo de students.
//
// NÃO remove nem altera campo/dado existente; NÃO preenche campos novos.
// Não toca em plan, status, father_name, mother_name, father_phone,
// mother_phone, family_email, deal.
//
// students:
//   etapa_ensino      select (educacao_infantil | fundamental_anos_iniciais |
//                       fundamental_anos_finais) — opcional
//   regime            select (regular | estendido | semi_integral | integral |
//                       contraturno) — opcional
//   date_of_birth     date — JÁ EXISTIA (migration 0004); no-op aqui
//   alergias          text — opcional
//   autorizados_buscar relation multi → contacts — opcional
//   autorizados_avulsos text — opcional
//   contato_emergencia relation → contacts — opcional
//   data_contrato     date — opcional
//   motivo_saida      select (transferencia | conclusao | desistencia |
//                       cancelamento) — opcional
//
// contacts:
//   email             email — opcional
//   email_principal   email — opcional
//
// Idempotente: cada campo só é adicionado se ainda não existir.
// ============================================================================
migrate(
  (app) => {
    const contactsId = app.findCollectionByNameOrId('contacts').id

    const students = app.findCollectionByNameOrId('students')
    const novosStudents = [
      () =>
        new SelectField({
          name: 'etapa_ensino',
          values: ['educacao_infantil', 'fundamental_anos_iniciais', 'fundamental_anos_finais'],
          maxSelect: 1,
        }),
      () =>
        new SelectField({
          name: 'regime',
          values: ['regular', 'estendido', 'semi_integral', 'integral', 'contraturno'],
          maxSelect: 1,
        }),
      () => new TextField({ name: 'alergias' }),
      () =>
        new RelationField({
          name: 'autorizados_buscar',
          collectionId: contactsId,
          maxSelect: 999,
        }),
      () => new TextField({ name: 'autorizados_avulsos' }),
      () =>
        new RelationField({
          name: 'contato_emergencia',
          collectionId: contactsId,
          maxSelect: 1,
        }),
      () => new DateField({ name: 'data_contrato' }),
      () =>
        new SelectField({
          name: 'motivo_saida',
          values: ['transferencia', 'conclusao', 'desistencia', 'cancelamento'],
          maxSelect: 1,
        }),
    ]
    for (const criar of novosStudents) {
      const campo = criar()
      if (!students.fields.getByName(campo.name)) {
        students.fields.add(campo)
      }
    }
    app.save(students)

    const contacts = app.findCollectionByNameOrId('contacts')
    const novosContacts = [
      () => new EmailField({ name: 'email' }),
      () => new EmailField({ name: 'email_principal' }),
    ]
    for (const criar of novosContacts) {
      const campo = criar()
      if (!contacts.fields.getByName(campo.name)) {
        contacts.fields.add(campo)
      }
    }
    app.save(contacts)
  },
  (app) => {
    const students = app.findCollectionByNameOrId('students')
    for (const nome of [
      'etapa_ensino',
      'regime',
      'alergias',
      'autorizados_buscar',
      'autorizados_avulsos',
      'contato_emergencia',
      'data_contrato',
      'motivo_saida',
    ]) {
      if (students.fields.getByName(nome)) students.fields.removeByName(nome)
    }
    app.save(students)

    const contacts = app.findCollectionByNameOrId('contacts')
    for (const nome of ['email', 'email_principal']) {
      if (contacts.fields.getByName(nome)) contacts.fields.removeByName(nome)
    }
    app.save(contacts)
  },
)
