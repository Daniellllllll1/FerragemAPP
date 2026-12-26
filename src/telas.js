import {
  clientesVisiveis, emCentavos, extrato, hoje, moeda, promocaoAtiva, textoBusca,
} from "./modelo.js";
import { tituloTipo } from "./comprovantes.js";
import {
  arte, botao, dataCurta, destaque, esc, ferramentas, i, iconeBotao, quantidade, selecionar,
  semItens, semResultado, titulo, valor, verValores,
} from "./interface.js";

const dataExtensa = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const mesAtual = new Intl.DateTimeFormat("pt-BR", { month: "long" });
const novoCliente = () => botao("novo-cliente", "Novo cliente", "mais", "primario");
const porPagina = 50;

export function navegacao(ui) {
  const abas = ui.previa
    ? [["fiado", "Minha conta"], ["promo", "Promoções"]]
    : [["fiado", "Fiado"], ["prod", "Produtos"], ["promo", "Promoções"], ["backup", "Backup"]];
  return abas.map(([aba, nome]) => `<button type="button" data-acao="aba" data-id="${aba}"
    ${aba === ui.aba ? 'aria-current="page"' : ""}>${i(aba)}${nome}</button>`).join("");
}

export function acoesTopo(ui, painel) {
  const trocar = ui.previa && painel
    ? `<button type="button" class="botao modo" data-acao="modo" aria-label="Voltar ao painel da loja">${i("voltar", 18)}<span class="modo-longo">Voltar ao painel da loja</span><span class="modo-curto" aria-hidden="true">Painel</span></button>`
    : ui.previa
      ? ""
      : `<button type="button" class="botao modo" data-acao="modo" aria-label="Ver como cliente">${i("pessoa", 18)}<span class="modo-longo">Ver como cliente</span><span class="modo-curto" aria-hidden="true">Cliente</span></button>`;
  const sino = ui.demo ? "" : iconeBotao("avisos", ui.previa ? "Avisos e notificações" : "Localização e avisos da loja", "sino");
  const bloquear = ui.previa || ui.demo ? "" : iconeBotao("bloquear", "Bloquear painel", "cadeado");
  return trocar + sino + iconeBotao("preferencias", "Preferências", "engrenagem") + bloquear;
}

export function avisos(ui) {
  const demo = ui.demo ? `<aside class="modo-demo" aria-label="Demonstração"><div class="limite">
    <span><strong>Exemplos</strong> · Sem salvar</span>${botao("sair-demo", "Sair da demo", "sair", "texto")}</div></aside>` : "";
  const previa = ui.previa ? `<aside class="aviso-previa" aria-label="Área do cliente"><div class="limite">
    <span>Área do cliente · Painel da loja bloqueado</span>${ui.conectado && ui.aba !== "fiado" ? botao("sair-conta", "Sair da conta", "sair", "texto") : ""}</div></aside>` : "";
  return demo + previa;
}

export function rodape(ui) {
  if (ui.previa) return "";
  return ui.demo
    ? `<span>${i("info", 16)}Os exemplos não alteram a sua caderneta.</span>`
    : `<span>${i("local", 16)}Dados salvos só neste navegador</span>
       ${ui.aba === "backup" ? "" : botao("ajuda-backup", "Como proteger meus dados", null, "texto")}
       ${botao("relatorios", "Relatórios", null, "texto")}
       ${botao("configurar-servidor", "Servidor da nuvem", null, "texto")}`;
}

function hojePorExtenso() {
  const data = dataExtensa.format(new Date());
  return `<time class="data-hoje" datetime="${hoje()}">${i("calendario", 18)}${data[0].toUpperCase() + data.slice(1)}</time>`;
}

function resumo({ ui, ix }) {
  return `<section class="resumo" aria-label="Resumo do fiado">
    <svg viewBox="0 0 384 212" class="gravura" aria-hidden="true"><use href="#parafuso"/></svg>
    <div class="total">
      <div class="legenda">Total a receber ${verValores(ui.oculto)}</div>
      ${destaque(ix.total, ui.oculto)}
    </div>
    <div class="metrica">
      <span class="legenda">Em aberto</span>
      <strong>${quantidade(ix.abertos, "cliente", "clientes")}</strong>
    </div>
    <div class="metrica recebido">
      <span class="legenda">Recebido em ${mesAtual.format(new Date())}</span>
      ${destaque(ix.recebido, ui.oculto, true)}
    </div>
  </section>`;
}

