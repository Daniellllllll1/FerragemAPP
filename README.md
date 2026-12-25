# Ferragem · Caderneta de fiado · versão 3

Abra [App Ferragem - revisado.html](<../App Ferragem - revisado.html>) no Chrome ou no Edge atualizado. Ele funciona sem internet. Use uma pasta fixa, o mesmo aparelho e o mesmo perfil comum do navegador. A versão instalada e o HTML aberto diretamente têm armazenamentos separados. **Escolha uma caderneta principal para o caixa**: elas não se sincronizam.

**Para experimentar:** escolha **Testar com exemplos**, procure Marina Rocha e abra **Anotar compra**. Use a senha fictícia `Marina na demo` para assinar. Em **Ver como cliente**, a ficha de exemplo usa o código `4821` e essa mesma senha. **Sair da demo** descarta os registros de teste. A demonstração não grava fichas reais, não restaura arquivos nem envia avisos; seus recibos têm a marca **Demonstração · sem valor**.

## Visão geral

Este é um app de caderneta/fiado para lojas de materiais de construção, com duas camadas:

- **Frontend (SPA):** HTML, CSS e JavaScript vanilla com módulos ES, armazenamento local criptografado (IndexedDB/localStorage via `ferragem-app-v2`), Web Crypto API (PBKDF2-SHA-256 com 600.000 iterações, AES-GCM-256, ECDSA P-256), fotos tratadas no aparelho e PWA instalável.
- **Backend (servidor Node.js/Express):** `server/index.js` expõe API REST para sincronização na nuvem (clientes, lançamentos, produtos, promoções), upload de fotos, backup/restaurar, auditoria (quem editou quê e quando), autenticação de dono e atendentes, notificações push (inscrição/envio) e WebSocket para sincronização em tempo real. O banco é um arquivo JSON (`server/data/banco.json`) e as fotos ficam em `server/uploads/`.

O app continua funcionando totalmente off-line; o servidor é opcional e serve para sincronizar dados entre aparelhos, guardar fotos na nuvem e sincronizar em tempo real.

## Stack e arquitetura

| Camada | Tecnologia | Onde fica |
|--------|------------|-----------|
| Frontend | JS ES modules, HTML5, CSS3, service worker | `src/` |
| Build | esbuild (`build.mjs`) | raiz |
| Lint | biome | `package.json` |
| Testes | playwright-core | `tests/` |
| Backend | Node.js 22+, Express, cors, helmet, express-rate-limit, multer, ws | `server/index.js` |
| Banco do servidor | JSON em arquivo | `server/data/banco.json` |
| Fotos do servidor | uploads em disco | `server/uploads/` |

Modelo de dados: `clientes`, `lanc` (lançamentos: compra/pagamento/estorno), `prod` (produtos), `promo` (promoções). Todo cálculo de dinheiro é feito em centavos, sem ponto flutuante para moeda.

## Primeiros passos

Requer Node.js 22 ou mais recente.

```powershell
# Na pasta app-ferragem
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
npm.cmd run lint
npm.cmd test
```

O build atualiza `../App Ferragem - revisado.html` e a pasta `web/`.

## Servidor backend (nuvem)

O servidor roda em Node.js e sincroniza o app entre aparelhos. Inicie com:

```powershell
SENHA_LOJA=sua-senha-forte-aqui npm.cmd run server
```

Ou crie o arquivo `server/.env` (ignorado pelo git) com:

```
PORTA=3333
SENHA_LOJA=sua-senha-forte-aqui
URL_FRONTEND=https://seu-frontend.vercel.app
```

**Nunca commite `server/.env` nem coloque senha de verdade no código.** O `.gitignore` já ignora `.env`, `server/data/`, `server/uploads/` e `*.html`.

Endpoints principais (todos sob `http://localhost:3333` ou o host da nuvem):

