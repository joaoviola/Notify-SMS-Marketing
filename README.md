# Notify SMS

Plataforma multi-inquilino de SMS marketing para o mercado angolano (+244),
com automação multietapa, formulários públicos, bloqueio de conteúdo por
palavras-chave e controle de remetentes aprovados.

> **Configuração e operação: veja [OPERACAO.md](OPERACAO.md).**
> Antes de enviar é preciso (1) configurar o provedor, (2) ter um remetente
> aprovado e (3) definir a política de créditos.

---

## O que o sistema faz

- **Envio em massa** para listas e grupos, com contagem de segmentos e débito
  de créditos por mensagem.
- **Automação multietapa** num canvas: blocos de mensagem, espera e condição,
  cada um com a sua regra de horário. Roda no servidor — continua a disparar
  com o painel fechado.
- **Formulário público** por automação, com link próprio, QR code com o logo
  no centro, layout multietapa e proteção anti-abuso.
- **Webhooks** que descobrem as variáveis sozinhos: aponte qualquer ferramenta
  para o endereço do funil e os campos aparecem prontos para usar no texto.
- **Planos e licenças**: o cliente pede, a administração aprova, o crédito
  entra. O provedor de envio nunca aparece para o inquilino.
- **Equipe** com funções (comercial, gestor, suporte, operações) e permissão
  por recurso.
- **Suporte** lado a lado, com transferência de caso entre a equipe.
- **API pública** por chave, no escopo da conta e consumindo os créditos dela.
- **Marca branca**: nome, slogan, cores e logotipo definidos pela administração.

## Como rodar

Requer Node.js, npm e Docker (para o Supabase local).

```sh
# 1. Dependências
npm install

# 2. Supabase local (banco, auth, storage e Edge Functions)
npx supabase start
npx supabase migration up

# 3. Variáveis de ambiente
cp .env.example .env

# 4. Aplicação
npm run dev
```

O painel sobe em `http://localhost:8080`.

## Verificação

```sh
npm run verify     # tipos + lint + build
npm run typecheck  # só os tipos
```

> O `tsconfig.json` da raiz é só um índice de referências (`"files": []`), por
> isso `npx tsc --noEmit` não verifica nada. Use sempre `npm run typecheck`,
> que aponta para o `tsconfig.app.json`.

## Destravar o acesso

Perdeu a senha do super admin e não há e-mail configurado:

```sh
node scripts/redefinir-senha.mjs seu@email.com NovaSenha123
```

## Antes de publicar em produção

Rode o pré-voo contra o banco de produção. Ele só lê:

```sh
npx supabase db execute --file scripts/pre-voo-producao.sql --linked
```

Ele mostra o que ficaria sem permissão depois do fechamento de segurança, se
as falhas críticas estão abertas naquele banco, onde o anônimo ainda escreve e
se o histórico de migrações bate com este repositório.

## Tecnologias

Vite · React · TypeScript · Tailwind · shadcn/ui · TanStack Query ·
Supabase (Postgres, RLS, Edge Functions em Deno, Storage, Auth)
