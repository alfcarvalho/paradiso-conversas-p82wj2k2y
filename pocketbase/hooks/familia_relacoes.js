// Bidirecionalidade automática das relações de família (Run A).
//
// Gravou um lado, grava o outro, sem loops:
//   contacts.spouse   ↔ contacts.spouse
//   contacts.children ↔ students.parents
//
// Hooks pós-gravação (onRecordAfterUpdateRequest foi removido no PB v0.23),
// rodando como superusuário ($app). Uma flag gravada no registro marca o
// espelho em curso: quando o espelho grava o inverso, o hook do inverso vê a
// flag e não propaga de volta — é isso que corta o loop.
//
// Limitação do JSVM: os callbacks rodam num pool separado e NÃO enxergam
// declarações de topo deste arquivo (nem closures de função externa). Por isso
// cada callback é autocontido: toda a lógica está DENTRO dele. A duplicação
// abaixo é intencional — não "refatorar" para helpers de topo.

onRecordAfterCreateSuccess(
  (e) => {
    try {
      const FLAG = '__familia_espelhando__'

      const ehEspelho = (r) => {
        try {
          return r.get(FLAG) === true
        } catch (_) {
          return false
        }
      }

      const idsDe = (valor) => {
        if (valor === null || valor === undefined || valor === '') return []
        const arr = Array.isArray(valor) ? valor : [valor]
        const ids = []
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i]
          if (!v) continue
          if (typeof v === 'object') {
            if (v.id) ids.push(v.id)
          } else if (typeof v === 'string' && v.trim() !== '') {
            ids.push(v.trim())
          }
        }
        return ids
      }

      const antesDe = (r, campo) => {
        try {
          if (r.original && r.original.get) return idsDe(r.original.get(campo))
        } catch (_) {}
        return []
      }

      // Espelha spouse entre contatos (maxSelect 1).
      const espelharSpouse = (contato) => {
        const novo = idsDe(contato.get('spouse'))
        const outroId = novo.length > 0 ? novo[0] : ''
        const antigo = antesDe(contato, 'spouse')
        const antigoId = antigo.length > 0 ? antigo[0] : ''

        if (antigoId && antigoId !== outroId) {
          // Ex-cônjuge deixa de apontar para este contato.
          try {
            const ex = $app.findRecordById('contacts', antigoId)
            if (idsDe(ex.get('spouse')).indexOf(contato.id) !== -1) {
              ex.set('spouse', [])
              ex.set(FLAG, true)
              $app.save(ex)
            }
          } catch (_) {}
        }

        if (outroId && outroId !== contato.id) {
          try {
            const outro = $app.findRecordById('contacts', outroId)
            if (idsDe(outro.get('spouse')).indexOf(contato.id) === -1) {
              outro.set('spouse', [contato.id])
              outro.set(FLAG, true)
              $app.save(outro)
            }
          } catch (_) {}
        }
      }

      // Espelha children (contato) ↔ parents (aluno).
      const espelharFilhos = (contato) => {
        const filhos = idsDe(contato.get('children'))
        const antes = antesDe(contato, 'children')

        // Removidos: o aluno perde este contato dos pais.
        for (let i = 0; i < antes.length; i++) {
          const idFilho = antes[i]
          if (filhos.indexOf(idFilho) !== -1) continue
          try {
            const aluno = $app.findRecordById('students', idFilho)
            const pais = idsDe(aluno.get('parents'))
            const pos = pais.indexOf(contato.id)
            if (pos !== -1) {
              pais.splice(pos, 1)
              aluno.set('parents', pais)
              aluno.set(FLAG, true)
              $app.save(aluno)
            }
          } catch (_) {}
        }

        // Adicionados: o aluno passa a ter este contato como pai/mãe.
        for (let i = 0; i < filhos.length; i++) {
          const idFilho = filhos[i]
          if (idFilho === contato.id) continue
          try {
            const aluno = $app.findRecordById('students', idFilho)
            const pais = idsDe(aluno.get('parents'))
            if (pais.indexOf(contato.id) === -1) {
              pais.push(contato.id)
              aluno.set('parents', pais)
              aluno.set(FLAG, true)
              $app.save(aluno)
            }
          } catch (_) {}
        }
      }

      // Espelha parents (aluno) ↔ children (contato).
      const espelharPais = (aluno) => {
        const pais = idsDe(aluno.get('parents'))
        const antes = antesDe(aluno, 'parents')

        // Removidos: o contato perde este aluno dos filhos.
        for (let i = 0; i < antes.length; i++) {
          const idPai = antes[i]
          if (pais.indexOf(idPai) !== -1) continue
          try {
            const contato = $app.findRecordById('contacts', idPai)
            const filhos = idsDe(contato.get('children'))
            const pos = filhos.indexOf(aluno.id)
            if (pos !== -1) {
              filhos.splice(pos, 1)
              contato.set('children', filhos)
              contato.set(FLAG, true)
              $app.save(contato)
            }
          } catch (_) {}
        }

        // Adicionados: o contato passa a ter este aluno como filho.
        for (let i = 0; i < pais.length; i++) {
          const idPai = pais[i]
          if (idPai === aluno.id) continue
          try {
            const contato = $app.findRecordById('contacts', idPai)
            const filhos = idsDe(contato.get('children'))
            if (filhos.indexOf(aluno.id) === -1) {
              filhos.push(aluno.id)
              contato.set('children', filhos)
              contato.set(FLAG, true)
              $app.save(contato)
            }
          } catch (_) {}
        }
      }

      const colecao = e.collection.name
      const r = e.record
      if (colecao !== 'contacts' && colecao !== 'students') return
      if (ehEspelho(r)) return

      if (colecao === 'contacts') {
        const mudouSpouse = idsDe(r.get('spouse')).join(',') !== antesDe(r, 'spouse').join(',')
        const mudouChildren =
          idsDe(r.get('children')).join(',') !== antesDe(r, 'children').join(',')
        if (mudouSpouse) {
          console.log('familia_relacoes: espelhando spouse do contato ' + r.id)
          espelharSpouse(r)
        }
        if (mudouChildren) {
          console.log('familia_relacoes: espelhando children do contato ' + r.id)
          espelharFilhos(r)
        }
      } else {
        const mudouParents = idsDe(r.get('parents')).join(',') !== antesDe(r, 'parents').join(',')
        if (mudouParents) {
          console.log('familia_relacoes: espelhando parents do aluno ' + r.id)
          espelharPais(r)
        }
      }
    } catch (err) {
      console.log('familia_relacoes (create): ' + err.message)
    } finally {
      e.next()
    }
  },
  'contacts',
  'students',
)

