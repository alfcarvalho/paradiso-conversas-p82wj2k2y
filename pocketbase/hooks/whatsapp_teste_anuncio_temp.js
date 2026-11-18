// ARQUIVO NEUTRALIZADO — nenhuma rota registrada aqui.
//
// Teste do caminho real do webhook com código de anúncio (18/11/2026).
// Provou ponta a ponta: corpo assinado com o app secret, webhook respondeu
// 200, o código "AD-VERAO2027" foi lido do texto, o lead nasceu com
// origin='anuncio_meta' e ad_ref='VERAO2027', e o bot recebeu o texto limpo
// ("Oi! Tudo bem? Seja bem-vinda...").
//
// Sem `routerAdd`, a rota não existe. Pode ser apagado em deploy futuro.
