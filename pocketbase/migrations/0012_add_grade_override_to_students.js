migrate(
  (app) => {
    const students = app.findCollectionByNameOrId('students')

    if (!students.fields.getByName('grade_override')) {
      students.fields.add(
        new BoolField({
          name: 'grade_override',
          required: false,
        }),
      )
    }

    if (!students.fields.getByName('grade_override_reason')) {
      students.fields.add(
        new TextField({
          name: 'grade_override_reason',
          required: false,
        }),
      )
    }

    app.save(students)
  },
  (app) => {
    try {
      const students = app.findCollectionByNameOrId('students')
      const overrideField = students.fields.getByName('grade_override')
      if (overrideField) students.fields.remove(overrideField)
      const reasonField = students.fields.getByName('grade_override_reason')
      if (reasonField) students.fields.remove(reasonField)
      app.save(students)
    } catch (_) {}
  },
)
