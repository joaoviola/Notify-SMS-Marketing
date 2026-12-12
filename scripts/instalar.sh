#!/usr/bin/env bash
#
# Instalação do Notify SMS em um comando, para VPS.
#
#   curl -fsSL https://raw.githubusercontent.com/joaoviola/Notify-SMS-Marketing/main/scripts/instalar.sh | bash
#
# O que faz: confere o que falta, instala Docker se preciso, sobe o Supabase,
# aplica as migrações, constrói o painel e deixa tudo servido por Nginx com
# HTTPS. Pergunta só o indispensável e explica cada passo.
#
# Não serve hospedagem partilhada (cPanel e afins): lá não há Docker nem
# processos longos. Para esse caso use scripts/preparar-partilhada.sh, que
# gera o pacote estático e aponta o painel para um Supabase na nuvem.

set -euo pipefail

VERDE='\033[0;32m'; AMARELO='\033[0;33m'; VERMELHO='\033[0;31m'; AZUL='\033[0;34m'; FIM='\033[0m'

passo()  { echo -e "\n${AZUL}==>${FIM} ${1}"; }
ok()     { echo -e "  ${VERDE}ok${FIM} ${1}"; }
aviso()  { echo -e "  ${AMARELO}!${FIM}  ${1}"; }
erro()   { echo -e "  ${VERMELHO}x${FIM}  ${1}" >&2; }
morrer() { erro "$1"; exit 1; }

REPO="https://github.com/joaoviola/Notify-SMS-Marketing.git"
DESTINO="${NOTIFY_DIR:-/opt/notify-sms}"

# ---------------------------------------------------------------------------
# 0. Onde estamos
# ---------------------------------------------------------------------------
passo "Verificando o servidor"

[ "$(id -u)" -eq 0 ] || morrer "Rode como root, ou com sudo."

if ! command -v apt-get >/dev/null 2>&1; then
  morrer "Este instalador cobre Debian e Ubuntu. Noutra distribuição, siga o OPERACAO.md à mão."
fi

MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
DISCO_GB=$(df -BG --output=avail / | tail -1 | tr -dc '0-9')

echo "  memória: ${MEM_MB} MB · disco livre: ${DISCO_GB} GB"

if [ "$MEM_MB" -lt 3500 ]; then
  aviso "O Supabase local pede ~4 GB. Com ${MEM_MB} MB ele vai oscilar."
  aviso "Considere um VPS maior, ou use o Supabase na nuvem (plano gratuito serve)."
  read -r -p "  Continuar mesmo assim? [s/N] " RESP </dev/tty
  [[ "${RESP,,}" == "s" ]] || exit 1
fi

[ "$DISCO_GB" -ge 15 ] || morrer "Precisa de pelo menos 15 GB livres; há ${DISCO_GB} GB."

# ---------------------------------------------------------------------------
# 1. O que perguntar
# ---------------------------------------------------------------------------
passo "Dados da instalação"

read -r -p "  Domínio do painel (ex.: app.suaempresa.ao, vazio = usar só o IP): " DOMINIO </dev/tty
DOMINIO="${DOMINIO// /}"

if [ -n "$DOMINIO" ]; then
  read -r -p "  E-mail para o certificado HTTPS: " EMAIL_TLS </dev/tty
  [ -n "$EMAIL_TLS" ] || morrer "O Let's Encrypt exige um e-mail de contacto."
fi

# ---------------------------------------------------------------------------
# 2. Dependências
# ---------------------------------------------------------------------------
passo "Instalando o que falta"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl git ca-certificates gnupg nginx >/dev/null
ok "git, curl e nginx"

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh >/dev/null
  systemctl enable --now docker
  ok "Docker instalado"
else
  ok "Docker já existia"
fi

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | tr -dc '0-9.' | cut -d. -f1)" -lt 18 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
  ok "Node.js $(node -v)"
else
  ok "Node.js $(node -v) já existia"
fi

# ---------------------------------------------------------------------------
# 3. Código
# ---------------------------------------------------------------------------
passo "Baixando o Notify SMS"

if [ -d "$DESTINO/.git" ]; then
  git -C "$DESTINO" pull --ff-only
  ok "atualizado em $DESTINO"
else
  git clone --depth 1 "$REPO" "$DESTINO" >/dev/null 2>&1
  ok "clonado em $DESTINO"
fi

cd "$DESTINO"
npm ci --silent 2>/dev/null || npm install --silent
ok "dependências do painel"