| Método | Caminho | Descrição |
|--------|---------|-----------|
| GET | `/status` | Saúde do servidor |
| POST | `/login` | Autenticação do dono (rate limited: 10 req/15 min) |
| POST | `/usuarios` | Cadastra atendente (somente dono autenticado) |
| GET | `/sincronizar` | Puxa dados do servidor (pull) |
| POST | `/sincronizar` | Envia dados para o servidor (push) |
| POST | `/fotos` | Upload de foto (somente imagens, até 15 MB) |
| GET | `/clientes`, `/lancamentos`, `/produtos`, `/promocoes` | Lista recursos |
| POST | `/auditoria` | Registra evento de edição |
| GET | `/auditoria` | Lista eventos de auditoria |
| GET | `/backup` | Backup completo do servidor |
| POST | `/push/inscrever` | Inscreve dispositivo para notificações push |
| GET | `/push/inscritos` | Lista dispositivos inscritos |
| POST | `/push/notificar` | Envia notificação push (somente dono) |
| WS | `/sincronizar-ws` | Sincronização em tempo real via WebSocket |

Rate limiting: 120 req/min geral, 10 req/15 min para login. Autenticação por Bearer token com hash SHA-256 da `SENHA_LOJA` (variável de ambiente, nunca hardcoded).

## Sincronização na nuvem

No frontend, o módulo `src/sincronizacao.js` expõe:

- `configurarServidor(url, senhaLoja)` — define URL e senha da loja
- `login(senhaLoja)` — autentica e guarda token em `localStorage`
- `puxar(dadosLocais)` — baixa dados do servidor (pull)
- `enviar(dadosLocais)` — envia dados locais para o servidor (push)
- `enviarFoto(arquivo)` — envia foto para o servidor
- `sincronizar(dadosParaEnviar)` — pull + push
- `onSincronizacao(callback)` — escuta atualizações remotas
- `estaConfigurado()`, `tempoDesdeUltimoSync()`

No `src/app.js`, `salvar()` chama sincronização automática após gravar localmente e um `setInterval` de 120 s sincroniza quando a aba está visível. O fluxo é **offline-first**: grava local primeiro, sincroniza na nuvem quando houver conexão.

## Autenticação: dono vs atendente

- **Dono:** autentica via `SENHA_LOJA` no login. Pode cadastrar atendentes (`POST /usuarios`), editar tudo, enviar notificações push e restaurar backups.
- **Atendente:** cadastrado pelo dono via `/usuarios`. Tem acesso restrito — pode registrar recebimentos e lançamentos, mas não acessa funções administrativas do dono.

O frontend ainda não tem telas dedicadas de login de atendente (pendente — veja "Trabalhos sugeridos" abaixo).

## Notificações push

O servidor expõe:
- `POST /push/inscrever` — o dispositivo se inscreve para receber avisos
- `GET /push/inscritos` — lista dispositivos inscritos
- `POST /push/notificar` — envia notificação a todos os inscritos (somente dono autenticado)

No navegador, notificações exigem HTTPS (ou localhost) e permissão explícita do usuário. O service worker (`src/sw.js`) foca a janela aberta ao tocar em um aviso.

## Auditoria

Toda edição de ficha gera um evento de auditoria gravado pelo servidor (`POST /auditoria`), contendo quem editou, qual ficha, o que mudou e quando. Consulte via `GET /auditoria`. O frontend ainda precisa enviar esses eventos ao editar fichas (pendente — veja "Trabalhos sugeridos").

## Relatórios CSV/PDF

- **CSV:** `modelo.js` já monta CSV de contas a receber e vendas (requer autorização da loja; contém nome, telefone e saldo em texto aberto — guarde com acesso restrito).
- **PDF:** ainda não implementado no frontend. Pode ser gerado com `window.print()` do HTML já existente ou com uma biblioteca de PDF no servidor (pendente).

## Fotos e localização

- Fotos de produto/promoção são tratadas no aparelho: até 640 px no maior lado, recodificadas em WebP/JPEG, sem metadados. São aceitas JPG, PNG, WebP, AVIF, GIF e BMP; SVG e outros arquivos são recusados.
- No servidor, `POST /fotos` aceita apenas imagens (multer, até 15 MB) e armazena em `server/uploads/`.
- A localização da loja fica apenas no navegador (`ferragem-loja-v2`) e não entra no backup. Para sincronizar localização na nuvem, é preciso enviar as coordenadas pelo endpoint de sincronização (pendente).

## PWA / instalação no celular

A pasta `web/` contém os cinco arquivos da versão instalável (HTML, ícones 192/512, manifest, service worker com versão hash).

```powershell
npm.cmd run preview
```

Abra `http://127.0.0.1:8741/` no Chrome/Edge e instale pelo navegador.

