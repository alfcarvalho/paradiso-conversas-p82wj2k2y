// ARQUIVO DE TESTE — temporário, será neutralizado.
//
// Verifica, sem enviar mensagem a ninguém:
//  1) o MOTOR DO BOT responde (o erro TDZ "Cannot access a variable before
//     initialization" derrubava toda mensagem em 18/11 à noite);
//  2) o bot RECONHECE família já matriculada e NÃO oferece matrícula/visita;
//  3) a gravação de ARQUIVO em whatsapp_media_files funciona sem `atob`
//     (era o que quebrava o envio de anexo).
//
// Nada é enviado por WhatsApp: o motor é chamado com send:false.

routerAdd('POST', '/backend/v1/public/teste-correcoes-4k2p', (e) => {
  const saida = { motor: null, familia: null, arquivo: null }

  // ------------------------------------------------------------------
  // 1 e 2) Motor do bot, com o telefone de um aluno REAL e ativo.
  //
  // Escolhe um aluno da base, pega o telefone da mãe ou do pai e roda o
  // motor como se aquela família tivesse escrito "oi". Se o motor devolver
  // 200 com texto, o TDZ está resolvido. Se o roteiro não falar de matrícula
  // nem de visita, o reconhecimento de família matriculada está funcionando.
  // ------------------------------------------------------------------
  try {
    let telefone = ''
    let nomeAluno = ''
    const alunos = $app.findRecordsByFilter(
      'students',
      'team = "3oa9s5vp8qv4wsu" && status = "ativo"',
      '',
      50,
      0,
    )
    for (let i = 0; i < alunos.length; i++) {
      const mae = (alunos[i].getString('mother_phone') || '').replace(/\D/g, '')
      const pai = (alunos[i].getString('father_phone') || '').replace(/\D/g, '')
      const tel = mae.length >= 10 ? mae : pai
      if (tel && tel.length >= 10) {
        telefone = tel
        nomeAluno = alunos[i].getString('full_name') || ''
        break
      }
    }
    saida.telefone_testado = telefone ? '...' + telefone.slice(-4) : '(nenhum)'

    if (telefone) {
      const chaveInterna = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
      const res = $http.send({
        url:
          'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev' +
          '/backend/v1/whatsapp/simulate-incoming',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': chaveInterna },
        body: JSON.stringify({
          team_id: '3oa9s5vp8qv4wsu',
          phone_number: telefone,
          message: 'oi, tudo bem?',
          family_name: 'Teste Interno',
          send: false,
        }),
        timeout: 60,
      })
      const corpo = res.json || {}
      const resposta = (corpo.reply || '').toString()
      saida.motor = {
        status: res.statusCode,
        respondeu: resposta.length > 0,
        texto: resposta.slice(0, 400),
        // Sinais do defeito relatado: oferecer matrícula/visita a quem já é
        // aluno. Não é prova absoluta, é o indício que interessa.
        fala_de_matricula: /matr[íi]cula|rematr[íi]cula/i.test(resposta),
        convida_visita: /visita|agendar|conhecer a escola/i.test(resposta),
        erro: corpo.error || corpo.details || '',
        aluno_referencia: nomeAluno,
      }
    }
  } catch (errMotor) {
    saida.motor = { falhou: true, erro: errMotor.message }
  }

  // ------------------------------------------------------------------
  // 3) Gravação de arquivo de mídia SEM `atob`
  //
  // Um PNG 1x1 em base64. Se gravar e o registro vier com `file` preenchido,
  // o caminho do anexo está saudável.
  // ------------------------------------------------------------------
  try {
    const b64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
    const limpo = b64.replace(/[^A-Za-z0-9+/]/g, '')
    const bytes = []
    let buf = 0
    let bits = 0
    for (let i = 0; i < limpo.length; i++) {
      const v = tabela.indexOf(limpo[i])
      if (v < 0) continue
      buf = (buf << 6) | v
      bits += 6
      if (bits >= 8) {
        bits -= 8
        bytes.push((buf >> bits) & 0xff)
      }
    }
    const rec = new Record($app.findCollectionByNameOrId('whatsapp_media_files'))
    rec.set('team', '3oa9s5vp8qv4wsu')
    rec.set('mime', 'image/png')
    rec.set('filename', 'teste-interno.png')
    rec.set('direction', 'out')
    rec.set('file', $filesystem.fileFromBytes(new Uint8Array(bytes), 'teste-interno.png'))
    $app.save(rec)

    const nomeNoBanco = rec.getString('file')
    saida.arquivo = {
      bytes_decodificados: bytes.length,
      gravou: !!nomeNoBanco,
      nome: nomeNoBanco,
      url: nomeNoBanco
        ? '/api/files/' +
          $app.findCollectionByNameOrId('whatsapp_media_files').id +
          '/' +
          rec.id +
          '/' +
          nomeNoBanco
        : '',
    }
    // Não deixa lixo na base.
    try {
      $app.delete(rec)
      saida.arquivo.removido_do_teste = true
    } catch (_) {}
  } catch (errArq) {
    saida.arquivo = { falhou: true, erro: errArq.message }
  }

  return e.json(200, saida)
})