function primeiraFicha() {
  return semItens("caderneta", "Nenhum cliente cadastrado",
    "Crie a senha com o titular presente.",
    botao("importar", "Importar backup", "importar", "secundario") +
    botao("demo", "Testar com exemplos", "demo", "texto"));
}

function painel(ctx) {
  const { dados, ui } = ctx;
  const n = dados.clientes.length;
  const opcoes = selecionar("filtro", "Situação", "filtro",
    [["todos", "Todos"], ["aberto", "Em aberto"], ["dia", "Em dia"], ["credito", "Com crédito"]], ui.consulta.filtro)
    + selecionar("ordem", "Ordenar clientes", "ordem",
      [["saldo", "Maior saldo"], ["nome", "Nome A–Z"], ["recente", "Mais recente"]], ui.consulta.ordem);
  const conferir = dados.lanc.some(l => l.comprovante)
    ? botao("localizar-recibo", "Conferir comprovante", "recibo", "secundario") : hojePorExtenso();
  const espaco = ctx.tamanho > 3 * 1024 * 1024
    ? `<div class="nota acesso-pendente">${i("alerta", 18)}<span>A caderneta já ocupa mais de 3 MB. O navegador pode ficar sem espaço para novos registros. Faça uma cópia e confira as fotos do catálogo.</span>
        ${botao("ajuda-backup", "Abrir backup", "backup", "secundario")}</div>` : "";
  return `${titulo("Caderneta de fiado", conferir)}${espaco}${resumo(ctx)}
    <div class="linha-secao"><h2>Clientes${n ? ` <span class="contador">${n}</span>` : ""}</h2>${novoCliente()}</div>
    <section aria-label="Clientes" class="painel">
      ${n ? ferramentas(ui.consulta, "Nome, telefone ou código", opcoes) + resultados(ctx)
          : ui.demo ? semItens("caderneta", "Nenhum cliente cadastrado", "Crie uma ficha para testar o fiado.") : primeiraFicha()}
    </section>`;
}

function iniciais(nome) {
  const partes = nome.trim().split(/\s+/);
  const primeira = Array.from(partes[0])[0];
  const ultima = partes.length > 1 ? Array.from(partes.at(-1))[0] : "";
  return esc(`${primeira}${ultima}`.toLocaleUpperCase("pt-BR"));
}

function valorLinha(centavos, oculto = false, sinal = "") {
  const texto = centavos === null ? "" : sinal + valor(centavos, oculto);
  return `<strong class="valor${texto.length > 14 ? " extenso" : ""}">${texto}</strong>`;
}

function listaClientes({ dados, ix, ui }) {
  const clientes = clientesVisiveis(dados, ix, ui.consulta);
  if (!clientes.length) return semResultado("Nenhum cliente encontrado", "Tente outro nome, telefone ou código.");
  const linha = c => {
    const { saldo, ultima, quantidade: itens } = ix.contas.get(c.id);
    const status = saldo > 0 ? "Em aberto" : saldo < 0 ? "Com crédito" : "Em dia";
    const cor = saldo > 0 ? "pendente" : saldo < 0 ? "credito" : "quitado";
    return `<button type="button" class="linha cliente ${cor}" data-acao="abrir" data-id="${esc(c.id)}">
      <span class="identidade"><span class="iniciais" aria-hidden="true">${iniciais(c.nome)}</span>
        <span><strong>${esc(c.nome)}</strong>${c.tel ? `<small>${esc(c.tel)}</small>` : ""}</span>
      </span>
      <span class="ultima">${itens ? dataCurta(ultima) : "Sem lançamentos"}</span>
      <span class="situacao">${status}</span>
      ${valorLinha(Math.abs(saldo), ui.oculto)}${i("seta", 17)}
    </button>`;
  };
  return `<div class="linha cliente cabecalho-lista" aria-hidden="true"><span>Cliente</span><span class="ultima">Último lançamento</span><span>Situação</span><span class="valor">Saldo</span></div>
    ${pagina(clientes, linha, ui.limite)}`;
}

