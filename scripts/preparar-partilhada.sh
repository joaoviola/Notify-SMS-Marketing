#!/usr/bin/env bash
#
# Pacote para hospedagem partilhada (cPanel, Hostinger, Plesk e afins).
#
#   bash scripts/preparar-partilhada.sh
#
# Hospedagem partilhada não roda Docker nem processos longos — o Supabase
# local está fora de questão. O desenho aqui é outro: o banco e as funções
# ficam no Supabase na nuvem (o plano gratuito atende um começo), e a
# hospedagem serve apenas os ficheiros do painel, que são estáticos.
#
# No fim você recebe um .zip para arrastar para o public_html.

set -euo pipefail

VERDE='\033[0;32m'; AMARELO='\033[0;33m'; AZUL='\033[0;34m'; FIM='\033[0m'
passo() { echo -e "\n${AZUL}==>${FIM} ${1}"; }
ok()    { echo -e "  ${VERDE}ok${FIM} ${1}"; }
aviso() { echo -e "  ${AMARELO}!${FIM}  ${1}"; }

cd "$(dirname "$0")/.."

passo "Onde fica o seu Supabase"
echo "  Crie um projeto em https://supabase.com (gratuito serve para começar)"
echo "  e copie os dois valores de Project Settings > API."
echo

read -r -p "  URL do projeto (https://xxxx.supabase.co): " SUPA_URL
read -r -p "  Chave anon (public): " SUPA_ANON

[ -n "$SUPA_URL" ] && [ -n "$SUPA_ANON" ] || { echo "Os dois valores são obrigatórios."; exit 1; }

passo "Construindo o painel"
cat > .env.production <<EOF
VITE_SUPABASE_URL=${SUPA_URL}
VITE_SUPABASE_ANON_KEY=${SUPA_ANON}
EOF

npm ci --silent 2>/dev/null || npm install --silent
npm run build
ok "dist/ construído apontando para ${SUPA_URL}"

# ---------------------------------------------------------------------------
# O .htaccess é o que faz uma SPA funcionar no Apache: sem ele, atualizar a
# página numa rota interna devolve 404, porque o ficheiro não existe no disco.
# ---------------------------------------------------------------------------
passo "Preparando para o Apache"
cat > dist/.htaccess <<'EOF'
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # O roteamento é no browser: tudo que não for ficheiro real vai ao index
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json image/svg+xml
</IfModule>

<IfModule mod_expires.c>
  ExpiresActive On
  # Os ficheiros levam hash no nome: podem ficar em cache o ano todo
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType text/css               "access plus 1 year"
  ExpiresByType image/svg+xml          "access plus 1 month"
  # O index não: é ele que aponta para as versões novas
  ExpiresByType text/html              "access plus 0 seconds"
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>
EOF
ok ".htaccess com rotas, compressão e cache"

passo "Empacotando"
PACOTE="notify-sms-$(date +%Y%m%d-%H%M).zip"
(cd dist && zip -qr "../${PACOTE}" . -x '*.map')
ok "${PACOTE} ($(du -h "$PACOTE" | cut -f1))"

echo
echo -e "${VERDE}Pronto.${FIM}"
echo
echo "  1. Envie ${PACOTE} para o public_html e extraia lá."
echo "  2. No painel do Supabase, em Authentication > URL Configuration,"
echo "     ponha o endereço do seu site em Site URL e em Redirect URLs."
echo "  3. Aplique as migrações no projeto da nuvem:"
echo "       npx supabase link --project-ref SEU_REF"
echo "       npx supabase db push"
echo
aviso "O que a hospedagem partilhada NÃO faz, e você precisa resolver:"
echo "     • As automações precisam de alguém a chamar o motor de 5 em 5 minutos."
echo "       Use o cron do cPanel, ou um serviço externo (cron-job.org), apontando para:"
echo "         ${SUPA_URL}/functions/v1/process-funnels"
echo "         ${SUPA_URL}/functions/v1/process-scheduled"
echo "       com o cabeçalho x-cron-secret."
echo "     • As Edge Functions correm no Supabase, não na hospedagem:"
echo "         npx supabase functions deploy"
echo