No celular (ou para notificações/localização reais), a pasta `web/` precisa estar em um endereço HTTPS estável acessível pelo aparelho. No Android, use "Instalar" do navegador. No iPhone, use **Compartilhar → Adicionar à Tela de Início** no Safari. O primeiro acesso prepara a interface para reabertura offline. O arquivo HTML aberto diretamente (`file://`) não oferece instalação web nem service worker, e notificações e localização costumam ficar bloqueadas ou indisponíveis conforme o navegador. A entrega é local, sem hospedagem ou publicação em lojas.

O app é PWA (progressive web app): funciona off-line, instala no celular, mas não é empacotado como APK/IPA nativo. Para publicar em lojas de aplicativos, é preciso envolvê-lo em um wrapper nativo (Capacitor/Cordova) — ainda não feito (pendente).

## Scripts de teste (qualidade e segurança)

Estes scripts validam o servidor quando ele está rodando:

```powershell
# Teste de carga: 1, 10, 100 e 1000 clientes simultâneos
SENHA_LOJA=sua-senha node scripts/teste-carga.js [BASE_URL]

# Simulação de ataque de hacker: brute force, rotas sem token, dados malformados,
# XSS, path traversal, upload de arquivo não-imagem
SENHA_LOJA=sua-senha node scripts/ataque-hacker.js [BASE_URL]
```

O teste de carga reporta sucessos, erros, taxa de erro, p95/p99 e req/s. O ataque hacker verifica rate limit (429), acesso não autorizado (401/403), validação de entrada (400/422/500), XSS e traversal.

## Testes

```powershell
npm.cmd test
```

- `tests/modelo.test.js` — cálculos e validações (centavos, clientes, lançamentos, produtos, promoções)
- `tests/avisos.test.js` — avisos e localização
- `tests/seguranca.test.js` — credenciais, integridade, isolamento, estornos, Pix
- `tests/navegador.test.js` — telas, instalação web, impressão, teclado, larguras 320–1440 px, prévia em iframe, restauração

Defina `CHROME_PATH` para usar o Edge. `FERRAGEM_WEBKIT=1` testa com WebKit do Playwright. `FERRAGEM_EVIDENCIAS` indica pasta opcional para capturas.

## Primeiro acesso da loja

1. Faça a configuração em particular, antes de entregar o aparelho a qualquer pessoa. Informe o nome da loja e o local de atendimento que devem constar nos recibos. Escolha uma senha exclusiva de pelo menos **12 caracteres**. Não há senha inicial de fábrica.
2. Anote a **chave de recuperação** em lugar privado, fora do aparelho. Quem tiver a chave pode assumir o acesso ao painel. A chave aparece uma vez. Só depois de confirmar que a guardou o app grava a caderneta protegida.
3. Desative o salvamento automático de senhas no perfil compartilhado. Ative o bloqueio de tela do aparelho e use o cadeado do painel sempre que se afastar. Para o cliente consultar, escolha **Área do cliente** ou **Ver como cliente**. Voltar ao painel exige a senha da loja.
4. Em **Fiado → Novo cliente**, informe o nome, o telefone se necessário e o código da ficha. Confira a identidade de quem está no balcão. Passe o aparelho ao titular na tela **Crie sua senha**. Ele escolhe, em particular, uma senha de pelo menos **8 caracteres**. Pegue o aparelho de volta e digite a senha da loja para concluir. Entregue o código ao titular.

O app recusa senhas apenas numéricas, iguais ao código ou à senha de demonstração e algumas escolhas muito previsíveis. Sugira uma frase longa, diferente da senha do banco. O código sozinho não abre a ficha. Após cinco falhas, há uma pausa inicial de 30 segundos, que aumenta até cinco minutos. Essa proteção vale neste navegador e separa as tentativas de cliente das da loja.

O painel bloqueia após **5 minutos** sem uso. A consulta, a assinatura e a exibição isolada do recibo expiram após **2 minutos**. Trocar de aba durante um atendimento ou recarregar a página também pode encerrar a sessão. Confira o extrato antes de repetir uma operação interrompida.

## Compras, pagamentos e contestações

