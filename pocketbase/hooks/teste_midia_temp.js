// ARQUIVO NEUTRALIZADO — nenhuma rota registrada aqui.
//
// Teste real de mídia de 18/11/2026, contra o número de família, para o
// celular do Alfredo (61 99928-8607):
//  • ÁUDIO  → upload OK, sendMessage 200, wamid devolvido (voz).
//  • IMAGEM → upload OK, sendMessage 200, wamid devolvido.
//
// Antes desta correção o áudio morria no upload com 400 (#100: a Meta não
// aceita audio/webm) e a URL da bolha apontava para um nome de arquivo que
// não existia (404 no log). Ambos corrigidos em whatsapp_send_media.js.
//
// Desligado logo após o uso — sem `routerAdd` a rota não existe.
