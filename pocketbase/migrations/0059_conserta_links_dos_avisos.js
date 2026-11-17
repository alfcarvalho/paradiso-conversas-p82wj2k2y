// CONSERTA OS LINKS DOS AVISOS DA 0058.
//
// ERRO QUE EU COMETI NA 0058
//
// Criei três avisos no sino e dei a eles links que não funcionam:
//
//   aviso da correção  → /configuracoes  ... existe, mas está sob a guarda de
//                        DIREÇÃO. A secretaria clica, é barrada e cai em outra
//                        tela. Link que expulsa quem o recebe é pior que
//                        nenhum link: a pessoa conclui que o aviso é inválido.
//
//   aviso da direção   → /funil          ... NÃO EXISTE. A rota do funil é
//                        /pipeline. Quem clicasse caía no 404.
//
// O aviso do atendimento estava certo (/whatsapp).
//
// Esta migration corrige o `link` dos avisos já criados, procurando por título.
// Não duplica nada: atualiza o registro que existe.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'

    // título → link certo
    const CORRECOES = [
      {
        titulo: 'Corrigido: a base de conhecimento informava horário de visita errado',
        // A secretaria não abre Configurações nem a Base de conhecimento (área
        // de Direção). O que ela PODE e PRECISA abrir é a Agenda de visitas —
        // e é exatamente lá que ela confere se um horário existe.
        link: '/agenda-visitas',
      },
      {
        titulo: 'Sua fila de hoje: responder, dar dono e não deixar esfriar',
        link: '/whatsapp',
      },
      {
        titulo: 'Quatro decisões travadas esperando você',
        // A rota /funil não existe; o funil é /pipeline.
        link: '/pipeline',
      },
    ]

    let atualizados = 0

    try {
      const vinculos = app.findRecordsByFilter(
        'team_members',
        'team = {:t} && status = "active"',
        '',
        200,
        0,
        { t: TEAM },
      )

      for (let v = 0; v < vinculos.length; v++) {
        const userId = vinculos[v].getString('user')
        if (!userId) continue

        let avisos = []
        try {
          avisos = app.findRecordsByFilter('notifications', 'user = {:u}', '-created', 300, 0, {
            u: userId,
          })
        } catch (_) {
          continue
        }

        for (let a = 0; a < avisos.length; a++) {
          const n = avisos[a]
          const titulo = n.getString('title')
          for (let c = 0; c < CORRECOES.length; c++) {
            if (titulo !== CORRECOES[c].titulo) continue
            if (n.getString('link') === CORRECOES[c].link) continue
            const antigo = n.getString('link')
            n.set('link', CORRECOES[c].link)
            try {
              app.save(n)
              atualizados++
              console.log('0059: link corrigido (' + antigo + ' → ' + CORRECOES[c].link + ')')
            } catch (errSave) {
              console.log('0059: falha ao salvar aviso: ' + errSave.message)
            }
          }
        }
      }
    } catch (err) {
      console.log('0059: falha: ' + err.message)
    }

    console.log('0059: concluído — ' + atualizados + ' link(s) de aviso corrigido(s)')
  },
  (app) => {
    // Voltar aos links quebrados não ajuda ninguém.
  },
)
