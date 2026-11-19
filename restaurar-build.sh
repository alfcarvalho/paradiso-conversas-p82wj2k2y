#!/usr/bin/env bash
# ============================================================
# Restauração do build — CRM de Matrículas
#
# Restaura o working tree no commit 0.0.377 (último commit com
# QA verde, mensagem menciona "Cenários"), desfazendo os patches
# locais que corromperam src/pages/WhatsAppSimulator.tsx.
#
# Só executa comandos git + build: NÃO edita arquivo algum.
# O banco de dados NÃO é afetado por git reset.
#
# Uso:
#   bash restaurar-build.sh            # detecta o SHA da 0.0.377 e pede confirmação
#   bash restaurar-build.sh <SHA>      # usa o SHA informado
# ============================================================
set -euo pipefail

echo "==> Histórico recente (git log --oneline -20):"
git log --oneline -20 || true
echo ""

if [ $# -ge 1 ]; then
  SHA="$1"
else
  SHA="$(git log --oneline -30 | grep -iE '0\.0\.377' | head -n1 | cut -d' ' -f1 || true)"
fi

if [ -z "${SHA:-}" ]; then
  echo "!! Commit 0.0.377 não encontrado nos últimos 30 commits."
  echo "   Rode 'git log --oneline -30', localize o commit com 'Cenários' na mensagem"
  echo "   e execute manualmente:  git reset --hard <SHA_DO_0.0.377>"
  exit 1
fi

echo "==> Commit alvo: $SHA"
echo "==> ATENÇÃO: o reset descarta os commits posteriores (0.0.378+) do working tree,"
echo "    incluindo o código do cron de reengajamento e de nomes no inbound"
echo "    (aceito pelo usuário; será refeito depois em patches pequenos)."
read -r -p "Confirmar 'git reset --hard $SHA'? [s/N] " RESP
if [ "${RESP:-n}" != "s" ]; then
  echo "Cancelado. Nada foi alterado."
  exit 1
fi

git reset --hard "$SHA"
echo ""
echo "==> Reset concluído: working tree restaurado no 0.0.377."
echo "==> Rodando o build..."
if command -v pnpm >/dev/null 2>&1; then
  pnpm -s run build
elif command -v npm >/dev/null 2>&1; then
  npm run build
else
  echo "!! Nem pnpm nem npm encontrados no PATH — rode o build manualmente."
  exit 1
fi
echo ""
echo "==> Build OK. Repositório limpo no 0.0.377."
echo "    Próximos passos (no painel / próxima run): deploy do backend, QA e commit."