| Situação | Procedimento no balcão |
|----------|------------------------|
| O cliente vai comprar no fiado | Abra a ficha, toque em **Anotar compra**, descreva os itens, confira o preço e escolha **Pedir assinatura**. O painel fica bloqueado. O cliente lê o nome, a loja, a data, os itens e o total, assina, digita a própria senha e confirma o aceite. Quando ele devolver o aparelho, confira a operação e autorize com a senha da loja. Espere o comprovante aparecer antes de considerar a compra registrada. |
| O cliente está pagando | Em **Registrar recebimento**, informe o valor e a forma. Confira a entrada do dinheiro. A pessoa que recebeu pela loja informa seu nome, assina e confirma o valor com a senha da loja. O recibo dá quitação da quantia registrada. Um pagamento parcial pode deixar saldo em aberto. Confira o aviso antes de gerar crédito. |
| “Já paguei” | Em **Fiado → Conferir comprovante**, informe o número e, se possível, o valor da via. Confira se é um **pagamento**, se pertence ao titular, a data, a forma e eventual estorno. Um pagamento já registrado não deve ser lançado de novo. Sem via, confira a ficha e o caixa ou banco antes de decidir. A ausência de registro, por si só, não resolve a divergência. |
| “Não fiz essa compra” | Abra a linha no extrato. Confira a descrição, o valor, a data, o nome usado na época, o aceite e a assinatura. Entregue a via ao titular. Ouça a contestação e confira também os documentos da venda. Uma ficha antiga pode conter registros sem assinatura. |
| Houve um erro | Abra a linha e escolha **Estornar lançamento**. Confira a referência e o saldo previsto, identifique o responsável, informe o motivo e autorize. O estorno integral aparece em uma nova linha e o original continua marcado como estornado. Se necessário, faça um novo lançamento, com nova assinatura. O app não movimenta dinheiro no banco. |

**Pix e transferências:** confira o crédito no extrato da loja antes de registrar. Uma captura de tela ou um agendamento não comprovam o crédito. Para Pix, o campo opcional **ID da transação Pix** aceita o `EndToEndId` de 32 caracteres iniciado por `E`. O app guarda um resumo vinculado à loja e os seis caracteres finais. Quando informado, o mesmo ID não pode dar baixa em dois pagamentos ativos, mesmo em fichas diferentes. Se a ficha estava errada, estorne o registro original antes de refazer. A busca por esse ID retorna o lançamento mais recente. Sem o ID, o app ainda sinaliza possível repetição pelo tipo, valor, ficha e dia. **Não há consulta automática ao banco.**

**Assinatura:** use o dedo, uma caneta de tela ou o mouse. Pelo teclado, foque a área, navegue com as setas e use a barra de espaço para começar e terminar o traço. `Shift` reduz o passo. **Limpar** permite assinar novamente. Se houver erro na compra, cancele antes de assinar. O aceite se refere à compra apresentada; o saldo anterior é informado separadamente pela loja.

**Via do cliente:** cada novo lançamento tem um número com prefixo `C` (compra), `P` (pagamento) ou `E` (estorno). Use **Imprimir / salvar PDF** para entregar uma via individual, sem telefone ou código de acesso. Se for passar o aparelho para a pessoa fotografar a via, toque primeiro em **Bloquear e mostrar ao cliente**. Ao fechar, o painel permanece bloqueado. O extrato completo também pode ser impresso. A janela de impressão e o formato PDF dependem do navegador.

## Senhas e atendimento ao titular

- **Minha conta** pede código e senha. Mostra apenas o extrato daquela pessoa e os respectivos comprovantes. A outra aba, **Promoções**, é pública. Toque em **Sair da conta** ao terminar.
- A opção **Trocar minha senha** pede a senha atual do cliente e a nova senha. A loja confirma a gravação ao receber de volta o aparelho. Se o cliente esqueceu a senha, abra a ficha em **Senha do cliente**, confira presencialmente a identidade e informe quem fez a conferência. O titular escolhe a nova senha. A redefinição fica no histórico de senha e é sinalizada ao cliente. Não peça que ele diga a senha em voz alta.
- Para trocar a senha da loja, abra **Preferências → Alterar senha da loja**. Em caso de esquecimento, use **Esqueci a senha da loja** com a chave guardada. Nos dois casos, guarde a nova chave e baixe outra cópia. A chave anterior deixa de abrir a caderneta atual. As cópias já baixadas continuam dependendo da senha da época.
- Sem a senha e sem a chave de recuperação, o painel atual não pode ser recuperado pelo app. Uma cópia anterior ainda pode ser restaurada em outro perfil com a senha que protege aquele arquivo.

