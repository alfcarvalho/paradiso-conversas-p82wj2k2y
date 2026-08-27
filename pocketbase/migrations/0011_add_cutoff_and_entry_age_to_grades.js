migrate(
  (app) => {
    const schoolGrades = app.findCollectionByNameOrId('school_grades')

    if (!schoolGrades.fields.getByName('entry_age')) {
      schoolGrades.fields.add(
        new NumberField({
          name: 'entry_age',
          min: 0,
          max: 25,
          onlyInt: true,
        }),
      )
    }

    if (!schoolGrades.fields.getByName('cutoff_date')) {
      schoolGrades.fields.add(
        new TextField({
          name: 'cutoff_date', // e.g. "03-31" (MM-DD)
        }),
      )
    }

    app.save(schoolGrades)

    // Update existing grades with default entry_age and cutoff_date ("03-31")
    const ageMap = {
      'Infantil 1': 1,
      'Infantil 2': 2,
      'Infantil 3': 3,
      'Infantil 4': 4,
      'Infantil 5': 5,
      '1º Ano': 6,
      '2º Ano': 7,
      '3º Ano': 8,
      '4º Ano': 9,
      '5º Ano': 10,
      '6º Ano': 11,
      '7º Ano': 12,
      '8º Ano': 13,
      '9º Ano': 14,
      '1ª Série EM': 15,
      '2ª Série EM': 16,
      '3ª Série EM': 17,
    }

    const records = app.findRecordsByFilter('school_grades', '', 'order', 100, 0)
    for (let i = 0; i < records.length; i++) {
      const rec = records[i]
      const name = rec.getString('name')
      if (!rec.getString('cutoff_date')) {
        rec.set('cutoff_date', '03-31')
      }
      if (rec.getInt('entry_age') === 0 && ageMap[name] !== undefined) {
        rec.set('entry_age', ageMap[name])
      }
      app.save(rec)
    }
  },
  (app) => {
    try {
      const schoolGrades = app.findCollectionByNameOrId('school_grades')
      const entryAge = schoolGrades.fields.getByName('entry_age')
      if (entryAge) schoolGrades.fields.remove(entryAge)
      const cutoff = schoolGrades.fields.getByName('cutoff_date')
      if (cutoff) schoolGrades.fields.remove(cutoff)
      app.save(schoolGrades)
    } catch (_) {}
  },
)
