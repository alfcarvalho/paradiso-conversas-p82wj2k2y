// BASE AUXILIAR DE MIGRAÇÃO — Matrícula 2026 e Cancelamento (23/11/2026).
//
// Pedido do Alfredo: receber a planilha Controle_Matrículas_2026.xlsx e guardar
// no projeto, de forma SEGURA, sem misturar com as bases existentes, para o
// Skip trabalhar no cruzamento de dados.
//
// POR QUE DUAS COLEÇÕES NOVAS e não campos em `students`/`contacts`:
//   • a planilha é a foto de um momento (190 matriculados + 20 cancelamentos);
//   • `students` é a base principal e está em reformulação — escrever nela
//     misturaria dado bruto com dado curado, sem chance de conferir;
//   • separado, o cruzamento pode ser rodado, comparado e refeito quantas
//     vezes for preciso, e a base auxiliar é apagada no fim.
//
// SEGURANÇA: as coleções nascem com regra `null` (ninguém além do superusuário
// lê) — igual a `config_carga` e `whatsapp_settings`. Não aparecem em tela
// para a secretaria e não são alcançáveis pela API pública. `""` seria
// PÚBLICO; aqui é `null`.
//
// DADO PESSOAL: nome de criança, nome de responsável e telefone — dado de
// menor, finalidade única de migração. O rollback apaga as coleções inteiras:
// é o caminho de saída quando o cruzamento terminar.
//
// A CARGA NÃO FICA AQUI: os dados chegam por rota temporária e o arquivo desta
// migration fica só com a estrutura. Guardar 40 KB de nome de criança no
// repositório, para sempre, não se justifica.

migrate(
  (app) => {
    // ---------- 1) Matrícula 2026 (aba "Matrícula") ----------
    try {
      app.findCollectionByNameOrId('base_aux_matricula_2026')
    } catch (_) {
      const colMat = new Collection({
        name: 'base_aux_matricula_2026',
        type: 'base',
        // null = somente superusuário.
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'aluno', type: 'text', max: 0 },
          { name: 'turma', type: 'text', max: 0 },
          { name: 'periodo', type: 'text', max: 0 },
          { name: 'plano', type: 'text', max: 0 },
          { name: 'valor', type: 'text', max: 0 },
          { name: 'mae', type: 'text', max: 0 },
          { name: 'mae_tel', type: 'text', max: 0 },
          { name: 'pai', type: 'text', max: 0 },
          { name: 'pai_tel', type: 'text', max: 0 },
          { name: 'ordem', type: 'text', max: 0 },
          { name: 'origem', type: 'text', max: 0 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(colMat)
    }

    // ---------- 2) Cancelamento (aba "Cancelamento") ----------
    try {
      app.findCollectionByNameOrId('base_aux_cancelamento')
    } catch (_) {
      const colCan = new Collection({
        name: 'base_aux_cancelamento',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'aluno', type: 'text', max: 0 },
          { name: 'turma', type: 'text', max: 0 },
          { name: 'plano', type: 'text', max: 0 },
          { name: 'valor', type: 'text', max: 0 },
          { name: 'mae', type: 'text', max: 0 },
          { name: 'mae_tel', type: 'text', max: 0 },
          { name: 'pai', type: 'text', max: 0 },
          { name: 'pai_tel', type: 'text', max: 0 },
          { name: 'observacoes', type: 'text', max: 0 },
          { name: 'data_cancelamento', type: 'text', max: 0 },
          { name: 'origem', type: 'text', max: 0 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(colCan)
    }

    console.log(
      '0115: bases auxiliares prontas (base_aux_matricula_2026, base_aux_cancelamento) — regra null = só superusuário',
    )
  },
  (app) => {
    // Rollback = apagar as bases auxiliares POR INTEIRO. É o caminho de saída
    // combinado: terminado o cruzamento, o dado pessoal bruto deixa de existir.
    try {
      app.delete(app.findCollectionByNameOrId('base_aux_matricula_2026'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('base_aux_cancelamento'))
    } catch (_) {}
    console.log('0115 rollback: bases auxiliares removidas')
  },
)
