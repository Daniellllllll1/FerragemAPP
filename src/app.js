import {
  abrirBanco, APARENCIA, CHAVE, guardarPreferencia, preferencia, PRIVACIDADE,
} from "./armazenamento.js";
import {
  atualizar, anexarLancamento, chaveCodigo, decimal, hoje, indice, lerBackup, montarCSV, montarRelatorioEstoque, montarRelatorioFiado, montarRelatorioVendas, ordenarNome, reordenar as reordenarDados, remover, validar, vazio,
} from "./modelo.js";
import { botao, esc, i } from "./interface.js";
import { acoesTopo, avisos, bloqueio, completarExtrato, listaAtual, minhaConta, navegacao, rodape, tela } from "./telas.js";
import {
  aplicarFoto, atualizarPrevisao, avisoArquivo, avisoFoto, confirmarExclusao, configurarAvisos, configurarLoja,
  copiarProdutoParaPromocao, editor, ErroCampo, gerarCodigo, lerRegistro, preferencias, restauracao, selecionarProduto,
} from "./formularios.js";
import { prepararAssinatura } from "./assinatura.js";
import {
  colherAssinatura, concluirEntrega, consultarExemplo, definirSenhaPessoal, exigirMarca, iniciarExemplos,
  lerNovaSenha, lerSegredo, podeRestaurar, prepararEntrega, prepararEstorno, prepararRecebimento,
} from "./atendimento.js";
import {
  acessoTitular, alterarSenhaLoja, assinarCompra, autorizarEntrega, confirmarDownload, confirmarEstorno,
  confirmarPagamento, dadosLoja, documento, escolherSenhaCliente, guardarRecuperacao, localizarRecibo, pedirSenhaCopia, resultadoCopia,
} from "./balcao.js";
import {
  abrirCofre, abrirComChave, abrirConta, abrirCopia, compararCopia, conferirSenhaLoja, COPIA, criarCofre, criarCopia, identificarLoja,
  lacrar, trocarProtecao,
} from "./cofre.js";
import { localizarComprovante, numero } from "./comprovantes.js";
import { comTentativa, SENHA_EXEMPLO } from "./seguranca.js";
import { prepararFoto } from "./fotos.js";
import {
  configurarServidor, carregarConfiguracao, login, loginAtendente, cadastrarAtendente, obterTipo,
  obterToken, obterUrlServidor,
  enviar, puxar, sincronizar as syncNuvem, enviarFoto as enviarFotoNuvem,
  onSincronizacao, estaConfigurado,
} from "./sincronizacao.js";
import {
  assinaturaPromocao, avisosPadrao, COOLDOWN_PROXIMIDADE, distanciaMetros, formatarDistancia, lerAvisos, lerLoja, lojaPadrao, normalizarAvisos,
  promocoesAtivas, promocoesPendentes, resumoPromocao, salvarAvisos, salvarLoja, validarLoja,
} from "./avisos.js";

const CHAVE_CODIGO_CLIENTE = "ferragem-codigo-cliente-v3";
const CHAVE_ULTIMO_CLIENTE = "ferragem-ultimo-cliente-v3";

const el = seletor => document.querySelector(seletor);
const principal = el("#principal");
const folha = el("#folha");
const arquivo = el("#arquivo");
const arquivoConferencia = el("#verificar-arquivo");
const sistemaEscuro = matchMedia("(prefers-color-scheme: dark)");
if ("virtualKeyboard" in navigator) el('meta[name="viewport"]').content += ", interactive-widget=resizes-content";
const filtrosIniciais = () => ({ busca: "", filtro: "todos", ordem: "saldo", categoria: "" });
const ui = {
  aba: "fiado", clienteId: null, consulta: filtrosIniciais(), limite: 50,
  previa: false, demo: false, ordenando: false, conectado: false, senhaExemplo: SENHA_EXEMPLO,
  tema: preferencia(APARENCIA, "sistema"), oculto: preferencia(PRIVACIDADE, "0") === "1",
  sincronizando: false, configurado: false,
};

let banco = abrirBanco();
let painel = null;
let consulta = null;
let demonstracao = null;
let emEntrega = false;
let avisoEntrada = "";
let dia = hoje();
let ix = indice(banco.publica, dia);
let dialogo = null;
let cadastroAnterior = null;
let relatorioHtmlAtual = "";
let conviteInstalacao = null;
let ultimaNotificacao;
let ultimaLista = null;
let sessao = Date.now();
let expiraEm = 0;
let relogio;
let gravando = false;
let inicioSeletor = null;
const rotas = new Map();
let avisosAtuais = banco.erro ? avisosPadrao() : lerAvisos();
let lojaAtual = banco.erro ? lojaPadrao() : lerLoja();
let vigiaLocalizacao = null;
let verificandoAvisos = false;
let avisoProximidadeEmCurso = false;
let arrastandoId = null;
let alvoFoto = null;

function dados() {
  if (painel) return painel.dados;
  if (consulta) return consulta.dados;
  if (ui.demo) return { ...vazio(), promo: demonstracao.dados.promo };
  return banco.publica;
}

function contexto() {
  return {
    ui, dados: dados(), ix, historico: consulta?.historico,
    tamanho: painel && !ui.demo ? banco.bruto?.length ?? 0 : 0,
  };
}

const titular = () => consulta?.dados.clientes[0]?.id ?? null;
const clienteAtual = () => dados().clientes.find(c => c.id === ui.clienteId);

function normalizarAba() {
  if (!painel && !ui.previa) ui.aba = "fiado";
  if (ui.previa && !["fiado", "promo"].includes(ui.aba)) ui.aba = ui.aba === "prod" ? "promo" : "fiado";
  if (ui.previa) ui.clienteId = ui.aba === "fiado" ? titular() : null;
  if (!painel && !ui.previa && !ui.clienteId) {
    try { ui.clienteId = localStorage.getItem(CHAVE_ULTIMO_CLIENTE) || null; } catch {}
  }
}

function aindaAtivo(versao, operacao) {
  return versao === sessao && operacao === dialogo && (!expiraEm || Date.now() < expiraEm);
}

function validarEtapa(versao, operacao) {
  if (!aindaAtivo(versao, operacao)) throw new Error("A operação foi cancelada ou a sessão terminou.");
  if (!ui.demo && !banco.atual()) throw new Error("A caderneta mudou em outra aba. Abra o painel novamente.");
}

// Cada gravação depende do mesmo diálogo e da mesma sessão até o instante da
// escrita, inclusive após aguardar a derivação da senha ou a trava entre abas.
async function persistir(proxima, versao, operacao, conferir = false) {
  validarEtapa(versao, operacao);
  if (gravando) throw new Error("Aguarde a gravação anterior e tente novamente.");
  if (Boolean(proxima.exemplo) !== ui.demo) throw new Error("Sessão incompatível.");
  gravando = true;
  try {
    const proximaSessao = { ...proxima, dados: validar(proxima.dados, true) };
    if (ui.demo) {
      demonstracao = proximaSessao;
    } else {
      const origem = banco;
      const pacote = await lacrar(proximaSessao);
      if (conferir) await abrirComChave(pacote, proximaSessao.protecao.chave);
      await origem.salvar(pacote, () => origem === banco && aindaAtivo(versao, operacao));
    }
    validarEtapa(versao, operacao);
    return proximaSessao;
  } finally {
    gravando = false;
  }
}

