// BASE AUXILIAR DE MIGRAÇÃO — CONTRATOS 2027 (23/11/2026).
//
// Pedido do Alfredo: ler o PDF de contratos de matrícula 2027 (1.252 páginas,
// 153 contratos), guardar no CRM os dados básicos de aluno e do responsável
// contratante, e DEDUZIR se o contratante é o pai ou a mãe.
//
// POR QUE COLUNA AUXILIAR (`contratante_papel`): o contrato não diz se quem
// assina é o pai ou a mãe — só o nome. A dedução é pelo gênero do primeiro
// nome, e cada linha registra o papel, a confiança e o motivo. Assim ninguém
// precisa confiar na coluna sem ver de onde ela veio: `contratante_deducao`
// carrega a frase do critério ("primeiro nome X é feminino") e, quando o aluno
// já está na base, `papel_confirmado_pela_base` diz se `mother_name`/
// `father_name` confirmam a dedução.
//
// REGRA QUE NÃO SE USA: supor que quem paga é o pai. No arquivo há 77 mães
// contra 74 pais — a suposição apagaria metade das mães.
//
// SEGURANÇA: regra `null` = só superusuário (igual a `config_carga` e
// `whatsapp_settings`); `""` seria PÚBLICO. Não aparece em tela para a
// secretaria e não responde pela API pública.
//
// DADO PESSOAL: nome de criança, CPF e telefone do responsável — finalidade
// única de conferência da rematrícula 2027. O rollback apaga a coleção
// inteira: é o caminho de saída quando a conferência terminar.
//
// A CARGA NÃO FICA AQUI: os 153 registros chegam por rota temporária; este
// arquivo carrega só a estrutura.

migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('base_aux_contratos_2027')
    } catch (_) {
      const col = new Collection({
        name: 'base_aux_contratos_2027',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          // --- aluno ---
          { name: 'aluno', type: 'text', max: 0 },
          { name: 'nascimento', type: 'text', max: 0 },
          // --- responsável contratante ---
          { name: 'contratante', type: 'text', max: 0 },
          { name: 'contratante_cpf', type: 'text', max: 0 },
          { name: 'contratante_telefone', type: 'text', max: 0 },
          { name: 'contratante_email', type: 'text', max: 0 },
          // --- COLUNA AUXILIAR: dedução pai/mãe ---
          { name: 'contratante_papel', type: 'text', max: 0 },
          { name: 'contratante_genero', type: 'text', max: 0 },
          { name: 'contratante_confianca', type: 'text', max: 0 },
          { name: 'contratante_deducao', type: 'text', max: 0 },
          // --- situação: rematrícula ou novo ---
          { name: 'situacao', type: 'text', max: 0 },
          { name: 'esteve_2026', type: 'text', max: 0 },
          // --- conferência contra as bases principais ---
          { name: 'achado_em_students', type: 'bool' },
          { name: 'student_id', type: 'text', max: 0 },
          { name: 'papel_confirmado_pela_base', type: 'text', max: 0 },
          { name: 'obs_conferencia', type: 'text', max: 0 },
          // --- dados do contrato ---
          { name: 'valor_parcela', type: 'text', max: 0 },
          { name: 'parcelas', type: 'text', max: 0 },
          { name: 'origem', type: 'text', max: 0 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('base_aux_contratos_2027'))
    } catch (_) {}
  },
)
