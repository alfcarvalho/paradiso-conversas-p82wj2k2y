// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Foi a peça que resolveu o mistério do anexo em 18/11/2026. Capturou o aviso
// de entrega da Meta, que o webhook do CRM descartava:
//
//   META STATUS: failed | erro 131053
//   "Audio file uploaded with mimetype as audio/ogg; codecs=opus, however on
//    processing it is of type application/octet-stream."
//
// application/octet-stream = arquivo chegou corrompido. Causa: o corpo
// multipart era montado como STRING JS e todo byte acima de 127 virava dois
// bytes ao ser serializado em UTF-8. Corrigido em whatsapp_send_media.js
// (corpo agora é Uint8Array). Verificado depois: META STATUS: delivered.
