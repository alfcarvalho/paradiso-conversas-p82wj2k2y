migrate(
  (app) => {
    // Check if teams exist
    const teams = app.findRecordsByFilter('teams', '', 'created', 10, 0)
    if (teams.length === 0) return

    const teamId = teams[0].id

    // 1. Seed school_grades if empty
    const existingGrades = app.findRecordsByFilter(
      'school_grades',
      `team = '${teamId}'`,
      'order',
      50,
      0,
    )
    if (existingGrades.length === 0) {
      const gradesCol = app.findCollectionByNameOrId('school_grades')
      const classesCol = app.findCollectionByNameOrId('school_classes')

      const defaultGradeDefs = [
        { name: 'Infantil 1', segment: 'Infantil', order: 1, capacity: 16 },
        { name: 'Infantil 2', segment: 'Infantil', order: 2, capacity: 16 },
        { name: 'Infantil 3', segment: 'Infantil', order: 3, capacity: 16 },
        { name: 'Infantil 4', segment: 'Infantil', order: 4, capacity: 16 },
        { name: 'Infantil 5', segment: 'Infantil', order: 5, capacity: 16 },
        { name: '1º Ano', segment: 'Fundamental 1', order: 6, capacity: 22 },
        { name: '2º Ano', segment: 'Fundamental 1', order: 7, capacity: 22 },
        { name: '3º Ano', segment: 'Fundamental 1', order: 8, capacity: 22 },
        { name: '4º Ano', segment: 'Fundamental 1', order: 9, capacity: 22 },
        { name: '5º Ano', segment: 'Fundamental 1', order: 10, capacity: 22 },
        { name: '6º Ano', segment: 'Fundamental 2', order: 11, capacity: 22 },
        { name: '7º Ano', segment: 'Fundamental 2', order: 12, capacity: 22 },
        { name: '8º Ano', segment: 'Fundamental 2', order: 13, capacity: 22 },
        { name: '9º Ano', segment: 'Fundamental 2', order: 14, capacity: 22 },
        { name: '1ª Série EM', segment: 'Médio', order: 15, capacity: 25 },
        { name: '2ª Série EM', segment: 'Médio', order: 16, capacity: 25 },
        { name: '3ª Série EM', segment: 'Médio', order: 17, capacity: 25 },
      ]

      for (let i = 0; i < defaultGradeDefs.length; i++) {
        const def = defaultGradeDefs[i]
        const gRec = new Record(gradesCol)
        gRec.set('team', teamId)
        gRec.set('name', def.name)
        gRec.set('segment', def.segment)
        gRec.set('order', def.order)
        gRec.set('capacity', def.capacity)
        app.save(gRec)

        // Add Turma A and Turma B
        const classA = new Record(classesCol)
        classA.set('team', teamId)
        classA.set('grade', gRec.id)
        classA.set('name', 'Turma A')
        classA.set('shift', 'matutino')
        classA.set('capacity', Math.ceil(def.capacity / 2))
        app.save(classA)

        const classB = new Record(classesCol)
        classB.set('team', teamId)
        classB.set('grade', gRec.id)
        classB.set('name', 'Turma B')
        classB.set('shift', 'vespertino')
        classB.set('capacity', Math.floor(def.capacity / 2))
        app.save(classB)
      }
    }

    // 2. Seed initial sample students
    const existingStudents = app.findRecordsByFilter(
      'students',
      `team = '${teamId}'`,
      'created',
      10,
      0,
    )
    if (existingStudents.length === 0) {
      const studentsCol = app.findCollectionByNameOrId('students')

      const sampleStudents = [
        {
          full_name: 'Enzo Gabriel Silva Ramos',
          date_of_birth: '2018-04-12',
          grade: '1º Ano',
          class: 'Turma A',
          shift: 'matutino',
          plan: 'fundamental_1',
          additional_meals: true,
          father_name: 'Rodrigo Ramos',
          mother_name: 'Juliana Silva',
          father_phone: '(11) 98123-4567',
          mother_phone: '(11) 98123-4568',
          family_email: 'familia.ramos@exemplo.com.br',
          enrollment_year: 2024,
          status: 'ativo',
          notes: 'Excelente adaptação, interesse em robótica.',
        },
        {
          full_name: 'Beatriz Vasconcelos Costa',
          date_of_birth: '2019-02-20',
          grade: 'Infantil 5',
          class: 'Turma A',
          shift: 'matutino',
          plan: 'infantil',
          additional_meals: false,
          father_name: 'Marcelo Costa',
          mother_name: 'Fernanda Vasconcelos',
          father_phone: '(11) 97123-8899',
          mother_phone: '(11) 97123-8800',
          family_email: 'beatriz.costa@exemplo.com.br',
          enrollment_year: 2024,
          status: 'ativo',
          notes: 'Irmã mais nova no Infantil 3.',
        },
        {
          full_name: 'Lucas Henrique Martins',
          date_of_birth: '2013-08-15',
          grade: '6º Ano',
          class: 'Turma B',
          shift: 'vespertino',
          plan: 'fundamental_2',
          additional_meals: true,
          father_name: 'Carlos Martins',
          mother_name: 'Patrícia Martins',
          father_phone: '(11) 96234-1122',
          mother_phone: '(11) 96234-1133',
          family_email: 'martins.lucas@exemplo.com.br',
          enrollment_year: 2024,
          status: 'ativo',
          notes: 'Participa do clube de xadrez.',
        },
        {
          full_name: 'Gabriel Albuquerque Santos',
          date_of_birth: '2007-01-10',
          grade: '3ª Série EM',
          class: 'Turma A',
          shift: 'matutino',
          plan: 'medio',
          additional_meals: false,
          father_name: 'Antônio Santos',
          mother_name: 'Renata Albuquerque',
          father_phone: '(11) 95544-3322',
          mother_phone: '(11) 95544-3311',
          family_email: 'gabriel.albuquerque@exemplo.com.br',
          enrollment_year: 2024,
          status: 'ativo',
          notes: 'Concluinte do Ensino Médio - Foco ENEM e vestibulares.',
        },
        {
          full_name: 'Sophia Helena Guimarães',
          date_of_birth: '2016-11-05',
          grade: '3º Ano',
          class: 'Turma A',
          shift: 'matutino',
          plan: 'integral',
          additional_meals: true,
          father_name: 'Gustavo Guimarães',
          mother_name: 'Camila Guimarães',
          father_phone: '(11) 94433-2211',
          mother_phone: '(11) 94433-2200',
          family_email: 'guimaraes.sophia@exemplo.com.br',
          enrollment_year: 2024,
          status: 'ativo',
          notes: 'Aluna do período integral.',
        },
      ]

      for (let s = 0; s < sampleStudents.length; s++) {
        const item = sampleStudents[s]
        const stRec = new Record(studentsCol)
        stRec.set('team', teamId)
        stRec.set('full_name', item.full_name)
        stRec.set('date_of_birth', item.date_of_birth)
        stRec.set('grade', item.grade)
        stRec.set('class', item.class)
        stRec.set('shift', item.shift)
        stRec.set('plan', item.plan)
        stRec.set('additional_meals', item.additional_meals)
        stRec.set('father_name', item.father_name)
        stRec.set('mother_name', item.mother_name)
        stRec.set('father_phone', item.father_phone)
        stRec.set('mother_phone', item.mother_phone)
        stRec.set('family_email', item.family_email)
        stRec.set('enrollment_year', item.enrollment_year)
        stRec.set('status', item.status)
        stRec.set('notes', item.notes)
        app.save(stRec)
      }
    }
  },
  (app) => {
    // Down migration
  },
)
