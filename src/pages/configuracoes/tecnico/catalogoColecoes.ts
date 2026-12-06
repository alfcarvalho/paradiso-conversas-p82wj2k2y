// ============================================================================
// CATÁLOGO DAS COLEÇÕES — Painel técnico, Bloco 2 (rodada 06/12/2026)
// ============================================================================
// Estado declarado de cada coleção do ambiente (docs/REGRAS.md §4 e §15):
//   ATIVO — em uso, tem rota/tela, está no escopo atual
//   RESERVA — sem uso agora, com destino definido, preservada e não editada
//   LIXO — sem uso e sem destino, candidata a remoção
//   INDEFINIDO — estado incerto bloqueia remoção (fica até a triagem decidir)
// Estado incerto NÃO é LIXO: fica como INDEFINIDO até confirmação explícita
// (REGRAS §8.10/§8.11 e §15).
// ============================================================================

export type EstadoColecao = 'ATIVO' | 'RESERVA' | 'LIXO' | 'INDEFINIDO'

export const COLECOES: Array<{ nome: string; estado: EstadoColecao; nota?: string }> = [
  // ---- ATIVO (23) ----------------------------------------------------------
  { nome: 'contacts', estado: 'ATIVO' },
  { nome: 'students', estado: 'ATIVO' },
  { nome: 'enrollments', estado: 'ATIVO' },
  { nome: 'school_grades', estado: 'ATIVO' },
  { nome: 'school_classes', estado: 'ATIVO' },
  { nome: 'whatsapp_conversations', estado: 'ATIVO' },
  { nome: 'historico', estado: 'ATIVO' },
  { nome: 'tags', estado: 'ATIVO' },
  { nome: 'tags_regras', estado: 'ATIVO' },
  { nome: 'teams', estado: 'ATIVO' },
  { nome: 'team_members', estado: 'ATIVO' },
  { nome: 'users', estado: 'ATIVO' },
  { nome: 'invitations', estado: 'ATIVO' },
  { nome: 'message_templates', estado: 'ATIVO' },
  { nome: 'template_categories', estado: 'ATIVO' },
  { nome: 'whatsapp_templates', estado: 'ATIVO' },
  { nome: 'whatsapp_settings', estado: 'ATIVO' },
  { nome: 'whatsapp_webhook_seen', estado: 'ATIVO' },
  { nome: 'whatsapp_media_files', estado: 'ATIVO' },
  { nome: 'visit_schedule', estado: 'ATIVO' },
  { nome: 'visit_blocks', estado: 'ATIVO' },
  { nome: 'config_carga', estado: 'ATIVO' },
  { nome: 'deals', estado: 'ATIVO', nota: 'Base congelada do RD Station; lida por /contatos' },

  // ---- RESERVA (23) --------------------------------------------------------
  { nome: 'pipeline_stages', estado: 'RESERVA' },
  { nome: 'activities', estado: 'RESERVA' },
  { nome: 'notifications', estado: 'RESERVA' },
  { nome: 'referrals', estado: 'RESERVA' },
  { nome: 'interactions', estado: 'RESERVA' },
  { nome: 'occurrences', estado: 'RESERVA' },
  { nome: 'events', estado: 'RESERVA' },
  { nome: 'event_attendance', estado: 'RESERVA' },
  { nome: 'satisfaction_surveys', estado: 'RESERVA' },
  {
    nome: 'knowledge_base',
    estado: 'RESERVA',
    nota: 'Conteúdo sem tela que o leia',
  },
  { nome: 'knowledge_base_items', estado: 'RESERVA' },
  {
    nome: 'founding_families',
    estado: 'RESERVA',
    nota: 'Conteúdo sem tela que o leia',
  },
  { nome: 'birthdays', estado: 'RESERVA' },
  { nome: 'wallets', estado: 'RESERVA' },
  { nome: 'agent_audit_log', estado: 'RESERVA' },
  { nome: 'ai_agents', estado: 'RESERVA' },
  { nome: 'automations_config', estado: 'RESERVA' },
  { nome: 'automations_log', estado: 'RESERVA' },
  { nome: 'segments', estado: 'RESERVA' },
  { nome: 'campaigns', estado: 'RESERVA' },
  { nome: 'campaign_recipients', estado: 'RESERVA' },
  { nome: 'marketing_items', estado: 'RESERVA' },
  { nome: 'marketing_metrics', estado: 'RESERVA' },

  // ---- LIXO (1) ------------------------------------------------------------
  {
    nome: 'diag_carga_tmp',
    estado: 'LIXO',
    nota: 'Resíduo de diagnóstico da carga',
  },

  // ---- INDEFINIDO (4) ------------------------------------------------------
  {
    nome: 'deal_children',
    estado: 'INDEFINIDO',
    nota: 'Verificar quem lê antes de classificar',
  },
  {
    nome: 'base_aux_matricula_2026',
    estado: 'INDEFINIDO',
    nota: 'Base auxiliar de planilha; verificar leitor',
  },
  {
    nome: 'base_aux_cancelamento',
    estado: 'INDEFINIDO',
    nota: 'Base auxiliar de planilha; verificar leitor',
  },
  {
    nome: 'base_aux_contratos_2027',
    estado: 'INDEFINIDO',
    nota: 'Base auxiliar de planilha; verificar leitor',
  },
]
