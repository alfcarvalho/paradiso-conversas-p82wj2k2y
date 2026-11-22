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
// Limitações do JSVM respeitadas aqui:
//   1. Os callbacks rodam num pool separado e NÃO enxergam declarações de
//      topo deste arquivo — cada callback é autocontido (duplicação
//      INTENCIONAL, não "refatorar" para helpers de topo).
//   2. Nos eventos After*Success do PB v0.23 `e.collection` é undefined —
//      o nome da coleção vem de e.record.collection().name, com fallback.
//   3. Record não tem `.original`; o valor anterior do update vem de
//      `e.original` (campo do evento). No create, anterior é vazio.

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

      // Estado ANTERIOR do campo: no create é vazio por definição.
      const antesDe = (anterior, campo) => {
        try {
          if (anterior && anterior.get) return idsDe(anterior.get(campo))
        } catch (_) {}
        return []
      }

      // Espelha spouse entre contatos (maxSelect 1).
      const espelharSpouse = (contato, anterior) => {
        const novo = idsDe(contato.get('spouse'))
        const outroId = novo.length > 0 ? novo[0] : ''
        const antigo = antesDe(anterior, 'spouse')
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
          } catch (errEx) {
            console.log(
              'familia_relacoes (create): falha ao limpar ex-conjuge ' +
                antigoId +
                ' | ' +
                (errEx && errEx.message ? errEx.message : errEx),
            )
          }
        }

        if (outroId && outroId !== contato.id) {
          try {
            const outro = $app.findRecordById('contacts', outroId)
            if (idsDe(outro.get('spouse')).indexOf(contato.id) === -1) {
              outro.set('spouse', [contato.id])
              outro.set(FLAG, true)
              $app.save(outro)
            }
          } catch (errOutro) {
            console.log(
              'familia_relacoes (create): falha ao espelhar spouse no contato ' +
                outroId +
                ' | ' +
                (errOutro && errOutro.message ? errOutro.message : errOutro),
            )
          }
        }
      }

      // Espelha children (contato) ↔ parents (aluno).
      const espelharFilhos = (contato, anterior) => {
        const filhos = idsDe(contato.get('children'))
        const antes = antesDe(anterior, 'children')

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
          } catch (errRem) {
            console.log(
              'familia_relacoes (create): falha ao remover pai ' +
                contato.id +
                ' do aluno ' +
                idFilho +
                ' | ' +
                (errRem && errRem.message ? errRem.message : errRem),
            )
          }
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
          } catch (errAdd) {
            console.log(
              'familia_relacoes (create): falha ao add pai ' +
                contato.id +
                ' no aluno ' +
                idFilho +
                ' | ' +
                (errAdd && errAdd.message ? errAdd.message : errAdd),
            )
          }
        }
      }

      // Espelha parents (aluno) ↔ children (contato).
      const espelharPais = (aluno, anterior) => {
        const pais = idsDe(aluno.get('parents'))
        const antes = antesDe(anterior, 'parents')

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
          } catch (errRem) {
            console.log(
              'familia_relacoes (create): falha ao remover filho ' +
                aluno.id +
                ' do contato ' +
                idPai +
                ' | ' +
                (errRem && errRem.message ? errRem.message : errRem),
            )
          }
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
          } catch (errAdd) {
            console.log(
              'familia_relacoes (create): falha ao add filho ' +
                aluno.id +
                ' no contato ' +
                idPai +
                ' | ' +
                (errAdd && errAdd.message ? errAdd.message : errAdd),
            )
          }
        }
      }

      // Neste evento (AfterCreateSuccess, PB v0.23) e.collection é undefined:
      // resolver o nome da coleção pelo registro, com fallbacks e sem quebrar.
      let colecao = ''
      try {
        const rec = e.record
        if (
          rec &&
          typeof rec.collection === 'function' &&
          rec.collection() &&
          rec.collection().name
        ) {
          colecao = rec.collection().name
        } else if (e.collection && e.collection.name) {
          colecao = e.collection.name
        } else if (rec && rec.collectionId) {
          try {
            const col = $app.findCollectionByNameOrId(rec.collectionId)
            if (col && col.name) colecao = col.name
          } catch (_) {}
        }
      } catch (errCol) {
        console.log(
          'familia_relacoes (create): nao resolveu a colecao | ' +
            (errCol && errCol.message ? errCol.message : errCol),
        )
      }
      if (!colecao || (colecao !== 'contacts' && colecao !== 'students')) {
        console.log(
          'familia_relacoes (create): colecao indefinida — e.record=' +
            typeof (e && e.record) +
            ', resolvido=' +
            colecao,
        )
        return
      }

      const r = e.record
      if (ehEspelho(r)) return

      const anterior = null // create: não há valor anterior
      if (colecao === 'contacts') {
        const mudouSpouse =
          idsDe(r.get('spouse')).join(',') !== antesDe(anterior, 'spouse').join(',')
        const mudouChildren =
          idsDe(r.get('children')).join(',') !== antesDe(anterior, 'children').join(',')
        if (mudouSpouse) {
          console.log('familia_relacoes: espelhando spouse do contato ' + r.id)
          espelharSpouse(r, anterior)
        }
        if (mudouChildren) {
          console.log('familia_relacoes: espelhando children do contato ' + r.id)
          espelharFilhos(r, anterior)
        }
      } else {
        const mudouParents =
          idsDe(r.get('parents')).join(',') !== antesDe(anterior, 'parents').join(',')
        if (mudouParents) {
          console.log('familia_relacoes: espelhando parents do aluno ' + r.id)
          espelharPais(r, anterior)
        }
      }
    } catch (err) {
      console.log('familia_relacoes (create): ' + err.message + ' | ' + (err.stack || ''))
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

      // Estado ANTERIOR do campo: vem de e.original (campo do evento update).
      const antesDe = (anterior, campo) => {
        try {
          if (anterior && anterior.get) return idsDe(anterior.get(campo))
        } catch (_) {}
        return []
      }

      // Espelha spouse entre contatos (maxSelect 1).
      const espelharSpouse = (contato, anterior) => {
        const novo = idsDe(contato.get('spouse'))
        const outroId = novo.length > 0 ? novo[0] : ''
        const antigo = antesDe(anterior, 'spouse')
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
          } catch (errEx) {
            console.log(
              'familia_relacoes (update): falha ao limpar ex-conjuge ' +
                antigoId +
                ' | ' +
                (errEx && errEx.message ? errEx.message : errEx),
            )
          }
        }

        if (outroId && outroId !== contato.id) {
          try {
            const outro = $app.findRecordById('contacts', outroId)
            if (idsDe(outro.get('spouse')).indexOf(contato.id) === -1) {
              outro.set('spouse', [contato.id])
              outro.set(FLAG, true)
              $app.save(outro)
            }
          } catch (errOutro) {
            console.log(
              'familia_relacoes (update): falha ao espelhar spouse no contato ' +
                outroId +
                ' | ' +
                (errOutro && errOutro.message ? errOutro.message : errOutro),
            )
          }
        }
      }

      // Espelha children (contato) ↔ parents (aluno).
      const espelharFilhos = (contato, anterior) => {
        const filhos = idsDe(contato.get('children'))
        const antes = antesDe(anterior, 'children')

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
          } catch (errRem) {
            console.log(
              'familia_relacoes (update): falha ao remover pai ' +
                contato.id +
                ' do aluno ' +
                idFilho +
                ' | ' +
                (errRem && errRem.message ? errRem.message : errRem),
            )
          }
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
          } catch (errAdd) {
            console.log(
              'familia_relacoes (update): falha ao add pai ' +
                contato.id +
                ' no aluno ' +
                idFilho +
                ' | ' +
                (errAdd && errAdd.message ? errAdd.message : errAdd),
            )
          }
        }
      }

      // Espelha parents (aluno) ↔ children (contato).
      const espelharPais = (aluno, anterior) => {
        const pais = idsDe(aluno.get('parents'))
        const antes = antesDe(anterior, 'parents')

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
          } catch (errRem) {
            console.log(
              'familia_relacoes (update): falha ao remover filho ' +
                aluno.id +
                ' do contato ' +
                idPai +
                ' | ' +
                (errRem && errRem.message ? errRem.message : errRem),
            )
          }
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
          } catch (errAdd) {
            console.log(
              'familia_relacoes (update): falha ao add filho ' +
                aluno.id +
                ' no contato ' +
                idPai +
                ' | ' +
                (errAdd && errAdd.message ? errAdd.message : errAdd),
            )
          }
        }
      }

      // Neste evento (AfterUpdateSuccess, PB v0.23) e.collection é undefined:
      // resolver o nome da coleção pelo registro, com fallbacks e sem quebrar.
      let colecao = ''
      try {
        const rec = e.record
        if (
          rec &&
          typeof rec.collection === 'function' &&
          rec.collection() &&
          rec.collection().name
        ) {
          colecao = rec.collection().name
        } else if (e.collection && e.collection.name) {
          colecao = e.collection.name
        } else if (rec && rec.collectionId) {
          try {
            const col = $app.findCollectionByNameOrId(rec.collectionId)
            if (col && col.name) colecao = col.name
          } catch (_) {}
        }
      } catch (errCol) {
        console.log(
          'familia_relacoes (update): nao resolveu a colecao | ' +
            (errCol && errCol.message ? errCol.message : errCol),
        )
      }
      if (!colecao || (colecao !== 'contacts' && colecao !== 'students')) {
        console.log(
          'familia_relacoes (update): colecao indefinida — e.record=' +
            typeof (e && e.record) +
            ', resolvido=' +
            colecao,
        )
        return
      }

      const r = e.record
      if (ehEspelho(r)) return

      const anterior = (e && e.original) || null // valor anterior no update
      if (colecao === 'contacts') {
        const mudouSpouse =
          idsDe(r.get('spouse')).join(',') !== antesDe(anterior, 'spouse').join(',')
        const mudouChildren =
          idsDe(r.get('children')).join(',') !== antesDe(anterior, 'children').join(',')
        if (mudouSpouse) {
          console.log('familia_relacoes: espelhando spouse do contato ' + r.id)
          espelharSpouse(r, anterior)
        }
        if (mudouChildren) {
          console.log('familia_relacoes: espelhando children do contato ' + r.id)
          espelharFilhos(r, anterior)
        }
      } else {
        const mudouParents =
          idsDe(r.get('parents')).join(',') !== antesDe(anterior, 'parents').join(',')
        if (mudouParents) {
          console.log('familia_relacoes: espelhando parents do aluno ' + r.id)
          espelharPais(r, anterior)
        }
      }
    } catch (err) {
      console.log('familia_relacoes (update): ' + err.message + ' | ' + (err.stack || ''))
    } finally {
      e.next()
    }
  },
  'contacts',
  'students',
)
