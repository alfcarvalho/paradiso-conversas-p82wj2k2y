///
/// 0094 — Modelo de família: relações entre contacts e students.
///
/// "Família" não é tabela — é a conexão entre registros:
///   - contacts.spouse    (relation → contacts, 1:1)   cônjuge ↔ cônjuge
///   - contacts.children  (relation → students, multi) filho ↔ pais
///   - students.parents   (relation → contacts, multi) pais ↔ filho
/// Irmãos derivam de pais comuns (sem campo). father_name/mother_name ficam
/// como referência histórica.
///
/// MEMÓRIA DE JSVM (padrão das 0090/0093): getByName de campo inexistente
/// devolve null (testar retorno, não try/catch); typed constructors ao
/// modificar coleção existente.
///
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1) contacts.spouse (relation 1:1 → contacts, autorreferência)
    // ------------------------------------------------------------------
    const colContatos = app.findCollectionByNameOrId('contacts')
    if (!colContatos.fields.getByName('spouse')) {
      colContatos.fields.add(
        new RelationField({
          name: 'spouse',
          required: false,
          collectionId: colContatos.id, // mesma coleção
          maxSelect: 1,
        }),
      )
      app.save(colContatos)
      console.log('0094: campo contacts.spouse criado.')
    } else {
      console.log('0094: campo contacts.spouse já existia.')
    }

    // ------------------------------------------------------------------
    // 2) contacts.children (relation multi → students)
    // ------------------------------------------------------------------
    const colContatos2 = app.findCollectionByNameOrId('contacts')
    if (!colContatos2.fields.getByName('children')) {
      colContatos2.fields.add(
        new RelationField({
          name: 'children',
          required: false,
          collectionId: app.findCollectionByNameOrId('students').id,
          maxSelect: 99,
        }),
      )
      app.save(colContatos2)
      console.log('0094: campo contacts.children criado.')
    } else {
      console.log('0094: campo contacts.children já existia.')
    }

    // ------------------------------------------------------------------
    // 3) students.parents (relation multi → contacts)
    // ------------------------------------------------------------------
    const colAlunos = app.findCollectionByNameOrId('students')
    if (!colAlunos.fields.getByName('parents')) {
      colAlunos.fields.add(
        new RelationField({
          name: 'parents',
          required: false,
          collectionId: app.findCollectionByNameOrId('contacts').id,
          maxSelect: 10,
        }),
      )
      app.save(colAlunos)
      console.log('0094: campo students.parents criado.')
    } else {
      console.log('0094: campo students.parents já existia.')
    }
  },
  (app) => {
    // down: remove os três campos, se existirem.
    try {
      const c = app.findCollectionByNameOrId('contacts')
      let mudou = false
      if (c.fields.getByName('spouse')) {
        c.fields.removeByName('spouse')
        mudou = true
      }
      if (c.fields.getByName('children')) {
        c.fields.removeByName('children')
        mudou = true
      }
      if (mudou) app.save(c)
    } catch (_) {}
    try {
      const s = app.findCollectionByNameOrId('students')
      if (s.fields.getByName('parents')) {
        s.fields.removeByName('parents')
        app.save(s)
      }
    } catch (_) {}
  },
)
