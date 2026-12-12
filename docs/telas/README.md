# Telas para o README

Largue aqui os ficheiros com **exatamente estes nomes**. O README principal
já os referencia — assim que os ficheiros existirem, a galeria aparece
sozinha, sem mexer em mais nada.

| Ficheiro | Onde capturar | O que precisa estar à vista |
|---|---|---|
| `01-login.png` | Tela de entrada, sem sessão | As duas colunas: marca à esquerda, formulário à direita |
| `02-dashboard.png` | Dashboard, como super admin | Os cartões de números e o menu lateral aberto |
| `03-automacao.png` | Automações → abrir um funil → aba Automação | O canvas com vários blocos ligados, um deles selecionado mostrando a regra de horário |
| `04-bloco-regra.png` | O mesmo canvas, com um bloco de mensagem aberto | O painel "Quando esta mensagem sai", com os modos e o "Uma vez por contato" |
| `05-formulario.png` | Abrir `/f/<slug>` de um funil ativo, noutra aba | O formulário público multietapa, com a trilha numerada |
| `06-contatos.png` | Contatos, com alguns selecionados | A barra com "Criar grupo", "Baixar seleção" e "Excluir" |
| `07-suporte.png` | Suporte, com uma conversa aberta | As duas colunas: fila à esquerda, conversa à direita |
| `08-equipe.png` | Equipe, com a ficha de um membro aberta | A lista de membros e, ao lado, a ficha de atividade |
| `09-cliente.png` | Clientes → Ficha | A lista e a ficha lado a lado, sem pop-up |

## Como capturar

- **Largura de 1440 px.** Abaixo disso os painéis lado a lado empilham, e é
  justamente o lado a lado que se quer mostrar.
- **PNG**, não JPG — a interface tem muito texto fino e o JPG borra.
- Use dados de exemplo, não os reais. Nome de cliente, telemóvel e e-mail
  verdadeiros não devem ir para um repositório público.
- Se a barra lateral estiver recolhida, abra antes: ela faz parte do que a
  tela comunica.

## Depois de largar os ficheiros

```sh
git add docs/telas
git commit -m "Telas do README"
git push
```
