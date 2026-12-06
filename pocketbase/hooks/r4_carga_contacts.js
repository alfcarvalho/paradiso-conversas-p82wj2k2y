// ============================================================================
// R4 — CARGA DE CONTATOS (reconciliar contacts com o XLSX da escola) — R4e.
// ============================================================================
// ROTA ÚNICA: POST /backend/v1/r4/contacts/reconciliar — decide pelo campo
// "modo" do corpo: "analisar" (só leitura, nada grava) ou "executar".
// O XLSX é lido NO NAVEGADOR pelo card "Carga de contatos (R4)" em
// /configurações (SheetJS) e postado como JSON — a planilha NUNCA é embutida
// em código.
//
// R4e — EXTRAÇÃO DE TELEFONE CORRIGIDA (simétrica nos dois lados):
//   A análise anterior acusava 8 bloqueios; a escola provou que CON100
//   (banco ["99186091"] vs arquivo 99186091), CON231 (["83182099"] vs
//   83182099) e CON256 (["(61) 98163-7062"] vs 81637062) são falsos
//   negativos: phones do banco é um ARRAY de strings e o código antigo
//   comparava o valor como texto literal (colchetes e aspas). Agora banco e
//   arquivo passam pela MESMA função:
//     (a) se for array, juntar os elementos em uma string antes de tudo;
//     (b) remover todo caractere que não seja dígito;
//     (c) remover o DDI 55 quando existir;
//     (d) remover o nono dígito depois do DDD, simetricamente nos dois lados;
//     (e) comparar os ÚLTIMOS 8 dígitos (regra aprovada na R4d).
// R5C — Tarefas 1/2: TODO catch loga a exceção REAL (mensagem completa +
//   stack + etapa em curso, prefixo [R5C]) e devolve o detalhe ao cliente —
//   proibido engolir. O construtor new Record() só aceita objeto Collection:
//   com STRING trava a requisição na JSVM (500 sem stack, sem passar pelo
//   try/catch) — causa provável da morte no 1º contato da execução de 06/12
//   (a correção do 0.0.625 estava no repositório mas não publicada no ar).
//   A análise informa os formatos de telefone do banco (só dígitos /
//   formatado parênteses-hífen / vazio), quantos ficaram vazios após a
//   limpeza, o veredito dos bloqueios com telefone normalizado dos dois
//   lados e a classificação dos pares de telefone repetido no arquivo
//   (mesma pessoa em duas linhas / duas pessoas no mesmo número /
//   indeterminado). A TRAVA de telefone repetido continua: a linha repetida
//   só é parada DEPOIS de esgotar casamento por CPF, telefone e nome —
//   bloqueio impede gravação, não impede o casamento.
// ============================================================================

// ============================================================================
// R4Q — ESTADO EM TEMPO DE EXECUÇÃO + VERSÃO (GET /backend/v1/r4/contacts/estado)
// ============================================================================
// Em 05/12 (16:33–16:40) a escola rodou o card contra um hook ANTIGO em
// produção e o telefone do banco saiu como lixo ASCII ("91 34 54 49 57…") —
// a correção da leitura de phones (R4o) não tinha chegado ao ar e não havia
// como saber qual versão o servidor estava servindo. Este endpoint devolve:
//   • versao_hook / build_hash — a versão REALMENTE em execução (prova da
//     tarefa 1 da R4Q: lida em tempo de execução, não no repositório);
//   • contagens de estado: total de contacts, criados hoje (origem import) e
//     registros de historico de hoje — o autodate da coleção chama-se "data"
//     e NÃO existe campo created (consultas com sort=-created davam 400);
//   • prova_phones — o primeiro contato com telefone, lido do banco e
//     parseado pela rotina corrigida (ex.: 61999186091, nunca ASCII).
// O card só habilita o botão Confirmar com a versão correta em execução.
// ----------------------------------------------------------------------------
// R4Q — versão do hook em execução, reportada em tempo de execução na rota
// /estado e no resumo da análise/execução. Em linha de propósito: NÃO declarar
// esta constante no escopo top-level — a JSVM do PocketBase executa callbacks
// num pool separado e const top-level vira ReferenceError dentro do callback
// (erro de deploy "hook scoping"). Cada rota declara a sua cópia local.