async function registrarAuditoria(acao, alvo, idAlvo, detalhes) {
  if (!estaConfigurado() || ui.demo) return;
  try {
    const resposta = await fetch(`${obterUrlServidor()}/auditoria`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obterToken()}`,
      },
      body: JSON.stringify({ acao, alvo, idAlvo, detalhes }),
    });
    if (!resposta.ok) {
      // Falha de auditoria não impede o uso local.
      return;
    }
  } catch {
    // Ignora erros de rede na auditoria.
  }
}

async function salvar(base, loja = painel?.loja, conferir = false) {
  if (!painel || ui.previa) throw new Error("Entre no painel para alterar a caderneta.");
  const versao = sessao;
  const operacao = dialogo;
  const proxima = await persistir({ ...painel, dados: base, loja }, versao, operacao, conferir);
  validarEtapa(versao, operacao);
  painel = proxima;
  ix = indice(painel.dados);
  if (!ui.demo && estaConfigurado()) {
    syncNuvem(proxima.dados).then(() => {
      registrarAuditoria("salvar", "caderneta", painel?.loja?.nome ?? "desconhecida", { versao: proxima.versao });
    }).catch(() => {
      // Falha de rede não impede o uso local; tenta de novo na próxima gravação.
    });
  }
}

function notificar(texto) {
  const destino = el("#retorno");
  clearTimeout(ultimaNotificacao);
  destino.innerHTML = `${i("correto", 19)}${ui.demo ? "Demo: " : ""}${esc(texto)}`;
  ultimaNotificacao = setTimeout(() => destino.replaceChildren(), 3400);
}

function tema() {
  if (!["sistema", "light", "dark"].includes(ui.tema)) ui.tema = "sistema";
  const escuro = ui.tema === "dark" || (ui.tema === "sistema" && sistemaEscuro.matches);
  document.documentElement.dataset.theme = escuro ? "dark" : "light";
  el('meta[name="theme-color"]').content = escuro ? "#1c1e1d" : "#ffffff";
}

function renderizar(inicio = false) {
  normalizarAba();
  if (inicio) el("#retorno").replaceChildren();
  const semBanco = banco.erro && !ui.demo;
  if (ui.clienteId && !ix.contas.has(ui.clienteId)) ui.clienteId = null;
  const interno = Boolean(painel || ui.previa) && !semBanco && !emEntrega;
  document.body.classList.toggle("sem-painel", !interno);
  document.body.classList.toggle("entrega", emEntrega);
  el("#areas").innerHTML = interno ? navegacao(ui) : "";
  el("#acoes-topo").innerHTML = interno ? acoesTopo(ui) : "";
  el("#avisos").innerHTML = avisos(ui);
  principal.innerHTML = semBanco ? bloqueio(banco) : emEntrega
    ? `<h1 class="aguardando" tabindex="-1">${i("cadeado")} ${ui.demo ? "Demonstração" : "Painel bloqueado"}</h1>`
    : interno ? tela(contexto()) : minhaConta(ui);
  el("#rodape").innerHTML = interno ? rodape(ui) : "";
  const secao = { fiado: ui.previa ? "Minha conta" : "Caderneta de fiado", prod: "Produtos", promo: "Promoções", backup: "Backup" };
  document.title = `Ferragem Anschau · ${secao[ui.aba] ?? "Caderneta"}`;
  if (inicio) {
    window.scrollTo(0, 0);
    principal.querySelector("h1")?.focus({ preventScroll: true });
  }
  atualizarAvisosDeFundo();
}

function filtrar() {
  ui.limite = 50;
  el("#resultados").innerHTML = listaAtual(contexto());
}

function memorizarRota(substituir = false) {
  // Guardar apenas um índice descartável. O histórico não autoriza o acesso.
  const ficha = painel && ui.clienteId ? rotas.size + 1 : null;
  if (ficha) rotas.set(ficha, ui.clienteId);
  const rota = { sessao, aba: ui.aba, ficha, previa: ui.previa };
  try {
    if (substituir) history.replaceState(rota, "");
    else history.pushState(rota, "");
  } catch {
    // Algumas visualizações de arquivo não permitem alterar o histórico.
  }
}

function mudarAba(aba, substituir = false) {
  ui.ordenando = false;
  if (ui.previa && !["fiado", "promo"].includes(aba)) aba = aba === "prod" ? "promo" : "fiado";
  const mesma = ui.aba === aba && !ui.clienteId;
  ui.aba = aba;
  ui.clienteId = ui.previa && aba === "fiado" ? titular() : null;
  ui.consulta = filtrosIniciais();
  ui.limite = 50;
  ultimaLista = null;
  memorizarRota(substituir || mesma);
  renderizar(true);
}

function abrirFicha(id) {
  if (!painel || !ix.contas.has(id)) return;
  ultimaLista = { id, y: window.scrollY, limite: ui.limite };
  ui.clienteId = id;
  ui.limite = 50;
  try { localStorage.setItem(CHAVE_ULTIMO_CLIENTE, id); } catch {}
  memorizarRota();
  renderizar(true);
}

function restaurarLista() {
  if (!ultimaLista) return;
  const { id, y } = ultimaLista;
  document.querySelector(`[data-acao="abrir"][data-id="${id}"]`)?.focus({ preventScroll: true });
  window.scrollTo(0, y);
  ultimaLista = null;
}

// O salto de teclado não é uma rota: um novo fragmento dispararia popstate.
el(".pular").addEventListener("click", evento => {
  evento.preventDefault();
  principal.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

window.addEventListener("popstate", evento => {
  if (emEntrega || dialogo?.tipo === "guardar-chave") {
    cancelar();
    return;
  }
  if (folha.open) fechar();
  const rota = evento.state;
  if (rota?.sessao !== sessao || rota.previa !== ui.previa) {
    mudarAba("fiado", true);
    return;
  }
  const voltando = Boolean(painel && ui.clienteId) && rota.aba === "fiado" && !rota.ficha;
  ui.aba = ["fiado", "prod", "promo", "backup"].includes(rota.aba) ? rota.aba : "fiado";
  ui.ordenando = false;
  ui.clienteId = painel && ui.aba === "fiado" ? rotas.get(rota.ficha) ?? null : null;
  normalizarAba();
  if (!voltando) ui.consulta = filtrosIniciais();
  ui.limite = voltando && ultimaLista ? ultimaLista.limite : 50;
  if (ui.aba !== rota.aba) memorizarRota(true);
  renderizar(true);
  if (voltando) restaurarLista();
});

function renovarPrazo() {
  clearTimeout(relogio);
  const digitando = !painel && [...document.querySelectorAll('input[type="password"]')].some(c => c.value);
  const minutos = consulta || emEntrega || digitando ? 2 : painel || dialogo?.tipo === "guardar-chave" ? 5 : 0;
  expiraEm = minutos ? Date.now() + minutos * 60_000 : 0;
  if (minutos) relogio = setTimeout(verificarPrazo, minutos * 60_000);
}

function verificarPrazo() {
  if (!expiraEm || Date.now() < expiraEm) return true;
  bloquear("A sessão terminou por falta de atividade.", ui.previa);
  return false;
}

for (const tipo of ["pointerdown", "keydown", "input", "wheel", "click"]) {
  document.addEventListener(tipo, evento => {
    if (!verificarPrazo()) {
      evento.preventDefault();
      evento.stopImmediatePropagation();
    } else if (evento.isTrusted && (expiraEm || (tipo === "input" && evento.target.type === "password"))) renovarPrazo();
  }, { capture: true });
}

function mudarSessao({ admin = null, conta = null, previa = false, entrega = false, demo = null, aviso = "" } = {}) {
  sessao++;
  descartarFolha();
  el("#impressao").replaceChildren();
  inicioSeletor = null;
  pararVigiaLocalizacao();
  limparArraste();
  destacarFoto(null);
  rotas.clear();
  ultimaLista = null;
  painel = admin;
  consulta = conta;
  demonstracao = demo;
  emEntrega = entrega;
  avisoEntrada = aviso;
  Object.assign(ui, {
    aba: "fiado", consulta: filtrosIniciais(), limite: 50, clienteId: titular(), ordenando: false,
    demo: Boolean(demo), previa, conectado: Boolean(conta),
  });
  avisosAtuais = ui.demo || banco.erro ? avisosPadrao() : lerAvisos();
  lojaAtual = ui.demo || banco.erro ? lojaPadrao() : lerLoja();
  ix = indice(dados(), dia);
  memorizarRota(true);
  renovarPrazo();
  renderizar(true);
  if (aviso && previa) notificar(aviso);
}

function bloquear(aviso = "", previa = false) {
  banco = abrirBanco();
  mudarSessao({ previa: previa && !banco.erro, aviso });
}

// Ao entregar o aparelho, uma segunda janela já aberta também precisa sair.
let canal;
try {
  canal = new BroadcastChannel("ferragem-bloqueio-v3");
  canal.onmessage = () => {
    if (!ui.demo && (painel || consulta || emEntrega || folha.open || document.querySelector("form[aria-busy]"))) {
      bloquear("Outra janela iniciou um atendimento.");
    }
  };
} catch { /* a proteção por visibilidade e o evento de armazenamento continuam ativos */ }

function trocarModo() {
  const previa = !ui.previa;
  if (ui.demo) {
    mudarSessao({ previa, admin: previa ? null : demonstracao, demo: demonstracao });
  } else {
    if (previa) canal?.postMessage("bloquear");
    bloquear("", previa);
  }
}

async function abrirDemo(comMarina = false) {
  const marca = sessao;
  const atual = dialogo;
  try {
    const demo = demonstracao ?? await iniciarExemplos();
    const conta = comMarina ? await consultarExemplo(demo, "4821", SENHA_EXEMPLO) : null;
    if (aindaAtivo(marca, atual)) mudarSessao({ demo, admin: conta ? null : demo, previa: comMarina, conta });
  } catch {
    if (aindaAtivo(marca, atual)) notificar("Exemplo indisponível. Saia da demonstração e tente novamente.");
  }
}

// Em alguns celulares o teclado cobre a página sem alterar a altura do layout.
function ajustarFolha() {
  const vista = window.visualViewport;
  if (!folha.open || !vista) return;
  const sobreposto = vista.scale === 1 && vista.height < window.innerHeight - 1;
  const topo = sobreposto ? vista.offsetTop : 0;
  const base = sobreposto ? Math.max(0, window.innerHeight - topo - vista.height) : 0;
  folha.style.setProperty("--topo-visivel", `${topo}px`);
  folha.style.setProperty("--base-visivel", `${base}px`);
  folha.style.setProperty("--altura-visivel", sobreposto ? `${vista.height}px` : "100dvh");
  const foco = document.activeElement;
  if (sobreposto && folha.contains(foco) && foco.closest(".corpo-folha")) foco.scrollIntoView({ block: "nearest" });
}
window.visualViewport?.addEventListener("resize", ajustarFolha);
window.visualViewport?.addEventListener("scroll", ajustarFolha);

function abrir(tipo, html, opcoes = {}) {
  const novo = !folha.open;
  dialogo = { tipo, ...opcoes };
  folha.innerHTML = html;
  if (novo) {
    el("#retorno").replaceChildren();
    el("#folha").showModal();
    ajustarFolha();
  }
  const form = folha.querySelector("form");
  dialogo.quadro = prepararAssinatura(form);
  folha.dataset.etapa = tipo;
  if (tipo === "guardar-chave") renovarPrazo();
  if (dialogo.operacao?.lista === "lanc" && tipo === "editor") {
    atualizarPrevisao(form, contexto(), dialogo.operacao);
  }
  const campos = "input:not([type=\"hidden\"]):enabled, select:enabled, textarea:enabled";
  const primeiro = tipo === "editor"
    ? ((opcoes.operacao?.lista === "lanc" ? form?.querySelector('input[name="valor"]:enabled') : null)
      ?? form?.querySelector(campos) ?? form?.querySelector("button:enabled"))
    : tipo === "avisos" ? (form?.querySelector(campos) ?? form?.querySelector("button:enabled")) : null;
  (primeiro ?? el("#titulo-folha")).focus({ preventScroll: true });
}

function descartarFolha() {
  dialogo = null;
  cadastroAnterior = null;
  if (folha.open) folha.close();
  folha.replaceChildren();
  delete folha.dataset.etapa;
}

function fechar() {
  descartarFolha();
  sincronizar();
}

function cancelar() {
  if (emEntrega || dialogo?.tipo === "guardar-chave") {
    if (ui.demo) mudarSessao({ admin: demonstracao, demo: demonstracao });
    else if (dialogo?.tipo === "via-cliente") bloquear("Via fechada. O comprovante continua no extrato.");
    else bloquear("Operação cancelada. Nenhuma alteração foi salva.");
    return;
  }
  if (cadastroAnterior) {
    dialogo = cadastroAnterior.dialogo;
    folha.replaceChildren(cadastroAnterior.form);
    cadastroAnterior = null;
    folha.querySelector('[data-acao="pedir-exclusao"]').focus();
  } else fechar();
}

folha.addEventListener("cancel", evento => {
  evento.preventDefault();
  cancelar();
});

function editar(lista, id, tipo) {
  if (!painel || ui.previa || (lista === "lanc" && id)) return;
  if (lista === "lanc" && tipo === "compra" && !clienteAtual()?.acesso) {
    abrir("acesso-titular", acessoTitular(clienteAtual(), ui));
    return;
  }
  const registro = id ? dados()[lista].find(item => item.id === id) : {};
  if (!registro) return;
  const operacao = { lista, registro, tipo: registro.tipo ?? tipo };
  abrir("editor", editor(contexto(), operacao), { operacao });
}

function pedirExclusao() {
  if (!painel || dialogo?.tipo !== "editor") return;
  const { operacao } = dialogo;
  if (operacao.lista === "lanc") return;
  for (const segredo of folha.querySelectorAll('[type="password"]')) segredo.value = "";
  cadastroAnterior = { dialogo, form: folha.querySelector("form") };
  abrir("excluir", confirmarExclusao(contexto(), operacao), { operacao });
}

function focarAcao(acao, id = "") {
  const alvo = document.querySelector(`[data-acao="${acao}"]${id ? `[data-id="${id}"]` : ""}`);
  (alvo ?? principal.querySelector("h1"))?.focus({ preventScroll: true });
}

async function autorizarLoja(form, versao = sessao, operacao = dialogo) {
  if (ui.demo) return null;
  const senha = lerSegredo(form, "senhaLoja");
  const chave = await comTentativa("loja", () => conferirSenhaLoja(banco.pacote, senha));
  validarEtapa(versao, operacao);
  if (painel && painel.protecao.chave !== chave) throw new Error("A caderneta mudou. Entre no painel novamente.");
  return chave;
}

function entregar(evento, cliente, item, responsavel) {
  const entrega = prepararEntrega(evento, cliente, painel?.loja, ix.contas.get(cliente.id)?.saldo, item, consulta, responsavel);
  if (!ui.demo) canal?.postMessage("bloquear");
  mudarSessao({ entrega: true, demo: demonstracao });
  if (evento === "compra") abrir("assinatura", assinarCompra(entrega, ui), { entrega });
  else abrir("senha-titular", escolherSenhaCliente(entrega.cliente, evento === "troca"), { entrega });
}

function mostrarRecibo(item, conferindo = false) {
  if (!item || (!painel && item.clienteId !== titular())) return;
  abrir("recibo", documento(contexto(), item, { conferindo }), { item });
}

function entregarVia(id) {
  const item = dialogo?.item;
  if (!painel || dialogo?.tipo !== "recibo" || !item?.comprovante || item.id !== id) return;
  // Levar somente o texto e o desenho já destinados à via. Nada da ficha nem
  // uma sessão de consulta são necessários para o cliente fotografar o recibo.
  const via = documento(contexto(), item, { somenteVia: true });
  if (!ui.demo) canal?.postMessage("bloquear");
  mudarSessao({ entrega: true, demo: demonstracao });
  abrir("via-cliente", via);
}

async function finalizarEntrega(form, operacao) {
  const versao = sessao;
  const { entrega } = operacao;
  const chave = await autorizarLoja(form, versao, operacao);
  validarEtapa(versao, operacao);
  const aberta = ui.demo ? demonstracao : await abrirComChave(banco.pacote, chave);
  const proxima = await concluirEntrega(aberta, entrega);
  const admin = await persistir(proxima, versao, operacao);
  validarEtapa(versao, operacao);
  mudarSessao({ admin, demo: demonstracao });
  abrirFicha(entrega.cliente.id);
  if (entrega.evento === "compra") mostrarRecibo(admin.dados.lanc.at(-1));
  else notificar(entrega.evento === "cadastro" ? "Cliente cadastrado com senha" : "Senha do cliente atualizada");
}

async function gravarEdicao(form, operacao) {
  if (!painel) return;
  const { lista, registro } = operacao;
  const item = lerRegistro(form, contexto(), operacao);
  if (lista === "clientes") {
    if (!registro.id) return entregar("cadastro", item);
    await autorizarLoja(form);
  }
  if (lista === "lanc") {
    const cliente = clienteAtual();
    if (item.tipo === "compra") return entregar("compra", cliente, item);
    // Pagamento registrado fora do app: grava o lançamento com um número de
    // recibo estável para permitir conferência de via e estorno depois.
    const lancamento = item.tipo === "pag" ? { ...item, numero: numero("pag") } : item;
    const versao = sessao;
    const atual = dialogo;
    if (form.querySelector('[data-foto-editor][aria-busy="true"]')) throw new Error("Aguarde o processamento da foto.");
    await salvar(anexarLancamento(dados(), lancamento));
    if (!aindaAtivo(versao, atual)) return;
    renderizar();
    fechar();
    notificar("Lançamento registrado");
    return;
  }
  const versao = sessao;
  const atual = dialogo;
  if (form.querySelector('[data-foto-editor][aria-busy="true"]')) throw new Error("Aguarde o processamento da foto.");
  await salvar(atualizar(dados(), lista, item));
  if (!aindaAtivo(versao, atual)) return;
  fechar();
  if (lista === "prod" || lista === "promo") ui.consulta = filtrosIniciais();
  renderizar();
  focarAcao(lista === "clientes" ? "editar-cliente" : `editar-${lista}`, item.id);
  notificar(registro.id ? "Alterações salvas" : lista === "prod" ? "Produto cadastrado" : "Promoção salva");
}

async function excluir(form, { lista, registro }) {
  if (!painel) return;
  if (lista === "clientes") await autorizarLoja(form);
  await salvar(remover(dados(), lista, registro.id));
  fechar();
  if (lista === "clientes") mudarAba("fiado", true);
  else {
    ui.consulta = filtrosIniciais();
    renderizar();
    principal.querySelector("h1")?.focus({ preventScroll: true });
  }
  notificar("Registro excluído");
}

async function gravarMovimento(form, operacao) {
  const versao = sessao;
  const item = operacao.tipo === "pagamento" ? prepararRecebimento(operacao.detalhes, form)
    : prepararEstorno(painel, operacao.item, form);
  await autorizarLoja(form);
  const base = await salvar(atualizar(dados(), "lanc", item));
  validarEtapa(versao, operacao);
  if (!aindaAtivo(versao, operacao)) return;
  if (ui.clienteId !== item.clienteId) abrirFicha(item.clienteId);
  else renderizar();
  notificar("Lançamento registrado");
}

function erroForm(form, erro) {
  const mensagem = form.querySelector("#erro-form") ?? form.querySelector('[role="alert"]');
  if (!mensagem) return;
  mensagem.textContent = erro.message;
  if (erro.campo) {
    const controle = form.elements.namedItem(erro.campo);
    if (controle?.setAttribute) {
      controle.setAttribute("aria-invalid", "true");
      controle.setAttribute("aria-errormessage", mensagem.id);
      controle.focus();
    } else {
      mensagem.focus?.();
    }
  }
}

function limparErro(form) {
  const mensagem = form.querySelector("#erro-form") ?? form.querySelector('[role="alert"]');
  if (mensagem) mensagem.textContent = "";
  for (const campo of form.querySelectorAll("[aria-invalid]")) {
    campo.removeAttribute("aria-invalid");
    campo.removeAttribute("aria-errormessage");
  }
}

// ---------------------------------------------------------------------------
// Avisos: notificações locais e proximidade enquanto o app está aberto.
// Não há servidor nem push: permissão, configuração da loja e consentimento
// ficam somente neste navegador.
// ---------------------------------------------------------------------------

function permissaoNotificacoes() {
  return typeof window.Notification === "function" ? window.Notification.permission : "indisponivel";
}

async function garantirPermissaoNotificacoes() {
  const permissao = permissaoNotificacoes();
  if (permissao === "granted") return;
  if (permissao === "denied") {
    throw new Error("As notificações estão bloqueadas neste navegador. Libere nas configurações do site ou desmarque o aviso.");
  }
  if (permissao === "indisponivel") {
    throw new Error("Este navegador não oferece notificações. Desmarque os avisos ou tente em outro navegador.");
  }
  const resposta = await new Promise(resolve => {
    try {
      const retorno = window.Notification.requestPermission(resolve);
      if (retorno && typeof retorno.then === "function") retorno.then(resolve, () => resolve("denied"));
    } catch {
      resolve("denied");
    }
  });
  if (resposta !== "granted") {
    throw new Error("A permissão de notificações não foi concedida. O navegador precisa permitir avisos para este site.");
  }
}

function mensagemLocalizacao(erro) {
  if (erro?.code === 1) return "Permita o acesso à localização neste navegador para ativar o aviso de proximidade.";
  if (erro?.code === 3) return "Não foi possível obter sua localização a tempo. Tente de novo perto de uma janela ou ao ar livre.";
  return "Não foi possível obter sua localização agora. Confira se o GPS ou a localização do aparelho estão ligados.";
}

function localizarUmaVez() {
  return new Promise((resolve, reject) => {
    try {
      navigator.geolocation.getCurrentPosition(resolve, erro => reject(new Error(mensagemLocalizacao(erro))),
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 12000 });
    } catch {
      reject(new Error("Não foi possível usar a localização deste navegador."));
    }
  });
}

async function enviarNotificacao(titulo, corpo, tag) {
  if (permissaoNotificacoes() !== "granted") return false;
  const opcoes = { body: corpo, tag };
  if (location.protocol !== "file:") opcoes.icon = new URL("./icone-192.png", location.href).href;
  if (location.protocol !== "file:" && "serviceWorker" in navigator) {
    let temporizador;
    try {
      const limite = new Promise(resolve => { temporizador = setTimeout(() => resolve(null), 1500); });
      const registro = await Promise.race([navigator.serviceWorker.ready, limite]);
      if (registro?.showNotification) {
        await registro.showNotification(titulo, opcoes);
        return true;
      }
    } catch {
      // Sem service worker ativo, tenta a notificação da própria janela.
    } finally {
      clearTimeout(temporizador);
    }
  }
  try {
    const aviso = new window.Notification(titulo, { body: corpo, tag });
    aviso.onclick = () => { window.focus(); aviso.close(); };
    return true;
  } catch {
    return false;
  }
}

async function verificarPromocoes() {
  if (ui.demo || document.visibilityState !== "visible" || verificandoAvisos || !ui.previa
    || !avisosAtuais.promos || permissaoNotificacoes() !== "granted") return;
  const versao = sessao;
  const pendentes = promocoesPendentes(dados(), avisosAtuais);
  if (!pendentes.length) return;
  verificandoAvisos = true;
  try {
    const uma = pendentes.length === 1;
    const titulo = uma ? "Nova promoção na ferragem" : `${pendentes.length} novas promoções na ferragem`;
    const corpo = uma ? resumoPromocao(pendentes[0])
      : `${pendentes.slice(0, 3).map(p => p.titulo).join(" · ")}${pendentes.length > 3 ? ` · e mais ${pendentes.length - 3}` : ""}`;
    const enviado = await enviarNotificacao(titulo, corpo, "ferragem-promocoes");
    if (!enviado || versao !== sessao) return;
    const proximo = normalizarAvisos({ ...avisosAtuais, vistas: [...avisosAtuais.vistas, ...pendentes.map(assinaturaPromocao)] });
    avisosAtuais = proximo;
    try { avisosAtuais = salvarAvisos(proximo); } catch { /* vale nesta sessão mesmo sem gravar */ }
  } finally {
    verificandoAvisos = false;
  }
}

function pararVigiaLocalizacao() {
  if (vigiaLocalizacao === null) return;
  try { navigator.geolocation?.clearWatch(vigiaLocalizacao); } catch { /* ignora */ }
  vigiaLocalizacao = null;
}

function atualizarVigiaLocalizacao() {
  const ativo = !ui.demo && ui.previa && document.visibilityState === "visible" && avisosAtuais.proximidade
    && permissaoNotificacoes() === "granted" && lojaAtual.aberta
    && lojaAtual.latitude !== null && lojaAtual.longitude !== null && "geolocation" in navigator;
  if (!ativo) {
    pararVigiaLocalizacao();
    return;
  }
  if (vigiaLocalizacao !== null) return;
  try {
    vigiaLocalizacao = navigator.geolocation.watchPosition(posicao => { aoReceberPosicao(posicao); }, erro => {
      if (erro?.code === 1) pararVigiaLocalizacao();
    }, { enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 });
  } catch {
    vigiaLocalizacao = null;
  }
}

async function aoReceberPosicao(posicao) {
  if (ui.demo || avisoProximidadeEmCurso || !ui.previa || document.visibilityState !== "visible"
    || !avisosAtuais.proximidade || !lojaAtual.aberta
    || lojaAtual.latitude === null || lojaAtual.longitude === null || permissaoNotificacoes() !== "granted") return;
  const agora = Date.now();
  if (agora - avisosAtuais.ultimoProximo < COOLDOWN_PROXIMIDADE) return;
  const distancia = distanciaMetros(posicao.coords.latitude, posicao.coords.longitude, lojaAtual.latitude, lojaAtual.longitude);
  if (!Number.isFinite(distancia) || distancia > lojaAtual.raio) return;
  avisoProximidadeEmCurso = true;
  const versao = sessao;
  try {
    const enviado = await enviarNotificacao("Estamos abertos",
      `Você está a ${formatarDistancia(distancia)} da loja e ela está aberta agora.`, "ferragem-proximidade");
    if (versao !== sessao) return;
    if (!enviado) notificar("Estamos abertos agora por perto.");
    const proximo = normalizarAvisos({ ...avisosAtuais, ultimoProximo: agora });
    avisosAtuais = proximo;
    try { avisosAtuais = salvarAvisos(proximo); } catch { /* cooldown vale nesta sessão */ }
  } finally {
    avisoProximidadeEmCurso = false;
  }
}

function atualizarAvisosDeFundo() {
  atualizarVigiaLocalizacao();
  verificarPromocoes();
}

function abrirAvisos() {
  if (ui.demo) return;
  if (ui.previa) {
    const estado = { permissao: permissaoNotificacoes(), geolocalizacao: "geolocation" in navigator };
    abrir("avisos", configurarAvisos(avisosAtuais, lojaAtual, estado));
  } else {
    abrir("avisos", configurarLoja(lojaAtual));
  }
}

function lerCamposLoja(form) {
  return {
    latitude: form.elements.latitude.value.trim(),
    longitude: form.elements.longitude.value.trim(),
    raio: form.elements.raio.value.trim(),
    aberta: form.elements.aberta.checked,
  };
}

async function gravarAvisosCliente(form, operacao) {
  const promos = form.elements.promos.checked;
  const proximidade = form.elements.proximidade.checked;
  if (promos || proximidade) {
    if (proximidade) {
      if (!lojaAtual || lojaAtual.latitude === null || lojaAtual.longitude === null) {
        throw new ErroCampo("proximidade", "A loja ainda não cadastrou a localização. Peça para configurarem no painel antes de ativar este aviso.");
      }
      if (!("geolocation" in navigator)) {
        throw new ErroCampo("proximidade", "Este navegador não oferece localização; desmarque o aviso de proximidade.");
      }
    }
    try {
      await garantirPermissaoNotificacoes();
    } catch (erro) {
      throw new ErroCampo(promos ? "promos" : "proximidade", erro.message);
    }
    if (proximidade) {
      try {
        await localizarUmaVez();
      } catch (erro) {
        throw new ErroCampo("proximidade", erro.message);
      }
    }
  }
  if (!folha.open || dialogo !== operacao) return false;
  const agora = new Date().toISOString();
  const antes = avisosAtuais;
  let desdePromos = antes.desdePromos;
  let vistas = antes.vistas;
  if (promos && !antes.promos) {
    desdePromos = agora;
    vistas = promocoesAtivas(dados()).map(assinaturaPromocao);
  } else if (!promos) {
    desdePromos = "";
    vistas = [];
  }
  const proximo = normalizarAvisos({
    promos,
    proximidade,
    desdePromos,
    desdeProximidade: proximidade ? (antes.proximidade && antes.desdeProximidade ? antes.desdeProximidade : agora) : "",
    vistas,
    ultimoProximo: proximidade ? (antes.proximidade ? antes.ultimoProximo : 0) : 0,
  });
  avisosAtuais = salvarAvisos(proximo);
  return true;
}

function usarLocalizacaoDoAparelho(bot) {
  const form = bot.closest("form");
  if (!form) return;
  const status = form.querySelector("[data-geo-status]");
  if (!("geolocation" in navigator)) {
    if (status) status.textContent = "Este navegador não oferece localização. Preencha as coordenadas manualmente.";
    return;
  }
  bot.disabled = true;
  bot.setAttribute("aria-busy", "true");
  limparErro(form);
  if (status) status.textContent = "Obtendo a localização deste aparelho…";
  try {
    navigator.geolocation.getCurrentPosition(posicao => {
      if (!bot.isConnected) return;
      bot.disabled = false;
      bot.removeAttribute("aria-busy");
      form.elements.latitude.value = posicao.coords.latitude.toFixed(6).replace(".", ",");
      form.elements.longitude.value = posicao.coords.longitude.toFixed(6).replace(".", ",");
      if (status) {
        status.textContent = `Localização preenchida com precisão de cerca de ${Math.max(1, Math.round(posicao.coords.accuracy))} m. Confira e salve.`;
      }
    }, erro => {
      if (!bot.isConnected) return;
      bot.disabled = false;
      bot.removeAttribute("aria-busy");
      if (status) {
        status.textContent = erro?.code === 1
          ? "Permissão de localização negada. Libere o acesso nas configurações do navegador ou preencha as coordenadas manualmente."
          : "Não foi possível obter a localização agora. Preencha as coordenadas manualmente ou tente de novo.";
      }
    }, { enableHighAccuracy: false, maximumAge: 60000, timeout: 12000 });
  } catch {
    bot.disabled = false;
    bot.removeAttribute("aria-busy");
    if (status) status.textContent = "Não foi possível usar a localização deste navegador. Preencha as coordenadas manualmente.";
  }
}

// ---------------------------------------------------------------------------
// Fotos: redução no aparelho, prévia no formulário e envio direto ao item.
// ---------------------------------------------------------------------------

async function usarFotoNoEditor(form, arquivoFoto) {
  const editorFoto = form.querySelector("[data-foto-editor]");
  if (!editorFoto || editorFoto.getAttribute("aria-busy") === "true") return;
  const erro = form.querySelector("[data-foto-erro]");
  if (erro) erro.textContent = "";
  const botoes = [...editorFoto.querySelectorAll("button")];
  botoes.forEach(botaoFoto => { botaoFoto.disabled = true; });
  editorFoto.classList.add("processando");
  editorFoto.setAttribute("aria-busy", "true");
  try {
    const foto = await prepararFoto(arquivoFoto);
    if (!editorFoto.isConnected) return;
    aplicarFoto(form, foto);
  } catch (falha) {
    if (editorFoto.isConnected && erro) erro.textContent = falha?.message || "Não foi possível usar esta foto.";
  } finally {
    if (editorFoto.isConnected) {
      botoes.forEach(botaoFoto => { botaoFoto.disabled = false; });
      editorFoto.classList.remove("processando");
      editorFoto.removeAttribute("aria-busy");
    }
  }
}

async function anexarFotoItem(lista, id, arquivoFoto) {
  const versao = sessao;
  try {
    const foto = await prepararFoto(arquivoFoto);
    if (!painel || versao !== sessao || ui.aba !== lista) return;
    const item = dados()[lista].find(p => p.id === id);
    if (!item || folha.open) return;
    await salvar(atualizar(dados(), lista, { ...item, foto }));
    renderizar();
    const alvo = [...principal.querySelectorAll("[data-soltar-foto]")].find(el => el.dataset.id === id);
    alvo?.focus({ preventScroll: true });
    notificar("Foto anexada");
  } catch (erro) {
    if (folha.open || versao !== sessao) return;
    abrir("aviso-foto", avisoFoto(erro?.message || "Não foi possível usar esta foto."));
  }
}

function temArquivos(evento) {
  const dt = evento.dataTransfer;
  return Boolean(dt && Array.from(dt.types || []).includes("Files"));
}

function arquivosDe(evento) {
  const dt = evento.dataTransfer;
  if (!dt || !Array.from(dt.types || []).includes("Files")) return [];
  return Array.from(dt.files || []);
}

function alvoDeFoto(evento, seletor) {
  const alvo = evento.target.closest?.(seletor);
  if (!alvo) return null;
  if (alvo.matches("[data-foto-editor]")) return alvo;
  const lista = alvo.dataset.soltarFoto;
  return (lista === "prod" || lista === "promo") && alvo.dataset.id && !folha.open && !ui.previa && !ui.ordenando
    ? alvo : null;
}

function destacarFoto(alvo) {
  if (alvoFoto === alvo) return;
  alvoFoto?.classList.remove("recebe-foto");
  alvoFoto = alvo;
  alvoFoto?.classList.add("recebe-foto");
}

function limparArraste() {
  arrastandoId = null;
  principal.querySelectorAll(".arrastando, .alvo-arraste").forEach(linha => {
    linha.classList.remove("arrastando", "alvo-arraste");
  });
}

async function aplicarNovaOrdem(idsVisiveis, novaOrdem, idFoco = null, acaoPreferida = "") {
  if (!ui.ordenando || !painel || gravando) return false;
  const versao = sessao;
  const lista = el("#resultados");
  lista.setAttribute("aria-busy", "true");
  try {
    await salvar(reordenarDados(dados(), ui.aba, idsVisiveis, novaOrdem));
  } catch (erro) {
    if (sessao === versao) notificar(erro.message);
    return false;
  } finally {
    lista.removeAttribute("aria-busy");
  }
  renderizar();
  if (idFoco) {
    const linha = [...principal.querySelectorAll("[data-arrastar]")].find(item => item.dataset.id === idFoco);
    const preferido = acaoPreferida ? linha?.querySelector(`[data-acao="${acaoPreferida}"]:not([disabled])`) : null;
    const outro = linha?.querySelector('[data-acao="mover-cima"]:not([disabled]), [data-acao="mover-baixo"]:not([disabled])');
    (preferido ?? outro ?? linha?.querySelector("[data-acao]:not([disabled])"))?.focus({ preventScroll: true });
  }
  return true;
}

async function moverItem(id, direcao, acao) {
  if (!ui.ordenando || ui.previa) return;
  const linhas = [...principal.querySelectorAll("[data-arrastar]")];
  const ids = linhas.map(linha => linha.dataset.id);
  const posicao = ids.indexOf(id);
  const destino = posicao + direcao;
  if (posicao < 0 || destino < 0 || destino >= ids.length) return;
  const ordem = ids.slice();
  [ordem[posicao], ordem[destino]] = [ordem[destino], ordem[posicao]];
  if (await aplicarNovaOrdem(ids, ordem, id, acao)) notificar("Posição atualizada");
}

document.addEventListener("dragstart", evento => {
  const linha = evento.target.closest?.("[data-arrastar]");
  if (!linha || folha.open) return;
  arrastandoId = linha.dataset.id;
  linha.classList.add("arrastando");
  if (evento.dataTransfer) {
    evento.dataTransfer.effectAllowed = "move";
    evento.dataTransfer.setData("text/plain", arrastandoId);
  }
});

document.addEventListener("dragover", evento => {
  if (arrastandoId) {
    const linha = evento.target.closest?.("[data-arrastar]");
    if (!linha) return;
    evento.preventDefault();
    if (evento.dataTransfer) evento.dataTransfer.dropEffect = "move";
    principal.querySelectorAll(".alvo-arraste").forEach(outra => {
      if (outra !== linha) outra.classList.remove("alvo-arraste");
    });
    if (linha.dataset.id !== arrastandoId) linha.classList.add("alvo-arraste");
    return;
  }
  if (!temArquivos(evento)) return;
  // Durante o arraste, alguns navegadores ainda não expõem os arquivos em
  // dataTransfer.files. O tipo "Files" basta para indicar o alvo e permitir o drop.
  const alvo = alvoDeFoto(evento, "[data-foto-editor], [data-soltar-foto]");
  if (!alvo) return;
  evento.preventDefault();
  if (evento.dataTransfer) evento.dataTransfer.dropEffect = "copy";
  destacarFoto(alvo);
});

document.addEventListener("dragleave", evento => {
  if (!alvoFoto) return;
  if (!evento.relatedTarget || !alvoFoto.contains(evento.relatedTarget)) destacarFoto(null);
});

document.addEventListener("drop", async evento => {
  if (arrastandoId) {
    const origem = arrastandoId;
    const linha = evento.target.closest?.("[data-arrastar]");
    evento.preventDefault();
    limparArraste();
    if (!linha || linha.dataset.id === origem) return;
    const linhas = [...principal.querySelectorAll("[data-arrastar]")];
    const ids = linhas.map(item => item.dataset.id);
    const de = ids.indexOf(origem);
    const alvoId = linha.dataset.id;
    const alvo = ids.indexOf(alvoId);
    if (de < 0 || alvo < 0) return;
    const ordem = ids.filter(id => id !== origem);
    let posicao = ordem.indexOf(alvoId);
    if (de < alvo) posicao += 1;
    ordem.splice(posicao, 0, origem);
    if (await aplicarNovaOrdem(ids, ordem, origem)) notificar("Ordem atualizada");
    return;
  }
  const arquivos = arquivosDe(evento);
  const alvo = alvoFoto?.isConnected ? alvoFoto : alvoDeFoto(evento, "[data-foto-editor], [data-soltar-foto]");
  if (!arquivos.length || !alvo) return;
  evento.preventDefault();
  destacarFoto(null);
  const arquivoFoto = arquivos.find(item => /^image\//i.test(item.type)) ?? arquivos[0];
  if (alvo.matches("[data-foto-editor]")) {
    const form = alvo.closest("form");
    if (form) usarFotoNoEditor(form, arquivoFoto);
    return;
  }
  const lista = alvo.dataset.soltarFoto;
  const id = alvo.dataset.id;
  if ((lista === "prod" || lista === "promo") && id && !folha.open && !ui.previa && !ui.ordenando) {
    anexarFotoItem(lista, id, arquivoFoto);
  }
});

document.addEventListener("dragend", () => {
  limparArraste();
  destacarFoto(null);
});

// ---------------------------------------------------------------------------
// Formulários e ações
// ---------------------------------------------------------------------------

function ocupar(form, ativo) {
  const bot = form.querySelector('button[type="submit"]');
  if (bot) {
    bot.disabled = ativo;
    if (ativo) {
      bot.setAttribute("aria-busy", "true");
      bot.dataset.ocupado = "Aguarde…";
    } else {
      bot.removeAttribute("aria-busy");
      delete bot.dataset.ocupado;
    }
  }
  if (ativo) form.setAttribute("aria-busy", "true");
  else form.removeAttribute("aria-busy");
}

function lerLojaDoForm(form) {
  return identificarLoja({ nome: form.elements.nomeLoja.value, local: form.elements.localLoja.value });
}

async function apresentarChave(protecao, senha, versao, operacao) {
  // Garantir que a senha abre o novo painel antes de substituir qualquer dado.
  const pacote = await lacrar(protecao.sessao);
  const proxima = await abrirCofre(pacote, senha);
  validarEtapa(versao, operacao);
  for (const campo of document.querySelectorAll('input[type="password"]')) campo.value = "";
  abrir("guardar-chave", guardarRecuperacao(protecao.recuperacao), { proxima });
}

async function entrarNaLoja(form, versao) {
  if (painel || ui.previa || ui.demo || emEntrega || banco.erro || folha.open) return;
  if (banco.tipo === "cofre") {
    const chave = await autorizarLoja(form, versao, null);
    const admin = await abrirComChave(banco.pacote, chave);
    validarEtapa(versao, null);
    if (!form.isConnected) return;
    canal?.postMessage("bloquear");
    mudarSessao({ admin });
    return;
  }
  const loja = lerLojaDoForm(form);
  const senha = lerNovaSenha(form, "loja");
  const antigo = banco.tipo === "anterior";
  if (antigo) exigirMarca(form, "converter", "Confirme que a loja autoriza proteger os registros anteriores.");
  const base = antigo ? lerBackup(banco.bruto) : vazio();
  const criada = await criarCofre(base, loja, senha);
  if (form.isConnected) await apresentarChave(criada, senha, versao, null);
}

async function alterarProtecao(form, operacao) {
  const versao = sessao;
  const senha = lerNovaSenha(form, "loja");
  let aberta;
  if (operacao.tipo === "recuperacao") {
    const codigo = lerSegredo(form, "chave");
    aberta = await comTentativa("recuperacao", () => abrirCofre(banco.pacote, codigo, true));
  } else {
    if (form.elements.senhaLoja.value.normalize("NFC") === senha.normalize("NFC")) {
      throw new ErroCampo("novaSenha", "Escolha uma senha diferente da atual.");
    }
    await autorizarLoja(form, versao, operacao);
    aberta = painel;
  }
  validarEtapa(versao, operacao);
  const protegida = await trocarProtecao(aberta, senha);
  await apresentarChave(protegida, senha, versao, operacao);
}

async function enviarPrincipal(form) {
  if (!formularioConhecido(form) || form.hasAttribute("aria-busy") || folha.open) return;
  const versao = sessao;
  limparErro(form);
  ocupar(form, true);
  try {
    if (form.id === "painel-seguro") await entrarNaLoja(form, versao);
    else if (form.id === "consulta" && ui.previa && !consulta) {
      const codigo = chaveCodigo(form.elements.codigo.value);
      if (!codigo) throw new ErroCampo("codigo", "Digite seu código de cliente.");
      const senha = lerSegredo(form, "senhaCliente");
      if (codigo.toLowerCase() === "admin") {
        if (banco.tipo === "cofre") {
          const chave = await comTentativa("loja", () => conferirSenhaLoja(banco.pacote, senha));
          const admin = await abrirComChave(banco.pacote, chave);
          validarEtapa(versao, null);
          if (form.isConnected) {
            try { localStorage.setItem(CHAVE_CODIGO_CLIENTE, codigo); } catch { /* sem armazenamento */ }
            mudarSessao({ admin });
          }
          return;
        }
        if (banco.tipo === "erro") throw new Error("Não foi possível ler a caderneta salva.");
        // Primeira vez: cria a caderneta com a senha da loja digitada.
        const base = banco.tipo === "anterior" ? lerBackup(banco.bruto) : vazio();
        const criada = await criarCofre(base, { nome: "Ferragem", local: "" }, senha);
        validarEtapa(versao, null);
        if (form.isConnected) {
          try { localStorage.setItem(CHAVE_CODIGO_CLIENTE, codigo); } catch { /* sem armazenamento */ }
          await apresentarChave(criada, senha, versao, null);
        }
        return;
      }
      if (!ui.demo && codigo === "4821" && !senha) {
        throw new ErroCampo("senhaCliente", "Digite a senha da conta ou use o botão de exemplo de Marina abaixo.");
      }
      const conta = ui.demo ? await consultarExemplo(demonstracao, codigo, senha)
        : await comTentativa("cliente", () => abrirConta(banco.pacote, codigo, senha));
      validarEtapa(versao, null);
      if (form.isConnected) {
        try { localStorage.setItem(CHAVE_CODIGO_CLIENTE, codigo); } catch { /* sem armazenamento */ }
        mudarSessao({ conta, previa: true, demo: demonstracao });
      }
    }
  } catch (erro) {
    if (form.isConnected && versao === sessao) erroForm(form, erro);
  } finally {
    if (form.isConnected) ocupar(form, false);
  }
}

async function baixarAutorizado(form, tipo) {
  const senha = form.elements.senhaLoja.value;
  const versao = sessao;
  const operacao = dialogo;
  await autorizarLoja(form, versao, operacao);
  let conteudo;
  if (tipo === "vendas") conteudo = montarRelatorioVendas(painel.dados);
  else if (tipo === "fiado") conteudo = montarRelatorioFiado(painel.dados);
  else if (tipo === "estoque") conteudo = montarRelatorioEstoque(painel.dados);
  else if (tipo === "csv") conteudo = montarCSV(painel.dados);
  else conteudo = JSON.stringify(await criarCopia(painel, senha));
  validarEtapa(versao, operacao);
  if (window.top !== window.self) {
    throw new Error("Para baixar a cópia, abra o app diretamente no navegador, fora da prévia.");
  }
  baixar(tipo === "json" ? "json" : "csv", conteudo, tipo === "json" ? "backup-ferragem" : tipo);
  fechar();
}

// ---------------------------------------------------------------------------
// Relatórios: visualização na tela e impressão / salvar como PDF.
// ---------------------------------------------------------------------------

function relatorioVendas(dados) {
  const estornos = new Set(dados.lanc.filter(l => l.tipo === "estorno").map(l => l.estornoDe));
  const itens = [];
  let total = 0, recebido = 0;
  for (const l of dados.lanc) {
    if (l.tipo !== "compra") continue;
    const cliente = dados.clientes.find(c => c.id === l.clienteId);
    const valor = l.valor ?? 0;
    total += valor;
    itens.push({ data: l.data ?? "", cliente: cliente?.nome ?? "", valor, desc: l.desc ?? "" });
  }
  for (const l of dados.lanc) {
    if (l.tipo === "pag" && !estornos.has(l.id)) recebido += l.valor ?? 0;
  }
  const linhas = itens.sort((a, b) => b.data.localeCompare(a.data)).map(item =>
    `<div class="linha-relatorio"><div>${item.data} · ${esc(item.cliente)}</div><div class="valor">${decimal(item.valor)}</div><div>${esc(item.desc)}</div></div>`
  ).join("");
  return `
    <div class="linha-relatorio total"><div>Total de vendas</div><div class="valor">${decimal(total)}</div><div>${itens.length} lançamento(s)</div></div>
    <div class="linha-relatorio"><div>Recebido</div><div class="valor">${decimal(recebido)}</div><div></div></div>
    <div class="linha-relatorio"><div>Pendente</div><div class="valor">${decimal(total - recebido)}</div><div></div></div>
    <h3 class="so-impressao">Itens</h3>
    <div class="grelha-relatorio">${linhas || "<div class='linha-relatorio'><div>Sem vendas no período.</div><div class='valor'></div><div></div></div>"}</div>
  `;
}

function relatorioFiado(dados) {
  const itens = [];
  let total = 0;
  for (const c of dados.clientes) {
    const conta = ix.contas.get(c.id);
    if (conta && conta.saldo > 0) {
      total += conta.saldo;
      itens.push({ nome: c.nome, telefone: c.tel ?? "", saldo: conta.saldo, ultima: conta.ultima });
    }
  }
  itens.sort(ordenarNome);
  const linhas = itens.map(item =>
    `<div class="linha-relatorio"><div>${esc(item.nome)}<small>${item.telefone ? ` · ${esc(item.telefone)}` : ""}</small></div><div class="valor">${decimal(item.saldo)}</div><div>${item.ultima ? dataCurta(item.ultima) : "—"}</div></div>`
  ).join("");
  return `
    <div class="linha-relatorio total"><div>Total a receber</div><div class="valor">${decimal(total)}</div><div>${itens.length} cliente(s)</div></div>
    <div class="grelha-relatorio">${linhas || "<div class='linha-relatorio'><div>Nenhuma conta em aberto.</div><div class='valor'></div><div></div></div>"}</div>
  `;
}

function relatorioEstoque(dados) {
  const itens = [...dados.prod].sort(ordenarNome);
  let total = 0;
  const linhas = itens.map(p => {
    const preco = p.preco ?? 0;
    total += preco;
    return `<div class="linha-relatorio"><div>${esc(p.nome)}<small>${p.cat ? ` · ${esc(p.cat)}` : ""}</small></div><div class="valor">${decimal(preco)}</div><div>${decimal(preco)}</div></div>`;
  }).join("");
  return `
    <div class="linha-relatorio total"><div>Valor do catálogo (preço de tabela)</div><div class="valor">${decimal(total)}</div><div>${itens.length} produto(s)</div></div>
    <div class="grelha-relatorio">${linhas || "<div class='linha-relatorio'><div>Nenhum produto cadastrado.</div><div class='valor'></div><div></div></div>"}</div>
  `;
}

const titulosRelatorio = { vendas: "Relatório de vendas", fiado: "Contas a receber (fiado)", estoque: "Relatório de estoque" };
const conteudoRelatorio = { vendas: relatorioVendas, fiado: relatorioFiado, estoque: relatorioEstoque };

function abrirRelatorios(tipo) {
  if (!painel) return;
  const gerar = conteudoRelatorio[tipo];
  if (!gerar) return;
  relatorioHtmlAtual = gerar(painel.dados);
  abrir("relatorios", `
    <form id="form-relatorios" novalidate>
      <h2 id="titulo-folha">${titulosRelatorio[tipo]}</h2>
      <p class="so-impressao">Ferragem Anschau · ${hoje()}</p>
      <div class="grelha-relatorio">${relatorioHtmlAtual}</div>
      <div class="botoes">
        <button type="button" data-acao="cancelar">Fechar</button>
        <button type="button" data-acao="imprimir-relatorio">Imprimir / salvar PDF</button>
      </div>
    </form>
  `, { tipo: "relatorios" });
}

function imprimirRelatorio(conteudo) {
  if (window.top !== window.self) {
    notificar("Abra o aplicativo diretamente no navegador para imprimir ou salvar PDF.");
    return;
  }
  const alvo = el("#impressao");
  alvo.replaceChildren();
  alvo.insertAdjacentHTML("afterbegin", conteudo);
  window.print();
  alvo.replaceChildren();
}

async function enviarFolha(form) {
  const operacao = dialogo;
  const versao = sessao;
  if (!operacao || !folha.open || !folha.contains(form) || form.hasAttribute("aria-busy")) return;
  limparErro(form);
  ocupar(form, true);
  try {
    switch (operacao.tipo) {
      case "guardar-chave": {
        exigirMarca(form, "aceite", "Anote a chave em local privado e marque a confirmação.");
        const admin = await persistir(operacao.proxima, versao, operacao, true);
        validarEtapa(versao, operacao);
        mudarSessao({ admin });
        notificar("Caderneta protegida. Salve um backup atualizado.");
        break;
      }
      case "trocar-loja": case "recuperacao":
        await alterarProtecao(form, operacao);
        break;
      case "dados-loja": {
        const loja = { ...painel.loja, ...lerLojaDoForm(form) };
        await autorizarLoja(form);
        await salvar(dados(), loja);
        fechar();
        notificar("Dados dos próximos recibos atualizados");
        break;
      }
      case "editor": await gravarEdicao(form, operacao.operacao); break;
      case "excluir": await excluir(form, operacao.operacao); break;
      case "acesso-titular": {
        exigirMarca(form, "identidade", "Confira a identidade da pessoa presente antes de continuar.");
        const cliente = clienteAtual();
        const responsavel = form.elements.responsavel?.value.trim();
        if (cliente.acesso && !responsavel) throw new ErroCampo("responsavel", "Identifique quem conferiu o titular no balcão.");
        if (cliente.acesso) await autorizarLoja(form);
        validarEtapa(versao, operacao);
        entregar(cliente.acesso ? "redefinicao" : "ativacao", cliente, undefined, responsavel);
        break;
      }
      case "senha-titular": case "assinatura": {
        const entrega = operacao.tipo === "assinatura"
          ? await colherAssinatura(operacao.entrega, form, operacao.quadro, ui.demo)
          : await definirSenhaPessoal(operacao.entrega, form, ui.demo);
        validarEtapa(versao, operacao);
        abrir("devolucao", autorizarEntrega(entrega, ui), { entrega });
        break;
      }
      case "devolucao": await finalizarEntrega(form, operacao); break;
      case "pagamento": case "estorno": await gravarMovimento(form, operacao); break;
      case "recibo":
        if (operacao.item.comprovante) imprimir();
        break;
      case "localizar-recibo": {
        const registro = await localizarComprovante(dados(), painel.loja.publica, form.elements.numero.value, form.elements.valorVia.value);
        validarEtapa(versao, operacao);
        mostrarRecibo(registro, true);
        break;
      }
      case "login-atendente": {
        const senha = form.elements.senha?.value?.trim();
        if (!senha) throw new ErroCampo("senha", "Informe a senha do atendente.");
        try {
          loginAtendente(senha);
          desconectarWebSocket();
          conectarWebSocket();
          fechar();
          notificar("Atendente logado com sucesso.");
        } catch (erro) {
          erroForm(form, erro);
        }
        break;
      }
      case "cadastro-atendente": {
        const nome = form.elements.nome?.value?.trim();
        const senha = form.elements.senha?.value?.trim();
        if (!nome || !senha) throw new ErroCampo("nome", "Informe nome e senha do atendente.");
        try {
          await cadastrarAtendente(senha, nome);
          fechar();
          notificar("Atendente cadastrado com sucesso.");
        } catch (erro) {
          erroForm(form, erro);
        }
        break;
      }
      case "configurar-servidor": {
        const url = form.elements.url?.value?.trim();
        if (!url) throw new ErroCampo("url", "Informe a URL do servidor.");
        try {
          configurarServidor(url);
          carregarConfiguracao();
          ui.configurado = estaConfigurado();
          desconectarWebSocket();
          conectarWebSocket();
          fechar();
          notificar("Servidor da nuvem configurado.");
        } catch (erro) {
          erroForm(form, erro);
        }
        break;
      }
      case "download": await baixarAutorizado(form, operacao.tipo); break;
      case "senha-copia": {
        const senha = lerSegredo(form, "senhaCopia");
        const conteudo = await comTentativa("backup", () => abrirCopia(operacao.copia, senha));
        validarEtapa(versao, operacao);
        if (operacao.conferir) {
          abrir("resultado-copia", resultadoCopia(compararCopia(painel, conteudo), operacao.nome));
          break;
        }
        const { dados: nova, loja } = conteudo;
        abrir("restaurar", restauracao(contexto(), nova, operacao.nome, loja), { nova, loja });
        break;
      }
      case "restaurar":
        podeRestaurar(dados());
        if (form.elements.substituir && !form.elements.substituir.checked) {
          throw new ErroCampo("substituir", "Confirme a substituição antes de restaurar o backup.");
        }
        await autorizarLoja(form);
        await salvar(operacao.nova, operacao.loja ?? painel.loja, true);
        mudarSessao({ admin: painel });
        notificar("Backup restaurado");
        break;
      case "avisos": {
        const confirmar = form.querySelector('[type="submit"]');
        if (confirmar) {
          confirmar.disabled = true;
          confirmar.setAttribute("aria-busy", "true");
        }
        let salvo = true;
        try {
          if (ui.previa) salvo = await gravarAvisosCliente(form, operacao);
          else lojaAtual = salvarLoja(validarLoja(lerCamposLoja(form)));
        } finally {
          if (confirmar?.isConnected) {
            confirmar.disabled = false;
            confirmar.removeAttribute("aria-busy");
          }
        }
        if (!salvo || !folha.open || dialogo !== operacao) return;
        const cliente = ui.previa;
        fechar();
        atualizarVigiaLocalizacao();
        verificarPromocoes();
        focarAcao("avisos");
        notificar(cliente ? "Avisos atualizados" : "Localização da loja salva");
        break;
      }
      case "arquivo-invalido": fechar(); escolherArquivo(arquivo); break;
      default: fechar();
    }
  } catch (erro) {
    if (folha.open && dialogo === operacao) erroForm(form, erro);
  } finally {
    if (form.isConnected) ocupar(form, false);
  }
}

folha.addEventListener("submit", evento => {
  evento.preventDefault();
  enviarFolha(evento.target);
});

folha.addEventListener("input", evento => {
  const form = evento.target.closest("form");
  const { name } = evento.target;
  if (!form) return;
  limparErro(form);
  if (name === "valor" || name === "quantidade") {
    form.elements.credito.checked = false;
    form.elements.repetido.checked = false;
    atualizarPrevisao(form, contexto(), dialogo.operacao);
  }
});

folha.addEventListener("change", evento => {
  const alvo = evento.target;
  const form = alvo.form;
  if (!form) return;
  if (alvo.matches("[data-foto-arquivo]")) {
    const arquivoFoto = alvo.files?.[0];
    alvo.value = "";
    if (arquivoFoto) usarFotoNoEditor(form, arquivoFoto);
    return;
  }
  const { name, value } = alvo;
  if (name === "tema") {
    ui.tema = value;
    tema();
    if (!guardarPreferencia(APARENCIA, value)) erroForm(form, new Error("A aparência só mudou nesta sessão."));
  } else if (name === "meio") {
    const pix = value === "Pix";
    form.querySelector("#identificar-pix").hidden = !pix;
    form.elements.idPix.disabled = !pix;
    if (!pix) form.elements.idPix.value = "";
  } else if (name === "copiarProduto") {
    const produto = dados().prod.find(p => p.id === value);
    if (produto) copiarProdutoParaPromocao(form, produto);
    limparErro(form);
  } else if (name === "produto") {
    form.elements.repetido.checked = false;
    const produto = dados().prod.find(p => p.id === value);
    selecionarProduto(form, produto, dialogo.operacao);
    atualizarPrevisao(form, contexto(), dialogo.operacao);
  }
});

principal.addEventListener("submit", evento => {
  evento.preventDefault();
  enviarPrincipal(evento.target);
});

// Algumas visualizações de arquivo rodam a página em iframe com sandbox sem
// permissão de envio de formulários. Nelas o evento "submit" nunca chega:
// o botão de salvar e a tecla Enter chamam a mesma rotina diretamente.
function formularioConhecido(form) {
  return Boolean(form && (form.closest("dialog") === folha || (["consulta", "painel-seguro"].includes(form.id) && principal.contains(form))));
}

function acionarEnvio(form) {
  if (!formularioConhecido(form)) return;
  if (form.closest("dialog") === folha) enviarFolha(form);
  else enviarPrincipal(form);
}

document.addEventListener("click", evento => {
  const botaoEnvio = evento.target.closest?.('button[type="submit"]');
  const form = botaoEnvio?.form;
  if (!form || botaoEnvio.disabled || !formularioConhecido(form)) return;
  evento.preventDefault();
  acionarEnvio(form);
});

const TIPOS_SEM_ENVIO_POR_ENTER = new Set([
  "checkbox", "radio", "file", "button", "submit", "reset", "hidden", "image",
]);

document.addEventListener("keydown", evento => {
  if (evento.key !== "Enter" || evento.isComposing || evento.ctrlKey || evento.metaKey || evento.altKey || evento.shiftKey) return;
  const alvo = evento.target;
  if (!(alvo instanceof HTMLInputElement) || alvo.disabled || alvo.readOnly) return;
  if (TIPOS_SEM_ENVIO_POR_ENTER.has(alvo.type)) return;
  const form = alvo.form;
  if (!form || !formularioConhecido(form)) return;
  const botao = form.querySelector('button[type="submit"]');
  if (!botao || botao.disabled) return;
  evento.preventDefault();
  acionarEnvio(form);
});

principal.addEventListener("input", evento => {
  if (evento.target.id === "busca") {
    ui.consulta.busca = evento.target.value;
    filtrar();
  } else if (evento.target.form) limparErro(evento.target.form);
});

principal.addEventListener("change", evento => {
  const { name, value } = evento.target;
  if (["categoria", "filtro", "ordem"].includes(name)) {
    ui.consulta[name] = value;
    filtrar();
  }
});

function baixar(formato, texto, nome) {
  const csv = formato === "csv" || formato === "vendas";
  const nomeArquivo = nome || (csv ? "fiado" : "backup-ferragem");
  const tipo = csv ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const link = document.createElement("a");
  link.download = `${nomeArquivo}-${hoje()}.${csv ? "csv" : "json"}`;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function escolherArquivo(input) {
  if (!input || !painel || input.disabled) return;
  inicioSeletor = Date.now();
  input.click();
}

for (const evento of ["cancel", "change"]) {
  document.addEventListener(evento, e => {
    if (e.target.matches('input[type="file"]')) inicioSeletor = null;
  }, true);
}

async function lerCopiaSelecionada(input, conferir) {
  const [selecionado] = input.files;
  input.value = "";
  if (!selecionado || !painel || ui.demo || banco.erro || folha.open) return;
  const inicio = sessao;
  input.disabled = true;
  const botaoImportar = el(conferir ? '[data-acao="verificar-copia"]' : '[data-acao="importar"]');
  if (botaoImportar) {
    botaoImportar.disabled = true;
    botaoImportar.setAttribute("aria-busy", "true");
  }
  try {
    if (selecionado.size > 16 * 1024 * 1024) throw new Error("O arquivo ultrapassa 16 MB. Confira se escolheu o backup da Ferragem.");
    if (!conferir) podeRestaurar(dados());
    const texto = (await selecionado.text()).replace(/^\uFEFF/, "");
    if (sessao !== inicio || folha.open) return;
    let copia;
    try { copia = JSON.parse(texto); } catch { throw new Error("Escolha um backup JSON da Ferragem."); }
    if (copia?.formato === COPIA) {
      abrir("senha-copia", pedirSenhaCopia(conferir), { copia, nome: selecionado.name, conferir });
      return;
    }
    if (conferir) throw new Error("Escolha um backup protegido. A cópia antiga não possui selos para conferir.");
    if (copia?.formato) throw new Error("Formato de cópia desconhecido.");
    const nova = lerBackup(texto);
    abrir("restaurar", restauracao(contexto(), nova, selecionado.name), { nova });
  } catch (erro) {
    if (sessao === inicio && !folha.open) {
      if (conferir) abrir("resultado-copia", avisoArquivo(erro.message, false, "Não foi possível conferir"));
      else abrir("arquivo-invalido", avisoArquivo(erro.message));
    }
  } finally {
    input.disabled = false;
    if (botaoImportar) {
      botaoImportar.disabled = false;
      botaoImportar.removeAttribute("aria-busy");
    }
  }
}

arquivo.addEventListener("change", () => lerCopiaSelecionada(arquivo, false));
arquivoConferencia.addEventListener("change", () => lerCopiaSelecionada(arquivoConferencia, true));

const gerais = new Set(["cancelar", "fechar", "limpar-assinatura"]);
const permitidasSemPainel = new Set([
  "inicio", "modo", "demo", "recarregar", "recuperacao", "aba", "privacidade", "avisos", "preferencias",
  "ver-exemplo", "entrar-exemplo", "sair-conta", "sair-demo", "limpar", "mais", "imprimir", "recibo", "senha-pessoal", "instalar",
]);

document.addEventListener("click", evento => {
  const bot = evento.target.closest("button[data-acao]");
  if (!bot || bot.disabled) return;
  const { acao, id } = bot.dataset;
  if (folha.open && !folha.contains(bot)) return;
  if (!gerais.has(acao)) {
    if (emEntrega || (!painel && !permitidasSemPainel.has(acao))) return;
    if (bot.form?.hasAttribute("aria-busy")) return;
  }
  // No WebKit, tocar num botão nem sempre o focaliza. Dar ao diálogo um
  // destino de retorno também quando a pessoa alterna entre toque e teclado.
  if (!folha.open && document.activeElement !== bot) bot.focus({ preventScroll: true });
  switch (acao) {
    case "inicio":
      if (!painel && !ui.previa) bloquear();
      else mudarAba("fiado");
      break;
    case "aba": mudarAba(id); break;
    case "modo": trocarModo(); break;
    case "abrir": abrirFicha(id); break;
    case "voltar":
      if (ultimaLista && rotas.get(history.state?.ficha) === ui.clienteId) history.back();
      else mudarAba("fiado", true);
      break;
    case "privacidade":
      ui.oculto = !ui.oculto;
      guardarPreferencia(PRIVACIDADE, ui.oculto ? "1" : "0");
      renderizar();
      focarAcao("privacidade");
      break;
    case "preferencias": abrir("preferencias", preferencias(ui, Boolean(conviteInstalacao))); break;
    case "configurar-servidor": abrirConfigurarServidor(); break;
    case "avisos": abrirAvisos(); break;
    case "usar-localizacao": usarLocalizacaoDoAparelho(bot); break;
    case "ver-exemplo": case "entrar-exemplo": abrirDemo(true); break;
    case "sair-conta":
      mudarSessao({ previa: true, demo: demonstracao });
      break;
    case "demo": abrirDemo(); break;
    case "sair-demo": bloquear(); break;
    case "bloquear": bloquear(); break;
    case "recuperacao":
      if (!painel && !ui.previa && !ui.demo && banco.tipo === "cofre") abrir("recuperacao", alterarSenhaLoja(true));
      break;
    case "trocar-loja":
      if (!ui.demo) abrir("trocar-loja", alterarSenhaLoja(false));
      break;
    case "dados-loja":
      if (!ui.demo) abrir("dados-loja", dadosLoja(painel.loja, ui));
      break;
    case "senha-cliente": abrir("acesso-titular", acessoTitular(clienteAtual(), ui)); break;
    case "senha-pessoal":
      if (consulta && clienteAtual()) entregar("troca", clienteAtual());
      break;
    case "limpar-assinatura":
      if (!bot.form.hasAttribute("aria-busy")) {
        dialogo?.quadro?.limpar();
        limparErro(bot.form);
      }
      break;
    case "localizar-recibo": abrir("localizar-recibo", localizarRecibo()); break;
    case "mostrar-via": entregarVia(id); break;
    case "recibo": mostrarRecibo(dados().lanc.find(l => l.id === id && l.clienteId === ui.clienteId)); break;
    case "estornar": {
      const item = dialogo?.item;
      if (dialogo?.tipo !== "recibo" || item?.id !== id || ix.estornos.has(id) || item.tipo === "estorno") return;
      const c = dados().clientes.find(c => c.id === item.clienteId);
      abrir("estorno", confirmarEstorno(item, c, ix.contas.get(c.id).saldo, ui), { item });
      break;
    }
    case "limpar":
      ui.consulta = filtrosIniciais();
      renderizar();
      el("#busca")?.focus();
      break;
    case "mais": {
      const limite = ui.limite;
      ui.limite += 50;
      el("#resultados").innerHTML = listaAtual(contexto());
      el("#resultados").querySelectorAll("button.linha, .cartao-promo")[limite]?.focus();
      break;
    }
    case "ordenar": {
      if (ui.previa || (ui.aba !== "prod" && ui.aba !== "promo")) break;
      ui.ordenando = !ui.ordenando;
      ui.consulta = filtrosIniciais();
      ui.limite = 50;
      limparArraste();
      renderizar();
      if (ui.ordenando) {
        const primeira = principal.querySelector('[data-arrastar] [data-acao="mover-baixo"]:not([disabled]), [data-arrastar] [data-acao="mover-cima"]:not([disabled])');
        (primeira ?? principal.querySelector("h1"))?.focus({ preventScroll: true });
      } else {
        focarAcao("ordenar");
      }
      break;
    }
    case "mover-cima": moverItem(id, -1, "mover-cima"); break;
    case "mover-baixo": moverItem(id, 1, "mover-baixo"); break;
    case "escolher-foto":
      escolherArquivo(bot.closest("form")?.querySelector("[data-foto-arquivo]"));
      break;
    case "remover-foto": {
      const form = bot.closest("form");
      if (form) {
        aplicarFoto(form, "");
        form.querySelector('[data-acao="escolher-foto"]')?.focus();
      }
      break;
    }
    case "ajuda-backup": mudarAba("backup"); break;
    case "recarregar": location.reload(); break;
    case "baixar": case "csv":
      if (!ui.demo) abrir("download", confirmarDownload("csv"), { tipo: "csv" });
      break;
    case "vendas":
      if (!ui.demo) abrir("download", confirmarDownload("vendas"), { tipo: "vendas" });
      break;
    case "fiado": case "estoque":
      if (!ui.demo) abrir("download", confirmarDownload(acao), { tipo: acao });
      break;
    case "relatorios-vendas": case "relatorios-fiado": case "relatorios-estoque":
      abrirRelatorios(acao.slice("relatorios-".length));
      break;
    case "imprimir-relatorio":
      imprimirRelatorio(relatorioHtmlAtual);
      break;
    case "verificar-copia":
      if (!ui.demo) escolherArquivo(arquivoConferencia);
      break;
    case "importar":
      if (ui.demo) break;
      try {
        podeRestaurar(dados());
        escolherArquivo(arquivo);
      } catch (erro) {
        abrir("arquivo-invalido", avisoArquivo(erro.message, false));
      }
      break;
    case "imprimir": imprimir(); break;
    case "login-atendente": abrirLoginAtendente(); break;
    case "cadastrar-atendente": abrirCadastroAtendente(); break;
    case "novo-cliente": case "editar-cliente": editar("clientes", id); break;
    case "novo-prod": case "editar-prod": editar("prod", id); break;
    case "nova-promo": case "editar-promo": editar("promo", id); break;
    case "comprar": editar("lanc", null, "compra"); break;
    case "receber": editar("lanc", null, "pag"); break;
    case "pedir-exclusao": pedirExclusao(); break;
    case "cancelar": case "fechar": cancelar(); break;
    case "gerar": {
      const codigo = bot.form.elements.codigo;
      codigo.value = gerarCodigo(dados().clientes, codigo.value);
      limparErro(bot.form);
      codigo.select();
      break;
    }
    case "quitar": {
      const form = bot.form;
      const saldo = atualizarPrevisao(form, contexto(), dialogo.operacao);
      form.elements.valor.value = decimal(saldo);
      form.elements.valor.dispatchEvent(new Event("input", { bubbles: true }));
      break;
    }
    case "instalar":
      fechar();
      conviteInstalacao?.prompt();
      conviteInstalacao = null;
      break;
  }
});

function sincronizar() {
  if (!verificarPrazo()) return;
  if (!ui.demo && !banco.erro && !banco.atual()) {
    bloquear("A caderneta mudou em outra aba. Confira a ficha antes de lançar novamente.", ui.previa);
    return;
  }
  if (folha.open) return;
  const atual = hoje();
  if (dia === atual) return;
  dia = atual;
  ix = indice(dados(), dia);
  renderizar();
}

window.addEventListener("storage", evento => {
  if (!ui.demo && (evento.key === CHAVE || evento.key === null) && !banco.atual()) {
    bloquear("A caderneta mudou em outra aba. Confira a ficha antes de lançar novamente.", ui.previa);
  }
});

function imprimir() {
  if (window.top !== window.self) {
    const aviso = "Para imprimir ou salvar PDF, abra o aplicativo diretamente no navegador, fora da prévia.";
    if (folha.open) erroForm(folha.querySelector("form"), new Error(aviso));
    else notificar(aviso);
    return;
  }
  window.print();
}

window.addEventListener("beforeprint", () => {
  if (!verificarPrazo() || (!painel && !consulta)) return;
  if (folha.open) {
    const via = folha.querySelector("[data-via]");
    if (dialogo?.tipo === "recibo" && via) el("#impressao").replaceChildren(via.cloneNode(true));
    return;
  }
  const complemento = el("#complemento-extrato");
  if (complemento) complemento.innerHTML = completarExtrato(contexto());
});
window.addEventListener("afterprint", () => {
  el("#complemento-extrato")?.replaceChildren();
  el("#impressao").replaceChildren();
});
window.addEventListener("pageshow", () => {
  sincronizar();
  atualizarAvisosDeFundo();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    inicioSeletor = null;
    sincronizar();
    atualizarAvisosDeFundo();
  } else {
    pararVigiaLocalizacao();
    const seletor = inicioSeletor !== null && Date.now() - inicioSeletor < 1200;
    if (!ui.demo && !seletor && (painel || consulta || emEntrega || folha.open || document.querySelector("form[aria-busy]"))) {
      bloquear("A sessão foi encerrada ao sair da tela.", ui.previa);
    } else {
      for (const campo of document.querySelectorAll('input[type="password"]')) campo.value = "";
    }
  }
});
window.addEventListener("pagehide", () => {
  pararVigiaLocalizacao();
  bloquear();
});
function agendarViradaDoDia() {
  const amanha = new Date();
  amanha.setHours(24, 0, 1, 0);
  setTimeout(() => {
    sincronizar();
    agendarViradaDoDia();
  }, amanha.getTime() - Date.now());
}
agendarViradaDoDia();
sistemaEscuro.addEventListener("change", tema);

if (document.querySelector('link[rel="manifest"]') && location.protocol !== "file:") {
  window.addEventListener("beforeinstallprompt", evento => {
    evento.preventDefault();
    conviteInstalacao = evento;
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      notificar("Não foi possível preparar o acesso offline. Confira a conexão e recarregue.");
    });
  }
}

tema();
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
carregarConfiguracao();
ui.configurado = estaConfigurado();
onSincronizacao(dadosRemotos => {
  if (!dadosRemotos) return;
  try {
    const pacote = banco.pacote;
    if (pacote && pacote.dados) {
      pacote.dados.clientes = dadosRemotos.clientes || [];
      pacote.dados.lanc = dadosRemotos.lanc || [];
      pacote.dados.prod = dadosRemotos.prod || [];
      pacote.dados.promo = dadosRemotos.promo || [];
      banco.salvar(pacote);
      if (painel) painel.dados = pacote.dados;
      ix = indice(pacote.dados);
      renderizar();
      notificar("Caderneta atualizada da nuvem");
    }
  } catch { /* falha ao aplicar sincronização remota; dados locais preservados */ }
});
// Sincroniza automaticamente a cada 2 minutos enquanto o app está aberto.
setInterval(() => {
  if (!ui.demo && estaConfigurado() && document.visibilityState === "visible") {
    syncNuvem(painel?.dados).catch(() => { /* tenta de novo no próximo ciclo */ });
  }
}, 120_000);

// ---------------------------------------------------------------------------
// WebSocket: sincronização em tempo real com o servidor de nuvem.
// ---------------------------------------------------------------------------
let socketWs = null;

function conectarWebSocket() {
  if (!estaConfigurado() || ui.demo) return;
  const urlWs = obterUrlServidor()
    .replace(/^http/, "ws")
    .replace(/\/$/, "") + "/sincronizar-ws?token=" + encodeURIComponent(obterToken());
  try {
    socketWs = new WebSocket(urlWs);
    socketWs.onopen = () => {
      notificar("Conectado à nuvem em tempo real.");
    };
    socketWs.onmessage = evento => {
      try {
        const msg = JSON.parse(evento.data);
        if (msg.tipo === "sincronizado" && msg.lojaHash) {
          // Aplica a sincronização remota recebida via WebSocket.
          puxar({ versao: 0 }).then(remotos => {
            const pacote = banco.pacote;
            if (pacote && pacote.dados) {
              pacote.dados.clientes = remotos.clientes || [];
              pacote.dados.lanc = remotos.lanc || [];
              pacote.dados.prod = remotos.prod || [];
              pacote.dados.promo = remotos.promo || [];
              banco.salvar(pacote);
              if (painel) painel.dados = pacote.dados;
              ix = indice(pacote.dados);
              renderizar();
              notificar("Caderneta atualizada em tempo real.");
            }
          }).catch(() => { /* ignora falha ao aplicar via WebSocket */ });
        } else if (msg.tipo === "push") {
          notificar(`${msg.push?.titulo ?? "Aviso"}: ${msg.push?.corpo ?? ""}`);
        } else if (msg.tipo === "conectado") {
          ui.configurado = true;
        }
      } catch { /* ignora mensagens malformadas */ }
    };
    socketWs.onclose = () => {
      socketWs = null;
      // Tenta reconectar após 10 segundos.
      setTimeout(conectarWebSocket, 10_000);
    };
    socketWs.onerror = () => {
      socketWs?.close();
    };
  } catch {
    socketWs = null;
  }
}

function desconectarWebSocket() {
  if (socketWs) {
    socketWs.close();
    socketWs = null;
  }
}

async function abrirLoginAtendente() {
  const html = `
    <form id="form-login-atendente">
      <h2 id="titulo-folha">Entrar como atendente</h2>
      <p>Informe a senha do atendente cadastrada pelo dono da loja.</p>
      <label>
        Senha do atendente
        <input type="password" name="senha" required autocomplete="current-password">
      </label>
      <div class="botoes">
        <button type="button" data-acao="cancelar">Cancelar</button>
        <button type="submit">Entrar como atendente</button>
      </div>
    </form>
  `;
  abrir("login-atendente", html);
}

async function abrirCadastroAtendente() {
  if (obterTipo() !== "dono") {
    notificar("Apenas o dono pode cadastrar atendentes.");
    return;
  }
  const html = `
    <form id="form-cadastro-atendente">
      <h2 id="titulo-folha">Cadastrar atendente</h2>
      <p>Crie uma conta de atendente para um funcionário da loja.</p>
      <label>
        Nome
        <input type="text" name="nome" required>
      </label>
      <label>
        Senha do atendente
        <input type="password" name="senha" required autocomplete="new-password">
      </label>
      <div class="botoes">
        <button type="button" data-acao="cancelar">Cancelar</button>
        <button type="submit">Cadastrar atendente</button>
      </div>
    </form>
  `;
  abrir("cadastro-atendente", html, { tipo: "cadastro-atendente" });
}

function abrirConfigurarServidor() {
  const urlAtual = obterUrlServidor() || "";
  const html = `
    <form id="form-configurar-servidor" novalidate>
      <h2 id="titulo-folha">Servidor da nuvem</h2>
      <p>Informe o endereco do servidor de nuvem da Ferragem (ex: https://iotjddwazrmtcgouqqob.supabase.co). Os dados da caderneta sao enviados e baixados deste servidor automaticamente.</p>
      <label>
        URL do servidor
        <input type="url" name="url" required ${urlAtual ? `value="${esc(urlAtual)}"` : ""} placeholder="https://seu-servidor.com">
      </label>
      <div class="botoes">
        <button type="button" data-acao="cancelar">Cancelar</button>
        <button type="submit">Salvar servidor</button>
      </div>
    </form>
  `;
  abrir("configurar-servidor", html, { tipo: "configurar-servidor" });
}

conectarWebSocket();
memorizarRota(true);
renderizar();