function compraOuPagamento(l, { ui, ix }) {
  const estorno = l.tipo === "estorno";
  const subtrai = l.tipo === "pag" || (estorno && l.tipoOriginal === "compra");
  const tipo = estorno ? `Estorno de ${tituloTipo(l.tipoOriginal).toLowerCase()}` : tituloTipo(l.tipo);
  const cancelado = ix.estornos.has(l.id);
  const situacao = cancelado ? "Estornado" : !l.comprovante ? "Anterior · sem assinatura"
    : estorno ? "Estorno registrado" : l.tipo === "pag" ? `Recebido · ${esc(l.comprovante.meio)}` : "Compra assinada";
  return `<button type="button" class="linha movimento ${l.tipo}${cancelado ? " estornado" : ""}${l.comprovante ? "" : " anterior"}" data-acao="recibo" data-id="${esc(l.id)}">
    <span class="movimento-icone">${i(estorno ? "girar" : l.tipo, 19)}</span>
    <span class="descricao"><strong>${esc(l.desc || tipo)}</strong><small>${l.desc ? `${tipo} · ` : ""}${dataCurta(l.data)}</small>
      <small class="estado-movimento">${situacao}</small>
      ${l.comprovante ? `<span class="so-impressao numero-extrato">${esc(l.comprovante.numero)}</span>` : ""}</span>
    ${valorLinha(emCentavos(l.valor), ui.oculto, subtrai ? "− " : "+ ")}${i("seta", 17)}</button>`;
}

function ficha(ctx, c) {
  const { ix, ui } = ctx;
  const { saldo, quantidade: itens } = ix.contas.get(c.id);
  const rotulo = saldo < 0 ? "Crédito disponível" : saldo > 0 ? "Saldo em aberto" : "Conta em dia";
  const inicio = ui.previa
    ? botao("sair-conta", "Sair da conta", "sair", "texto")
    : botao("voltar", "Clientes", "voltar", "texto");
  const imprimir = botao("imprimir", "Imprimir extrato", "imprimir", "texto");
  const dadosCliente = ui.previa ? "" : `<div class="dados-cliente">${c.tel ? `<span>${esc(c.tel)}</span>` : ""}
    <span>Código: <strong>${esc(c.codigo)}</strong></span></div>`;
  const editar = ui.previa ? "" : botao("editar-cliente", "Editar cliente", "editar", "secundario", c.id);
  const senha = ui.previa
    ? botao("senha-pessoal", "Trocar minha senha", "cadeado", "texto")
    : botao("senha-cliente", c.acesso ? "Senha do cliente" : "Criar senha do cliente", "cadeado", "texto");
  const pendente = !ui.previa && !c.acesso
    ? `<div class="nota acesso-pendente">${i("escudo", 18)}<span>Ficha antiga. Ative a senha com o titular presente para liberar a consulta e novas compras.</span>
        ${botao("senha-cliente", "Ativar acesso", null, "secundario")}</div>` : "";
  const acoes = ui.previa ? "" : `<div class="acoes-ficha">
    ${botao("comprar", "Anotar compra", "compra", "claro")}
    ${botao("receber", "Registrar recebimento", "pag", "contorno")}
  </div>`;
  const ultimaTroca = ctx.historico?.at(-1);
  const avisoSenha = ui.previa && ultimaTroca?.evento === "redefinicao"
    ? `<p class="nota aviso-senha">${i("escudo", 18)}<span>Senha redefinida no balcão em ${esc(new Date(ultimaTroca.quando).toLocaleString("pt-BR"))}. Se não pediu a troca, fale com a loja.</span></p>` : "";
  return `<div class="so-impressao">Ferragem · Extrato de fiado · ${dataCurta(hoje())}${ui.demo ? " · Demonstração" : ""}</div>
    <div class="linha-voltar">${inicio}${ui.oculto ? "" : imprimir}</div>
    <div class="ficha-nome"><div><h1 tabindex="-1">${esc(c.nome)}</h1>${dadosCliente}</div>${editar}</div>
    ${pendente}<section class="resumo ficha ${ui.previa ? "consulta" : ""}" aria-label="Saldo do cliente">
      <div class="total"><div class="legenda">${rotulo} ${verValores(ui.oculto)}</div>${destaque(Math.abs(saldo), ui.oculto)}</div>
      ${acoes}${ui.previa ? '<svg viewBox="0 0 384 212" class="gravura" aria-hidden="true"><use href="#parafuso"/></svg>' : ""}
    </section>
    ${avisoSenha}<div class="linha-secao"><h2>Extrato${itens ? ` <span class="contador">${itens}</span>` : ""}</h2>${pendente ? "" : senha}</div>
    <section class="painel" aria-label="Lançamentos">${itens ? resultados(ctx)
      : semResultado("Nenhum lançamento", ui.previa ? "Ainda não há compras ou pagamentos nesta conta." : "Use os botões acima para registrar uma compra ou um pagamento.", false)}
    </section>${ui.previa ? '<p class="ajuda-consulta">Não reconhece um lançamento? Abra a linha e informe o número do comprovante no balcão para pedir a revisão.</p>' : ""}`;
}