routerAdd(
  'GET',
  '/backend/v1/r4/contacts/estado',
  (e) => {
    const VERSAO_HOOK = 'R5D 0.0.627'
    const BUILD_HASH = '0.0.627'
    const info = e.requestInfo()
    const auth = info.auth
    if (!auth || !auth.id) {
      return e.json(401, { success: false, error: 'Sessão ausente' })
    }
    let papel = ''
    let teamId = ''
    try {
      papel = auth.get('role') || ''
    } catch (_) {}
    try {
      teamId = auth.get('team') || ''
    } catch (_) {}
    if (papel !== 'admin' && papel !== 'superadmin') {
      return e.json(403, { success: false, error: 'Somente administrador.' })
    }

    const agora = new Date()
    // R6a — JANELA DO DIA EM UTC-3 (America/Sao_Paulo): o dia começa à meia-noite
    // local = 03:00 UTC. Subtrair 3h antes de extrair a data faz toISOString()
    // devolver o dia LOCAL corrente, e a janela do histórico vira [03:00Z, 03:00Z+1d).
    const TRES_HORAS_MS = 3 * 60 * 60 * 1000
    const diaHoje = new Date(agora.getTime() - TRES_HORAS_MS).toISOString().substring(0, 10)
    const amanha = new Date(agora.getTime() + 86400000 - TRES_HORAS_MS)
      .toISOString()
      .substring(0, 10)

    // Parser compacto de phones — MESMA regra da R4o/R5D (bytes ANTES do
    // branch de objeto). Copiado DENTRO do callback (helpers top-level não
    // sobrevivem ao deploy da JSVM) e sem registro de falhas: aqui é só a
    // prova de leitura do card.
    // R5D — ORDEM CORRIGIDA: um byte-slice da Goja responde typeof 'object',
    // então o teste de BYTES vem ANTES do branch de objeto — o ramo antigo
    // iterava chaves numéricas e devolvia cada byte, e o /estado exibia lixo
    // ASCII ("91 34 54 49 57…") na prova de leitura do card.
    const parseFone = (valor) => {
      let texto = ''
      if (valor === null || valor === undefined) texto = ''
      else if (typeof valor === 'string') texto = valor
      else if (typeof valor === 'number' || typeof valor === 'boolean') texto = String(valor)
      else if (Array.isArray(valor)) {
        const partes = []
        for (let i = 0; i < valor.length; i++) partes.push(String(valor[i] || ''))
        texto = partes.join(' ')
      } else if (
        valor &&
        typeof valor === 'object' &&
        typeof valor.length === 'number' &&
        valor.length > 0
      ) {
        // BYTES/array-like (byte-slice cru) — testado ANTES do branch de
        // objeto: juntar os códigos como caracteres e tentar parse abaixo.
        let s = ''
        let okBytes = true
        try {
          for (let i = 0; i < valor.length; i++) {
            const b = valor[i]
            if (typeof b !== 'number' || b < 0 || b > 255) {
              okBytes = false
              break
            }
            s += String.fromCharCode(b)
          }
        } catch (_) {
          okBytes = false
        }
        texto = okBytes ? s : String(valor)
      } else if (valor && typeof valor === 'object') {
        const partes = []
        for (const k in valor) {
          if (Object.prototype.hasOwnProperty.call(valor, k)) partes.push(String(valor[k] || ''))
        }
        texto = partes.join(' ')
      } else {
        texto = String(valor)
      }
      const aparado = String(texto).trim()
      if (
        aparado.length > 1 &&
        ((aparado.charAt(0) === '[' && aparado.charAt(aparado.length - 1) === ']') ||
          (aparado.charAt(0) === '"' && aparado.charAt(aparado.length - 1) === '"'))
      ) {
        try {
          const parsed = JSON.parse(aparado)
          if (Array.isArray(parsed)) {
            const partes = []
            for (let i = 0; i < parsed.length; i++) partes.push(String(parsed[i] || ''))
            return partes.join(' ')
          }
          if (parsed !== null && typeof parsed === 'object') {
            const partes = []
            for (const k in parsed) {
              if (Object.prototype.hasOwnProperty.call(parsed, k))
                partes.push(String(parsed[k] || ''))
            }
            return partes.join(' ')
          }
          return String(parsed)
        } catch (_) {}
      }
      return aparado
    }

    const bancos = $app.findRecordsByFilter(
      'contacts',
      'team = {:team} && deleted != true',
      '',
      5000,
      0,
      { team: teamId },
    )
    let criadosHoje = 0
    let criadosImportHoje = 0
    let prova = null
    for (let i = 0; i < bancos.length; i++) {
      const rec = bancos[i]
      let cr = ''
      try {
        cr = rec.get('created') || ''
      } catch (_) {}
      // R6a — mesmo fuso da janela do histórico: created é UTC; comparar com a
      // data em UTC-3 (dia local começa às 03:00Z). cr vem como
      // "YYYY-MM-DD HH:MM:SS.000Z" — trocar o espaço por T para o Date parsear.
      const crMs = Date.parse(String(cr).replace(' ', 'T'))
      if (
        !isNaN(crMs) &&
        new Date(crMs - TRES_HORAS_MS).toISOString().substring(0, 10) === diaHoje
      ) {
        criadosHoje++
        let origem = ''
        try {
          origem = rec.get('origin') || ''
        } catch (_) {}
        if (origem === 'import') criadosImportHoje++
      }
      if (!prova) {
        let phonesVal = null
        try {
          phonesVal = rec.get('phones')
        } catch (_) {}
        const textoBruto = parseFone(phonesVal)
        if (/[0-9]/.test(textoBruto)) {
          let nome = ''
          try {
            nome = rec.get('canonical_name') || ''
          } catch (_) {}
          prova = {
            id: rec.id,
            nome: String(nome),
            bruto: textoBruto,
            digitos: textoBruto.replace(/[^0-9]/g, ''),
          }
        }
      }
    }

    // historico: o campo de data chama-se "data" (NÃO existe "created")
    const histHoje = $app.findRecordsByFilter(
      'historico',
      'data >= {:dia} && data < {:amanha}',
      '-data',
      5000,
      0,
      {
        dia: diaHoje + ' 00:00:00.000Z',
        amanha: amanha + ' 00:00:00.000Z',
      },
    )
    let histImportHoje = 0
    for (let i = 0; i < histHoje.length; i++) {
      let origem = ''
      let colecao = ''
      try {
        origem = histHoje[i].get('origem') || ''
      } catch (_) {}
      try {
        colecao = histHoje[i].get('colecao') || ''
      } catch (_) {}
      if (origem === 'importacao' && colecao === 'contacts') histImportHoje++
    }

    console.log(
      '[R4Q] estado consultado — versao ' +
        VERSAO_HOOK +
        ' (build ' +
        BUILD_HASH +
        '), contacts ' +
        bancos.length +
        ', historico hoje ' +
        histHoje.length,
    )
    return e.json(200, {
      success: true,
      versao_hook: VERSAO_HOOK,
      build_hash: BUILD_HASH,
      total_contatos: bancos.length,
      criados_hoje: criadosHoje,
      criados_importacao_hoje: criadosImportHoje,
      historico_hoje: histHoje.length,
      historico_importacao_hoje: histImportHoje,
      data_servidor: agora.toISOString(),
      prova_phones: prova,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/r4/contacts/reconciliar',
  (e) => {
    // ------------------------- autorização: sessão admin -----------------
    const info = e.requestInfo()
    const auth = info.auth
    if (!auth || !auth.id) {
      return e.json(401, { success: false, error: 'Sessão ausente' })
    }
    let papel = ''
    let teamId = ''
    try {
      papel = auth.get('role') || ''
    } catch (_) {}
    try {
      teamId = auth.get('team') || ''
    } catch (_) {}
    if (papel !== 'admin' && papel !== 'superadmin') {
      return e.json(403, {
        success: false,
        error: 'Somente administrador pode rodar a reconciliação.',
      })
    }

    const corpo = info.body || {}
    const VERSAO_HOOK = 'R5D 0.0.627'
    const BUILD_HASH = '0.0.627'
    // R5C — etapa em curso, visível no catch-all: a cada operação de gravação
    // ela é atualizada; qualquer exceção sai com o contato/linha/campo exato.
    let etapaAtual = 'leitura do banco e casamento'
    const modo = corpo.modo === 'executar' ? 'executar' : 'analisar'
    const linhasEntrada = Array.isArray(corpo.linhas) ? corpo.linhas : []
    const usuario = String(corpo.usuario || 'admin')
    // R4Q — LOTES: a execução não pode depender de uma única requisição
    // longa (as duas execuções de 16:39/16:40 de 05/12 morreram com 500
    // após ~56s). Cada requisição grava UM lote de linhas do arquivo;
    // o card chama lote por lote, mostra o progresso e retoma do lote
    // que falhou. Na análise os campos são ignorados.
    // R5B — TAMANHO PADRÃO DO LOTE = 10 LINHAS: a métrica real de 05/12
    // (19:26, lote 1 de 40) provou ~140ms POR OPERAÇÃO DE GRAVAÇÃO, não por
    // contato — 9 campos/contato + historico campo a campo ≈ 10 gravações
    // por contato ⇒ lote 40 ≈ 400 operações ≈ 56s (teto do gateway). Lote
    // 10 ≈ ~56 operações ≈ 8s por requisição, longe do teto de 60s
    // (316 linhas ⇒ ~32 lotes). O card envia tamanho_lote=10 explícito;
    // o padrão abaixo só cobre payload sem o campo.
    let lote = parseInt(String(corpo.lote || ''), 10)
    if (!lote || lote < 1) lote = 1
    let tamanhoLote = parseInt(String(corpo.tamanho_lote || ''), 10)
    if (!tamanhoLote || tamanhoLote < 1 || tamanhoLote > 10) tamanhoLote = 10
    console.log('[R5C] reconciliar modo=' + modo + ' lote=' + lote + ' tamanho_lote=' + tamanhoLote)

    // ======================================================================
    // FUNÇÃO ÚNICA DE TELEFONE — aplicada simetricamente ao banco e ao
    // arquivo. (0) JSON cru → parse; (a) array → elementos de verdade;
    // (b) só dígitos; (c) tira DDI 55; (d) tira o nono dígito; (e) chave =
    // últimos 8 dígitos.
    //
    // R4o — CAUSA RAIZ PROVADA NA R4N: rec.get('phones') devolve os BYTES
    // CRUS do campo json (ou a string serializada), não o array de strings.
    // O código antigo fazia String(byte) = código ASCII ("91 34 54 49 57…"),
    // o teste de separador via o espaço e marcava TUDO como "formatado"
    // (406 formatado · 0 só dígitos) e a chave saía lixo tipo "57493493" —
    // a comparação por telefone NUNCA funcionou (os ~309 casamentos até hoje
    // vieram de CPF ou nome). Tratamento dos TRÊS formatos que a Goja pode
    // devolver:
    //   1. array real        → cada elemento é um valor de verdade;
    //   2. bytes/serializada → JSON.parse ANTES de qualquer coisa;
    //   3. string simples    → direto (é o caso do arquivo).
    // Parse falhou → valor usado como string e caso REGISTRADO em
    // parseFalhas — nunca produzir chave a partir de códigos ASCII.
    // ======================================================================
    const parseFalhas = []
    const lerPhonesJson = (valor) => {
      if (valor === null || valor === undefined) return []
      // R5D — ORDEM CORRIGIDA (causa raiz da rodada): em Goja, rec.get('phones')
      // devolve o BYTE-SLICE cru do campo json, e um byte-slice é "object" —
      // o branch `typeof === 'object'` que vinha ANTES capturava os bytes e
      // iterava chaves numéricas, devolvendo cada byte como elemento
      // ("913454495757..." vira "só dígitos" falso e chave ASCII). Ordem nova:
      // array real → BYTES primeiro → string/objeto → JSON.parse.
      if (Array.isArray(valor)) return valor
      if (typeof valor === 'string') return [valor]
      if (typeof valor === 'number' || typeof valor === 'boolean') return [String(valor)]
      // 1. BYTES (array-like de inteiros 0..255) — testado ANTES do branch de
      // objeto, porque o byte-slice da Goja também responde typeof 'object'.
      if (valor && typeof valor === 'object' && typeof valor.length === 'number') {
        const codigos = []
        let okBytes = valor.length > 0
        try {
          for (let i = 0; i < valor.length; i++) {
            const b = valor[i]
            if (typeof b !== 'number' || b < 0 || b > 255) {
              okBytes = false
              break
            }
            codigos.push(b)
          }
        } catch (_) {
          okBytes = false
        }
        if (okBytes) {
          let s = ''
          for (let i = 0; i < codigos.length; i++) s += String.fromCharCode(codigos[i])
          valor = s // texto serializado ("[...]"), tratado abaixo
        }
      }
      // 2. objeto json já interpretado pela Goja
      if (valor && typeof valor === 'object') {
        const partes = []
        for (const k in valor) {
          if (Object.prototype.hasOwnProperty.call(valor, k)) partes.push(valor[k])
        }
        return partes
      }
      // 3. texto serializado (a conversão de bytes acima recai aqui também):
      // se parece com JSON ("[...]" ou "\"...\""), JSON.parse ANTES de
      // qualquer coisa; parse falhou → valor como string e caso REGISTRADO
      // em parseFalhas — nunca produzir chave a partir de códigos ASCII.
      const aparado = String(valor).trim()
      if (aparado === '') return []
      const primeiro = aparado.charAt(0)
      const ultimo = aparado.charAt(aparado.length - 1)
      const pareceJson =
        (primeiro === '[' && ultimo === ']') || (primeiro === '"' && ultimo === '"')
      if (pareceJson) {
        try {
          const parsed = JSON.parse(aparado)
          if (Array.isArray(parsed)) return parsed
          if (parsed !== null && typeof parsed === 'object') {
            const partes = []
            for (const k in parsed) {
              if (Object.prototype.hasOwnProperty.call(parsed, k)) partes.push(parsed[k])
            }
            return partes
          }
          return [String(parsed)]
        } catch (_) {
          parseFalhas.push(
            'phones não é JSON válido: "' + aparado.substring(0, 80) + '" — usado como texto puro',
          )
        }
      }
      return [aparado]
    }

    const normalizarTelefone = (valor) => {
      const elementosBrutos = lerPhonesJson(valor)
      const partes = []
      for (let i = 0; i < elementosBrutos.length; i++) {
        const v = elementosBrutos[i]
        if (v !== null && v !== undefined) partes.push(String(v))
      }
      const antes = partes.join(' ').trim()
      // (b) só dígitos
      let digitos = antes.replace(/[^0-9]/g, '')
      // (c) DDI 55 no começo (DDD2+fone8/9 → mínimo 12 dígitos)
      if (digitos.length >= 12 && digitos.substring(0, 2) === '55') {
        digitos = digitos.substring(2)
      }
      // (d) nono dígito: 11 dígitos (DDD + 9XXXXXXXX) → remove o 9
      if (digitos.length === 11 && digitos.charAt(2) === '9') {
        digitos = digitos.substring(0, 2) + digitos.substring(3)
      }
      // (e) chave = últimos 8 dígitos (número assinante)
      const chave = digitos.length >= 8 ? digitos.substring(digitos.length - 8) : digitos
      // classe de formato do valor ORIGINAL (para a telemetria da análise) —
      // R4o: por ELEMENTO do array, não sobre a junção (o espaço entre dois
      // números do array não é "formatado").
      let formato = 'vazio'
      if (antes !== '') {
        const elementos = partes.length > 0 ? partes : [antes]
        let algumDigito = false
        let algumSeparador = false
        for (let i = 0; i < elementos.length; i++) {
          const el = String(elementos[i] || '').trim()
          if (!el) continue
          if (/[0-9]/.test(el)) algumDigito = true
          if (/[()\-.\s+]/.test(el)) algumSeparador = true
        }
        if (!algumDigito) formato = 'vazio'
        else if (algumSeparador) formato = 'formatado'
        else formato = 'so_digitos'
      }
      return { digitos: digitos, chave: chave, formato: formato, bruto: antes }
    }

    const nomeChave = (n) =>
      String(n || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    const cpfChave = (c) => {
      const d = String(c || '').replace(/[^0-9]/g, '')
      return d.length >= 11 ? d.substring(d.length - 11) : d
    }

    const codigoDaLinha = (l, i) => String(l.codigo || l.id_provisorio || 'L' + (i + 1))
    const nomeDaLinha = (l) => String(l.nome_completo || l.nome || '')
    const telefoneDaLinha = (l) => {
      if (l.telefone !== undefined && l.telefone !== null && String(l.telefone) !== '')
        return l.telefone
      if (l.telefone_1 !== undefined && l.telefone_1 !== null && String(l.telefone_1) !== '')
        return l.telefone_1
      if (l.telefone_2 !== undefined && l.telefone_2 !== null && String(l.telefone_2) !== '')
        return l.telefone_2
      return ''
    }

    // R4h — DÍGITOS PARA GRAVAR: mantém DDD e nono dígito como estão na célula
    // (ex.: "(61) 98472-1448" → "61984721448"); só remove DDI 55 quando o
    // número tem mais de 11 dígitos e começa com 55. DIFERENTE da chave de
    // casamento (últimos 8 dígitos): o que vai para o banco é o telefone
    // completo, legível, sem inventar dígito.
    // R4o — CAMINHO DE ESCRITA LIMPO, conferido linha a linha: digitosGravacao
    // é chamada SOMENTE com o valor da linha do ARQUIVO (telefoneDaLinha →
    // string simples da célula, ex. "(61) 99918-6091"), na criação
    // (linha 651) e na atualização (linha 713). NUNCA é chamada com
    // rec.get('phones') do banco — a leitura do banco na escrita serve só
    // para o historico (valor_anterior). Por isso a escrita NUNCA gravou
    // lixo ASCII: o bug dos bytes existia só na leitura (casamento e
    // telemetria), corrigida acima.
    const digitosGravacao = (valor) => {
      let d = ''
      if (Array.isArray(valor)) {
        const partes = []
        for (let i = 0; i < valor.length; i++) partes.push(String(valor[i] || ''))
        d = partes.join(' ')
      } else {
        d = String(valor || '')
      }
      d = d.replace(/[^0-9]/g, '')
      if (d.length > 11 && d.substring(0, 2) === '55') d = d.substring(2)
      return d
    }

    // ------------------------- leitura do banco (SÓ LEITURA na análise) --
    const bancos = $app.findRecordsByFilter('contacts', 'team = {:team}', '-created', 5000, 0, {
      team: teamId,
    })
    const totalBanco = bancos.length

    // ------------------- telemetria: formatos de telefone no banco -------
    const formatosBanco = { so_digitos: 0, formatado: 0, vazio: 0 }
    const fonePorId = {}
    for (let i = 0; i < bancos.length; i++) {
      const rec = bancos[i]
      let phonesVal = null
      try {
        phonesVal = rec.get('phones')
      } catch (_) {}
      const norm = normalizarTelefone(phonesVal)
      formatosBanco[norm.formato] = (formatosBanco[norm.formato] || 0) + 1
      let nome = ''
      try {
        nome = rec.get('canonical_name') || ''
      } catch (_) {}
      let cpf = ''
      try {
        cpf = rec.get('cpf') || ''
      } catch (_) {}
      fonePorId[rec.id] = {
        id: rec.id,
        nome: String(nome),
        cpf: cpfChave(cpf),
        bruto: norm.bruto,
        digitos: norm.digitos,
        chave: norm.chave,
        formato: norm.formato,
      }
    }
    const vaziosPosLimpeza = (() => {
      let n = 0
      for (const id in fonePorId) {
        if (fonePorId[id].formato !== 'vazio' && fonePorId[id].digitos === '') n++
      }
      return n
    })()

    // ------------------------- índices do banco ---------------------------
    const porChaveFone = {}
    const porCpf = {}
    const porNome = {}
    for (const id in fonePorId) {
      const tb = fonePorId[id]
      if (tb.chave) (porChaveFone[tb.chave] = porChaveFone[tb.chave] || []).push(id)
      if (tb.cpf) (porCpf[tb.cpf] = porCpf[tb.cpf] || []).push(id)
      const nk = nomeChave(tb.nome)
      if (nk) (porNome[nk] = porNome[nk] || []).push(id)
    }

    // ------------------------- processar o arquivo -----------------------
    const pares = [] // linhas casadas (serão atualizações)
    const criacoes = [] // linhas sem par (serão criações na execução)
    const divergencias = [] // telefone casa com vários contatos do banco
    const bloqueios = [] // trava de gravação (telefone repetido etc.)
    const paresRepetidos = [] // classificação dos telefones repetidos no arquivo
    const semParBanco = [] // contatos do banco sem linha correspondente

    // pré-passo: telefones repetidos DENTRO do arquivo (classificação R4e)
    const linhasPorChave = {}
    for (let i = 0; i < linhasEntrada.length; i++) {
      const l = linhasEntrada[i]
      const nt = normalizarTelefone(telefoneDaLinha(l))
      if (!nt.chave) continue
      ;(linhasPorChave[nt.chave] = linhasPorChave[nt.chave] || []).push({
        linha: codigoDaLinha(l, i),
        nome: nomeDaLinha(l),
      })
    }
    for (const chave in linhasPorChave) {
      const grupo = linhasPorChave[chave]
      if (grupo.length < 2) continue
      const nomesDistintos = {}
      for (let g = 0; g < grupo.length; g++) nomesDistintos[nomeChave(grupo[g].nome)] = true
      const quantosNomes = Object.keys(nomesDistintos).length
      const classificacao =
        quantosNomes <= 1 ? 'mesma_pessoa_duas_linhas' : 'duas_pessoas_mesmo_numero'
      paresRepetidos.push({
        chave: chave,
        linhas: grupo,
        nomes: grupo.map((g) => g.nome),
        classificacao: classificacao,
      })
    }

    const usadosFone = {}
    const usadosCpf = {}
    const usadosNome = {}
    const ambiguoPorLinha = {}

    // ------------------------- motor de casamento -------------------------
    for (let i = 0; i < linhasEntrada.length; i++) {
      const l = linhasEntrada[i]
      const lk = codigoDaLinha(l, i)
      const nf = normalizarTelefone(telefoneDaLinha(l))
      const nomeF = nomeChave(nomeDaLinha(l))
      const cpfF = cpfChave(String(l.cpf || ''))

      let casadoPor = ''
      let alvoId = ''

      // 1) CPF
      if (cpfF && porCpf[cpfF] && porCpf[cpfF].length === 1 && !usadosCpf[porCpf[cpfF][0]]) {
        casadoPor = 'cpf'
        alvoId = porCpf[cpfF][0]
        usadosCpf[alvoId] = lk
      }
      // 2) TELEFONE — função nova, simétrica
      if (!casadoPor && nf.chave && porChaveFone[nf.chave]) {
        const cands = []
        const todos = porChaveFone[nf.chave]
        for (let c = 0; c < todos.length; c++) {
          if (!usadosFone[todos[c]]) cands.push(todos[c])
        }
        if (cands.length === 1) {
          casadoPor = 'telefone'
          alvoId = cands[0]
          usadosFone[alvoId] = lk
        } else if (cands.length > 1) {
          // o telefone casa com VÁRIOS contatos do banco: o telefone não
          // decide — deixa o NOME tentar (bloqueio só se o nome falhar;
          // a trava de gravação não é alterada nesta rodada). Guardado à
          // parte: "divergencias" fica só para divergência de DOMÍNIO.
          const nomesBanco = []
          for (let c = 0; c < cands.length; c++) nomesBanco.push(fonePorId[cands[c]].nome)
          ambiguoPorLinha[lk] = { ids: cands, nomes: nomesBanco, telefone: nf.digitos }
        }
      }
      // 3) NOME — esgota CPF → telefone → nome ANTES de qualquer bloqueio
      if (
        !casadoPor &&
        nomeF &&
        porNome[nomeF] &&
        porNome[nomeF].length === 1 &&
        !usadosNome[porNome[nomeF][0]]
      ) {
        casadoPor = 'nome'
        alvoId = porNome[nomeF][0]
        usadosNome[alvoId] = lk
      }

      if (casadoPor) {
        const tb = fonePorId[alvoId]
        pares.push({
          linha: lk,
          contato_id: alvoId,
          nome_arquivo: nomeDaLinha(l),
          nome_banco: tb.nome,
          casou_por: casadoPor,
          telefone_arquivo: nf.digitos,
          telefone_banco_bruto: tb.bruto,
          telefone_banco: tb.digitos,
          formato_banco: tb.formato,
        })
        continue
      }

      // ---------------- sem casamento: trava e criação ------------------
      // TRAVA (inalterada): telefone do arquivo aparece em 2+ linhas do
      // arquivo e a linha não casou por CPF, telefone nem nome → parada,
      // NADA criado. A classificação do par sai em pares_repetidos.
      if (nf.chave && linhasPorChave[nf.chave] && linhasPorChave[nf.chave].length > 1) {
        const grupo = linhasPorChave[nf.chave]
        let classPar = 'indeterminado'
        for (let pr = 0; pr < paresRepetidos.length; pr++) {
          if (paresRepetidos[pr].chave === nf.chave) classPar = paresRepetidos[pr].classificacao
        }
        bloqueios.push({
          linha: lk,
          tipo: 'telefone_repetido_no_arquivo',
          nome: nomeDaLinha(l),
          telefone: nf.digitos,
          outra_linha: grupo.map((g) => g.linha).join(', '),
          nomes_conflitantes: grupo.map((g) => g.nome),
          classificacao: classPar,
          detalhe:
            'Telefone ' +
            nf.digitos +
            ' aparece nas linhas ' +
            grupo.map((g) => g.linha).join(', ') +
            ' (' +
            grupo.map((g) => g.nome).join(' / ') +
            ') e a linha não casou por CPF, telefone nem nome — gravação bloqueada.',
        })
        continue
      }
      // telefone casa com vários contatos do banco e o nome não resolveu
      if (ambiguoPorLinha[lk]) {
        const amb = ambiguoPorLinha[lk]
        bloqueios.push({
          linha: lk,
          tipo: 'telefone_casa_com_varios_banco',
          nome: nomeDaLinha(l),
          telefone: amb.telefone,
          outra_linha: '',
          nomes_conflitantes: amb.nomes,
          classificacao: '',
          detalhe:
            'Telefone ' +
            amb.telefone +
            ' casa com os contatos ' +
            amb.nomes.join(' / ') +
            ' (' +
            amb.ids.join(', ') +
            ') e o nome não resolveu — gravação bloqueada.',
        })
        continue
      }
      // R4o — motivo nominal da criação (por qual critério falhou o casamento)
      const motivosCriacao = []
      if (!cpfF) motivosCriacao.push('sem CPF')
      if (!nf.chave) motivosCriacao.push('sem telefone')
      if (!nomeF) motivosCriacao.push('sem nome')
      if (!motivosCriacao.length) motivosCriacao.push('não casou por CPF, telefone nem nome')
      criacoes.push({
        linha: lk,
        indice: i,
        nome_arquivo: nomeDaLinha(l),
        telefone_arquivo: nf.digitos,
        motivos: motivosCriacao.join(', '),
      })
    }

    // ------------------------- sem par no banco (nominal) ----------------
    const casadosNoBanco = {}
    for (let p = 0; p < pares.length; p++) casadosNoBanco[pares[p].contato_id] = true
    for (const id in fonePorId) {
      if (!casadosNoBanco[id]) {
        semParBanco.push({ id: id, nome: fonePorId[id].nome, telefone: fonePorId[id].digitos })
      }
    }

    // ------------------------- veredito dos casos da escola --------------
    // CON100, CON231 e CON256 (prova da escola): devem casar POR TELEFONE.
    const codigosProva = ['CON100', 'CON231', 'CON256']
    const casosEscola = []
    for (let ci = 0; ci < codigosProva.length; ci++) {
      const cod = codigosProva[ci]
      let achou = null
      for (let p = 0; p < pares.length; p++) {
        if (String(pares[p].linha).toUpperCase() === cod) {
          achou = pares[p]
          break
        }
      }
      // R5C — Tarefa 3: veredito SEMPRE do servidor, com o critério REAL do
      // casamento (antes era 'telefone' hardcoded, mesmo casando por nome —
      // rótulo falso com placar telefone 0) e valores legíveis — nunca o
      // bruto cru do banco, que pode sair como lixo ASCII.
      if (achou) {
        const crit = achou.casou_por || ''
        let detalhe = 'casou por ' + (crit || 'critério indefinido') + ' (veredito do servidor)'
        if (crit === 'telefone') {
          detalhe =
            'casou por telefone (veredito do servidor) — chave casada: últimos 8 dígitos; arquivo ' +
            achou.telefone_arquivo +
            ' = banco ' +
            achou.telefone_banco
        } else if (crit === 'cpf') {
          detalhe = 'casou por CPF (veredito do servidor) — critério real do casamento.'
        } else if (crit === 'nome') {
          detalhe =
            'casou por nome (veredito do servidor) — arquivo ' +
            achou.telefone_arquivo +
            ' / banco ' +
            achou.telefone_banco
        }
        casosEscola.push({
          id_provisorio: cod,
          nome: achou.nome_arquivo,
          contato_banco: achou.contato_id,
          rotulo_banco: achou.nome_banco,
          status: 'a_atualizar',
          criterio: crit,
          detalhe: detalhe,
        })
        continue
      }
      let bloqueio = null
      for (let b = 0; b < bloqueios.length; b++) {
        if (String(bloqueios[b].linha).toUpperCase() === cod) {
          bloqueio = bloqueios[b]
          break
        }
      }
      if (bloqueio) {
        casosEscola.push({
          id_provisorio: cod,
          nome: bloqueio.nome,
          contato_banco: '',
          rotulo_banco: '',
          status: 'bloqueado',
          criterio: '',
          detalhe: bloqueio.detalhe,
        })
        continue
      }
      // R4o — TERCEIRO RAMO: criação. Antes o caso que caía na criação sumia
      // do bloco em silêncio (não havia ramo para criacoes); agora aparece
      // com o motivo (sem CPF / sem telefone / sem nome) e TRAVA a execução
      // automaticamente — regra da escola: CON100/CON231 nunca são criação.
      let criacao = null
      for (let c = 0; c < criacoes.length; c++) {
        if (String(criacoes[c].linha).toUpperCase() === cod) {
          criacao = criacoes[c]
          break
        }
      }
      if (criacao) {
        casosEscola.push({
          id_provisorio: cod,
          nome: criacao.nome_arquivo,
          contato_banco: '',
          rotulo_banco: '',
          status: 'a_criar',
          criterio: '',
          detalhe:
            'caiu na criação — NÃO EXECUTAR (motivo: ' +
            (criacao.motivos || 'não casou por CPF, telefone nem nome') +
            ')',
        })
        continue
      }
      // R4o — código não encontrado em NENHUM grupo (pares/bloqueios/criações):
      // divergência de arquivo (o código mudou no v9?) — nunca silêncio;
      // trata como criação indevida e trava a execução por segurança.
      casosEscola.push({
        id_provisorio: cod,
        nome: '',
        contato_banco: '',
        rotulo_banco: '',
        status: 'a_criar',
        criterio: '',
        detalhe:
          'código não encontrado em pares, bloqueios nem criações — verificar o arquivo; execução travada por segurança.',
      })
    }

    // R5D — LOG DE PROVA no servidor: veredito de cada caso da escola, SEM
    // dado pessoal (id do contato e critério, nunca telefone/nome/CPF).
    for (let c = 0; c < casosEscola.length; c++) {
      console.log(
        '[R5D] caso ' +
          casosEscola[c].id_provisorio +
          ' status=' +
          casosEscola[c].status +
          ' criterio=' +
          (casosEscola[c].criterio || '-') +
          ' contato=' +
          (casosEscola[c].contato_banco || '-'),
      )
    }

    // R4o — TRAVA AUTOMÁTICA de execução (mesma trava da divergência de
    // números): caso da escola com status 'a_criar' ou 'bloqueado' impede a
    // escrita inteira. Motivo nominal de cada caso que trava.
    let casosEscolaBloqueiam = false
    const motivosTrava = []
    for (let c = 0; c < casosEscola.length; c++) {
      const caso = casosEscola[c]
      if (caso.status === 'a_criar' || caso.status === 'bloqueado') {
        casosEscolaBloqueiam = true
        motivosTrava.push(
          caso.id_provisorio + ' (' + (caso.nome || 'sem nome') + '): ' + caso.detalhe,
        )
      }
    }

    // ------------------------- resumo ------------------------------------
    // R4h — conferências extras pedidas pela escola: linhas com CPF (11
    // dígitos), células de e-mail com mais de um @ e bloqueios de telefone
    // repetido (devem ser zero).
    let linhasComCpf = 0
    let emailsMultiArroba = 0
    for (let i = 0; i < linhasEntrada.length; i++) {
      const l = linhasEntrada[i]
      if (cpfChave(String(l.cpf || '')).length === 11) linhasComCpf++
      const arrobas = (v) => String(v || '').split('@').length - 1
      if (arrobas(l.email) > 1 || arrobas(l.email_2) > 1) emailsMultiArroba++
    }
    let bloqueiosFone = 0
    for (let b = 0; b < bloqueios.length; b++) {
      if (bloqueios[b].tipo === 'telefone_repetido_no_arquivo') bloqueiosFone++
    }

    const resumo = {
      linhas_arquivo: linhasEntrada.length,
      total_contatos_banco: totalBanco,
      atualizar: pares.length,
      criar: criacoes.length,
      sem_par_banco: semParBanco.length,
      bloqueios: bloqueios.length,
      bloqueios_telefone_repetido: bloqueiosFone,
      linhas_com_cpf: linhasComCpf,
      emails_multi_arroba: emailsMultiArroba,
      pares_repetidos: paresRepetidos.length,
      formatos_telefone_banco: formatosBanco,
      vazios_pos_limpeza: vaziosPosLimpeza,
    }

    // ------------------------- conferência com a previsão da escola ------
    // R4h — previsão da escola (números de resumo da rodada, NÃO linhas da
    // planilha): 316 linhas, 406 contatos no banco, 0 bloqueios de telefone
    // repetido, 189 linhas com CPF, 5 nomes na lista de criação, e-mail com
    // no máximo um @ por célula. Se a análise sair fora, o campo explica
    // onde a diferença está.
    const previsao = { banco: 406, linhas: 316, com_cpf: 189, bloqueios_fone: 0, criar: 5 }
    const conferenciaPrevisao = []
    const cmp = (rotulo, obtido, esperado) => {
      if (obtido !== esperado) {
        conferenciaPrevisao.push(
          rotulo +
            ': análise=' +
            obtido +
            ', previsão da escola=' +
            esperado +
            ' (diferença ' +
            (obtido - esperado) +
            ')',
        )
      }
    }
    cmp('Linhas do arquivo', resumo.linhas_arquivo, previsao.linhas)
    cmp('Contatos no banco', resumo.total_contatos_banco, previsao.banco)
    cmp('Linhas com CPF (11 dígitos)', linhasComCpf, previsao.com_cpf)
    if (emailsMultiArroba !== 0) {
      conferenciaPrevisao.push(
        'E-mails com mais de um @ na célula: ' + emailsMultiArroba + ' (esperado 0)',
      )
    }
    if (bloqueiosFone !== previsao.bloqueios_fone) {
      conferenciaPrevisao.push(
        'Bloqueios de telefone repetido: ' +
          bloqueiosFone +
          ' (esperado ' +
          previsao.bloqueios_fone +
          ')',
      )
    }
    // R4h — os 5 nomes de criação esperados pela escola NESTA rodada (nomes de
    // CONFERÊNCIA informados no pedido, não linhas da planilha): a lista de
    // criação da análise precisa ser exatamente estes 5.
    const nomesCriacaoEsperados = [
      'Andreia Miranda Chepalich',
      'Daniel Marcus Ribeiro',
      'Guilherme Ribeiro Jeziorny',
      'Osmar Bernardes Junior',
      'Rhandyson Clynt Dantas Matos',
    ]
    const nomesCriadosOrdenados = criacoes.map((c) => nomeChave(c.nome_arquivo)).sort()
    const esperadosOrdenados = nomesCriacaoEsperados.map(nomeChave).sort()
    if (JSON.stringify(nomesCriadosOrdenados) !== JSON.stringify(esperadosOrdenados)) {
      conferenciaPrevisao.push(
        'Lista de criação diverge dos 5 nomes esperados pela escola: análise=' +
          nomesCriadosOrdenados.join(' | ') +
          ' — esperado=' +
          esperadosOrdenados.join(' | '),
      )
    }
    resumo.conferencia_previsao = conferenciaPrevisao
    resumo.previsao_escola = previsao
    resumo.criacao_esperada_nomes = nomesCriacaoEsperados
    resumo.versao_hook = VERSAO_HOOK
    resumo.build_hash = BUILD_HASH
    resumo.phones_parse_falhas = parseFalhas.length
    resumo.casos_escola_trava = casosEscolaBloqueiam
    resumo.casos_escola_trava_motivos = motivosTrava

    if (modo === 'analisar') {
      return e.json(200, {
        success: true,
        modo: modo,
        versao_hook: VERSAO_HOOK,
        build_hash: BUILD_HASH,
        resumo: resumo,
        total_linhas: linhasEntrada.length,
        total_contatos_banco: totalBanco,
        atualizados: pares.length,
        criados: criacoes.length,
        sem_par: semParBanco.length,
        bloqueante: bloqueios.length > 0,
        pares: pares,
        pares_por_criterio: (() => {
          const cont = { cpf: 0, telefone: 0, nome: 0 }
          for (let p = 0; p < pares.length; p++)
            cont[pares[p].casou_por] = (cont[pares[p].casou_por] || 0) + 1
          return cont
        })(),
        regra_nova: pares.filter((p) => p.casou_por === 'telefone'),
        casos_escola: casosEscola,
        bloqueios: bloqueios,
        colisoes: [],
        divergencias: divergencias,
        criados_lista: criacoes,
        sem_par_lista: semParBanco.map((s) => ({
          id: s.id,
          nome: s.nome,
          telefone: s.telefone,
          criado_em: '',
        })),
        pares_repetidos: paresRepetidos,
        formatos_telefone_banco: formatosBanco,
        vazios_pos_limpeza: vaziosPosLimpeza,
        phones_parse_falhas: parseFalhas,
        casos_escola_trava: casosEscolaBloqueiam,
        casos_escola_trava_motivos: motivosTrava,
        sem_par_nomes: [],
        erros: [],
        aviso: 'Modo analisar — NADA foi gravado no banco.',
      })
    }

    // ======================================================================
    // MODO EXECUTAR — escrita (só após confirmação do usuário e backup
    // pré-escrita gerado pela escola). Campos escritos: categorias,
    // vinculo_familiar, cpf, telefone (phones, json array), email, email_2,
    // sexo, nivel_cadastro, notes. telefone_2 NUNCA é escrito (vazio no
    // arquivo, não existe na origem). Linhas bloqueadas NÃO gravam. Nunca
    // mescla nem exclui contato.
    // R4o — TRAVA AUTOMÁTICA: caso da escola caindo na criação (a_criar) ou
    // em bloqueio impede a escrita inteira — a escola definiu CON100/CON231
    // como "atualizar por telefone, nunca criar". Igual à divergência de
    // números: se entrar aqui, NADA é gravado e o relatório explica.
    // ======================================================================
    // R5C — Tarefa 1: catch-all da EXECUÇÃO. Qualquer exceção que escape aos
    // try/catch internos (ex.: pânico do construtor/coleção na JSVM) volta ao
    // cliente com a etapa em curso — nunca mais "Something went wrong" sem
    // detalhe. LGPD: nada de CPF/telefone completo no log nem na resposta.
    // ======================================================================
    try {
      if (casosEscolaBloqueiam) {
        return e.json(409, {
          success: false,
          modo: modo,
          bloqueante: true,
          casos_escola_bloqueiam_execucao: true,
          casos_escola_trava: motivosTrava,
          casos_escola: casosEscola,
          erros: ['Execução bloqueada: caso da escola caiu na criação ou em bloqueio.'],
          aviso:
            'Execução NÃO realizada — NADA foi gravado. Resolva os casos marcados antes de executar.',
        })
      }
      // R4Q — janela do lote: só as linhas [inicioLote, fimLote) do arquivo
      // gravam NESTA requisição. total_lotes é calculado também aqui para o
      // log e para a resposta (o card recalcula do tamanho do arquivo).
      const totalLotes = Math.max(1, Math.ceil(linhasEntrada.length / tamanhoLote))
      const inicioLote = (lote - 1) * tamanhoLote
      const fimLote = Math.min(linhasEntrada.length, lote * tamanhoLote)
      const tempoLote0 = new Date().getTime()
      // R5B — INÍCIO do lote com a janela de linhas (prova do dimensionamento:
      // 10 linhas ≈ ~10 saves de contato + ~80 de historico ≈ 8s << 60s).
      console.log(
        '[R5C] lote ' +
          lote +
          '/' +
          totalLotes +
          ' INÍCIO — linhas ' +
          inicioLote +
          '..' +
          (fimLote - 1) +
          ' de ' +
          linhasEntrada.length,
      )
      let atualizados = 0
      let atualizadosLote = 0
      let criadosLote = 0
      let histLote = 0
      let errosLote = 0
      const erros = []
      const camposLinha = (l) => ({
        categorias: String(l.categorias || ''),
        vinculo_familiar: String(l.vinculo_familiar || ''),
        cpf: String(l.cpf || ''),
        email: String(l.email || ''),
        email_2: String(l.email_2 || ''),
        sexo: String(l.sexo || ''),
        nivel_cadastro: 'completo',
        notes: String(l.observacoes || ''),
      })
      const valoresVigentes = {
        categorias: [
          'responsavel_familiar',
          'colaborador',
          'fornecedor',
          'interessado',
          'parceiro',
          'ex_aluno',
          'outro',
        ],
        vinculo_familiar: [
          'mae',
          'pai',
          'avo',
          'avo_materno',
          'tio',
          'tia',
          'responsavel_legal',
          'outro',
        ],
        sexo: ['M', 'F'],
        nivel_cadastro: ['simples', 'completo'],
      }

      const porLinha = {}
      for (let p = 0; p < pares.length; p++) porLinha[pares[p].linha] = pares[p]

      // CRIAÇÕES — linhas sem par no banco viram contato novo (nunca mescla).
      let criados = 0
      const nomesCriadosNesteLote = {}
      for (let c = 0; c < criacoes.length; c++) {
        const cr = criacoes[c]
        // R4Q — lote: criação só na janela deste lote
        if (cr.indice < inicioLote || cr.indice >= fimLote) continue
        let linhaOriginal = null
        for (let i = 0; i < linhasEntrada.length; i++) {
          if (codigoDaLinha(linhasEntrada[i], i) === cr.linha) {
            linhaOriginal = linhasEntrada[i]
            break
          }
        }
        if (!linhaOriginal) continue
        // R4Q — IDEMPOTÊNCIA: lote reexecutado não duplica contato. Se já
        // existe contato com o mesmo nome normalizado no banco (casamento por
        // nome passa a pegá-lo) ou se o nome já foi criado nesta requisição,
        // a criação é PULADA.
        const nomeCriacao = nomeChave(nomeDaLinha(linhaOriginal))
        if (
          (nomeCriacao && porNome[nomeCriacao] && porNome[nomeCriacao].length > 0) ||
          nomesCriadosNesteLote[nomeCriacao]
        ) {
          console.log('[R5B] linha ' + cr.linha + ' — criação pulada (idempotência: já existe)')
          continue
        }
        nomesCriadosNesteLote[nomeCriacao] = true
        etapaAtual = 'criando contato ' + cr.linha
        try {
          console.log(
            '[R5B] linha ' +
              cr.linha +
              ' índice ' +
              cr.indice +
              ' — CRIANDO contato (nome-chave sem LGPD: ' +
              nomeCriacao +
              ')',
          )
          // R5C — new Record('nome') com STRING trava a requisição neste JSVM
          // (500 em ~60ms, sem stack): o construtor exige o objeto Collection
          // (padrão provado em r4_backup_excluir.js, que grava historico ok).
          const rec = new Record($app.findCollectionByNameOrId('contacts'))
          rec.set('team', teamId)
          try {
            rec.set('origin', 'import')
          } catch (_) {}
          try {
            rec.set('canonical_name', nomeDaLinha(linhaOriginal))
          } catch (_) {}
          // R4h — criação já nasce com o telefone do arquivo (dígitos completos)
          const fone = digitosGravacao(telefoneDaLinha(linhaOriginal))
          if (fone) {
            try {
              rec.set('phones', [fone])
            } catch (_) {}
          }
          const dados = camposLinha(linhaOriginal)
          for (const campo in dados) {
            if (String(dados[campo] || '') === '') continue
            rec.set(campo, dados[campo])
          }
          $app.save(rec)
          criados++
          criadosLote++
          console.log('[R5B] linha ' + cr.linha + ' — contato CRIADO')
        } catch (errCri) {
          // R5C — Tarefa 1: exceção real com etapa, mensagem completa e stack.
          const msgCri = (errCri && errCri.message) || String(errCri)
          const stackCri = (errCri && errCri.stack) || ''
          erros.push(cr.linha + ' (' + cr.nome_arquivo + ') — etapa ' + etapaAtual + ': ' + msgCri)
          errosLote++
          console.error(
            '[R5C] ERRO criação ' +
              cr.linha +
              ' — etapa ' +
              etapaAtual +
              ': ' +
              msgCri +
              (stackCri ? ' | stack: ' + stackCri : ''),
          )
        }
      }

      for (let i = 0; i < linhasEntrada.length; i++) {
        const l = linhasEntrada[i]
        const lk = codigoDaLinha(l, i)
        const par = porLinha[lk]
        if (!par) continue // bloqueada ou criação: não grava nesta passada
        // R4Q — lote: só as linhas da janela deste lote gravam
        if (i < inicioLote || i >= fimLote) continue
        // R5B — INSTRUMENTAÇÃO DA EXECUÇÃO: uma linha por evento, prefixo
        // [R5B]. LGPD: SEM conteúdo de CPF/telefone — só o código da linha
        // (CONnnn), o índice e o ID do contato. A última linha antes de uma
        // falha nomeia o contato e a etapa em curso (os 500 de 05/12 não
        // tinham stack). A rota de análise NÃO passa por aqui (só execução).
        console.log(
          '[R5B] contato ' +
            (i + 1) +
            '/' +
            linhasEntrada.length +
            ' linha ' +
            lk +
            ' id ' +
            par.contato_id +
            ' casou_por=' +
            par.casou_por +
            ' — gravando 9 campos',
        )
        etapaAtual = 'contato ' + lk + ' — lendo registro do banco'
        try {
          const rec = $app.findRecordById('contacts', par.contato_id)
          const dados = camposLinha(l)
          let histLinha = 0
          for (const campo in dados) {
            const novo = dados[campo]
            const vigentes = valoresVigentes[campo]
            if (vigentes && novo !== '' && vigentes.indexOf(novo) === -1) {
              divergencias.push({
                id_provisorio: lk,
                nome: par.nome_arquivo,
                campo: campo,
                valor_origem: novo,
                valores_vigentes: vigentes.join(', '),
              })
              continue // NÃO acomoda: campo fora da lista vigente não grava
            }
            let anterior = ''
            try {
              anterior = rec.get(campo) || ''
            } catch (_) {}
            if (String(anterior) !== novo) {
              // R5C — rastro campo a campo: se a requisição morrer aqui (mesmo
              // em pânico que escape ao try/catch da JSVM), o log nomeia o
              // contato, a linha e o CAMPO exato em que morreu.
              etapaAtual = 'contato ' + lk + ' campo ' + campo + ' — gravando'
              console.log('[R5C] ' + etapaAtual)
              rec.set(campo, novo)
              const h = new Record($app.findCollectionByNameOrId('historico'))
              h.set('colecao', 'contacts')
              h.set('registro_id', rec.id)
              h.set('campo', campo)
              h.set('valor_anterior', String(anterior))
              h.set('valor_novo', novo)
              h.set('origem', 'importacao')
              h.set('usuario', usuario)
              $app.save(h)
              histLinha++
              histLote++
            }
          }
          // R4h/R4o — TELEFONE na escrita: contacts.phones é json ARRAY de
          // strings. O valor GRAVADO vem SEMPRE do ARQUIVO (digitosGravacao ←
          // telefoneDaLinha(l), célula simples tipo "(61) 99918-6091") — o
          // caminho de escrita NÃO usa a leitura do banco para decidir o valor.
          // R4o (decisão da escola): a gravação SUBSTITUI O ARRAY INTEIRO pelo
          // número completo do arquivo — os contatos com 2 telefones ficam com
          // 1. A leitura do banco (lerPhonesJson) serve SÓ para o historico
          // (valor_anterior) — e, se vier bytes/string crua, o parse evita lixo
          // ASCII no historico. Arquivo sem telefone NÃO toca em phones.
          const foneNovo = digitosGravacao(telefoneDaLinha(l))
          if (foneNovo) {
            let phonesBruto = null
            try {
              phonesBruto = rec.get('phones')
            } catch (_) {}
            const atual = lerPhonesJson(phonesBruto)
            const antesJson = JSON.stringify(atual)
            const novoJson = JSON.stringify([foneNovo])
            if (antesJson !== novoJson) {
              etapaAtual = 'contato ' + lk + ' campo phones — gravando'
              console.log('[R5C] ' + etapaAtual)
              rec.set('phones', [foneNovo])
              const h = new Record($app.findCollectionByNameOrId('historico'))
              h.set('colecao', 'contacts')
              h.set('registro_id', rec.id)
              h.set('campo', 'phones')
              h.set('valor_anterior', antesJson)
              h.set('valor_novo', novoJson)
              h.set('origem', 'importacao')
              h.set('usuario', usuario)
              $app.save(h)
              histLinha++
              histLote++
            }
          }
          $app.save(rec)
          atualizados++
          atualizadosLote++
          // R5B — após o save do contato: confirmado + quantos registros de
          // historico este contato criou (LGPD: sem CPF/telefone no log).
          console.log(
            '[R5B] contato ' +
              (i + 1) +
              ' confirmado — historico criado: ' +
              histLinha +
              ' registro(s)',
          )
        } catch (errEsc) {
          // R5C — Tarefa 1: NUNCA engolir. Mensagem completa + stack + etapa em
          // curso; o detalhe volta ao cliente dentro de erros[] da resposta.
          const msgEsc = (errEsc && errEsc.message) || String(errEsc)
          const stackEsc = (errEsc && errEsc.stack) || ''
          erros.push(lk + ' (' + par.nome_arquivo + ') — etapa ' + etapaAtual + ': ' + msgEsc)
          errosLote++
          console.error(
            '[R5C] ERRO gravação ' +
              lk +
              ' (' +
              par.nome_arquivo +
              ') — etapa ' +
              etapaAtual +
              ': ' +
              msgEsc +
              (stackEsc ? ' | stack: ' + stackEsc : ''),
          )
        }
      }
      const tempoLoteMs = new Date().getTime() - tempoLote0
      console.log(
        '[R5C] lote ' +
          lote +
          '/' +
          totalLotes +
          ' FIM em ' +
          tempoLoteMs +
          'ms — atualizados ' +
          atualizadosLote +
          ', criados ' +
          criadosLote +
          ', historico ' +
          histLote +
          ', erros ' +
          errosLote,
      )

      return e.json(200, {
        success: erros.length === 0,
        modo: modo,
        versao_hook: VERSAO_HOOK,
        build_hash: BUILD_HASH,
        lote: lote,
        tamanho_lote: tamanhoLote,
        total_lotes: totalLotes,
        contatos_no_lote: atualizadosLote + criadosLote,
        tempo_lote_ms: tempoLoteMs,
        lote_concluido: true,
        resumo: resumo,
        total_linhas: linhasEntrada.length,
        total_contatos_banco: totalBanco,
        atualizados: atualizados,
        criados: criados,
        sem_par: semParBanco.length,
        bloqueante: bloqueios.length > 0,
        bloqueios: bloqueios,
        colisoes: [],
        divergencias: divergencias,
        criados_lista: [],
        sem_par_lista: semParBanco.map((s) => ({
          id: s.id,
          nome: s.nome,
          telefone: s.telefone,
          criado_em: '',
        })),
        pares_repetidos: paresRepetidos,
        casos_escola: casosEscola,
        formatos_telefone_banco: formatosBanco,
        vazios_pos_limpeza: vaziosPosLimpeza,
        sem_par_nomes: [],
        erros: erros,
        etapa_erro: etapaAtual,
      })
    } catch (errFatal) {
      // R5C — Tarefa 1: exceção REAL com a etapa em curso, mensagem completa
      // e stack — proibido engolir. LGPD: nada de CPF/telefone completo.
      const msgFatal = (errFatal && errFatal.message) || String(errFatal)
      const stackFatal = (errFatal && errFatal.stack) || ''
      console.error(
        '[R5C] ERRO FATAL execução — etapa ' +
          etapaAtual +
          ': ' +
          msgFatal +
          (stackFatal ? ' | stack: ' + stackFatal : ''),
      )
      return e.json(500, {
        success: false,
        modo: 'executar',
        error: 'Erro na execução — etapa ' + etapaAtual + ': ' + msgFatal,
        message: 'Erro na execução — etapa ' + etapaAtual + ': ' + msgFatal,
        etapa: etapaAtual,
        erros: ['etapa ' + etapaAtual + ': ' + msgFatal],
      })
    }
  },
  $apis.requireAuth(),
)
