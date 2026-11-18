// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Teste final do anexo em 18/11/2026, já com o corpo multipart em bytes:
//   • áudio  OGG/opus (2.373 bytes) → sendMessage 200 + wamid → META STATUS: delivered
//   • imagem JPEG (355 KB)          → sendMessage 200 + wamid → META STATUS: delivered
//
// "delivered" é a confirmação da Meta de que a mensagem chegou no aparelho —
// não é o HTTP 200 do nosso lado. Antes desta correção o mesmo envio voltava
// 200 e morria no processamento com erro 131053 (arquivo corrompido).
