// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// SINCRONIZAÇÃO DE STATUS — A LIÇÃO DESTE DIA (19/11/2026)
//
// A Meta aprovou `boas_vindas_agendamento` e `pos_visita_agradecimento` em
// minutos, mas o CRM continuou mostrando `pending`. Como a regra de envio é
// "só template `approved` sai", a tela RECUSARIA um template que já estava
// pronto para uso.
//
// Por isso: sempre que houver cadastro de template novo, rodar esta
// comparação depois (nome -> status na Meta) e corrigir o CRM.
// Mapa usado: APPROVED→approved, REJECTED→rejected, PAUSED→paused,
// PENDING/IN_APPEAL/PENDING_DELETION→pending.
