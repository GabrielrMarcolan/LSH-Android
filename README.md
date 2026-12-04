# LSH Android

**O LSH DATA BANK no celular.** Jogue a campanha do Motus Ultimatum e converse com o grupo só pelo celular, sem computador na mesa. O jogo continua hospedado no PC do GM, e o app se conecta a ele.

> **Em desenvolvimento.** As etapas 1 (base do app), 2 (chat) e 3 (ficha) estão em teste. As outras telas chegam por etapas.

## O que ele faz

- **Entrar no jogo pelo QR**: o GM mostra um QR code no PC e o celular entra no jogo. O QR não contém nenhuma senha.
- **Login**: com o mesmo usuário e senha do LSH no PC.
- **Chat**: conversas, grupos, fotos e arquivos, reações e notificações que abrem a conversa certa.
- **Ficha**: sua ficha com VIDA e FV, rolagens que vão para o Discord, e pedidos de mudança para o mestre.
- **Notificações**: avisos do jogo chegam no celular, mesmo com o app fechado.
- **Vários jogos**: o app guarda os jogos em que você já entrou.

## Etapas

| Etapa | Conteúdo | Estado |
|---|---|---|
| 1 | Base: entrar no jogo, login, notificações | pronta |
| 2 | Chat e notificações de mensagens | em teste |
| 3 | Ficha | em teste |
| 4 | Arsenal e pesquisa | planejada |
| 5 | Mapa e esquadrões | planejada |
| 6 | Batalha | planejada |
| 7 | Documentos e área do GM | planejada |

## Começar

**[⬇ Baixar a última versão](https://github.com/GabrielrMarcolan/LSH-Android/releases/latest)**: o arquivo `LSH-Android-X.Y.Z.apk`. Ainda não há versão publicada.

**Versão de teste**: [teste/LSH-Android-0.3.0.apk](teste/LSH-Android-0.3.0.apk) (toque em *Download raw*). Ainda não foi testada num celular. Use só com um jogo de teste.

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

- [README-DEV](README-DEV.md): build, testes e listas de verificação das etapas 1 e 2.
- [LSH DATA BANK (PC)](https://github.com/GabrielrMarcolan/ProjectConsole): o app do Windows que hospeda o jogo.
