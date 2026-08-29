migrate(
  (app) => {
    // Normalização de séries de students para cada time cadastrado
    const teams = app.findRecordsByFilter('teams', '', 'created', 100, 0)
    if (!teams || teams.length === 0) return

    for (let t = 0; t < teams.length; t++) {
      const teamId = teams[t].id

      // Buscar séries cadastradas deste time
      const teamGrades = app.findRecordsByFilter(
        'school_grades',
        `team = '${teamId}'`,
        'order',
        100,
        0,
      )
      if (!teamGrades || teamGrades.length === 0) continue

      // Mapear séries cadastradas com nome exato
      // Ex: { "infantili": "Infantil I", "infantilii": "Infantil II", ... }
      const gradeMap = {}
      for (let g = 0; g < teamGrades.length; g++) {
        const gradeName = teamGrades[g].getString('name') || ''
        const rawLower = gradeName.toLowerCase().trim()
        // key standard
        gradeMap[rawLower] = gradeName
      }

      // Buscar estudantes do time
      const students = app.findRecordsByFilter('students', `team = '${teamId}'`, 'created', 5000, 0)

      for (let s = 0; s < students.length; s++) {
        const st = students[s]
        const currentGrade = st.getString('grade') || ''
        if (!currentGrade) continue

        let targetGrade = ''

        // Converter Infantil 1..5 para romano ou formato correspondente da grade cadastrada
        const infantilMatch = currentGrade.match(/^Infantil\s*([1-5])$/i)
        if (infantilMatch) {
          const num = infantilMatch[1]
          const romanMap = {
            1: 'I',
            2: 'II',
            3: 'III',
            4: 'IV',
            5: 'V',
          }
          const romanCandidate = 'Infantil ' + romanMap[num]
          const arabCandidate = 'Infantil ' + num

          // Se o time usa romano, usar romano; se usa arábico, usar arábico
          if (gradeMap[romanCandidate.toLowerCase()]) {
            targetGrade = gradeMap[romanCandidate.toLowerCase()]
          } else if (gradeMap[arabCandidate.toLowerCase()]) {
            targetGrade = gradeMap[arabCandidate.toLowerCase()]
          }
        }

        // Equivalentes do fundamental (ex: "1º ano" / "1 ano" -> "1º ano Fundamental", "2º ano" -> "2º ano do fundamental")
        if (!targetGrade) {
          const fundMatch = currentGrade.match(/^([1-9])(?:º|o|ª|a)?\s*ano$/i)
          if (fundMatch) {
            const fundNum = fundMatch[1]
            // Procurar nas séries cadastradas se há algo como "1º ano Fundamental" ou "1º Ano"
            for (let g = 0; g < teamGrades.length; g++) {
              const gName = teamGrades[g].getString('name') || ''
              const gLower = gName.toLowerCase()
              if (
                gLower.includes(fundNum + 'º ano') ||
                gLower.includes(fundNum + 'o ano') ||
                gLower.includes(fundNum + ' ano') ||
                (gLower.startsWith(fundNum) && gLower.includes('fundamental'))
              ) {
                targetGrade = gName
                break
              }
            }
          }
        }

        // Se encontrou nova série e é diferente da atual, atualizar
        if (targetGrade && targetGrade !== currentGrade) {
          st.set('grade', targetGrade)
          app.save(st)
        }
      }
    }
  },
  (app) => {
    // Reverter não é estritamente necessário para correção de dados, mas deixamos noop seguro
  },
)
