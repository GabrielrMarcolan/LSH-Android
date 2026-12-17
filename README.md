# LSH Android

**O LSH DATA BANK no celular.** Jogue a campanha do Motus Ultimatum e converse com o grupo só pelo celular, sem computador na mesa. O jogo continua hospedado no PC do GM, e o app se conecta a ele.

> **Em desenvolvimento.** A etapa 1 (base do app) está pronta e as etapas 2 a 7c (chat, ficha, arsenal e pesquisa, mapa e esquadrões, batalha, documentos, área do GM: pessoas, economia, batalha, mapa e campanha, correções e as últimas ferramentas) estão em teste. As outras telas chegam por etapas.

## O que ele faz

- **Entrar no jogo pelo QR**: o GM mostra um QR code no PC e o celular entra no jogo. O QR não contém nenhuma senha.
- **Login**: com o mesmo usuário e senha do LSH no PC.
- **Chat**: conversas, grupos, fotos e arquivos, reações e notificações que abrem a conversa certa.
- **Ficha**: sua ficha com VIDA e FV, rolagens que vão para o Discord, e pedidos de mudança para o mestre. Em **LINK DISCORD** você liga sua conta do Discord (pegue o código e envie `!vincular` no Discord) ou desliga. Nos dados da ficha dá para editar o formato do ataque.
- **Arsenal e pesquisa**: compre itens, gerencie o inventário e o depósito, e pesquise as árvores.
- **Mapa**: o mapa de operações com os territórios, seus BP, a operação ativa e as ações (reconhecer, conquistar, defender, extrair).
- **Esquadrões**: veja e organize os esquadrões da operação.
- **Batalha**: o tabuleiro da batalha com a névoa, a ordem de turno, mover, atacar, reagir, perks e rolagens. Avisa quando é a sua vez e quando você precisa reagir.
- **Documentos**: em MAIS > DOCUMENTOS, veja e pesquise os documentos que você pode ler (pelo seu nível de acesso e sua divisão, ou os gerais), filtre por tipo, leia, crie um documento novo (geral, pessoal, experimento, missão ou relatório) ou a partir de um modelo, edite e apague (vai para a lixeira). Se alguém salvar o documento enquanto você edita, o app avisa e a versão dele fica no histórico. Quem tem nível 4+ e os administradores também gerenciam os modelos. O histórico de versões e a lixeira (com restaurar) são dos administradores. A lista se atualiza sozinha quando o PC ou outro celular muda um documento. Importar documentos antigos continua só no PC.
- **Área do GM**: em MAIS > GM (só para o GM e para quem tem nível 4+, que vê apenas USUÁRIOS). **Usuários**: veja, crie, edite e desative contas (desativar desconecta o celular da pessoa na hora), veja os celulares de cada usuário e desconecte qualquer um. **Economia**: saldos, ajuste com motivo e histórico. **Catálogo do arsenal**: crie, edite e apague itens, defina as regras de acesso e veja o preço sugerido. **Tipos de item**: crie, edite e apague (os detalhes de ataque, bônus e uso continuam só no PC). **Itens e pesquisa**: dê e remova itens na ficha de um jogador, e conceda, revogue ou edite pesquisas. Se algo for apagado no PC enquanto você edita, o app volta para a lista e avisa. **DISCORD WEBHOOKS**: veja quais canais estão configurados (a URL nunca aparece), troque, limpe e envie um teste. As ferramentas de teste e a imagem do mapa em arquivo (snapshot) continuam só no PC.
- **Batalha do GM**: em MAIS > GM > BATALHA, o GM conduz a batalha pelo celular: cria e apaga sessões, inicia, passa o turno e encerra; pinta o terreno, a névoa, as portas e o fundo; adiciona e edita peças, vida, condições, seguir e carregar; ataques de NPC; e aceita ou nega os pedidos e reações. Os jogadores veem o fundo da batalha. Também edita o formato do ataque dos NPCs.
- **Mapa e campanha do GM**: no MAPA, o GM vê o mapa inteiro (GM VIEW) ou como um jogador (VIEW AS PLAYER), toca num território para definir o dono, renomear, mudar a cor, ligar vizinhos, apagar, abrir o mapa de batalha da missão e agir (como NPC ou como jogador), desenha territórios novos, edita limites, desfaz (UNDO) e troca a imagem do mapa. Em MAIS > GM: **OPERAÇÕES** (iniciar, encerrar e aprovar pedidos de entrada), **CAMPAIGN** (regras, pontos dos NPCs e ADD NPC, intervenção do governo), **MISSION BANK** e **ENEMY REGISTER**. O **registro de auditoria** fica em MAIS para quem o PC já deixa ver (GM e nível 3+).
- **Notificações**: avisos do jogo chegam no celular, mesmo com o app fechado.
- **Vários jogos**: o app guarda os jogos em que você já entrou.
- **Temas**: em MAIS > THEME, escolha uma das 7 cores do LSH do PC. Feche e abra o app para aplicar.

## Etapas

| Etapa | Conteúdo | Estado |
|---|---|---|
| 1 | Base: entrar no jogo, login, notificações | pronta |
| 2 | Chat e notificações de mensagens | em teste |
| 3 | Ficha | em teste |
| 4 | Arsenal e pesquisa | em teste |
| 5 | Mapa e esquadrões | em teste |
| 6 | Batalha (lado do jogador) | em teste |
| 7a | Documentos | em teste |
| 7b-1 | Área do GM: usuários, economia, catálogos | em teste |
| 7b-2 | Área do GM: ferramentas de batalha | em teste |
| 7b-3 | Área do GM: mapa e campanha, registro de auditoria | em teste |
| 7c | Correções e últimas ferramentas: formato do ataque, Discord, ADD NPC | em teste |
| 7d | Atualização automática do app | em teste |
| Visual | Visual novo e temas de cor | em teste |

## Começar

**[⬇ Baixar a última versão](https://github.com/GabrielrMarcolan/LSH-Android/releases/latest)**: o arquivo `LSH-Android-X.Y.Z.apk`. Instale só uma vez: depois o app se atualiza sozinho. Quando sair uma versão nova, aparece **UPDATE AVAILABLE** no app; toque em **UPDATE** e confirme a instalação. Na primeira vez o Android pede para permitir que o LSH instale atualizações.

O jogo precisa do LSH 11.1.0 ou mais novo no PC do GM (o LSH do PC também se atualiza sozinho).

**Jogador**

1. Baixe o APK no celular e toque nele. Permita a instalação quando o Android pedir.
2. Ligue o Tailscale (a mesma VPN do grupo).
3. Toque em **JOIN A GAME** > **SCAN QR** e leia o QR code que o GM mostrar.
4. Entre com seu usuário e senha do LSH.

**GM**

1. No PC, em **CHOOSE DATABASE**, escolha o jogo e clique em **PHONES...**.
2. Permita celulares e clique em **APPLY**. O QR code aparece.
3. Mostre o QR para cada jogador. Em **PHONES...** você vê os celulares conectados e pode desconectar qualquer um (**REVOKE**).

## Requisitos

- Android 7 ou mais novo.
- O PC do GM ligado, com o LSH aberto, e todos na mesma VPN (Tailscale) ou na mesma rede.

## Documentação

- [README-DEV](README-DEV.md): build, testes e listas de verificação das etapas.
- [LSH DATA BANK (PC)](https://github.com/GabrielrMarcolan/ProjectConsole): o app do Windows que hospeda o jogo.
