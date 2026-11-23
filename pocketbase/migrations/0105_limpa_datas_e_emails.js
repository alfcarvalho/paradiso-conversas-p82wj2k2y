/// 0105 — Limpeza de datas de nascimento + e-mails; campo contacts.emails.
///
/// Motivo (diretriz do usuário): dados de data/e-mail das cargas antigas não
/// são confiáveis (datas absurdas — ex. alunos de 1º ano nascidos em 2026 — e
/// a "Paula" com data de outra família/lead do site). Cruzamento automático de
/// datas por nome é PROIBIDO. E-mails: origem não confiável/sem distinção
/// pai-mãe; a carga futura (arquivos que o usuário enviará) grava em
/// contacts.emails — campo json criado aqui, VAZIO (nada é migrado agora).
///
/// [1/5] students.date_of_birth  → vazio (TODOS os registros)
/// [2/5] deal_children.birth_date → vazio
/// [3/5] deals.child_dob          → vazio
/// [4/5] students.family_email    → vazio; deals.contact_email → vazio
/// [5/5] campo contacts.emails (json, opcional) criado se não existir
///
/// Idempotente: limpar já-vazio é no-op (só grava registro com valor); rodar
/// 2× não muda nada. Limitações JSVM: leitura SEMPRE por findRecordsByFilter
/// (nunca SQL bruto, nunca filtro != ''), gravação por app.save.
///
/// NÃO mexe em: hook familia_relacoes, dedup por telefone, crons, pausa de
/// automações, motor do bot, editor do agente IA, bases de conhecimento, tags
/// automáticas, enrollments, permissões. Bases de apoio (birthdays etc.) não
/// são tocadas — a carga nova de aniversários/e-mails vem depois.

migrate(
  (app) => {
    // Busca TODOS os registros (sem filtro !='', que quebra na JSVM) e só
    // grava o que tem valor — 2ª execução não grava nada (idempotente).
    const LIMPAR = (colecao, campo) => {
      const recs = app.findRecordsByFilter(colecao, '', '', 50000, 0)
      let limpos = 0
      for (let i = 0; i < recs.length; i++) {
        const valor = recs[i].get(campo)
        if (valor === null || valor === undefined || valor === '') continue
        recs[i].set(campo, null)
        app.save(recs[i])
        limpos++
      }
      console.log('[0105] ' + colecao + '.' + campo + ': ' + limpos + ' registro(s) limpo(s).')
      return limpos
    }

    // [1-4] Datas e e-mails — só grava o que tem valor (2ª execução = 0 gravações).
    const d1 = LIMPAR('students', 'date_of_birth')
    const d2 = LIMPAR('deal_children', 'birth_date')
    const d3 = LIMPAR('deals', 'child_dob')
    const e1 = LIMPAR('students', 'family_email')
    const e2 = LIMPAR('deals', 'contact_email')

    // [5/5] Campo contacts.emails (json, opcional) — destino da carga futura.
    const contatos = app.findCollectionByNameOrId('contacts')
    let temEmails = false
    try {
      contatos.fields.getByName('emails')
      temEmails = true
    } catch (_) {
      temEmails = false
    }
    if (!temEmails) {
      const campo = new Field({ type: 'json', name: 'emails', required: false })
      contatos.fields.add(campo)
      app.save(contatos)
      console.log('[0105] campo contacts.emails (json) criado — vazio, aguardando carga futura.')
    } else {
      console.log('[0105] campo contacts.emails já existia — nada a fazer.')
    }

    console.log(
      '[0105] RESUMO: datas limpas students=' +
        d1 +
        ' deal_children=' +
        d2 +
        ' deals=' +
        d3 +
        ' | e-mails limpos students=' +
        e1 +
        ' deals=' +
        e2 +
        ' | idempotente: rodar de novo não muda nada.',
    )
  },
  (app) => {
    // Down: nada a reverter — os dados apagados eram não confiáveis (diretriz).
    console.log('[0105] down: no-op')
  },
)
