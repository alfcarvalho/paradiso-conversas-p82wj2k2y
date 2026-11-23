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
// lê) — igual a `whatsapp_settings`. Não aparecem em tela para a secretaria e
// não são alcançáveis pela API pública. `""` seria PÚBLICO; aqui é `null`.
//
// DADO PESSOAL: nome de criança, nome de responsável e telefone — dado de
// menor, finalidade única de migração. O rollback desta migration apaga as
// coleções inteiras: é o caminho de saída quando o cruzamento terminar.
//
// A carga dos dados é feita por uma rota temporária (protegida por chave
// interna) e não fica no projeto: arquivo de migration com 40 KB de dado
// pessoal embutido é lixo permanente no repositório.

migrate(
  (app) => {
    const criar = (nome, campos) => {
      let col = null
      try {
        col = app.findCollectionByNameOrId(nome)
      } catch (_) {
        col = null
      }
      if (col) return col
      col = new Collection({
        name: nome,
        type: 'base',
        // null = somente superusuário. NÃO é "" (que significa público).
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: campos,
      })
      app.save(col)
      return col
    }

    // ---------- 1) Matrícula 2026 (aba "Matrícula") ----------
    criar('base_aux_matricula_2026', [
      new TextField({ name: 'aluno', required: false, max: 0 }),
      new TextField({ name: 'turma', required: false, max: 0 }),
      new TextField({ name: 'periodo', required: false, max: 0 }),
      new TextField({ name: 'plano', required: false, max: 0 }),
      new TextField({ name: 'valor', required: false, max: 0 }),
      new TextField({ name: 'mae', required: false, max: 0 }),
      new TextField({ name: 'mae_tel', required: false, max: 0 }),
      new TextField({ name: 'pai', required: false, max: 0 }),
      new TextField({ name: 'pai_tel', required: false, max: 0 }),
      new TextField({ name: 'ordem', required: false, max: 0 }),
      new TextField({ name: 'origem', required: false, max: 0 }),
    ])

    // ---------- 2) Cancelamento (aba "Cancelamento") ----------
    criar('base_aux_cancelamento', [
      new TextField({ name: 'aluno', required: false, max: 0 }),
      new TextField({ name: 'turma', required: false, max: 0 }),
      new TextField({ name: 'plano', required: false, max: 0 }),
      new TextField({ name: 'valor', required: false, max: 0 }),
      new TextField({ name: 'mae', required: false, max: 0 }),
      new TextField({ name: 'mae_tel', required: false, max: 0 }),
      new TextField({ name: 'pai', required: false, max: 0 }),
      new TextField({ name: 'pai_tel', required: false, max: 0 }),
      new TextField({ name: 'observacoes', required: false, max: 0 }),
      new TextField({ name: 'data_cancelamento', required: false, max: 0 }),
      new TextField({ name: 'origem', required: false, max: 0 }),
    ])

    console.log(
      '0115: base_aux_matricula_2026 e base_aux_cancelamento criadas (regra null = só superusuário)',
    )
  },
  (app) => {
    // Rollback: apaga as bases auxiliares POR INTEIRO. É o caminho de saída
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
