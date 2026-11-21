///
/// 0090 — Fase 3B: students ligada ao contato canônico.
///
/// 1) Campo novo `parent_contact` (relation → contacts) em students.
/// 2) Backfill idempotente: pai/mãe do registro casa com o contato existente
///    pela CHAVE DE TELEFONE normalizada (chaveTelefone — DDD + 8 dígitos,
///    ignora o 9 do celular e prefixo 55/zeros). Mesma regra de
///    src/lib/telefone.ts, do webhook e da migration 0088 — se mudar lá,
///    mudar aqui.
///
/// MEMÓRIA DE ESTA JSVM (padrão das migrations 0082/0086/0088):
/// - campo json chega como array de NÚMEROS (bytes UTF-8) → decodificar antes
///   de parsear;
/// - NÃO existe app.count — contagem é findRecordsByFilter(...).length;
/// - findFirstRecordByData é não-confiável — sempre findRecordsByFilter.
///
migrate(
  (app) => {
    const colecao = app.findCollectionByNameOrId('students')

    // ------------------------------------------------------------------
    // 1. Campo parent_contact (relation → contacts), se ainda não existe.
    //    Idempotente: rodar de novo não tenta recriar nem mexe em nada.
    // ------------------------------------------------------------------
    let temCampo = false
    try {
      colecao.fields.getByName('parent_contact')
      temCampo = true
    } catch (_) {
      temCampo = false
    }
    if (!temCampo) {
      const campo = new Field({
        type: 'relation',
        name: 'parent_contact',
        required: false,
        collectionId: app.findCollectionByNameOrId('contacts').id,
        maxSelect: 1,
      })
      colecao.fields.add(campo)
      app.save(colecao)
      console.log('0090: campo students.parent_contact criado.')
    }

    // ------------------------------------------------------------------
    // 2. Backfill — só roda quando o campo acabou de ser criado (1ª vez).
    // ------------------------------------------------------------------
    if (!temCampo) {
      // CÓPIA IDÊNTICA da regra de src/lib/telefone.ts (0088/0089).
      const chaveTelefone = (valor) => {
        let d = String(valor || '').replace(/\D/g, '')
        d = d.replace(/^0+/, '')
        if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2)
        if (d.length === 11 && d.charAt(2) === '9') d = d.slice(0, 2) + d.slice(3)
        return d
      }
      // Contato antigo gravado sem DDD (8 dígitos) casa pelos 8 últimos.
      const casaChave = (kc, k) =>
        !!kc && !!k && (kc === k || (kc.length === 8 && k.length >= 8 && k.slice(-8) === kc))

      const decodificarBytes = (v) => {
        if (v instanceof ArrayBuffer) return new TextDecoder('utf-8').decode(new Uint8Array(v))
        if (Array.isArray(v) && v.length > 0 && v.every((n) => typeof n === 'number'))
          return new TextDecoder('utf-8').decode(Uint8Array.from(v))
        return null
      }
      const lerJson = (v) => {
        if (v === null || v === undefined) return null
        if (typeof v === 'string') {
          try {
            return JSON.parse(v)
          } catch (_) {
            return null
          }
        }
        const txt = decodificarBytes(v)
        if (txt !== null) {
          try {
            return JSON.parse(txt)
          } catch (_) {
            return null
          }
        }
        return Array.isArray(v) ? v : null
      }

      // Índice: chave de telefone → contato (primeiro com deal vence; depois
      // qualquer). Um contato pode ter 2 telefones de chaves diferentes.
      const contatoPorChave = new Map()
      const contatos = app.findRecordsByFilter('contacts', '', '', 0, 0)
      for (const c of contatos) {
        const phones = lerJson(c.get('phones'))
        if (!Array.isArray(phones)) continue
        for (const tel of phones) {
          const k = chaveTelefone(tel)
          if (!k) continue
          if (!contatoPorChave.has(k)) contatoPorChave.set(k, c)
          // contatos antigos sem DDD (8 dígitos) ficam alcançáveis pelo final
          if (k.length > 8) {
            const k8 = k.slice(-8)
            if (!contatoPorChave.has(k8)) contatoPorChave.set(k8, c)
          }
        }
      }

      const alunos = app.findRecordsByFilter('students', '', '', 0, 0)
      let casados = 0
      let semContato = 0
      for (const s of alunos) {
        if (s.get('parent_contact')) continue
        const chaves = []
        for (const tel of [s.get('father_phone'), s.get('mother_phone')]) {
          const k = chaveTelefone(tel)
          if (k && !chaves.includes(k)) chaves.push(k)
        }
        let achou = null
        for (const k of chaves) {
          for (const [kc, contato] of contatoPorChave) {
            if (casaChave(kc, k)) {
              achou = contato
              break
            }
          }
          if (achou) break
        }
        if (achou) {
          s.set('parent_contact', achou.id)
          app.save(s)
          casados++
        } else {
          semContato++
        }
      }
      console.log(
        '0090: backfill fim — ' +
          casados +
          ' aluno(s) casado(s) por telefone, ' +
          semContato +
          ' sem contato correspondente, ' +
          alunos.length +
          ' alunos lidos.',
      )
    } else {
      console.log('0090: campo já existia — backfill ignorado (idempotente).')
    }
  },
  (app) => {
    // Reversão: remove o campo (idempotente se já removido).
    try {
      const colecao = app.findCollectionByNameOrId('students')
      colecao.fields.getByName('parent_contact')
      colecao.fields.removeByName('parent_contact')
      app.save(colecao)
    } catch (_) {
      // campo não existe — nada a fazer
    }
  },
)
