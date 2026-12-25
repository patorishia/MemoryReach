# MemoryReach · Memória visual

Jogo de memória visual com um menu de alvos luminosos animados e interação por câmara, rato ou teclado.

## Executar

Na pasta do projeto, executa `python -m http.server 8000` e abre [http://localhost:8000](http://localhost:8000). O menu requer ligação à Internet para carregar p5.js. O modo de câmara também carrega ml5.js e o modelo da mão.

## Jogar

Introduz o teu nome no primeiro ecrã e escolhe o modo de jogo. Cada ronda concluída vale um ponto. Ao selecionar um alvo incorreto, a partida termina e aparece o ecrã de resultados.

- **Jogar com câmara** pede acesso à webcam. Mantém o indicador sobre o alvo por um breve instante para o selecionar.
- **Jogar com rato** inicia uma partida sem webcam. Clica nos alvos na ordem apresentada.
- As teclas **1–6** selecionam os alvos. **Espaço** alterna a pausa quando o foco está fora dos botões.
- **Repetir** mostra novamente a sequência. **Menu** regressa ao início e liberta a câmara.
- **Jogar com voz** pede acesso ao microfone. Diz “começar” para iniciar a partida. Durante a tua vez, diz o número do alvo, por exemplo “três”, “3” ou “peça três”. São aceites os números de 1 a 6.
- Durante a partida, diz “pausar”, “continuar” ou “repetir” para controlar a sequência.
- O reconhecimento de voz depende do navegador e pode utilizar o serviço de reconhecimento do fornecedor. O microfone fica ativo até regressares ao menu.
- Se a sessão de voz terminar após silêncio ou uma falha de rede, o jogo tenta reconectar e mostra o estado. Se o navegador bloquear o microfone, volta ao menu e verifica a permissão.
- **Classificação** mostra as 10 melhores partidas guardadas neste navegador. A pontuação atualiza-se a cada ronda concluída.
- A roda no canto superior direito abre as **Definições** para ajustar o volume, silenciar os efeitos e testar o som. Os efeitos usam áudio sintetizado no navegador e começam após uma interação.

## Problemas ao iniciar

- Para um erro 404, confirma que o terminal está na pasta que contém `index.html`, `style.css`, `sketch.js` e `boot.js`. Recarrega a página com Ctrl+F5 após atualizar os ficheiros.
- Se a câmara estiver ocupada, fecha aplicações e separadores que a estejam a utilizar e tenta novamente. Verifica a permissão de câmara no navegador.
- A webcam requer localhost ou HTTPS. Se continuar indisponível, usa o modo com rato.

## Testes

Com Node.js instalado, executa `node --test tests.js` para verificar a lógica de jogo. A webcam e o reconhecimento de voz precisam de validação num navegador com os dispositivos disponíveis.
