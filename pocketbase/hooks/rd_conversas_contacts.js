routerAdd(
  'GET',
  '/backend/v1/rd-conversas/contacts',
  (e) => {
    try {
      let token = ''
      try {
        token = $secrets.get('RD_CONVERSAS_TOKEN') || ''
      } catch (_) {}
      if (!token) token = $os.getenv('RD_CONVERSAS_TOKEN') || ''
      if (!token) {
        return e.json(400, {
          success: false,
          error: 'Token do RD Station Conversas não configurado no servidor (RD_CONVERSAS_TOKEN).',
          code: 'TOKEN_NOT_CONFIGURED',
        })
      }

      const headers = {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
      }

      // Fetch customers / contacts from RD Station Conversas (Tallos API)
      // Handles pagination across pages until all contacts or max limit (e.g. 1000) is reached.
      const contacts = []
      let page = 1
      const perPage = 100
      const maxPages = 20 // Safeguard: fetch up to 2000 contacts
      let hasMore = true
      let totalCount = 0

      while (hasMore && page <= maxPages) {
        let apiUrl =
          'https://api.tallos.com.br/v2/customers?page=' +
          page +
          '&per_page=' +
          perPage +
          '&limit=' +
          perPage

        let res
        try {
          res = $http.send({
            url: apiUrl,
            method: 'GET',
            headers: headers,
            timeout: 25,
          })
        } catch (httpErr) {
          console.log('Error requesting RD Conversas customers page ' + page + ':', httpErr.message)
          // If first page fails with network/endpoint error, fallback to /v2/contacts
          if (page === 1) {
            try {
              res = $http.send({
                url: 'https://api.tallos.com.br/v2/contacts?page=' + page + '&limit=' + perPage,
                method: 'GET',
                headers: headers,
                timeout: 25,
              })
            } catch (fallbackErr) {
              return e.json(502, {
                success: false,
                error: 'Não foi possível conectar à API do RD Station Conversas.',
                details: httpErr.message,
              })
            }
          } else {
            break
          }
        }

        if (res.statusCode === 401 || res.statusCode === 403) {
          return e.json(res.statusCode, {
            success: false,
            code: 'AUTH_ERROR',
            error: 'Token do RD Station Conversas inválido, expirado ou sem permissão.',
          })
        }

        if (res.statusCode < 200 || res.statusCode >= 300) {
          // If /v2/customers fails on page 1 with 404 or 400, try fallback /v2/contacts
          if (page === 1 && (res.statusCode === 404 || res.statusCode === 400)) {
            try {
              const fbRes = $http.send({
                url: 'https://api.tallos.com.br/v2/contacts?page=1&limit=' + perPage,
                method: 'GET',
                headers: headers,
                timeout: 25,
              })
              if (fbRes.statusCode >= 200 && fbRes.statusCode < 300) {
                res = fbRes
              } else {
                return e.json(res.statusCode, {
                  success: false,
                  error: 'API do RD Conversas respondeu com erro ' + res.statusCode,
                  details: res.raw || '',
                })
              }
            } catch (errFb) {
              return e.json(res.statusCode, {
                success: false,
                error: 'API do RD Conversas respondeu com erro ' + res.statusCode,
                details: res.raw || '',
              })
            }
          } else {
            console.log('RD Conversas responded with status', res.statusCode)
            break
          }
        }

        const data = res.json || {}
        let rawList = []

        if (Array.isArray(data)) {
          rawList = data
        } else if (Array.isArray(data.customers)) {
          rawList = data.customers
          if (typeof data.total === 'number') totalCount = data.total
        } else if (Array.isArray(data.data)) {
          rawList = data.data
          if (typeof data.total === 'number') totalCount = data.total
          else if (data.meta && typeof data.meta.total === 'number') totalCount = data.meta.total
        } else if (Array.isArray(data.contacts)) {
          rawList = data.contacts
          if (typeof data.total === 'number') totalCount = data.total
        } else if (Array.isArray(data.items)) {
          rawList = data.items
          if (typeof data.total === 'number') totalCount = data.total
        }

        if (rawList.length === 0) {
          hasMore = false
          break
        }

        for (let i = 0; i < rawList.length; i++) {
          const item = rawList[i]
          if (!item) continue

          const id = item.id || item._id || ''
          const name = (
            item.name ||
            item.full_name ||
            item.contact_name ||
            item.contactName ||
            item.customer_name ||
            ''
          ).trim()

          const phone = (
            item.phone ||
            item.cel_phone ||
            item.cell_phone ||
            item.cellphone ||
            item.mobile_phone ||
            item.phone_number ||
            item.whatsapp ||
            ''
          ).trim()

          const email = (item.email || item.contact_email || '').trim()

          // Address fields
          let address = ''
          let city = ''
          let state = ''
          let zip = ''

          if (typeof item.address === 'object' && item.address !== null) {
            address = (
              item.address.street ||
              item.address.address ||
              item.address.line1 ||
              ''
            ).trim()
            city = (item.address.city || '').trim()
            state = (item.address.state || item.address.uf || '').trim()
            zip = (item.address.zip || item.address.zipcode || item.address.cep || '').trim()
          } else if (typeof item.address === 'string') {
            address = item.address.trim()
          }

          if (!city && item.city) city = ('' + item.city).trim()
          if (!state && (item.state || item.uf)) state = ('' + (item.state || item.uf)).trim()
          if (!zip && (item.zip || item.cep || item.zip_code))
            zip = ('' + (item.zip || item.cep || item.zip_code)).trim()

          // Normalize and collect custom_fields
          const rawCustom =
            item.custom_fields ||
            item.customFields ||
            item.extra_fields ||
            item.extraFields ||
            item.fields ||
            {}
          const customFields = {}

          // Helper inline to normalize custom field keys (strip @, lower-case, remove accents, underscores/spaces)
          if (typeof rawCustom === 'object' && rawCustom !== null) {
            if (Array.isArray(rawCustom)) {
              for (let cfi = 0; cfi < rawCustom.length; cfi++) {
                const cfItem = rawCustom[cfi]
                if (cfItem && typeof cfItem === 'object') {
                  const k = cfItem.key || cfItem.name || cfItem.field || cfItem.slug || ''
                  const v =
                    cfItem.value !== undefined
                      ? cfItem.value
                      : cfItem.val !== undefined
                        ? cfItem.val
                        : ''
                  if (k) {
                    customFields[k] = v
                  }
                }
              }
            } else {
              const keys = Object.keys(rawCustom)
              for (let cfi = 0; cfi < keys.length; cfi++) {
                const k = keys[cfi]
                customFields[k] = rawCustom[k]
              }
            }
          }

          const company = (
            item.company ||
            item.company_name ||
            item.organization ||
            customFields.company ||
            customFields['@company'] ||
            customFields.empresa ||
            customFields['@empresa'] ||
            ''
          ).trim()

          const role = (
            item.role ||
            item.job_title ||
            item.position ||
            customFields.role ||
            customFields['@role'] ||
            customFields.cargo ||
            customFields['@cargo'] ||
            ''
          ).trim()

          contacts.push({
            id:
              id ||
              'rd_' +
                contacts.length +
                '_' +
                (phone || name || Math.random().toString(36).substring(2, 7)),
            name: name || 'Contato RD',
            phone: phone,
            email: email,
            address: address,
            city: city,
            state: state,
            zip: zip,
            company: company,
            role: role,
            custom_fields: customFields,
            created_at: item.created_at || item.createdAt || '',
            updated_at: item.updated_at || item.updatedAt || '',
          })
        }

        // Check if there are more pages
        if (rawList.length < perPage) {
          hasMore = false
        } else {
          page++
        }
      }

      const total = totalCount > 0 ? totalCount : contacts.length

      return e.json(200, {
        success: true,
        total: total,
        count: contacts.length,
        contacts: contacts,
      })
    } catch (err) {
      console.log('Error in rd_conversas_contacts hook:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro interno ao buscar contatos do RD Station Conversas',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
