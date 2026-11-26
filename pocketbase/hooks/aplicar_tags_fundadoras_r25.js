// ============================================================================
// ROTA 1x NEUTRALIZADA (Run 25) — aplicar tag "Família Fundadora" em contacts.
//
// Executada e provada em 26/11/2026 (resposta registrada antes da neutralização):
//   - tagId: i6fzxn1a4y8cydo ("Família Fundadora")
//   - 85 fundadoras lidas de founding_families, 100 telefones indexados (últimos 8)
//   - 366 contacts analisados; dezenas atualizados com a tag, incluindo os casos
//     obrigatórios: Aline Ascenção Veras (91573027), Poliana Marcolino Correa
//     (81213936), Leandro Salazar Francisco (79574534).
//   - Idempotente (jaTinham separados), founding_families intacta (somente leitura).
//
// Causa raiz das falhas anteriores (0151/0153): no JSVM (goja), campo json chega
// como ARRAY DE BYTES do JSON serializado ([91,34,...] = '["..."]'), não como
// array de strings — nem filtro relacional !='' nem JSON.parse(raw) direto casavam.
// A correção foi decodificar os bytes antes de parsear (função extrairPhones).
//
// NÃO reativar: para reexecutar, reescreva a rota com o mesmo cuidado.
// ============================================================================