function categoriaProdutos({ ui, dados }) {
  const categorias = [...new Set(dados.prod.map(p => p.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return categorias.length ? selecionar("categoria", "Categoria", "filtro",
    [["", "Todas as categorias"], ...categorias.map(c => [c, c])], ui.consulta.categoria) : "";
}

function valoresPromocao(p) {
  const de = p.precoDe === null || p.precoDe === undefined ? null : moeda(emCentavos(p.precoDe));
  const por = p.preco === null || p.preco === undefined ? null : moeda(emCentavos(p.preco));
  return { de, por };
}

function miniatura(foto, classe = "miniatura") {
  return `<span class="${classe}"><img src="${esc(foto)}" alt="" loading="lazy" decoding="async"></span>`;
}

function prazoPromo(p) {
  return p.ate ? `${promocaoAtiva(p) ? "Válida até" : "Encerrada em"} ${dataCurta(p.ate)}` : "Sem data de término";
}

function precoCatalogo(p, produto) {
  if (produto) return `<span class="preco-catalogo"><strong class="valor preco-por">${moeda(emCentavos(p.preco))}</strong></span>`;
  const { de, por } = valoresPromocao(p);
  return `<span class="preco-catalogo">
    ${de ? `<span class="preco-de">De ${de}</span>` : ""}
    ${por ? `<strong class="valor preco-por">${de ? "por " : "Por "}${por}</strong>` : `<span class="valor preco-por sem">Consulte</span>`}
  </span>`;
}

function precoTexto(p, produto) {
  if (produto) return moeda(emCentavos(p.preco));
  const { de, por } = valoresPromocao(p);
  if (de && por) return `De ${de} por ${por}`;
  if (por) return `Por ${por}`;
  return "Consulte o preço na loja";
}

function linhaCatalogo(p, produto, indice, total, ui) {
  const nome = produto ? p.nome : p.titulo;
  const detalhe = !produto && p.texto ? `<span class="detalhe-promo">${esc(p.texto)}</span>` : "";
  const meta = produto ? (p.cat ? `<small>${esc(p.cat)}</small>` : "") : `<small>${prazoPromo(p)}</small>`;
  const foto = p.foto ? miniatura(p.foto) : "";
  const lista = produto ? "prod" : "promo";
  if (ui.ordenando && !ui.previa) {
    const posicao = indice === 0 ? "primeiro" : indice === total - 1 ? "último" : "";
    const controles = `<div class="controles-ordem">
      <button type="button" class="so-icone" data-acao="mover-cima" data-id="${esc(p.id)}" aria-label="Mover ${esc(nome)} para cima" title="Mover para cima" ${indice === 0 ? "disabled" : ""}>${i("subir", 18)}</button>
      <button type="button" class="so-icone" data-acao="mover-baixo" data-id="${esc(p.id)}" aria-label="Mover ${esc(nome)} para baixo" title="Mover para baixo" ${indice === total - 1 ? "disabled" : ""}>${i("descer", 18)}</button>
    </div>`;
    return `<div class="linha item-catalogo ordenavel" draggable="true" data-arrastar data-id="${esc(p.id)}" data-posicao="${esc(posicao)}">
      <span class="alca" aria-hidden="true" title="Arraste para mudar de lugar">${i("alca", 20)}</span>
      <div class="descricao-catalogo">${foto}<span class="texto-catalogo"><strong>${esc(nome)}</strong>${detalhe}${meta}
        <span class="preco-ordem">${esc(precoTexto(p, produto))}</span></span></div>
      ${controles}
    </div>`;
  }
  return `<button type="button" class="linha item-catalogo" data-acao="editar-${lista}" data-id="${esc(p.id)}" data-soltar-foto="${lista}">
    <span class="descricao-catalogo">${foto}<span class="texto-catalogo"><strong>${esc(nome)}</strong>${detalhe}${meta}</span></span>
    ${precoCatalogo(p, produto)}${i("seta", 17)}
  </button>`;
}

function cartaoPromocao(p) {
  const { de, por } = valoresPromocao(p);
  const foto = p.foto ? `<div class="foto-cartao"><img src="${esc(p.foto)}" alt="" loading="lazy" decoding="async"></div>` : "";
  const precos = `<div class="precos-promo">
    ${de ? `<span class="preco-de">De ${de}</span>` : ""}
    ${por ? `<strong class="preco-por">${de ? "por " : "Por "}${por}</strong>` : `<span class="preco-por sem">Consulte o preço na loja</span>`}
  </div>`;
  return `<article class="linha item-catalogo cartao-promo">
    ${foto}
    <div class="conteudo-cartao">
      <strong class="titulo-promo">${esc(p.titulo)}</strong>
      ${p.texto ? `<p class="detalhe-promo">${esc(p.texto)}</p>` : ""}
      <small>${prazoPromo(p)}</small>
      ${precos}
    </div>
  </article>`;
}

function catalogo(ctx) {
  const { ui, dados } = ctx;
  const produtos = ui.aba === "prod";
  const nome = produtos ? "Produtos" : "Promoções";
  const ordenando = ui.ordenando && !ui.previa;
  const total = (produtos ? dados.prod : dados.promo).length;
  const novo = ui.previa || ordenando ? "" : produtos
    ? botao("novo-prod", "Novo produto", "mais", "primario")
    : botao("nova-promo", "Nova promoção", "mais", "primario");
  const ordenar = !ui.previa && total > 1
    ? botao("ordenar", ordenando ? "Concluir ordem" : "Ordenar", ordenando ? "correto" : "alca", "secundario") : "";
  const acoes = ordenar + novo ? `<div class="acoes-catalogo">${ordenar}${novo}</div>` : "";
  const ativas = dados.promo.filter(p => promocaoAtiva(p)).length;
  let conteudo;
  if (produtos && !dados.prod.length) {
    conteudo = semItens("caixa", "Catálogo vazio", ui.previa ? "Ainda não há produtos para consultar."
      : "O catálogo é opcional: cadastre só os produtos que quiser reutilizar nas compras ou copiar para uma promoção.");
  } else if (!produtos && (ui.previa ? ativas === 0 : total === 0)) {
    conteudo = semItens("etiqueta", ui.previa ? "Nenhuma promoção no momento" : "Nenhuma promoção cadastrada",
      ui.previa ? "As ofertas da loja aparecem aqui enquanto estiverem valendo."
        : "Crie uma oferta com o preço “de” e o preço “por”. O “de” é opcional e só deve ser preenchido quando o preço normal foi praticado antes.");
  } else if (ordenando) {
    conteudo = `<p class="ordenar-ajuda">${i("alca", 19)}<span>Arraste pelo ícone ou use as setas para mudar a ordem. No celular, use as setas. Esta ordem fica salva e vale na tela do cliente.</span></p>${resultados(ctx)}`;
  } else {
    const opcoes = produtos ? categoriaProdutos(ctx) : ui.previa ? "" : selecionar("filtro", "Validade", "filtro",
      [["todos", "Todas"], ["ativas", "Ativas"], ["encerradas", "Encerradas"]], ui.consulta.filtro);
    conteudo = ferramentas(ui.consulta, produtos ? "Produto ou categoria" : "Buscar promoção", opcoes) + resultados(ctx);
  }
  return `${titulo(nome, acoes)}<section class="painel catalogo ${ui.previa && !produtos ? "catalogo-cliente" : ""}" aria-label="${nome}">${conteudo}</section>`;
}

function listaCatalogo({ ui, dados }) {
  const produto = ui.aba === "prod";
  if (ui.ordenando && !ui.previa) {
    const lista = produto ? dados.prod : dados.promo;
    return pagina(lista, (p, indice) => linhaCatalogo(p, produto, indice, lista.length, ui), lista.length);
  }
  const { busca, categoria, filtro } = ui.consulta;
  const termo = textoBusca(busca);
  const lista = produto
    ? dados.prod.filter(p => (!categoria || p.cat === categoria) && textoBusca(`${p.nome} ${p.cat}`).includes(termo))
    : dados.promo.filter(p => {
      if (ui.previa) return promocaoAtiva(p) && textoBusca(`${p.titulo} ${p.texto}`).includes(termo);
      if (filtro === "ativas" && !promocaoAtiva(p)) return false;
      if (filtro === "encerradas" && promocaoAtiva(p)) return false;
      return textoBusca(`${p.titulo} ${p.texto}`).includes(termo);
    });
  if (!lista.length) return semResultado("Nada encontrado", "Tente outro termo ou limpe os filtros.");
  return pagina(lista, ui.previa
    ? p => cartaoPromocao(p)
    : (p, indice) => linhaCatalogo(p, produto, indice, lista.length, ui), ui.limite);
}

export function listaAtual(ctx) {
  const { ui, dados } = ctx;
  if (ui.aba !== "fiado") return listaCatalogo(ctx);
  if (!ui.clienteId) return ui.previa ? "" : listaClientes(ctx);
  return pagina(extrato(dados, ui.clienteId), l => compraOuPagamento(l, ctx), ui.limite, true);
}

function pagina(itens, linha, limite = porPagina, imprimir = false) {
  const restante = itens.length - limite;
  let html = itens.slice(0, limite).map(linha).join("");
  if (restante > 0) {
    html += `<div class="ver-mais">${botao("mais", `Mostrar mais (${restante})`, "baixo", "texto")}</div>`;
    if (imprimir) html += '<div class="so-impressao" id="complemento-extrato"></div>';
  }
  return html;
}

export function completarExtrato(ctx) {
  const { ui, dados } = ctx;
  return extrato(dados, ui.clienteId).slice(ui.limite).map(l => compraOuPagamento(l, ctx)).join("");
}

function resultados(ctx) {
  return `<div id="resultados">${listaAtual(ctx)}</div>`;
}

function minhaConta(ui) {
  const exemplo = ui.demo
    ? `<div class="conta-exemplo"><small>Exemplo da demonstração</small>${botao("entrar-exemplo", "Entrar como Marina Rocha (4821)", "pessoa", "secundario")}</div>`
    : `<div class="conta-exemplo"><small>Quer conhecer o app sem mexer na caderneta?</small>${botao("ver-exemplo", "Abrir exemplo com o código 4821", "demo", "texto")}</div>`;
  const codigoSalvo = localStorage.getItem("ferragem-codigo-cliente-v3") ?? "";
  return `<section class="painel consulta-codigo">
    ${arte("caderneta")}
    <h1 tabindex="-1">Minha conta</h1>
    <p>Use seu código e sua senha para ver o saldo e os comprovantes.</p>
    <form id="consulta" novalidate autocomplete="off">
      <label class="campo" for="codigo-consulta">Código do cliente</label>
      <input id="codigo-consulta" name="codigo" required autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="erro-consulta dica-codigo" value="${esc(codigoSalvo)}">
      <label class="campo" for="senha-consulta">Senha do cliente</label>
      <input id="senha-consulta" name="senhaCliente" type="password" maxlength="128" required autocomplete="off" aria-describedby="erro-consulta dica-codigo">
      <small id="dica-codigo">${ui.demo ? `Exemplo de Marina: 4821 · senha ${esc(ui.senhaExemplo)}.` : "Para criar ou redefinir a senha, fale com a loja no balcão. Não salve a senha neste aparelho."}</small>
      <p id="erro-consulta" class="erro" role="alert"></p>
      <button type="submit" class="botao primario">Consultar extrato</button>
    </form>
    ${exemplo}
  </section>`;
}

export function contagens(dados) {
  return `<dl class="contagens">
    ${[["Clientes", "clientes"], ["Lançamentos", "lanc"], ["Produtos", "prod"], ["Promoções", "promo"]]
      .map(([rotulo, campo]) => `<div><dt>${rotulo}</dt><dd>${dados[campo].length}</dd></div>`).join("")}
  </dl>`;
}

function backup({ ui, dados, tamanho }) {
  return `${titulo("Backup")}
    <div class="colunas-backup">
      <section class="painel resumo-backup">
        <h2>${ui.demo ? "Dados da demonstração" : "Dados neste navegador"}</h2>
        <p>${ui.demo ? "A demonstração fica só na memória. Downloads e restauração ficam desativados."
          : "Salve uma cópia antes de limpar o navegador, trocar de aparelho ou atualizar o arquivo do app."}</p>
        ${contagens(dados)}
        ${ui.demo ? "" : `${botao("baixar", "Baixar backup completo", "baixar", "primario")}
        <small>Cópia criptografada com a senha da loja usada no download. Guarde o arquivo e a senha separadamente.</small>
        <p>Tamanho local aproximado: ${Math.ceil(tamanho / 1024).toLocaleString("pt-BR")} KB. O espaço disponível depende do navegador.</p>
        ${botao("verificar-copia", "Verificar backup", "escudo", "secundario")}
        <small>Compare uma cópia protegida com a caderneta aberta sem substituir dados.</small>`}
      </section>
      <div class="painel outras-acoes">
        <section>
          <h2>Restaurar backup</h2>
          <p>Escolha o JSON da Ferragem, inclusive de versões anteriores. Para proteger os comprovantes, restaure em uma caderneta sem lançamentos nem acessos ativos.</p>
          ${ui.demo ? botao("sair-demo", "Sair da demo", "sair", "secundario") : botao("importar", "Escolher arquivo", "importar", "secundario")}
        </section>
        <section>
          <h2>Planilha do fiado</h2>
          <p>O CSV contém nome, telefone e saldo em texto aberto. Ele não serve para restaurar os lançamentos.</p>
          ${ui.demo ? "" : botao("csv", "Baixar planilha", "planilha", "secundario")}
        </section>
        <section>
          <h2>Relatório de vendas</h2>
          <p>Lista os fiados registrados (tipo compra), com data, cliente, valor e descrição. Não serve para restaurar os lançamentos.</p>
          ${ui.demo ? "" : botao("vendas", "Baixar relatório", "vendas", "secundario")}
        </section>
      </div>
    </div>`;
}

export function tela(ctx) {
  const { ui, dados } = ctx;
  if (ui.aba === "backup" && !ui.previa) return backup(ctx);
  if (ui.aba === "promo" || (ui.aba === "prod" && !ui.previa)) return catalogo(ctx);
  const c = ui.clienteId && dados.clientes.find(cliente => cliente.id === ui.clienteId);
  if (c) return ficha(ctx, c);
  return ui.previa ? minhaConta(ui) : painel(ctx);
}

export function bloqueio(banco) {
  return `<section class="painel consulta-codigo">${arte("caderneta")}<h1 tabindex="-1">Caderneta indisponível</h1>
    <p>${esc(banco.erro)}</p>
    ${banco.bruto !== null ? "<p>Não limpe o navegador. Preserve o perfil atual e confira sua última cópia em um perfil separado. A exportação de dados está bloqueada até a autenticação.</p>" : ""}
    <div class="botoes">
    ${botao("recarregar", "Tentar novamente", "girar", "secundario")}</div>
    ${botao("demo", "Testar com exemplos", "demo", "texto")}</section>`;
}