## Trazer os dados do arquivo anterior

**Se a tela indicar que já há registros anteriores neste navegador:** encerre as abas da versão antiga. Só a pessoa responsável pela loja deve configurar a primeira senha. A conversão ocorre depois de autorizar a proteção e confirmar a guarda da chave. Até lá, os registros antigos permanecem como estavam, sem criptografia. A primeira versão, que usa `ferragem-app-v1`, permanece separada.

**Se a primeira tela estiver vazia ou os dados estiverem no HTML original:** abra `app-ferragem-simples.html` no perfil usado pela loja e escolha **Backup → Baixar backup completo**. Guarde o JSON original em local privado. Configure a loja na versão nova, saia da demonstração e use **Importar backup** ou **Backup → Escolher arquivo**. Confira as quantidades, o total a receber e algumas fichas antes de retomar o atendimento.

O app aceita os JSONs anteriores com `clientes`, `lanc`, `prod` e `promo`, valores em reais, com ou sem fotos e preço anterior. As fichas importadas de arquivos antigos aparecem sem senha. Abra cada uma com o titular presente e toque em **Ativar acesso** para habilitar a consulta e novas compras. Lançamentos antigos continuam identificados como **Anterior · sem assinatura**. Nenhuma assinatura é criada retroativamente.

## Uso diário e catálogo

- **Fiado:** procure por nome, telefone ou código e filtre por situação. O total a receber soma as dívidas em aberto. Um crédito pertence àquela ficha. O indicador de recebimentos do mês desconsidera pagamentos estornados.
- **Quantidade:** para vender por unidade, metro ou peso, escolha o produto e preencha a quantidade sem separador de milhar, com até três casas decimais. Por exemplo, `2,5` a `12,99` resulta em **R$ 32,48**. Ajustar o preço nessa tela vale só para essa compra. O preço do catálogo pode mudar sem alterar os comprovantes anteriores.
- **Produtos (catálogo opcional):** cadastre em **Produtos** só o que quiser reaproveitar nas compras ou copiar para uma promoção. Não é preciso cadastrar todo o catálogo da loja. O nome e o preço são obrigatórios; categoria e foto são opcionais.
- **Promoções “De X por Y”:** em **Promoções**, informe o título e o preço promocional (“Por”). O preço anterior (“De”) é opcional: quando preenchido, precisa ser maior que o promocional, e a oferta aparece como **De R$ 69,90 por R$ 52,10**; sem ele, aparece só **Por R$ 52,10**. O formulário também aceita **Copiar de um produto cadastrado**, que preenche nome, foto e preço normal para você ajustar o valor promocional. Uma oferta sem data permanece ativa; com data, vale até o fim do último dia informado. Promoções encerradas não aparecem na prévia do cliente. Para aplicar uma oferta na compra, informe o preço combinado.
- **Fotos:** no formulário de produto ou de promoção, toque em **Escolher foto** ou arraste uma imagem para a área indicada. No catálogo, também é possível arrastar uma imagem diretamente sobre um item para anexar ou trocar a foto. A imagem é tratada no próprio aparelho: fica com até 640 px no maior lado, é recodificada em WebP (ou JPEG), perde os metadados (inclusive localização) e cabe no limite do backup. São aceitas imagens JPG, PNG, WebP, AVIF, GIF e BMP; SVG e outros arquivos são recusados com aviso. A foto fica dentro do JSON de backup, que cresce conforme a quantidade de imagens.
- **Ordenar produtos e promoções:** com dois ou mais itens, toque em **Ordenar**. Arraste pelo ícone ou use as setas (no celular, use as setas) e toque em **Concluir ordem**. A ordem é salva a cada mudança. Na área do cliente, aparecem somente as promoções ativas, nessa mesma ordem.
- **Preferências:** escolha o tema do sistema, claro ou escuro. O ícone de olho esconde os valores da caderneta na tela. Para imprimir ou usar o saldo total, volte a exibi-los. Em **Avisos e localização** ficam os ajustes de avisos da loja e da prévia do cliente.

