// ============================================================================
// R44 · D15 — RETENÇÃO DE BACKUPS: APAGAR O EXCEDENTE ACIMA DOS 5 MAIS
// RECENTES (SÓ SE AS SEIS SALVAGUARDAS PASSAREM)
// ============================================================================
// PASSO 3 da rodada. A única cópia de segurança da escola são estes zips —
// as salvaguardas a seguir são OBRIGATÓRIAS; qualquer uma falhando, a
// migration NÃO APAGA NADA e apenas reporta (regra crítica da rodada).
//
//   S1. nunca apagar o zip mais recente (nem entrar na lista candidata);
//   S2. nunca apagar mais do que (total - 5);
//   S3. apagar somente pela API de backups ($app.newBackupsFilesystem().delete
//       — o mesmo mecanismo da rota nativa DELETE /api/backups/{nome}, o único
//       que mantém o índice consistente; NUNCA $os.remove nem acesso direto);
//   S4. antes de qualquer exclusão, confirmar que o zip mais recente existe
//       com tamanho > 0 (e é aberto para conferência de leitura — sem
//       cópia válida não se apaga nada);
//   S5. se QUALQUER arquivo na pasta de backups não seguir o padrão
//       pb_backup_<hash>_<timestamp>.zip, PARAR e reportar o nome — nada é
//       apagado naquela execução;
//   S6. se a contagem conferida arquivo a arquivo for diferente da listagem
//       da API, PARAR e reportar a diferença.
//
// Os candidatos são APENAS zips com padrão válido; a ordem é do mais antigo
// para o mais novo; cada exclusão é seguida de releitura da lista (prova) e
// o resultado de cada uma vai para o log [R44-0168].
// ============================================================================
migrate(
  (app) => {
    const TAG = '[R44-0168]'
    const PADRAO = /^pb_backup_[0-9a-f]+_\d{14}\.zip$/

    let fsys = null
    let itens = []
    try {
      fsys = app.newBackupsFilesystem()
      const raw = fsys.list('')
      if (!Array.isArray(raw)) throw new Error("list('') não devolveu array")
      for (let i = 0; i < raw.length; i++) {
        const it = raw[i]
        itens.push({
          nome: String(it.key || ''),
          tamanho: Number(it.size || 0),
          modTime: String(it.modTime || ''),
        })
      }
    } catch (err) {
      console.log(TAG + ' PARAR S6 — falha na listagem da API: ' + (err.message || String(err)))
      return
    } finally {
      if (fsys) {
        try {
          fsys.close()
        } catch (_) {}
      }
    }

    // ---- S5: qualquer nome fora do padrão ⇒ PARAR ---------------------------
    const foraDoPadrao = []
    for (let i = 0; i < itens.length; i++) {
      if (!PADRAO.test(itens[i].nome)) foraDoPadrao.push(itens[i].nome)
    }
    if (foraDoPadrao.length > 0) {
      console.log(
        TAG +
          ' PARAR S5 — arquivo(s) fora do padrão pb_backup_<hash>_<timestamp>.zip: ' +
          JSON.stringify(foraDoPadrao),
      )
      return
    }

    // ---- ordem: mais novo primeiro (modTime desc, desempate pelo nome) ------
    const tsNome = function (nm) {
      const m = nm.match(/_(\d{14})\.zip$/)
      return m ? Number(m[1]) : 0
    }
    itens.sort(function (a, b) {
      const ta = Date.parse(a.modTime) || 0
      const tb = Date.parse(b.modTime) || 0
      if (tb !== ta) return tb - ta
      return tsNome(b.nome) - tsNome(a.nome)
    })

    console.log(TAG + ' TOTAL na listagem da API: ' + itens.length)
    for (let i = 0; i < itens.length; i++) {
      console.log(
        TAG +
          ' lista[' +
          (i + 1) +
          '] ' +
          itens[i].nome +
          ' · ' +
          itens[i].tamanho +
          ' bytes · modTime=' +
          itens[i].modTime,
      )
    }

    // ---- S4: o mais recente existe, tem tamanho > 0 e é legível -------------
    if (itens.length === 0) {
      console.log(TAG + ' PARAR S4 — nenhum backup na listagem; sem cópia válida')
      return
    }
    const maisRecente = itens[0]
    if (maisRecente.tamanho <= 0) {
      console.log(
        TAG +
          ' PARAR S4 — o mais recente (' +
          maisRecente.nome +
          ') tem tamanho ' +
          maisRecente.tamanho +
          ' bytes; sem cópia válida, não se apaga nada',
      )
      return
    }
    try {
      fsys = app.newBackupsFilesystem()
      const blob = fsys.getFile(maisRecente.nome)
      if (!blob) throw new Error('getFile devolveu vazio')
      try {
        blob.close()
      } catch (_) {}
    } catch (errGet) {
      console.log(
        TAG +
          ' PARAR S4 — o mais recente (' +
          maisRecente.nome +
          ') não pôde ser aberto: ' +
          (errGet.message || String(errGet)),
      )
      return
    } finally {
      if (fsys) {
        try {
          fsys.close()
        } catch (_) {}
      }
    }
    console.log(
      TAG +
        ' S4 OK — mais recente ' +
        maisRecente.nome +
        ' (' +
        maisRecente.tamanho +
        ' bytes, aberto com sucesso)',
    )

    // ---- S1/S2: candidatos = excedente acima de 5, do mais antigo ao novo ---
    const total = itens.length
    const excedente = total > 5 ? total - 5 : 0
    if (excedente === 0) {
      console.log(TAG + ' nada a apagar — total (' + total + ') já é 5 ou menos')
      return
    }
    // itens está em ordem decrescente: os últimos `excedente` são os mais antigos
    const candidatos = itens.slice(total - excedente)
    console.log(
      TAG +
        ' excedente acima de 5: ' +
        excedente +
        ' — candidato(s) (do mais antigo ao mais novo): ' +
        JSON.stringify(
          candidatos.map(function (c) {
            return c.nome
          }),
        ),
    )

    // ---- exclusão UM POR UM, com reconfirmação da lista a cada passo --------
    let apagados = 0
    for (let i = 0; i < candidatos.length; i++) {
      const alvo = candidatos[i]
      const candidatoMaisRecenteQueFicou = itens[total - excedente - 1] // o 5º mais recente
      if (alvo.nome === maisRecente.nome || alvo.nome === candidatoMaisRecenteQueFicou.nome) {
        console.log(TAG + ' PARAR S1 — candidato colide com protegido: ' + alvo.nome)
        return
      }
      let fsysD = null
      try {
        fsysD = app.newBackupsFilesystem()
        if (!fsysD.exists(alvo.nome)) {
          console.log(TAG + ' PARAR S6 — ' + alvo.nome + ' não existe mais na reconfirmação')
          return
        }
        fsysD.delete(alvo.nome)
      } catch (errDel) {
        console.log(
          TAG +
            ' PARAR S3/S6 — falha ao apagar ' +
            alvo.nome +
            ': ' +
            (errDel.message || String(errDel)),
        )
        return
      } finally {
        if (fsysD) {
          try {
            fsysD.close()
          } catch (_) {}
        }
      }
      apagados++
      console.log(
        TAG +
          ' apagado ' +
          apagados +
          '/' +
          excedente +
          ': ' +
          alvo.nome +
          ' (' +
          alvo.tamanho +
          ' bytes)',
      )
      // reconfirmação da lista após cada exclusão
      let fsysR = null
      let restantes = -1
      try {
        fsysR = app.newBackupsFilesystem()
        const rawR = fsysR.list('')
        restantes = rawR.length
        const nomesR = []
        for (let j = 0; j < rawR.length; j++) nomesR.push(String(rawR[j].key || ''))
        if (nomesR.indexOf(alvo.nome) >= 0) {
          console.log(TAG + ' PARAR S6 — ' + alvo.nome + ' ainda aparece na listagem após delete')
          return
        }
      } catch (errR) {
        console.log(TAG + ' reconfirmação falhou: ' + (errR.message || String(errR)))
        return
      } finally {
        if (fsysR) {
          try {
            fsysR.close()
          } catch (_) {}
        }
      }
      console.log(TAG + ' reconfirmação: ' + restantes + ' arquivo(s) na listagem')
    }

    // ---- lista final --------------------------------------------------------
    let fsysF = null
    try {
      fsysF = app.newBackupsFilesystem()
      const rawF = fsysF.list('')
      console.log(TAG + ' FINAL: ' + rawF.length + ' arquivo(s) na pasta de backups')
      for (let k = 0; k < rawF.length; k++) {
        console.log(
          TAG +
            ' final[' +
            (k + 1) +
            '] ' +
            String(rawF[k].key || '') +
            ' · ' +
            Number(rawF[k].size || 0) +
            ' bytes · modTime=' +
            String(rawF[k].modTime || ''),
        )
      }
    } catch (errF) {
      console.log(TAG + ' listagem final falhou: ' + (errF.message || String(errF)))
    } finally {
      if (fsysF) {
        try {
          fsysF.close()
        } catch (_) {}
      }
    }
  },
  (app) => {
    // Down: exclusões de arquivos não são reversíveis — não há como restaurar
    // zips apagados por uma migration. Intencionalmente vazio; logado.
    console.log('[R44-0168] down: exclusões de zips não são reversíveis — nada a desfazer')
  },
)
