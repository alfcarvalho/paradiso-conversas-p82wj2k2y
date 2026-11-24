// CRON NEUTRALIZADO — job removido em 24/11/2026, ver docs/REGRAS.md.
//
// O cron 'recarga_diag_tmp' disparava a carga de matrículas a cada 2 minutos
// conforme FASE_CARGA em config_carga (carga 2026 já concluída, fase 'final').
// ~1.440 execuções/dia de nada. O registro foi removido; nada deste arquivo roda.
//
// A carga de matrículas continua disponível como rota sob demanda:
// GET/POST /backend/v1/recarga-matriculas (recarga_matriculas_sheets / recarga_matriculas_upload).
// Não reativar sem necessidade real.