## Avisos e localização

**No painel da loja:** toque no sino do topo ou em **Preferências → Localização e avisos da loja**. Informe latitude e longitude (ou toque em **Usar localização deste aparelho**, que só consulta o GPS quando você pede), escolha um raio de 30 a 5.000 metros (padrão 150) e marque **Loja aberta agora** quando for o caso. A localização da loja fica salva só neste navegador (`ferragem-loja-v2`) e não entra no JSON de backup.

**Na prévia do cliente:** toque no sino do topo ou em **Preferências → Configurar meus avisos**. Há duas opções:

- **Novas promoções:** avisa quando uma oferta nova ou alterada entra em vigor, com o app aberto. A mesma oferta não é avisada de novo; mudar título, descrição, preços ou prazo conta como oferta nova, trocar só a foto não.
- **Estamos abertos por perto:** enquanto o app estiver aberto e visível, usa a localização do aparelho apenas para calcular a distância até a loja e avisar quando o cliente estiver dentro do raio e a loja estiver aberta. Há um intervalo mínimo de 6 horas entre avisos de proximidade.

Ao salvar com uma opção marcada, o navegador pede permissão para notificações. Se a permissão for bloqueada, o diálogo explica como liberar. Desmarcar os avisos e salvar desliga tudo e apaga o histórico de avisos. As preferências ficam só neste aparelho (`ferragem-avisos-v2`), fora do backup. A localização do cliente não é gravada nem enviada; o app guarda apenas a data do último aviso de proximidade. O texto de permissão e as limitações podem ser revistos a qualquer momento no próprio diálogo **Avisos**.

**Limites importantes dos avisos:**

- Tudo funciona apenas no navegador em que os dados da loja estão salvos e na prévia do cliente. Hoje não há envio de um aparelho para outro: para um cliente receber avisos no celular dele, seria preciso hospedar o app com contas, sincronização e envio push (servidor), o que esta versão não faz.
- Não há aviso em segundo plano, com o app fechado, por SMS ou por push de servidor. O aviso de proximidade só é verificado com a página aberta e visível; no celular, o sistema pode suspender a aba ao bloquear a tela.
- Notificações, localização e instalação web exigem HTTPS ou localhost na maioria dos navegadores. Abrindo o HTML direto (`file://`), o app continua funcionando para caderneta, catálogo, fotos, ordenação e backup, mas esses recursos podem ficar indisponíveis ou bloqueados.
- GPS tem margem de erro de dezenas de metros; use um raio confortável. Se a loja for marcada como fechada, o aviso de proximidade não dispara.

## Como conservar os registros

1. Ao fechar o caixa, depois de trocar senhas e antes de mudar de aparelho, perfil, navegador ou caminho do arquivo, faça **Backup → Baixar backup completo**. Digite a senha da loja. O JSON inclui os acessos e as vias assinadas, protegidos pela senha da loja que valia no download. Guarde cópias datadas em local privado fora do aparelho, separadas da senha. Evite sobrescrever a única cópia anterior.
2. Em **Verificar backup**, selecione o arquivo baixado e forneça a senha da época. O app abre a cópia, confere os selos e compara seu conteúdo com a caderneta ativa. Avisa se for de outra caderneta ou se faltarem comprovantes. A verificação não restaura dados.
3. Para restaurar, configure o painel em um perfil vazio e use **Backup → Escolher arquivo**. Digite a senha da cópia, confira o nome da loja, a quantidade de registros e o saldo e autorize com a senha do painel de destino. O destino mantém a própria senha da loja e chave de recuperação. Os clientes usam as senhas válidas **na data da cópia**. Compare a última venda e o último recebimento com as vias emitidas antes de voltar a usar a caderneta.

Restaurar substitui as listas locais, sem mesclar. O app impede a restauração sobre lançamentos ou acessos ativos. Se houver apenas dados de catálogo ou fichas antigas sem histórico nem senha, faça backup deles antes de aceitar a substituição. A leitura aceita JSONs de até 16 MB. O espaço efetivo de gravação no navegador costuma ser menor, e fotos e assinaturas o consomem. A aba **Backup** mostra o tamanho aproximado. A partir de 3 MB, o painel alerta sobre o espaço.

