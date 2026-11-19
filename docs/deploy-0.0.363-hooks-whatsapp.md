# Deploy pendencial — hooks WhatsApp (commit 0.0.363)

Data: 2026-11-19

## O que foi feito

Deploy do backend (`deploy_backend`) para pôr no ar os hooks já corrigidos
e commitados no commit 0.0.363 (correção do webhook failed/bytes, casamento
de bolha pelo wamid e motivo de falha exibido na bolha):

- `pocketbase/hooks/whatsapp_webhook_post.js`
- `pocketbase/hooks/whatsapp_send_media.js`
- `pocketbase/hooks/whatsapp_send_message.js`
- `pocketbase/hooks/whatsapp_simulate_incoming.js`

## Verificação

- `list_backend_functions`: os 4 hooks confirmados no ar
  (`POST /backend/v1/whatsapp/webhook`, `send-media`, `send-message`,
  `simulate-incoming`).
- `list_logs` (stream hooks, pós-deploy): nenhum erro novo. Apenas crons
  normais (reengajamento, follow-up) e processamento correto de status da Meta.
- Evidência da correção em funcionamento: `META STATUS: failed | wamid ...Q5MDE4RkNCAA== | erro 131047 Re-engagement message` (11:39:49) — o ramo
  failed processando com wamid decodificado, sem crash.
- Erros pré-existentes e unrelated (posteriores não observados após deploy):
  404s de mídia antiga (logo/áudio), 401/400 de tentativas de login, 404 de
  rotas temporárias de diagnóstico de dias anteriores.

## Resultado

Deploy concluído sem erros. Nenhuma alteração de código foi necessária
(instrução da run: não alterar código). Nada pendente.