onRecordAfterUpdateSuccess(
  (e) => {
    try {
      const FLAG = '__familia_espelhando__'

      const ehEspelho = (r) => {
        try {
          return r.get(FLAG) === true
        } catch (_) {
          return false
        }
      }

      const idsDe = (valor) => {
        if (valor === null || valor === undefined || valor === '') return []
        const arr = Array.isArray(valor) ? valor : [valor]
        const ids = []
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i]
          if (!v) continue
          if (typeof v === 'object') {
            if (v.id) ids.push(v.id)
          } else if (typeof v === 'string' && v.trim() !== '') {
            ids.push(v.trim())
          }
        }
        return ids
      }

      const antesDe = (r, campo) => {
        try {
          if (r.original && r.original.get) return idsDe(r.original.get(campo))
        } catch (_) {}
        return []
      }

      // Espelha spouse entre contatos (maxSelect 1).
      const espelharSpouse = (contato) => {
        const novo = idsDe(contato.get('spouse'))
        const outroId = novo.length > 0 ? novo[0] : ''
        const antigo = antesDe(contato, 'spouse')
        const antigoId = antigo.length > 0 ? antigo[0] : ''

        if (antigoId && antigoId !== outroId) {
          // Ex-cônjuge deixa de apontar para este contato.
          try {
            const ex = $app.findRecordById('contacts', antigoId)
            if (idsDe(ex.get('spouse')).indexOf(contato.id) !== -1) {
              ex.set('spouse', [])
              ex.set(FLAG, true)
              $app.save(ex)
            }
          } catch (_) {}
        }

        if (outroId && outroId !== contato.id) {
          try {
            const outro = $app.findRecordById('contacts', outroId)
            if (idsDe(outro.get('spouse')).indexOf(contato.id) === -1) {
              outro.set('spouse', [contato.id])
              outro.set(FLAG, true)
              $app.save(outro)
            }
          } catch (_) {}
        }
      }

      // Espelha children (contato) ↔ parents (aluno).
      const espelharFilhos = (contato) => {
        const filhos = idsDe(contato.get('children'))
        const antes = antesDe(contato, 'children')

        // Removidos: o aluno perde este contato dos pais.
        for (let i = 0; i < antes.length; i++) {
          const idFilho = antes[i]
          if (filhos.indexOf(idFilho) !== -1) continue
          try {
            const aluno = $app.findRecordById('students', idFilho)
            const pais = idsDe(aluno.get('parents'))
            const pos = pais.indexOf(contato.id)
            if (pos !== -1) {
              pais.splice(pos, 1)
              aluno.set('parents', pais)
              aluno.set(FLAG, true)
              $app.save(aluno)
            }
          } catch (_) {}
        }

        // Adicionados: o aluno passa a ter este contato como pai/mãe.
        for (let i = 0; i < filhos.length; i++) {
          const idFilho = filhos[i]
          if (idFilho === contato.id) continue
          try {
            const aluno = $app.findRecordById('students', idFilho)
            const pais = idsDe(aluno.get('parents'))
            if (pais.indexOf(contato.id) === -1) {
              pais.push(contato.id)
              aluno.set('parents', pais)
              aluno.set(FLAG, true)
              $app.save(aluno)
            }
          } catch (_) {}
        }
      }

      // Espelha parents (aluno) ↔ children (contato).
      const espelharPais = (aluno) => {
        const pais = idsDe(aluno.get('parents'))
        const antes = antesDe(aluno, 'parents')

        // Removidos: o contato perde este aluno dos filhos.
        for (let i = 0; i < antes.length; i++) {
          const idPai = antes[i]
          if (pais.indexOf(idPai) !== -1) continue
          try {
            const contato = $app.findRecordById('contacts', idPai)
            const filhos = idsDe(contato.get('children'))
            const pos = filhos.indexOf(aluno.id)
            if (pos !== -1) {
              filhos.splice(pos, 1)
              contato.set('children', filhos)
              contato.set(FLAG, true)
              $app.save(contato)
            }
          } catch (_) {}
        }

        // Adicionados: o contato passa a ter este aluno como filho.
        for (let i = 0; i < pais.length; i++) {
          const idPai = pais[i]
          if (idPai === aluno.id) continue
          try {
            const contato = $app.findRecordById('contacts', idPai)
            const filhos = idsDe(contato.get('children'))
            if (filhos.indexOf(aluno.id) === -1) {
              filhos.push(aluno.id)
              contato.set('children', filhos)
              contato.set(FLAG, true)
              $app.save(contato)
            }
          } catch (_) {}
        }
      }

      const colecao = e.collection.name
      const r = e.record
      if (colecao !== 'contacts' && colecao !== 'students') return
      if (ehEspelho(r)) return

      if (colecao === 'contacts') {
        const mudouSpouse = idsDe(r.get('spouse')).join(',') !== antesDe(r, 'spouse').join(',')
        const mudouChildren =
          idsDe(r.get('children')).join(',') !== antesDe(r, 'children').join(',')
        if (mudouSpouse) {
          console.log('familia_relacoes: espelhando spouse do contato ' + r.id)
          espelharSpouse(r)
        }
        if (mudouChildren) {
          console.log('familia_relacoes: espelhando children do contato ' + r.id)
          espelharFilhos(r)
        }
      } else {
        const mudouParents = idsDe(r.get('parents')).join(',') !== antesDe(r, 'parents').join(',')
        if (mudouParents) {
          console.log('familia_relacoes: espelhando parents do aluno ' + r.id)
          espelharPais(r)
        }
      }
    } catch (err) {
      console.log('familia_relacoes (update): ' + err.message)
    } finally {
      e.next()
    }
  },
  'contacts',
  'students',
)
