// LEITURA — temporário, será neutralizado.
//
// A IA do bot falhou às 15:27 com "Unable to verify credit balance" no
// skip-ai-gateway. Isso NÃO é código: é saldo/limite da conta Skip. Antes de
// dizer isso ao Alfredo, confiro de fato se a IA responde agora e o que o
// gateway devolve — o mesmo teste que já fiz em 18/11, quando a mensagem era
// a mesma e a IA estava no ar.

routerAdd('POST', '/backend/v1/public/checar-ia-j5v6', (e) => {
  const out = { modelos: [], chat: null, erro_bruto: '' }

  const tentar = (modelo) => {
    try {
      const r = $ai.chat({
        model: modelo,
        messages: [{ role: 'user', content: 'Responda apenas: ok' }],
        max_tokens: 8,
      })
      return { modelo: modelo, ok: true, resposta: ((r && r.content) || '').slice(0, 40) }
    } catch (err) {
      return { modelo: modelo, ok: false, erro: ('' + err.message).slice(0, 220) }
    }
  }

  // os apelidos que o guia do Skip aceita
  const aliases = ['fast', 'reasoning']
  for (let i = 0; i < aliases.length; i++) out.modelos.push(tentar(aliases[i]))

  return e.json(200, out)
})
