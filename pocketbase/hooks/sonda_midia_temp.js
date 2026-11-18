// ARQUIVO NEUTRALIZADO — sonda já cumpriu o papel, nenhuma rota aqui.
//
// Resultado medido em 18/11/2026 (produção):
//  • APIs do runtime: atob/btoa/fetch/FormData/Uint8Array/TextEncoder
//    existem; Blob e File NÃO ("Blob is not defined"). Por isso o upload é
//    multipart montado à mão.
//  • $http.send com corpo em string binária SOBE arquivo (200 + media id).
//  • audio/webm → 400 (#100): a Meta NÃO aceita webm. Lista aceita:
//    aac, mp4, mpeg, amr, ogg, opus.
//  • o MESMO conteúdo rotulado audio/ogg → 200. Daí a normalização de mime
//    dentro de whatsapp_send_media.js.