# ---------------------------------------------------------------------------
# 4. Supabase
# ---------------------------------------------------------------------------
passo "Subindo o banco e as funções"

npx --yes supabase start
npx --yes supabase migration up

STATUS_JSON=$(npx --yes supabase status -o json)
API_URL=$(echo "$STATUS_JSON"  | node -pe "JSON.parse(require('fs').readFileSync(0)).API_URL")
ANON_KEY=$(echo "$STATUS_JSON" | node -pe "JSON.parse(require('fs').readFileSync(0)).ANON_KEY")
ok "Supabase de pé"

PUBLICO="${DOMINIO:+https://$DOMINIO}"
PUBLICO="${PUBLICO:-http://$(curl -fsS --max-time 5 ifconfig.me 2>/dev/null || echo localhost)}"

cat > .env <<EOF
VITE_SUPABASE_URL=${API_URL}
VITE_SUPABASE_ANON_KEY=${ANON_KEY}
EOF
ok ".env escrito"

# ---------------------------------------------------------------------------
# 5. Painel
# ---------------------------------------------------------------------------
passo "Construindo o painel"
npm run build >/dev/null
ok "dist/ pronto"

# ---------------------------------------------------------------------------
# 6. Nginx
# ---------------------------------------------------------------------------
passo "Publicando"

SERVER_NAME="${DOMINIO:-_}"
cat > /etc/nginx/sites-available/notify-sms <<EOF
server {
    listen 80;
    server_name ${SERVER_NAME};
    root ${DESTINO}/dist;
    index index.html;

    # SPA: qualquer rota cai no index, o roteamento é no browser
    location / { try_files \$uri \$uri/ /index.html; }

    # O Supabase responde noutra porta; o painel fala com ele por /api
    location /api/ {
        proxy_pass ${API_URL}/;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location ~* \\.(js|css|svg|png|jpg|woff2)\$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
EOF

ln -sf /etc/nginx/sites-available/notify-sms /etc/nginx/sites-enabled/notify-sms
rm -f /etc/nginx/sites-enabled/default
nginx -t >/dev/null 2>&1 || morrer "A configuração do Nginx não passou no teste."
systemctl reload nginx
ok "Nginx servindo ${DESTINO}/dist"

if [ -n "$DOMINIO" ]; then
  passo "Certificado HTTPS"
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null
  if certbot --nginx -d "$DOMINIO" --non-interactive --agree-tos -m "$EMAIL_TLS" --redirect >/dev/null 2>&1; then
    ok "HTTPS ativo em https://${DOMINIO}"
  else
    aviso "O certificado falhou. Confirme que o DNS de ${DOMINIO} aponta para este servidor e rode:"
    aviso "  certbot --nginx -d ${DOMINIO}"
  fi
fi

# ---------------------------------------------------------------------------
# 7. Automações que precisam de relógio
# ---------------------------------------------------------------------------
passo "Agendando o motor das automações"

CRON_SECRET=$(head -c 24 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9')
mkdir -p supabase/functions
grep -q '^CRON_SECRET=' supabase/functions/.env 2>/dev/null \
  || echo "CRON_SECRET=${CRON_SECRET}" >> supabase/functions/.env

cat > /etc/cron.d/notify-sms <<EOF
# Funis e mensagens agendadas: sem isto nada dispara sozinho
*/5 * * * * root curl -fsS -X POST ${API_URL}/functions/v1/process-funnels   -H "x-cron-secret: ${CRON_SECRET}" >/dev/null 2>&1
*/5 * * * * root curl -fsS -X POST ${API_URL}/functions/v1/process-scheduled -H "x-cron-secret: ${CRON_SECRET}" >/dev/null 2>&1
EOF
chmod 0644 /etc/cron.d/notify-sms
ok "cron a cada 5 minutos"

# ---------------------------------------------------------------------------
# Fim
# ---------------------------------------------------------------------------
echo
echo -e "${VERDE}Instalado.${FIM}"
echo
echo "  Painel:   ${PUBLICO}"
echo "  Pasta:    ${DESTINO}"
echo
echo "  Primeiros passos:"
echo "    1. Abra o painel e crie o super admin (a primeira conta vira administração)."
echo "    2. Configurações > Provedor: ponha as credenciais de envio."
echo "    3. Configurações > Marca: nome, cores e logotipo."
echo
echo "  Antes de receber gente de fora, rode a verificação de segurança:"
echo "    cd ${DESTINO} && npx supabase db execute --file scripts/pre-voo-producao.sql"
echo
