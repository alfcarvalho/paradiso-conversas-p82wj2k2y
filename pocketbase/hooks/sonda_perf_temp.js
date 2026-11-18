// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Sonda de desempenho de 18/11/2026. Medição registrada (arquivo de 355 KB):
//   • decodificar base64 concatenando caractere a caractere .... 82.097 ms
//   • acumulando em pedaços de 8k e juntando no fim .............  2.803 ms
//   • $http.send aceita Uint8Array como corpo: SIM (status 200)
//   • $filesystem.fileFromBytes / fileFromPath / fileFromURL existem
// Foi o que apontou a causa dos 137 segundos do envio de anexo.
