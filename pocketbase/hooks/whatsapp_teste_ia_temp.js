// TESTE DA IA — NEUTRALIZAR depois.
//
// Pergunta do Alfredo (18/11/2026): "mas o skip tem muito credito ainda".
// Ele está certo em desconfiar: a documentação da plataforma diz que falta de
// crédito chega como 4xx (401/402/403), e o que o bot registra é 500 — que é
// FALHA do gateway, não saldo.
//
// Este teste separa as causas:
//   1. `fast`   — o modelo que o bot usa.
//   2. `reasoning` — outro modelo, para saber se o problema é do alias.
//   3. `$ai.embed` — outro serviço do mesmo gateway.
// Se 1 falha e 2 funciona, não é saldo: é o alias `fast`.
// Se os dois falham igual, é o gateway inteiro.

routerAdd('POST', '/backend/v1/whatsapp/teste-ia-v3q9', (e) => {
  try {
    const body = e.requestInfo().body || {}
    const prompt = '' + (body.prompt || 'Responda apenas: ok')
    const resultado = {}

    // ---------------------------------------------- 1. modelo `fast`
    try {
      const r1 = $ai.chat({
        model: 'fast',
        messages: [{ role: 'user', content: prompt }],
      })
      resultado.fast = {
        ok: true,
        resposta:
          (r1 && r1.choices && r1.choices[0] && r1.choices[0].message
            ? r1.choices[0].message.content
            : '') + '',
        modelo: (r1 && r1.model) || '',
      }
    } catch (err1) {
      resultado.fast = {
        ok: false,
        nome: (err1 && err1.name) || '',
        status: (err1 && err1.status) || '',
        codigo: (err1 && err1.code) || '',
        mensagem: ('' + ((err1 && err1.message) || err1)).substring(0, 300),
      }
    }

    // ----------------------------------------- 2. modelo `reasoning`
    try {
      const r2 = $ai.chat({
        model: 'reasoning',
        messages: [{ role: 'user', content: prompt }],
      })
      resultado.reasoning = {
        ok: true,
        resposta:
          (r2 && r2.choices && r2.choices[0] && r2.choices[0].message
            ? r2.choices[0].message.content
            : '') + '',
        modelo: (r2 && r2.model) || '',
      }
    } catch (err2) {
      resultado.reasoning = {
        ok: false,
        nome: (err2 && err2.name) || '',
        status: (err2 && err2.status) || '',
        codigo: (err2 && err2.code) || '',
        mensagem: ('' + ((err2 && err2.message) || err2)).substring(0, 300),
      }
    }

    // ------------------------------------------------- 3. embeddings
    try {
      const r3 = $ai.embed({ model: 'embedding', input: 'teste' })
      resultado.embedding = { ok: true, tem_vetor: Boolean(r3) }
    } catch (err3) {
      resultado.embedding = {
        ok: false,
        nome: (err3 && err3.name) || '',
        status: (err3 && err3.status) || '',
        mensagem: ('' + ((err3 && err3.message) || err3)).substring(0, 200),
      }
    }

    return e.json(200, {
      ok: true,
      quando: new Date().toISOString(),
      resultado: resultado,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
