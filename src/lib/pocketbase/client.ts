import PocketBase from 'pocketbase'

// VITE_POCKETBASE_URL (arquivo .env) DEVE apontar para o backend Skip Cloud DESTE projeto
// (crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev) — nunca para o host de outro app.
const pb = new PocketBase(import.meta.env.VITE_POCKETBASE_URL)
pb.autoCancellation(false)

export default pb