Se aparecer erro de gravação, confirme a última operação no extrato antes de repeti-la. Faça uma cópia e confira o espaço disponível e as permissões. Se precisar, reduza as fotos do catálogo. Se a leitura estiver bloqueada, preserve o perfil atual e confira a última cópia em um perfil separado. **Não limpe os dados do navegador** para tentar recuperar o acesso. Uma janela anônima ou um navegador que descarte os dados ao sair também pode fazer a caderneta desaparecer.

**Planilha:** o CSV exige autorização da loja e contém nome, telefone e saldo em texto aberto. Guarde-o com acesso restrito. Para restaurar, use o backup completo JSON.

## Privacidade, regras e limites

Este é um resumo técnico, não um parecer jurídico; antes de operar com dados reais de clientes, confirme os procedimentos com um advogado e um contador.

- **Dados locais:** `ferragem-app-v2` contém o painel e os extratos individuais criptografados. As promoções são públicas. A localização comercial (`ferragem-loja-v2`), as preferências de avisos (`ferragem-avisos-v2`), a aparência, a opção de ocultar saldos e os contadores de tentativas ficam fora do backup. Não há servidor de contas, sincronização ou análise de uso. O service worker guarda apenas a interface em cache.
- **Dados pessoais:** informe o cliente sobre o uso das informações, da assinatura e dos recibos, colete só o necessário e defina como atender a pedidos de acesso, correção e revisão. O app guarda a imagem final da assinatura. Não mede pressão, velocidade ou localização para autenticar o traço. Evite dados de cartões, CPF ou documentos em campos livres. Proteja também as vias impressas, os PDFs e os backups antigos sem senha. Uma ficha com histórico financeiro não pode ser apagada pela interface. Estabeleça base legal, prazos de guarda, descarte e um procedimento de atendimento acessível com orientação profissional.
- **O que o selo comprova:** o app verifica se o conteúdo confere com as chaves locais de emissão. O código do recibo permite consultar a situação naquela caderneta. Assinatura desenhada, senha e selo ajudam a documentar uma operação. Não há certificação ICP-Brasil, validação externa da identidade, carimbo de tempo independente, autenticação individual de funcionários ou confirmação bancária. A hora vem do aparelho. Um PDF, foto ou papel fora do app precisa ser confrontado com o registro atual.
- **Limites de confiança:** quem controla o aparelho, o navegador ou o código pode copiar, substituir ou apagar dados e restaurar uma versão anterior. A pausa por falhas é local. O responsável com acesso ao painel também pode iniciar uma redefinição de senha de cliente. Restrinja o acesso ao caixa, confira a identidade presencialmente, ofereça a via ao titular e mantenha cópias independentes. Não entregue ao cliente o aparelho com o painel aberto.
- **Avisos e consentimento:** as notificações dependem de permissão do navegador e de ativação explícita no diálogo de avisos, que podem ser desligadas a qualquer momento. A localização é usada só para calcular a distância até a loja, não é guardada nem transmitida. Evite ativar avisos em aparelhos de terceiros sem o consentimento de quem usa.
- **Ofertas (CDC):** só preencha o preço “De” quando esse valor normal realmente tiver sido praticado antes da promoção; o app apenas verifica se o “De” é maior que o “Por” e não comprova o preço anterior. Guarde anúncios, etiquetas ou registros que comprovem a oferta. Preço, prazo, foto e descrição devem ser claros e verdadeiros; a foto cadastrada deve ser do produto real.
- **Não é documento fiscal:** a caderneta controla fiado e pagamentos da loja, mas não substitui nota fiscal, livro fiscal ou obrigações contábeis.
- **Para ir além:** atender clientes em outros aparelhos com contas, notificações push reais, geofencing em segundo plano e sincronização exige backend com autenticação, autorização por perfil, HTTPS, política de privacidade, rotina de backups e revisão jurídica.

