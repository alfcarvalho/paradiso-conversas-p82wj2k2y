// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Diagnóstico das bolhas de mídia de 18/11/2026: 11 bolhas na conversa da
// Família Carvalho, 10 marcadas como entregues — mas o `delivered` vinha do
// HTTP 200 da Meta, não da entrega real. Foi o que mostrou que o problema
// estava DEPOIS da resposta 200, no processamento assíncrono da Meta.
