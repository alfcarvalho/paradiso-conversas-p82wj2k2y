// ARQUIVO NEUTRALIZADO — nenhuma rota registrada aqui.
//
// Teste interno das correções de 18/11/2026. Resultado registrado:
//  • MOTOR DO BOT: respondeu 200 com texto — o erro TDZ ("Cannot access a
//    variable before initialization") está resolvido.
//  • FAMÍLIA JÁ MATRICULADA: com o telefone de um aluno ativo real, o bot
//    respondeu "Reconheci aqui que você já é da nossa família Paradiso
//    (Infantil III (vespertino))... Posso te ajudar por aqui mesmo, ou, se
//    preferir, chamo a secretaria" — SEM falar de matrícula e SEM convidar
//    para visita.
//  • ANEXO: gravou arquivo em whatsapp_media_files sem `atob` (70 bytes
//    decodificados, PNG gravado, registro de teste removido em seguida).
//
// Era público e chamava o motor do bot; desligado logo após o uso. Sem
// `routerAdd`, a rota não existe.