Referências para orientar os procedimentos: [Código Civil, arts. 319 e 320](https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm#art319), [MP 2.200-2/2001, art. 10](https://www.planalto.gov.br/ccivil_03/mpv/antigas_2001/2200-2.htm#art10), [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) e [Código de Defesa do Consumidor](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm).

## Manutenção

Edite `src/` e gere os arquivos de entrega novamente. `modelo.js` calcula em centavos e valida as listas de clientes, lançamentos, produtos e promoções. `seguranca.js` usa Web Crypto, PBKDF2-SHA-256 com 600.000 iterações e sal aleatório por senha, AES-GCM de 256 bits e ECDSA P-256. `cofre.js` separa os extratos e o painel, abre os formatos `Ferragem/cofre/3` e `Ferragem/backup/3` e confere as cópias. `armazenamento.js` usa uma única escrita na chave `ferragem-app-v2` e preserva `ferragem-app-v1`.

`sincronizacao.js` conecta o frontend ao servidor de nuvem (login, pull, push, envio de fotos). `comprovantes.js` vincula as declarações ao conteúdo emitido. Preserve os textos e a ordem dos campos assinados ao evoluir o formato: alterações exigem compatibilidade com as versões anteriores. `assinatura.js`, `balcao.js`, `atendimento.js` e `app.js` tratam do desenho, das confirmações e das sessões. `avisos.js`, `fotos.js`, `telas.js`, `formularios.js` e `interface.js` completam a interface. O `sw.js` trata a abertura offline e o toque nos avisos.

Na pasta `app-ferragem`, com Node.js 22+ e Chrome instalado:

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
npm.cmd run lint
npm.cmd test
```

O build atualiza `../App Ferragem - revisado.html` e `web/`. Os testes usam perfis temporários e dados fictícios. `tests/modelo.test.js` cobre cálculos e validações, `tests/avisos.test.js` cobre avisos e localização, `tests/seguranca.test.js` cobre credenciais, integridade, isolamento, estornos e Pix. `tests/navegador.test.js` percorre as telas, a instalação web, a impressão, o teclado, as larguras de 320 a 1440 px, a prévia em iframe sem `allow-forms`, a restauração e a conferência de cópias. Os avisos usam permissões e localização simuladas.

Para usar o Edge, defina `CHROME_PATH` com o caminho do executável. Para testes complementares com o WebKit do Playwright já instalado, use `FERRAGEM_WEBKIT=1` e selecione casos que não dependam de PDF ou do protocolo de depuração do Chromium. `FERRAGEM_EVIDENCIAS` indica uma pasta opcional para capturas de teste. A licença SIL Open Font License 1.1 da fonte DM Sans acompanha os dois HTMLs gerados.

## Segurança (checklist antes de qualquer commit)

- [ ] Nenhum segredo hardcoded (API keys, senhas, tokens) — `SENHA_LOJA` vem só de variável de ambiente
- [ ] Todos os inputs de usuário validados
- [ ] Rate limiting em todos os endpoints
- [ ] XSS prevenido (HTML sanitizado)
- [ ] Erros não vazam dados sensíveis
- [ ] `server/.env` está no `.gitignore`
- [ ] `SENHA_EXEMPLO = "Marina na demo"` em `src/seguranca.js` é usado **apenas** para validação negativa, nunca é credencial ativa nem gravada no cofre/backup

## Git / hospedagem

O repositório remoto é `https://github.com/Daniellllllll1/FerragemAPP.git` (está vazio). Para subir todo o código:

```powershell
git init
git add .
git commit -m "feat: versão 3 com servidor de nuvem, sincronização, auditoria e push"
git remote add origin https://github.com/Daniellllllll1/FerragemAPP.git
git push -u origin master
```

O branch local é `master` (não `main`). Não commite `server/.env` nem senhas reais.

## Trabalhos sugeridos (próximos passos)

1. Completar o `git push` para o GitHub.
2. Criar `server/.env` com `SENHA_LOJA` real (ou passar via env ao iniciar).
3. Tela de login do atendente no frontend.
4. Envio de eventos de auditoria do frontend ao editar fichas.
5. Relatório PDF de contas a receber e vendas.
6. Conexão WebSocket do frontend (`/sincronizar-ws`) para sincronização em tempo real.
7. Envio de localização na sincronização (coordenadas da loja na nuvem).
8. Empacotar PWA como app nativo (Capacitor/Cordova) para lojas de aplicativo.
9. Rodar scripts de teste de carga e ataque hacker com servidor ao ar na nuvem.

## Licença

A fonte DM Sans está sob SIL Open Font License 1.1. O restante do código é do projeto; usar nos projetos do usuário e de seus clientes, não revender nem publicar os prompts de terceiros.