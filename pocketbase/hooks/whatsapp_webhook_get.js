// Webhook verification endpoint for Meta WhatsApp Cloud API
// Responds to GET requests with hub.mode, hub.verify_token and hub.challenge
routerAdd('GET', '/backend/v1/whatsapp/webhook', (e) => {
  try {
    const query = e.requestInfo().query || {}
    const mode = query['hub.mode'] || ''
    const verifyToken = query['hub.verify_token'] || ''
    const challenge = query['hub.challenge'] || ''

    if (mode !== 'subscribe') {
      return e.string(400, 'Invalid mode')
    }

    // 1. Check environment variable first
    let expectedToken = $os.getenv('WHATSAPP_VERIFY_TOKEN') || ''

    // 2. If not found in env, check whatsapp_settings collection
    if (!expectedToken) {
      try {
        const records = $app.findRecordsByFilter(
          'whatsapp_settings',
          "verify_token != ''",
          '-updated',
          1,
          0,
        )
        if (records.length > 0) {
          expectedToken = records[0].getString('verify_token')
        }
      } catch (_) {}
    }

    // Default fallback token for easy setup if none configured
    if (!expectedToken) {
      expectedToken = 'nexo_whatsapp_token_2026'
    }

    if (verifyToken && verifyToken === expectedToken) {
      // Must respond with the plain text challenge string as required by Meta
      return e.string(200, challenge)
    }

    return e.string(403, 'Verify token mismatch')
  } catch (err) {
    console.log('Error in WhatsApp webhook GET verification:', err.message)
    return e.string(500, 'Internal server error: ' + err.message)
  }
})
