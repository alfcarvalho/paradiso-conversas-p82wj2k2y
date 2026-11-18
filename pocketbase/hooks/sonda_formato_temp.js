// ARQUIVO NEUTRALIZADO — sonda já cumpriu o papel, nenhuma rota aqui.
//
// Resultado medido em 18/11/2026 (produção):
//  • imagem PNG: upload 200, media id devolvido — imagem sempre pôde subir;
//    o que falhava era o corpo montado com o `atob` errado mais adiante.
//  • audio/webm;codecs=opus: 400, erro #100 "Param file must be a file with
//    one of the following types: audio/aac, audio/mp4, audio/mpeg,
//    audio/amr, audio/ogg, audio/opus…".
//  • audio/ogg;codecs=opus: 200. É a correção aplicada no send_media.
