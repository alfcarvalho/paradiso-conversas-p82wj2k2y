// R35 · D40 — teste controlado: chamar o método interno de backup do
// PocketBase ($app.createBackup) no carregamento do hook, uma única vez.
// Sem cron, sem rota, sem varredura de dados.
//
// Resultado em: docs/diag-backup.json (coleção historico, colecao='diag_backup').
// Log: linhas de no máximo 140 caracteres, prefixo [R35].

;(function () {
  try {
    ;(function run() {
      var nomeArquivo = 'diag-backup.json'
      var metodo = 'indeterminado'
      var horaInicio = new Date().toISOString()
      var inicioMs = new Date().getTime()

      function fatia(s, n) {
        s = String(s == null ? '' : s)
        if (s.length > n) {
          s = s.substring(0, n)
        }
        return s
      }
      function logLinha(txt) {
        console.log('[R35] ' + fatia(txt, 120))
      }

      function gravar(titulo, texto) {
        try {
          var col = $app.findCollectionByNameOrId('historico')
          var r = new Record(col)
          r.set('colecao', 'diag_backup')
          r.set('registro_id', nomeArquivo)
          r.set('campo', titulo)
          r.set('valor_novo', fatia(texto, 1900))
          r.set('origem', 'api')
          r.set('usuario', 'r35')
          $app.save(r)
        } catch (e) {
          logLinha('FALHA gravar ' + fatia(titulo, 40) + ': ' + fatia(e, 80))
        }
      }

      logLinha('inicio ' + fatia(horaInicio, 40))

      // Contagem ANTES (entradas têm PROPRIEDADES key/size/modTime, não métodos)
      var qtdAntes = -1
      var zipAntes = []
      try {
        var listaA = $app.newBackupsFilesystem().list('')
        zipAntes = []
        for (var i = 0; i < listaA.length; i++) {
          if (String(listaA[i].key).indexOf('.zip') >= 0) {
            zipAntes.push(listaA[i].key)
          }
        }
        qtdAntes = zipAntes.length
      } catch (e) {
        logLinha('erro antes: ' + fatia(e, 80))
        gravar('erro_listagem_antes', 'listagem inicial falhou: ' + e)
        qtdAntes = -1
      }
      logLinha('zips antes: ' + qtdAntes + ' = ' + fatia(zipAntes.join(','), 90))

      // Chamada interna
      var erroTexto = ''
      var chamou = false
      try {
        metodo = '$app.createBackup(ctx=vazio, name="")'
        $app.createBackup(null, '')
        chamou = true
      } catch (e) {
        erroTexto = '' + e
        logLinha('erro createBackup: ' + fatia(erroTexto, 100))
      }
      gravar(
        'resultado',
        'metodo=' +
          metodo +
          ' | chamou=' +
          chamou +
          ' | sucesso=' +
          (chamou && erroTexto === '' ? 'true' : 'false') +
          ' | erro=' +
          fatia(erroTexto, 1700),
      )

      // Contagem DEPOIS
      var qtdDepois = -1
      var novo = ''
      try {
        var listaD = $app.newBackupsFilesystem().list('')
        var zipsDepois = []
        for (var j = 0; j < listaD.length; j++) {
          var nome = String(listaD[j].key)
          if (nome.indexOf('.zip') < 0) {
            continue
          }
          zipsDepois.push(nome)
          var achou = false
          for (var k = 0; k < zipAntes.length; k++) {
            if (zipAntes[k] === nome) {
              achou = true
              break
            }
          }
          if (!achou) {
            novo = nome
          }
        }
        qtdDepois = zipsDepois.length
      } catch (e2) {
        logLinha('erro depois: ' + fatia(e2, 80))
      }
      logLinha('zips depois: ' + qtdDepois + ' | novo: ' + fatia(novo, 80))

      var resumo =
        'metodo=' +
        metodo +
        ' | chamou=' +
        chamou +
        ' | erro=' +
        fatia(erroTexto, 120) +
        ' | zips antes=' +
        qtdAntes +
        ' | depois=' +
        qtdDepois +
        ' | novo=' +
        fatia(novo, 60) +
        ' | duracaoMs=' +
        (new Date().getTime() - inicioMs)
      gravar('resumo', resumo)
      logLinha(fatia(resumo, 120))
    })()
  } catch (eExterno) {
    try {
      console.log('[R35] erro externo: ' + String(eExterno))
    } catch (e2) {}
  }
})()
