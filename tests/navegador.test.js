import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import test, { after, before } from "node:test";
import axe from "axe-core";
import { chromium, webkit } from "playwright-core";
import { criarPrevia } from "../previa.mjs";
import { CHAVE } from "../src/armazenamento.js";
import { abrirCofre, abrirCopia, COPIA, FORMATO } from "../src/cofre.js";
import { exemplos } from "../src/exemplos.js";
import { vazio } from "../src/modelo.js";

const local = new URL("../../App Ferragem - revisado.html", import.meta.url).href;
const loja = "Ferragem do Teste";
const senhaLoja = "Loja fictícia de testes 27";
const senhaCliente = "Cliente de teste 42";
const motor = process.env.FERRAGEM_WEBKIT === "1" ? webkit : chromium;
const opcoesMotor = motor === webkit ? {} : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" };
let browser;
before(async () => {
  browser = await motor.launch(opcoesMotor);
});
after(async () => browser?.close());

async function abrir(t, { width = 390, height = 844, escuro = false, preparar, url = local, configurar = true } = {}) {
  const erros = [];
  const opcoes = {
    viewport: { width, height }, isMobile: width <= 440, hasTouch: width <= 440, locale: "pt-BR",
    timezoneId: "America/Sao_Paulo", colorScheme: escuro ? "dark" : "light", reducedMotion: "reduce",
    offline: url === local,
  };
  // O Chrome não permite instalar PWAs em janela anônima. Uma pasta vazia cria
  // um perfil comum temporário, que o Playwright descarta ao fechar o contexto.
  const contexto = url === local ? await browser.newContext(opcoes)
    : await motor.launchPersistentContext("", { ...opcoesMotor, ...opcoes });
  t.after(async () => {
    await contexto.close();
    assert.deepEqual(erros, []);
  });
  if (preparar) await contexto.addInitScript(preparar);
  const p = await contexto.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror", e => erros.push(e.message));
  p.on("console", mensagem => {
    if (mensagem.type() === "error") erros.push(mensagem.text());
  });
  const origem = new URL(url).origin;
  p.on("request", r => {
    if (r.url().startsWith("http") && new URL(r.url()).origin !== origem) erros.push("Conexão externa inesperada");
  });
  await p.goto(url);
  await p.locator("h1").waitFor();
  await p.evaluate(() => document.fonts.ready);
  if (configurar) await criarLoja(p);
  return p;
}

const acao = async (p, nome) => {
  await p.locator(`[data-acao="${nome}"]`).first().click();
  if (nome === "demo") await p.locator(".modo-demo").waitFor();
  if (nome === "ver-exemplo" || nome === "entrar-exemplo") await p.locator(".resumo.consulta").waitFor();
};
const aba = (p, nome) => p.locator(`#areas [data-id="${nome}"]`).click();
const campo = (p, nome, valor) => p.locator(`dialog [name="${nome}"]`).fill(valor);
const aguardarEnvio = p => p.locator('form[aria-busy="true"]').waitFor({ state: "detached" });
const enviar = async p => {
  await p.locator('dialog [type="submit"]').click();
  await aguardarEnvio(p);
};
const ler = async (p, seletor) => (await p.locator(seletor).first().innerText()).replace(/\s+/g, " ").trim();
const semEspaco = texto => texto.replace(/\s+/g, " ");
async function registrarTela(p, nome) {
  const pasta = process.env.FERRAGEM_EVIDENCIAS;
  if (pasta) await p.screenshot({ path: join(pasta, `${nome}.png`), animations: "disabled" });
}
const pacote = p => p.evaluate(chave => JSON.parse(localStorage.getItem(chave)), CHAVE);
const estado = async p => {
  const bruto = await pacote(p);
  return bruto?.formato === FORMATO ? (await abrirCofre(bruto, senhaLoja)).dados : bruto;
};

async function formularLoja(p, senha = senhaLoja) {
  const form = p.locator("#painel-seguro");
  await form.locator('[name="nomeLoja"]').fill(loja);
  await form.locator('[name="localLoja"]').fill("Porto Alegre, RS");
  await form.locator('[name="novaSenha"]').fill(senha);
  await form.locator('[name="repetirSenha"]').fill(senha);
}

async function criarLoja(p) {
  await formularLoja(p);
  await p.locator('#painel-seguro [type="submit"]').click();
  return confirmarChave(p);
}

async function confirmarChave(p) {
  const codigo = await ler(p, ".chave-resgate");
  assert.match(codigo, /^[A-F0-9]{8}(-[A-F0-9]{8}){7}$/);
  await p.locator('dialog [name="aceite"]').check();
  await enviar(p);
  await p.locator('[data-acao="bloquear"]').waitFor();
  return codigo;
}

async function entrarLoja(p, senha = senhaLoja) {
  const campo = p.locator('#painel-seguro [name="senhaLoja"]');
  await campo.fill(senha);
  await campo.press("Enter");
  await p.locator('[data-acao="bloquear"]').waitFor();
}

async function entrarConta(p, codigo = "0042", senha = senhaCliente) {
  await p.locator("#codigo-consulta").fill(codigo);
  await p.locator("#senha-consulta").fill(senha);
  await p.locator("#senha-consulta").press("Enter");
  await aguardarEnvio(p);
}

async function autorizar(p, senha = senhaLoja) {
  await campo(p, "senhaLoja", senha);
  await enviar(p);
}

async function novaSenha(p, senha = senhaCliente) {
  await campo(p, "novaSenha", senha);
  await campo(p, "repetirSenha", senha);
  await enviar(p);
}

async function desenhar(p) {
  const assinatura = p.locator("#assinatura");
  await assinatura.scrollIntoViewIfNeeded();
  const r = await assinatura.boundingBox();
  const mover = (x, y) => p.mouse.move(r.x + x * r.width, r.y + y * r.height, { steps: 6 });
  await mover(.15, .65);
  await p.mouse.down();
  await mover(.35, .22);
  await mover(.3, .78);
  await mover(.48, .5);
  await mover(.65, .67);
  await mover(.8, .45);
  await p.mouse.up();
}

async function concluirCompra(p, senha = senhaCliente) {
  await desenhar(p);
  await campo(p, "senhaCliente", senha);
  await p.locator('[name="aceite"]').check();
  await enviar(p);
  await autorizar(p);
  await p.locator("[data-via] img").waitFor();
  await acao(p, "cancelar");
}

async function concluirPagamento(p, demo = false) {
  await campo(p, "responsavel", "Caixa Exemplo");
  await desenhar(p);
  await p.locator('[name="aceite"]').check();
  if (demo) await enviar(p);
  else await autorizar(p);
  await p.locator("[data-via] img").waitFor();
  await acao(p, "cancelar");
}

async function criarCliente(p, nome = "João da Silva", codigo = "0042", senha = senhaCliente) {
  await acao(p, "novo-cliente");
  await campo(p, "nome", nome);
  await campo(p, "tel", "(00) 90000-0001");
  await campo(p, "codigo", codigo);
  await p.locator('dialog [name="identidade"]').check();
  await enviar(p);
  await novaSenha(p, senha);
  await autorizar(p);
  assert.equal(await ler(p, "h1"), nome);
}

async function voltar(p) {
  await acao(p, "voltar");
  await p.locator("button.cliente").first().waitFor();
}

async function baixar(p, nome) {
  await acao(p, nome);
  const [arquivo] = await Promise.all([p.waitForEvent("download"), autorizar(p)]);
  const conteudo = await readFile(await arquivo.path(), "utf8");
  return { nome: arquivo.suggestedFilename(), conteudo };
}

async function importar(p, dados) {
  const json = typeof dados === "string" ? dados : JSON.stringify(dados);
  await p.locator("#arquivo").setInputFiles({
    name: "cópia da loja.json", mimeType: "application/json", buffer: Buffer.from(json),
  });
  await p.locator("dialog[open]").waitFor();
}

async function conferirLargura(p) {
  const medidas = await p.evaluate(() => {
    const raiz = document.documentElement;
    const limites = [...document.querySelectorAll("#areas button, #acoes-topo button, .linha-titulo button, .linha-secao button, .rodape-folha button")]
      .map(n => n.getBoundingClientRect()).filter(r => r.width > 0);
    const valores = [...document.querySelectorAll(".valor-grande, .valor-mes, strong.valor")].filter(n => n.textContent);
    const medidor = document.createElement("canvas").getContext("2d");
    const rotuloCortado = [...document.querySelectorAll("#busca, .ferramentas select:not([name=categoria])")].some(n => {
      const css = getComputedStyle(n);
      medidor.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const largura = n.getBoundingClientRect().width - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 2;
      if (n.type === "search") return medidor.measureText(n.placeholder).width > largura - 18;
      return [...n.options].some(op => medidor.measureText(op.textContent).width > largura);
    });
    return {
      largura: raiz.clientWidth, larguraConteudo: raiz.scrollWidth,
      rotuloCortado,
      controleInvalido: limites.some(r => r.left < -.5 || r.right > raiz.clientWidth + .5 || r.height < 44),
      dialogoCortado: [...document.querySelectorAll("dialog[open], .corpo-folha")].some(n => n.scrollWidth > n.clientWidth + 1),
      valorCortado: valores.some(n => n.offsetHeight > parseFloat(getComputedStyle(n).lineHeight) + 1 || n.scrollWidth > n.clientWidth + 1),
    };
  });
  assert.equal(medidas.larguraConteudo, medidas.largura, JSON.stringify(medidas));
  assert.ok(!medidas.controleInvalido && !medidas.dialogoCortado && !medidas.valorCortado && !medidas.rotuloCortado, JSON.stringify(medidas));
}

async function acessibilidade(p, tela) {
  const problemas = await p.evaluate(async () => {
    const { violations } = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] },
    });
    return violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
  });
  assert.deepEqual(problemas, [], `${tela}: ${JSON.stringify(problemas)}`);
}

async function gerarImagem(p, largura = 64, altura = 64) {
  const base64 = await p.evaluate(({ largura, altura }) => {
    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    const ctx = canvas.getContext("2d");
    const gradiente = ctx.createLinearGradient(0, 0, largura, altura);
    gradiente.addColorStop(0, "#bf400b");
    gradiente.addColorStop(1, "#1d5c42");
    ctx.fillStyle = gradiente;
    ctx.fillRect(0, 0, largura, altura);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(largura / 4, altura / 4, largura / 2, altura / 2);
    ctx.fillStyle = "#202320";
    ctx.font = `${Math.round(altura / 4)}px sans-serif`;
    ctx.fillText("ferragem", largura * .08, altura * .92);
    return canvas.toDataURL("image/png").split(",")[1];
  }, { largura, altura });
  return { buffer: Buffer.from(base64, "base64"), dataUrl: `data:image/png;base64,${base64}` };
}

async function soltarArquivo(p, seletor, { nome, tipoMime, base64 }) {
  await p.evaluate(({ seletor, nome, tipoMime, base64 }) => {
    const alvo = document.querySelector(seletor);
    if (!alvo) throw new Error(`Alvo ausente: ${seletor}`);
    const bytes = Uint8Array.from(atob(base64), caractere => caractere.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], nome, { type: tipoMime }));
    for (const tipo of ["dragover", "drop"]) {
      const evento = new DragEvent(tipo, { bubbles: true, cancelable: true });
      Object.defineProperty(evento, "dataTransfer", { value: dt });
      alvo.dispatchEvent(evento);
    }
  }, { seletor, nome, tipoMime, base64 });
}

async function arrastarLinha(p, origemId, destinoId) {
  await p.evaluate(({ origemId, destinoId }) => {
    const origem = document.querySelector(`[data-arrastar][data-id="${origemId}"]`);
    const alvo = document.querySelector(`[data-arrastar][data-id="${destinoId}"]`);
    if (!origem || !alvo) throw new Error("Linhas de ordenação ausentes");
    const dt = new DataTransfer();
    const disparar = (elemento, tipo) => {
      const evento = new DragEvent(tipo, { bubbles: true, cancelable: true });
      Object.defineProperty(evento, "dataTransfer", { value: dt });
      elemento.dispatchEvent(evento);
    };
    disparar(origem, "dragstart");
    disparar(alvo, "dragover");
    disparar(alvo, "drop");
  }, { origemId, destinoId });
  await p.locator('[aria-busy="true"]#resultados').waitFor({ state: "detached" });
}

function ambienteAvisos() {
  const chavePermissao = "__ferragemPermissaoTeste";
  class NotificacaoFalsa {
    static get permission() {
      return localStorage.getItem(chavePermissao) || "default";
    }

    static requestPermission(callback) {
      const promessa = Promise.resolve().then(() => {
        localStorage.setItem(chavePermissao, "granted");
        return "granted";
      });
      if (typeof callback === "function") promessa.then(callback);
      return promessa;
    }

    constructor(titulo, opcoes = {}) {
      this.titulo = titulo;
      this.opcoes = opcoes;
      this.close = () => {};
      window.__notificacoes.push({ titulo, corpo: opcoes.body, tag: opcoes.tag });
    }
  }
  window.__notificacoes = [];
  window.__watchLimpo = 0;
  Object.defineProperty(window, "Notification", { configurable: true, writable: true, value: NotificacaoFalsa });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(ok) {
        ok({ coords: { latitude: -23.55, longitude: -46.63, accuracy: 12 } });
      },
      watchPosition(ok, erro) {
        window.__watch = { ok, erro };
        return 7;
      },
      clearWatch(id) {
        window.__watchLimpo++;
        window.__ultimoWatch = id;
      },
    },
  });
}

test("saldo, centavos, teclado, busca preservada e reabertura local sem internet", async t => {
  const p = await abrir(t, { width: 360, height: 740 });
  assert.deepEqual(await estado(p), vazio());
  await acao(p, "novo-cliente");
  assert.equal(await p.evaluate(() => document.activeElement.name), "nome");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /nome/);
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(() => document.activeElement.dataset.acao), "novo-cliente");
  await criarCliente(p);
  await acao(p, "comprar");
  await campo(p, "valor", "0");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /maior que zero/);
  await campo(p, "valor", "52,10");
  await campo(p, "desc", "Trena");
  await p.keyboard.press("Enter");
  await concluirCompra(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 52,10");
  await acao(p, "receber");
  await acao(p, "quitar");
  assert.equal(await p.locator("[name=valor]").inputValue(), "52,10");
  await campo(p, "valor", "20.05");
  await p.locator("[name=meio]").selectOption("Pix");
  assert.equal(await ler(p, ".previsao strong"), "R$ 32,05");
  await enviar(p);
  await concluirPagamento(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 32,05");
  await voltar(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 32,05");
  await p.reload();
  await entrarLoja(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 32,05");
  assert.equal(await ler(p, ".recebido strong"), "R$ 20,05");
  await p.locator("#busca").fill("joao");
  await p.locator("button.cliente").press("Enter");
  await voltar(p);
  assert.equal(await p.locator("#busca").inputValue(), "joao");
  await p.locator("#busca").fill("ausente");
  assert.match(await ler(p, ".sem-resultado"), /Nenhum cliente/);
  await acao(p, "limpar");
  await acao(p, "novo-cliente");
  await campo(p, "nome", "Maria");
  await campo(p, "codigo", "0042");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /já usa/);
  assert.equal((await estado(p)).clientes.length, 1);
  await acao(p, "gerar");
  assert.match(await p.locator("dialog [name=codigo]").inputValue(), /^\d{6}$/);
  await p.keyboard.press("Escape");
  await acao(p, "privacidade");
  assert.doesNotMatch(await ler(p, "main"), /32,05|20,05/);
  await p.reload();
  await entrarLoja(p);
  assert.doesNotMatch(await ler(p, "main"), /32,05|20,05/);
  await acao(p, "privacidade");
  assert.equal(await ler(p, ".valor-grande"), "R$ 32,05");
});

test("confirmar crédito, estornar uma só vez e conservar o original após mudança de nome", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  await acao(p, "comprar");
  await campo(p, "valor", "14");
  await campo(p, "desc", "Fita de vedação");
  await enviar(p);
  await concluirCompra(p);
  await acao(p, "receber");
  await campo(p, "valor", "18");
  await p.locator("[name=meio]").selectOption("Dinheiro");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /ultrapassa/);
  assert.equal((await estado(p)).lanc.length, 1);
  await p.locator("[name=credito]").check();
  await enviar(p);
  await concluirPagamento(p);
  assert.match(await ler(p, ".resumo"), /Crédito disponível R\$ 4,00/);
  await voltar(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 0,00");
  await p.locator('[name="filtro"]').selectOption("credito");
  await acao(p, "abrir");
  await acao(p, "recibo");
  const numero = await ler(p, ".titulo-via span");
  assert.match(numero, /^P-/);
  assert.equal(await p.locator("dialog [name=valor], [data-acao=editar-lanc]").count(), 0);
  await acao(p, "estornar");
  assert.equal(await ler(p, ".previsao strong"), "R$ 14,00");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /motivo/);
  await campo(p, "desc", "Recebimento lançado por engano");
  await campo(p, "responsavel", "Caixa Teste");
  await p.locator("dialog [name=aceite]").check();
  await autorizar(p, senhaCliente);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  await autorizar(p);
  assert.match(await ler(p, "[data-via]"), /Estorno de pagamento/);
  assert.ok((await ler(p, "[data-via]")).includes(numero));
  await acao(p, "cancelar");
  assert.equal(await ler(p, ".valor-grande"), "R$ 14,00");
  await acao(p, "editar-cliente");
  await campo(p, "nome", "João Lima");
  assert.equal(await p.locator("[data-acao=pedir-exclusao]").count(), 0);
  await autorizar(p);
  assert.equal(await ler(p, "h1"), "João Lima");
  await acao(p, "voltar");
  await acao(p, "limpar");
  await acao(p, "localizar-recibo");
  await campo(p, "numero", "ausente");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /não encontrado/);
  await campo(p, "numero", numero.replaceAll("-", "").toLowerCase());
  await enviar(p);
  assert.match(await ler(p, "[data-via]"), /Estornado integralmente.*João da Silva/);
  assert.equal(await p.locator("[data-acao=estornar]").count(), 0);
  assert.equal((await estado(p)).lanc.length, 3);
});

test("catálogo preenche a compra; corrigir o preço depois não altera o extrato", async t => {
  const p = await abrir(t, { width: 1280, height: 800 });
  await aba(p, "prod");
  await acao(p, "novo-prod");
  await campo(p, "nome", "Torneira de jardim");
  await campo(p, "cat", "Hidráulica");
  await campo(p, "preco", "-23");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /preço/);
  await campo(p, "preco", "23,90");
  await enviar(p);
  await p.locator("#busca").fill("hidraulica");
  assert.equal(await ler(p, ".item-catalogo .valor"), "R$ 23,90");
  await aba(p, "fiado");
  await criarCliente(p);
  await acao(p, "comprar");
  await p.locator("[name=produto]").selectOption({ index: 1 });
  assert.equal(await p.locator("[name=valor]").inputValue(), "23,90");
  assert.equal(await p.locator("[name=desc]").inputValue(), "Torneira de jardim");
  await enviar(p);
  await concluirCompra(p);
  await aba(p, "prod");
  await acao(p, "editar-prod");
  await campo(p, "preco", "33.90");
  await enviar(p);
  assert.equal(await ler(p, ".item-catalogo .valor"), "R$ 33,90");
  await acao(p, "editar-prod");
  await acao(p, "pedir-exclusao");
  await enviar(p);
  const dados = await estado(p);
  assert.deepEqual(dados.prod, []);
  assert.equal(dados.lanc[0].valor, 23.9);
});

test("quantidade do catálogo calcula compra, aceita medida fracionada e preserva a entrada manual", async t => {
  const p = await abrir(t, { width: 320, height: 640 });
  await aba(p, "prod");
  await acao(p, "novo-prod");
  await campo(p, "nome", "Cabo flexível");
  await campo(p, "preco", "23,90");
  await enviar(p);
  await aba(p, "fiado");
  await criarCliente(p);
  await acao(p, "comprar");
  assert.equal(await p.evaluate(() => document.activeElement.name), "valor");
  await campo(p, "valor", "11,50");
  await campo(p, "desc", "Reparo");
  const produto = p.locator("select[name=produto]");
  await produto.selectOption({ index: 1 });
  await campo(p, "quantidade", "3");
  await conferirLargura(p);
  assert.equal(await ler(p, "dialog output"), "R$ 71,70");
  assert.equal(await ler(p, ".previsao strong"), "R$ 71,70");
  await produto.selectOption({ index: 0 });
  assert.equal(await p.locator("dialog [name=valor]").inputValue(), "11,50");
  assert.equal(await p.locator("dialog [name=desc]").inputValue(), "Reparo");
  assert.equal(await p.locator("dialog [name=quantidade]").isVisible(), false);
  await produto.selectOption({ index: 1 });
  await campo(p, "quantidade", "0");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /quantidade/);
  assert.equal((await estado(p)).lanc.length, 0);
  await campo(p, "quantidade", "3");
  await enviar(p);
  await concluirCompra(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 71,70");
  assert.match(await ler(p, ".movimento"), /3 × Cabo flexível/);
  await acao(p, "comprar");
  await produto.selectOption({ index: 1 });
  await campo(p, "quantidade", "2,5");
  await campo(p, "valor", "12,99");
  assert.equal(await ler(p, "dialog output"), "R$ 32,48");
  await enviar(p);
  await concluirCompra(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 104,18");
  const dados = await estado(p);
  assert.equal(dados.prod[0].preco, 23.9);
  assert.equal(dados.lanc[1].desc, "2,5 × Cabo flexível");
  assert.equal(dados.lanc[1].valor, 32.48);
  assert.deepEqual(Object.keys(dados.lanc[1]).sort(), ["clienteId", "comprovante", "data", "desc", "id", "tipo", "valor"]);
  await acao(p, "recibo");
  assert.equal(await ler(p, ".valor-documento strong"), "R$ 32,48");
  await acao(p, "cancelar");
  assert.equal(await ler(p, ".valor-grande"), "R$ 104,18");
});

test("promoções por validade, prévia após Backup, código completo e encerramento da consulta", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  await aba(p, "promo");
  for (const [nome, data] of [["Oferta ativa", "2099-12-31"], ["Oferta passada", "2001-01-01"]]) {
    await acao(p, "nova-promo");
    await campo(p, "titulo", nome);
    await campo(p, "preco", "0");
    await campo(p, "ate", data);
    await enviar(p);
  }
  await p.locator('[name="filtro"]').selectOption("encerradas");
  assert.equal(await p.locator(".item-catalogo").count(), 1);
  assert.match(await ler(p, ".item-catalogo"), /Oferta passada/);
  await aba(p, "backup");
  await acao(p, "modo");
  assert.equal(await ler(p, "#areas [aria-current]"), "Minha conta");
  assert.equal(await p.locator("#areas button").count(), 2);
  await p.locator("#codigo-consulta").fill("004");
  assert.equal(await ler(p, "#erro-consulta"), "");
  await p.keyboard.press("Enter");
  assert.match(await ler(p, "#erro-consulta"), /senha/);
  await entrarConta(p, "004");
  const incorreta = await ler(p, "#erro-consulta");
  assert.match(incorreta, /Código ou senha incorretos/);
  await entrarConta(p, "0042", senhaLoja);
  assert.equal(await ler(p, "#erro-consulta"), incorreta);
  assert.equal(await ler(p, "h1"), "Minha conta");
  await entrarConta(p);
  assert.equal(await ler(p, "h1"), "João da Silva");
  assert.equal(await p.locator('[data-acao="comprar"], [data-acao="editar-cliente"]').count(), 0);
  await aba(p, "promo");
  assert.equal(await p.locator(".item-catalogo").count(), 1);
  assert.match(await ler(p, ".item-catalogo"), /Oferta ativa.*R\$ 0,00/);
  assert.equal(await p.locator('[data-acao="editar-promo"]').count(), 0);
  await aba(p, "fiado");
  await acao(p, "sair-conta");
  assert.equal(await p.locator("#codigo-consulta").inputValue(), "");
  await entrarConta(p);
  await acao(p, "modo");
  assert.equal(await p.locator("#painel-seguro").count(), 1);
  assert.equal(await p.locator("#areas button").count(), 0);
  await acao(p, "modo");
  assert.equal(await ler(p, "h1"), "Minha conta");
  assert.equal(await p.locator("#codigo-consulta").inputValue(), "");
});

test("JSON anterior, falha, confirmação, cópia protegida, CSV e bloqueio de restauração sobre histórico", async t => {
  const p = await abrir(t, {
    preparar: () => localStorage.setItem("ferragem-app-v1", "anterior"),
  });
  const base = exemplos();
  base.clientes[0].nome = 'Ana <strong>Silva</strong> & "Cia."';
  await importar(p, '{"clientes":[],"lanc":[{}]}');
  assert.match(await ler(p, "dialog"), /mantidos/);
  await acao(p, "cancelar");
  await importar(p, base);
  await acao(p, "cancelar");
  assert.deepEqual(await estado(p), vazio());
  await importar(p, base);
  assert.match(await ler(p, "dialog"), /Clientes 6/);
  await autorizar(p, senhaCliente);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  assert.deepEqual(await estado(p), vazio());
  await autorizar(p);
  assert.deepEqual(await estado(p), base);
  assert.equal(await p.locator("button.cliente strong strong").count(), 0);
  await aba(p, "backup");
  const json = await baixar(p, "baixar");
  assert.match(json.nome, /^backup-ferragem-.*\.json$/);
  assert.equal(JSON.parse(json.conteudo).formato, COPIA);
  assert.doesNotMatch(json.conteudo, /Silva|Furadeira|Marina/);
  assert.deepEqual((await abrirCopia(JSON.parse(json.conteudo), senhaLoja)).dados, base);
  const csv = await baixar(p, "csv");
  assert.match(csv.conteudo, /"Cliente";"Telefone";"Saldo"/);
  assert.match(csv.conteudo, /"184,90"/);
  assert.doesNotMatch(csv.conteudo, /4821/);
  await acao(p, "importar");
  assert.match(await ler(p, "dialog"), /preservar o histórico/);
  await acao(p, "cancelar");
  assert.deepEqual(await estado(p), base);
  const destino = await abrir(t);
  await importar(destino, json.conteudo);
  await campo(destino, "senhaCopia", senhaCliente);
  await enviar(destino);
  assert.match(await ler(destino, "#erro-form"), /incorreta ou arquivo alterado/);
  await campo(destino, "senhaCopia", senhaLoja);
  await enviar(destino);
  assert.match(await ler(destino, "dialog"), /Loja da cópia/);
  await autorizar(destino);
  assert.deepEqual(await estado(destino), base);
  assert.equal(await p.evaluate(() => localStorage.getItem("ferragem-app-v1")), "anterior");
});

test("demonstração separada da loja e troca de aparência persistente", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  const original = await estado(p);
  await acao(p, "preferencias");
  await p.locator('label:has([value="dark"])').click();
  await acao(p, "demo");
  assert.equal(await p.locator("button.cliente").count(), 6);
  await p.locator('[name="ordem"]').selectOption("nome");
  assert.match(await ler(p, "button.cliente"), /André/);
  await p.locator("#busca").fill("marina");
  await acao(p, "abrir");
  await acao(p, "receber");
  await acao(p, "quitar");
  await p.locator("[name=meio]").selectOption("Dinheiro");
  await enviar(p);
  await concluirPagamento(p, true);
  assert.equal(await ler(p, ".valor-grande"), "R$ 0,00");
  await acao(p, "sair-demo");
  assert.deepEqual(await estado(p), original);
  assert.equal(await p.locator("button.cliente").count(), 0);
  await entrarLoja(p);
  assert.equal(await p.locator("button.cliente").count(), 1);
  await p.reload();
  assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
  assert.deepEqual(await estado(p), original);
});

test("cota excedida conserva o formulário e a base salva", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  const original = await estado(p);
  await p.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException("Teste", "QuotaExceededError"); };
  });
  await acao(p, "comprar");
  await campo(p, "valor", "93,45");
  await campo(p, "desc", "Caixa de ferramentas");
  await enviar(p);
  await desenhar(p);
  await campo(p, "senhaCliente", senhaCliente);
  await p.locator("[name=aceite]").check();
  await enviar(p);
  await autorizar(p);
  assert.match(await ler(p, "#erro-form"), /Não foi possível salvar/);
  assert.equal(await ler(p, ".valor-documento strong"), "R$ 93,45");
  assert.deepEqual(await estado(p), original);
  await acao(p, "cancelar");
  await entrarLoja(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 0,00");
});

test("leitura inválida bloqueia alterações e exportação sem autenticação, preservando o original", async t => {
  const p = await abrir(t, { configurar: false, preparar: () => localStorage.setItem("ferragem-app-v2", "incompleto") });
  assert.match(await ler(p, "h1"), /indisponível/);
  assert.equal(await p.locator('[data-acao="novo-cliente"]').count(), 0);
  assert.equal(await p.locator('[data-acao="recuperar"], [data-acao="baixar"]').count(), 0);
  assert.equal(await p.evaluate(chave => localStorage.getItem(chave), CHAVE), "incompleto");
});

test("extrato longo: tela paginada, impressão completa e sem telefone ou código", async t => {
  const p = await abrir(t, { width: 1280, height: 768 });
  const dados = exemplos();
  dados.clientes = dados.clientes.slice(0, 1);
  dados.lanc = Array.from({ length: 115 }, (_, n) => ({
    ...dados.lanc[0], id: `compra-${n}`, desc: `Item ${n}`, valor: 1.99,
  }));
  await importar(p, dados);
  await autorizar(p);
  await acao(p, "abrir");
  assert.equal(await p.locator(".movimento").count(), 50);
  await acao(p, "mais");
  assert.equal(await p.locator(".movimento").count(), 100);
  await p.evaluate(() => {
    window.addEventListener("beforeprint", () => {
      document.documentElement.dataset.impresso = String(document.querySelectorAll(".movimento").length);
    });
  });
  const pdf = await p.pdf({ format: "A4" });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.equal(await p.locator("html").getAttribute("data-impresso"), "115");
  assert.equal(await p.locator(".movimento").count(), 100);
  await p.emulateMedia({ media: "print" });
  assert.equal(await p.locator(".dados-cliente").isVisible(), false);
  assert.equal(await p.locator(".acoes-ficha").isVisible(), false);
  await p.emulateMedia({ media: "screen" });
  await acao(p, "mais");
  assert.equal(await p.locator(".movimento").count(), 115);
  assert.equal(await p.locator(".ver-mais").count(), 0);
});

test("a tela inicial oferece cadastro e demonstração antes da dobra em janelas baixas", async t => {
  const p = await abrir(t);
  for (const [width, height] of [[320, 568], [360, 640], [360, 740], [390, 664], [390, 844], [976, 708], [1366, 768]]) {
    await p.setViewportSize({ width, height });
    const menu = await p.locator("#areas").boundingBox();
    const limite = width <= 940 ? menu.y : height;
    for (const botao of ["novo-cliente", "importar", "demo"]) {
      const controle = await p.locator(`[data-acao="${botao}"]`).boundingBox();
      assert.ok(controle.y + controle.height <= limite, `${botao} a ${width} × ${height}`);
    }
  }
});

test("atalho de teclado pula o menu sem mudar a aba ou a busca", async t => {
  const p = await abrir(t);
  await acao(p, "demo");
  await aba(p, "prod");
  await p.locator("#busca").fill("trena");
  await p.locator(".pular").focus();
  await p.keyboard.press("Enter");
  assert.equal(await p.evaluate(() => document.activeElement.id), "principal");
  assert.equal(await ler(p, "h1"), "Produtos");
  assert.equal(await p.locator("#busca").inputValue(), "trena");
  await p.goBack();
  assert.equal(await ler(p, "h1"), "Caderneta de fiado");
});

test("teclado sobreposto reduz a folha e mantém o botão de salvar ao alcance", async t => {
  const p = await abrir(t);
  await acao(p, "novo-cliente");
  await campo(p, "nome", "Cliente do balcão");
  await p.evaluate(() => {
    // O teclado pode cobrir parte da página sem reduzir a altura de layout.
    Object.defineProperties(visualViewport, { height: { value: 338 }, offsetTop: { value: 40 } });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  const folha = await p.locator("dialog").boundingBox();
  assert.ok(folha.y >= 40 && folha.y + folha.height <= 378, JSON.stringify(folha));
  const botao = await p.locator("dialog [type=submit]").boundingBox();
  assert.ok(botao.y >= 40 && botao.y + botao.height <= 378);
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /identidade/);
  await p.locator("[name=identidade]").check();
  await enviar(p);
  await novaSenha(p);
  await autorizar(p);
  assert.equal(await ler(p, "h1"), "Cliente do balcão");
});

test("telas de 320 a 1440 px, incluindo conteúdo longo, tema escuro e folha compacta", async t => {
  const p = await abrir(t, { width: 320, height: 640, escuro: true });
  const amostra = exemplos();
  amostra.clientes[0].nome = "L".repeat(120);
  amostra.lanc[0].valor = 400000000000.01;
  amostra.lanc[2].valor = 90074997782.93;
  amostra.lanc[3].valor = 720001.31;
  amostra.prod[0].preco = 781677777777.44;
  for (const width of [320, 360, 375, 390, 440, 680, 681, 768, 940, 941, 1024, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    await conferirLargura(p);
    assert.equal(await p.locator("#areas button:visible").count(), 4);
    const menu = await p.locator("#areas").boundingBox();
    assert.ok(width <= 940 ? menu.y > 710 : menu.y < 64);
  }
  await importar(p, amostra);
  await autorizar(p);
  for (const width of [320, 360, 375, 390, 681, 741, 768, 941, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    await conferirLargura(p);
  }
  await p.setViewportSize({ width: 320, height: 640 });
  await acao(p, "abrir");
  await conferirLargura(p);
  await acao(p, "senha-cliente");
  await p.locator("[name=identidade]").check();
  await enviar(p);
  await novaSenha(p);
  await autorizar(p);
  await acao(p, "comprar");
  await p.setViewportSize({ width: 320, height: 368 });
  await conferirLargura(p);
  await campo(p, "valor", "1");
  await campo(p, "desc", "Uma peça");
  await enviar(p);
  await conferirLargura(p);
  await acao(p, "cancelar");
  await entrarLoja(p);
  await p.setViewportSize({ width: 320, height: 640 });
  for (const area of ["prod", "promo", "backup"]) {
    await aba(p, area);
    await conferirLargura(p);
  }
  await acao(p, "modo");
  await conferirLargura(p);
});

test("verificação automatizada de acessibilidade nos principais estados", async t => {
  const p = await abrir(t, { configurar: false });
  await p.evaluate(axe.source);
  await acessibilidade(p, "primeiro acesso");
  await criarLoja(p);
  await acessibilidade(p, "painel vazio");
  await acao(p, "novo-cliente");
  await acessibilidade(p, "nova ficha");
  await p.keyboard.press("Escape");
  await acao(p, "demo");
  await acessibilidade(p, "clientes");
  await p.locator("#busca").fill("Marina");
  await acao(p, "abrir");
  await acessibilidade(p, "extrato");
  await acao(p, "comprar");
  await p.locator("[name=produto]").selectOption({ index: 1 });
  await campo(p, "quantidade", "2,5");
  await acessibilidade(p, "compra por quantidade");
  await p.keyboard.press("Escape");
  await acao(p, "receber");
  await campo(p, "valor", "500");
  await acessibilidade(p, "recebimento");
  await p.keyboard.press("Escape");
  await p.emulateMedia({ colorScheme: "dark" });
  await p.locator('html[data-theme="dark"]').waitFor();
  await p.setViewportSize({ width: 1366, height: 900 });
  for (const area of ["fiado", "prod", "promo", "backup"]) {
    await aba(p, area);
    await acessibilidade(p, area);
  }
  await acao(p, "modo");
  await acessibilidade(p, "prévia do cliente");
});

test("distribuição web isolada em localhost, reabertura offline e conflito de abas", async t => {
  const servidor = criarPrevia();
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  function encerrar() {
    if (!servidor.listening) return;
    servidor.close();
    servidor.closeAllConnections();
  }
  t.after(encerrar);
  const url = `http://127.0.0.1:${servidor.address().port}/`;
  assert.equal((await fetch(`${url}src/app.js`)).status, 404);
  assert.equal((await fetch(url, { method: "POST" })).status, 405);
  assert.equal((await fetch(`${url}index.html`, { method: "HEAD" })).status, 200);
  const p = await abrir(t, { url });
  await p.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  assert.equal(await p.locator('link[rel="manifest"]').count(), 1);
  const cdp = await p.context().newCDPSession(p);
  const manifesto = await cdp.send("Page.getAppManifest");
  assert.deepEqual(manifesto.errors, []);
  assert.equal(JSON.parse(manifesto.data).display, "standalone");
  const instalacao = await cdp.send("Page.getInstallabilityErrors");
  assert.deepEqual(instalacao.installabilityErrors, []);
  await cdp.detach();
  const arquivosEmCache = await p.evaluate(async () => {
    const chaves = await caches.keys();
    const cache = await caches.open(chaves[0]);
    return (await cache.keys()).map(r => new URL(r.url).pathname).sort();
  });
  assert.deepEqual(arquivosEmCache, ["/icone-192.png", "/icone-512.png", "/index.html", "/manifest.webmanifest"]);
  await criarCliente(p);
  encerrar();
  assert.ok(!servidor.listening);
  await p.context().setOffline(true);
  await p.reload();
  await entrarLoja(p);
  await acao(p, "abrir");
  assert.equal(await ler(p, "h1"), "João da Silva");
  await acao(p, "comprar");
  await campo(p, "valor", "81,20");
  const outra = await p.context().newPage();
  await outra.goto(`${url}index.html`);
  await entrarLoja(outra);
  await p.locator("#painel-seguro").waitFor();
  assert.equal(await p.locator("dialog[open], .dados-cliente").count(), 0);
  await acao(outra, "abrir");
  await acao(outra, "comprar");
  await campo(outra, "valor", "76,40");
  await campo(outra, "desc", "Caixa de parafusos");
  await enviar(outra);
  await concluirCompra(outra);
  await entrarLoja(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 76,40");
  assert.equal((await estado(p)).lanc.length, 1);
});

test("4821: dica na conta vazia, exemplo entra como Marina e prévia tem duas abas", async t => {
  const p = await abrir(t, { configurar: false });
  await acao(p, "modo");
  assert.equal(await ler(p, "h1"), "Minha conta");
  const abasIniciais = (await p.locator("#areas button").allInnerTexts()).map(t => t.trim());
  assert.deepEqual(abasIniciais, ["Minha conta", "Promoções"]);
  assert.match(await ler(p, ".conta-exemplo"), /código 4821/);
  await p.locator("#codigo-consulta").fill("4821");
  await p.keyboard.press("Enter");
  assert.match(await ler(p, "#erro-consulta"), /exemplo/);
  assert.equal(await ler(p, "h1"), "Minha conta");
  await acao(p, "ver-exemplo");
  assert.equal(await ler(p, "h1"), "Marina Rocha");
  assert.match(await ler(p, ".modo-demo"), /Exemplos/);
  assert.deepEqual((await p.locator("#areas button").allInnerTexts()).map(t => t.trim()), ["Minha conta", "Promoções"]);
  await aba(p, "promo");
  const cartoes = (await p.locator(".cartao-promo").allInnerTexts()).map(t => t.replace(/\s+/g, " ").trim());
  assert.equal(cartoes.length, 2);
  assert.match(cartoes[0], /Jogo de brocas.*De R\$ 34,90 por R\$ 27,50/);
  assert.match(cartoes[1], /Trena de 5 m.*De R\$ 29,90 por R\$ 24,90/);
  assert.equal(await p.locator('[data-acao="editar-promo"], [data-acao="nova-promo"]').count(), 0);
  await aba(p, "fiado");
  await acao(p, "sair-conta");
  assert.equal(await ler(p, "h1"), "Minha conta");
  assert.equal(await p.locator("#codigo-consulta").inputValue(), "");
  assert.match(await ler(p, ".conta-exemplo"), /Entrar como Marina Rocha \(4821\)/);
  await acao(p, "entrar-exemplo");
  assert.equal(await ler(p, "h1"), "Marina Rocha");
  await acao(p, "sair-demo");
  assert.equal(await ler(p, "h1"), "Caderneta de fiado");
  assert.equal(await p.locator(".modo-demo").count(), 0);
  assert.equal(await estado(p), null);
});

test("catálogo opcional, copiar produto, oferta De/Por e foto redimensionada", async t => {
  const p = await abrir(t, { width: 390, height: 844 });
  const imagem = await gerarImagem(p, 1200, 900);
  await aba(p, "promo");
  assert.equal(await ler(p, ".vazio h2"), "Nenhuma promoção cadastrada");
  await acao(p, "nova-promo");
  assert.equal(await p.locator('dialog [name="copiarProduto"]').count(), 0);
  await campo(p, "titulo", "Oferta manual");
  await campo(p, "precoDe", "50");
  await campo(p, "preco", "60");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /maior que o preço/);
  assert.deepEqual(await estado(p), vazio());
  await campo(p, "precoDe", "69,90");
  await campo(p, "preco", "52,10");
  await enviar(p);
  let dados = await estado(p);
  assert.equal(dados.promo.length, 1);
  assert.equal(dados.promo[0].precoDe, 69.9);
  assert.equal(dados.promo[0].preco, 52.1);
  assert.equal("foto" in dados.promo[0], false);
  assert.match(await ler(p, ".item-catalogo"), /De R\$ 69,90.*por R\$ 52,10/);
  await aba(p, "prod");
  await acao(p, "novo-prod");
  await campo(p, "nome", "Furadeira profissional");
  await campo(p, "preco", "80");
  await p.locator("dialog [data-foto-arquivo]").setInputFiles({ name: "furadeira.png", mimeType: "image/png", buffer: imagem.buffer });
  await p.waitForFunction(() => document.querySelector('dialog [name="foto"]').value.startsWith("data:image/"));
  assert.equal(await p.locator("dialog [data-foto-previa] img").count(), 1);
  await enviar(p);
  dados = await estado(p);
  const fotoProduto = dados.prod[0].foto;
  assert.match(fotoProduto, /^data:image\/(?:webp|jpeg);base64,/);
  assert.ok(fotoProduto.length <= 300000);
  const medidas = await p.evaluate(src => new Promise((resolve, rejeitar) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => rejeitar(new Error("Imagem inválida"));
    img.src = src;
  }), fotoProduto);
  assert.ok(medidas[0] <= 640 && medidas[1] <= 640 && medidas[0] > 0 && medidas[1] > 0, String(medidas));
  assert.equal(await ler(p, ".item-catalogo .valor"), "R$ 80,00");
  assert.equal(await p.locator(".item-catalogo .miniatura img").count(), 1);
  await aba(p, "promo");
  await acao(p, "nova-promo");
  assert.equal(await p.locator('dialog [name="copiarProduto"] option').count(), 2);
  await p.locator('dialog [name="copiarProduto"]').selectOption({ index: 1 });
  assert.equal(await p.locator('dialog [name="titulo"]').inputValue(), "Furadeira profissional");
  assert.equal(await p.locator('dialog [name="precoDe"]').inputValue(), "80,00");
  assert.equal(await p.locator('dialog [name="foto"]').inputValue(), fotoProduto);
  assert.equal(await p.evaluate(() => document.activeElement.name), "preco");
  await campo(p, "titulo", "Furadeira em oferta");
  await campo(p, "precoDe", "80,00");
  await campo(p, "preco", "69,90");
  await enviar(p);
  dados = await estado(p);
  assert.equal(dados.promo.length, 2);
  const copiada = dados.promo[1];
  assert.equal(copiada.titulo, "Furadeira em oferta");
  assert.equal(copiada.precoDe, 80);
  assert.equal(copiada.preco, 69.9);
  assert.equal(copiada.foto, fotoProduto);
  assert.equal(dados.prod[0].foto, fotoProduto);
  await aba(p, "fiado");
  await criarCliente(p, "Ana Paula", "2468");
  await acao(p, "modo");
  await entrarConta(p, "2468");
  assert.equal(await ler(p, "h1"), "Ana Paula");
  await aba(p, "promo");
  const cartoes = (await p.locator(".cartao-promo").allInnerTexts()).map(t => t.replace(/\s+/g, " ").trim());
  assert.equal(cartoes.length, 2);
  assert.match(cartoes[0], /Oferta manual.*De R\$ 69,90 por R\$ 52,10/);
  assert.match(cartoes[1], /Furadeira em oferta.*De R\$ 80,00 por R\$ 69,90/);
  assert.equal(await p.locator(".foto-cartao img").count(), 1);
});

test("ordem manual: setas, arrastar, recarregar e tela do cliente", async t => {
  const p = await abrir(t, { width: 390, height: 844 });
  const base = vazio();
  base.clientes = [{ id: "c1", nome: "Ana", codigo: "1234", tel: "" }];
  base.prod = ["p1", "p2", "p3"].map((id, n) => ({ id, nome: `Produto ${n + 1}`, cat: "", preco: 10 + n }));
  base.promo = [
    { id: "r1", titulo: "Primeira", texto: "", preco: 10, ate: null },
    { id: "r2", titulo: "Segunda", texto: "", preco: 20, ate: null },
    { id: "r3", titulo: "Encerrada", texto: "", preco: 30, ate: "2001-01-01" },
    { id: "r4", titulo: "Quarta", texto: "", preco: 40, ate: null },
  ];
  await importar(p, base);
  await autorizar(p);
  await aba(p, "promo");
  await acao(p, "ordenar");
  assert.equal(await p.locator("[data-arrastar]").count(), 4);
  assert.equal(await p.locator('[data-arrastar][data-id="r1"] [data-acao="mover-cima"]').isDisabled(), true);
  assert.equal(await p.locator('[data-arrastar][data-id="r4"] [data-acao="mover-baixo"]').isDisabled(), true);
  await p.locator('[data-arrastar][data-id="r1"] [data-acao="mover-baixo"]').click();
  await p.locator('[aria-busy="true"]#resultados').waitFor({ state: "detached" });
  assert.deepEqual((await estado(p)).promo.map(x => x.id), ["r2", "r1", "r3", "r4"]);
  assert.equal(await p.evaluate(() => document.activeElement.dataset.id), "r1");
  assert.equal(await p.evaluate(() => document.activeElement.dataset.acao), "mover-baixo");
  await arrastarLinha(p, "r4", "r2");
  assert.deepEqual((await estado(p)).promo.map(x => x.id), ["r4", "r2", "r1", "r3"]);
  await acao(p, "ordenar");
  assert.equal(await p.locator("[data-arrastar]").count(), 0);
  const lerNomes = async () => (await p.locator(".texto-catalogo strong").allInnerTexts()).map(t => t.trim());
  assert.deepEqual(await lerNomes(), ["Quarta", "Segunda", "Primeira", "Encerrada"]);
  await p.reload();
  await p.locator("h1").waitFor();
  await entrarLoja(p);
  await aba(p, "promo");
  assert.deepEqual(await lerNomes(), ["Quarta", "Segunda", "Primeira", "Encerrada"]);
  await aba(p, "prod");
  await acao(p, "ordenar");
  await p.locator('[data-arrastar][data-id="p1"] [data-acao="mover-baixo"]').click();
  await p.locator('[aria-busy="true"]#resultados').waitFor({ state: "detached" });
  assert.deepEqual((await estado(p)).prod.map(x => x.id), ["p2", "p1", "p3"]);
  await arrastarLinha(p, "p3", "p2");
  assert.deepEqual((await estado(p)).prod.map(x => x.id), ["p3", "p2", "p1"]);
  await acao(p, "ordenar");
  await acao(p, "modo");
  await entrarConta(p, "1234");
  assert.match(await ler(p, "#erro-consulta"), /Código ou senha/);
  await aba(p, "promo");
  const titulos = (await p.locator(".cartao-promo .titulo-promo").allInnerTexts()).map(t => t.trim());
  assert.deepEqual(titulos, ["Quarta", "Segunda", "Primeira"]);
});

test("arrastar foto para o formulário e para o item, com recusa de SVG", async t => {
  const p = await abrir(t);
  const base = vazio();
  base.clientes = [{ id: "c1", nome: "Ana", codigo: "1234", tel: "" }];
  base.prod = [{ id: "p1", nome: "Furadeira", cat: "", preco: 100 }, { id: "p2", nome: "Trena", cat: "", preco: 20 }];
  await importar(p, base);
  await autorizar(p);
  const imagem = await gerarImagem(p, 320, 240);
  const png = { nome: "foto.png", tipoMime: "image/png", base64: imagem.buffer.toString("base64") };
  await aba(p, "prod");
  await acao(p, "novo-prod");
  await p.locator("dialog [data-foto-arquivo]").setInputFiles({
    name: "desenho.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'),
  });
  await p.waitForFunction(() => document.querySelector("dialog [data-foto-erro]").textContent.length > 0);
  assert.match(await ler(p, "dialog [data-foto-erro]"), /SVG/);
  assert.equal(await p.locator('dialog [name="foto"]').inputValue(), "");
  await soltarArquivo(p, "dialog [data-foto-editor]", png);
  await p.waitForFunction(() => document.querySelector('dialog [name="foto"]').value.startsWith("data:image/"));
  assert.equal(await p.locator("dialog [data-foto-previa] img").count(), 1);
  assert.equal(await ler(p, "dialog [data-foto-erro]"), "");
  await campo(p, "nome", "Serrote");
  await campo(p, "preco", "45");
  await enviar(p);
  let dados = await estado(p);
  assert.equal(dados.prod.length, 3);
  assert.match(dados.prod[2].foto, /^data:image\/(?:webp|jpeg);base64,/);
  await soltarArquivo(p, '[data-soltar-foto="prod"][data-id="p1"]', png);
  await p.waitForFunction(() => Boolean(document.querySelector('[data-soltar-foto="prod"][data-id="p1"] .miniatura img')));
  dados = await estado(p);
  assert.match(dados.prod[0].foto, /^data:image\/(?:webp|jpeg);base64,/);
  assert.equal(await p.locator('[data-id="p1"] .miniatura img').count(), 1);
  assert.match(await ler(p, "#retorno"), /Foto anexada/);
  await soltarArquivo(p, '[data-soltar-foto="prod"][data-id="p2"]', {
    nome: "desenho.svg",
    tipoMime: "image/svg+xml",
    base64: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64"),
  });
  await p.locator("dialog[open]").waitFor();
  assert.match(await ler(p, "dialog"), /Foto não anexada.*SVG/);
  await acao(p, "fechar");
  dados = await estado(p);
  assert.equal(dados.prod[1].foto, undefined);
});

test("localização da loja e aviso de promoção nova com permissão e sem repetição", async t => {
  const p = await abrir(t, { preparar: ambienteAvisos });
  await acao(p, "modo");
  await acao(p, "avisos");
  assert.match(await ler(p, "dialog"), /ainda não cadastrou a localização/);
  await p.locator('dialog [name="proximidade"]').check();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /ainda não cadastrou/);
  assert.equal(await p.evaluate(() => localStorage.getItem("ferragem-avisos-v2")), null);
  await acao(p, "cancelar");
  await acao(p, "modo");
  await entrarLoja(p);
  await acao(p, "avisos");
  await campo(p, "latitude", "91");
  await campo(p, "longitude", "-46,63");
  await p.locator('dialog [name="aberta"]').check();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /latitude/);
  await acao(p, "usar-localizacao");
  await p.waitForFunction(() => document.querySelector('dialog [name="latitude"]').value === "-23,550000");
  assert.equal(await p.locator('dialog [name="longitude"]').inputValue(), "-46,630000");
  assert.match(await ler(p, "dialog [data-geo-status]"), /precisão de cerca de 12 m/);
  await p.locator('dialog [name="raio"]').fill("200");
  await enviar(p);
  await p.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("ferragem-loja-v2"))), {
    latitude: -23.55, longitude: -46.63, raio: 200, aberta: true,
  });
  await acao(p, "modo");
  await acao(p, "avisos");
  await p.locator('dialog [name="promos"]').check();
  await enviar(p);
  await p.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.equal(await p.evaluate(() => localStorage.getItem("__ferragemPermissaoTeste")), "granted");
  const prefs = await p.evaluate(() => JSON.parse(localStorage.getItem("ferragem-avisos-v2")));
  assert.equal(prefs.promos, true);
  assert.equal(prefs.proximidade, false);
  assert.equal(prefs.vistas.length, 0);
  assert.ok(prefs.desdePromos);
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 0);
  const vistasIniciais = prefs.vistas.length;
  await acao(p, "modo");
  await entrarLoja(p);
  assert.equal(await ler(p, "h1"), "Caderneta de fiado");
  await aba(p, "promo");
  await acao(p, "nova-promo");
  await campo(p, "titulo", "Oferta notificada");
  await campo(p, "precoDe", "30,00");
  await campo(p, "preco", "24,90");
  await enviar(p);
  await acao(p, "modo");
  await p.waitForFunction(() => window.__notificacoes.length === 1);
  let avisos = await p.evaluate(() => window.__notificacoes);
  assert.equal(avisos[0].titulo, "Nova promoção na ferragem");
  assert.match(semEspaco(avisos[0].corpo), /Oferta notificada: de R\$ 30,00 por R\$ 24,90/);
  assert.equal(avisos[0].tag, "ferragem-promocoes");
  await p.waitForFunction(quantidade => JSON.parse(localStorage.getItem("ferragem-avisos-v2")).vistas.length === quantidade, vistasIniciais + 1);
  await p.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await p.waitForTimeout(80);
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 1);
  await acao(p, "modo");
  await entrarLoja(p);
  await aba(p, "promo");
  await acao(p, "editar-promo");
  await campo(p, "preco", "22,90");
  await enviar(p);
  await acao(p, "modo");
  await p.waitForFunction(() => window.__notificacoes.length === 2);
  avisos = await p.evaluate(() => window.__notificacoes);
  assert.match(semEspaco(avisos[1].corpo), /Oferta notificada: de R\$ 30,00 por R\$ 22,90/);
});

test("aviso Estamos abertos: consentimento, cooldown de 6 h sem guardar localização e revogação", async t => {
  const preparar = `(${ambienteAvisos.toString()})();
    (() => {
      if (localStorage.getItem("__ambienteAvisosIniciado")) return;
      localStorage.setItem("__ambienteAvisosIniciado", "1");
      localStorage.setItem("ferragem-loja-v2", JSON.stringify({ latitude: -23.55, longitude: -46.63, raio: 150, aberta: true }));
      localStorage.setItem("ferragem-avisos-v2", JSON.stringify({ promos: false, proximidade: true, desdePromos: "", desdeProximidade: new Date().toISOString(), vistas: [], ultimoProximo: 0 }));
      localStorage.setItem("__ferragemPermissaoTeste", "granted");
    })();`;
  const p = await abrir(t, { preparar });
  await acao(p, "modo");
  await p.waitForFunction(() => Boolean(window.__watch?.ok));
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 0);
  await p.evaluate(() => window.__watch.ok({ coords: { latitude: -23.5502, longitude: -46.6302 } }));
  await p.waitForFunction(() => window.__notificacoes.some(n => n.tag === "ferragem-proximidade"));
  const avisos = await p.evaluate(() => window.__notificacoes);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].titulo, "Estamos abertos");
  assert.match(avisos[0].corpo, /^Você está a \d+ m da loja e ela está aberta agora\.$/);
  let prefs = await p.evaluate(() => JSON.parse(localStorage.getItem("ferragem-avisos-v2")));
  assert.ok(prefs.ultimoProximo > 0);
  const brutoPrefs = await p.evaluate(() => localStorage.getItem("ferragem-avisos-v2"));
  assert.doesNotMatch(brutoPrefs, /23[.,]55|46[.,]63|latitude|longitude/);
  await p.evaluate(() => window.__watch.ok({ coords: { latitude: -23.5502, longitude: -46.6302 } }));
  await p.waitForTimeout(80);
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 1);
  await p.evaluate(() => {
    const atuais = JSON.parse(localStorage.getItem("ferragem-avisos-v2"));
    atuais.ultimoProximo = Date.now() - 6 * 60 * 60 * 1000 - 1000;
    localStorage.setItem("ferragem-avisos-v2", JSON.stringify(atuais));
  });
  await p.reload();
  await p.locator("h1").waitFor();
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 0);
  await acao(p, "modo");
  await p.waitForFunction(() => Boolean(window.__watch?.ok));
  await p.evaluate(() => window.__watch.ok({ coords: { latitude: -23.6, longitude: -46.7 } }));
  await p.waitForTimeout(80);
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 0);
  await p.evaluate(() => window.__watch.ok({ coords: { latitude: -23.5502, longitude: -46.6302 } }));
  await p.waitForFunction(() => window.__notificacoes.some(n => n.tag === "ferragem-proximidade"));
  await p.reload();
  await p.locator("h1").waitFor();
  await acao(p, "modo");
  await p.waitForFunction(() => Boolean(window.__watch?.ok));
  await p.evaluate(() => window.__watch.ok({ coords: { latitude: -23.5502, longitude: -46.6302 } }));
  await p.waitForTimeout(80);
  assert.equal(await p.evaluate(() => window.__notificacoes.length), 0);
  await acao(p, "avisos");
  assert.match(await ler(p, "dialog"), /Loja cadastrada com raio de 150 m e marcada como aberta agora/);
  await p.locator('dialog [name="proximidade"]').uncheck();
  await enviar(p);
  await p.waitForFunction(() => !document.querySelector("dialog[open]"));
  prefs = await p.evaluate(() => JSON.parse(localStorage.getItem("ferragem-avisos-v2")));
  assert.deepEqual(prefs, { promos: false, proximidade: false, desdePromos: "", desdeProximidade: "", vistas: [], ultimoProximo: 0 });
  await p.waitForFunction(() => window.__watchLimpo >= 1);
  assert.equal(await p.evaluate(() => window.__ultimoWatch), 7);
});

test("prévia normaliza rotas antigas de Produtos ou Backup e mantém só as duas abas", async t => {
  const p = await abrir(t);
  await acao(p, "modo");
  const sessao = await p.evaluate(() => history.state.sessao);
  assert.ok(sessao !== undefined);
  await p.evaluate(sessao => {
    history.pushState({ sessao, aba: "backup", previa: true, ficha: null }, "");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, sessao);
  assert.equal(await ler(p, "h1"), "Minha conta");
  assert.equal(await p.locator("#areas button").count(), 2);
  assert.equal(await p.evaluate(() => history.state.aba), "fiado");
  assert.equal(await p.evaluate(() => history.state.previa), true);
  await p.evaluate(sessao => {
    history.pushState({ sessao, aba: "prod", previa: true, ficha: null }, "");
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, sessao);
  assert.equal(await ler(p, "h1"), "Promoções");
  assert.equal(await p.evaluate(() => history.state.aba), "promo");
  await p.goBack();
  assert.equal(await ler(p, "h1"), "Minha conta");
});

test("novas telas em 320 px sem corte e com acessibilidade", async t => {
  const p = await abrir(t, { width: 320, height: 640 });
  await p.evaluate(axe.source);
  const imagem = await gerarImagem(p, 200, 150);
  const dados = vazio();
  dados.clientes = [{ id: "c1", nome: "Ana Paula", codigo: "1234", tel: "" }];
  dados.prod = [
    { id: "p1", nome: "Produto com nome comprido para conferir a quebra", cat: "Ferramentas", preco: 123.45, foto: imagem.dataUrl },
    { id: "p2", nome: "Trena curta", cat: "", preco: 19.9 },
  ];
  dados.promo = [
    {
      id: "r1", titulo: "Promoção com foto e nome comprido", texto: "Descrição longa da oferta para conferir a quebra de linha no cartão.",
      precoDe: 59.9, preco: 49.9, ate: "2099-12-31", foto: imagem.dataUrl,
    },
    { id: "r2", titulo: "Oferta sem foto", texto: "", precoDe: 20, preco: 15, ate: null },
  ];
  await importar(p, dados);
  await autorizar(p);
  await aba(p, "prod");
  await conferirLargura(p);
  await acao(p, "ordenar");
  await conferirLargura(p);
  await acessibilidade(p, "ordenação de produtos");
  await acao(p, "ordenar");
  await acao(p, "novo-prod");
  await conferirLargura(p);
  await acessibilidade(p, "editar produto com foto");
  await p.keyboard.press("Escape");
  await aba(p, "promo");
  await conferirLargura(p);
  await acao(p, "nova-promo");
  await conferirLargura(p);
  await acessibilidade(p, "nova promoção");
  await p.keyboard.press("Escape");
  await acao(p, "ordenar");
  await conferirLargura(p);
  await acessibilidade(p, "ordenação de promoções");
  await acao(p, "ordenar");
  await acao(p, "avisos");
  await conferirLargura(p);
  await acessibilidade(p, "localização da loja");
  await p.keyboard.press("Escape");
  await acao(p, "modo");
  await aba(p, "promo");
  await conferirLargura(p);
  await acessibilidade(p, "promoções do cliente");
  const semCorte = await p.evaluate(() => [...document.querySelectorAll(".cartao-promo, .preco-catalogo")]
    .every(c => c.scrollWidth <= c.clientWidth + 1));
  assert.ok(semCorte);
  await acao(p, "avisos");
  await conferirLargura(p);
  await acessibilidade(p, "avisos do cliente");
  await p.keyboard.press("Escape");
  await acao(p, "preferencias");
  await conferirLargura(p);
  await acessibilidade(p, "preferências");
  await p.keyboard.press("Escape");
});

test("visualização em iframe com sandbox sem allow-forms salva por clique e Enter, inclusive foto", async t => {
  const servidor = criarPrevia();
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${servidor.address().port}/`;
  // Página externa que hospeda o app em um iframe sem allow-forms, como a
  // visualização de arquivos do OpenCode. O envio nativo de formulário é
  // bloqueado pelo navegador; os botões e o Enter precisam salvar do mesmo jeito.
  const paginaMoldura = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-store" });
    res.end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Moldura de teste</title><body style="margin:0"><iframe title="Prévia" style="width:390px;height:844px;border:0" sandbox="allow-scripts allow-same-origin" src="${url}"></iframe></body></html>`);
  });
  await new Promise(resolve => paginaMoldura.listen(0, "127.0.0.1", resolve));
  const moldura = `http://127.0.0.1:${paginaMoldura.address().port}/`;
  t.after(() => {
    paginaMoldura.close();
    paginaMoldura.closeAllConnections();
    if (!servidor.listening) return;
    servidor.close();
    servidor.closeAllConnections();
  });
  const erros = [];
  const contexto = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "pt-BR", reducedMotion: "reduce",
  });
  t.after(async () => {
    await contexto.close();
    assert.deepEqual(erros, []);
  });
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  p.on("pageerror", erro => erros.push(erro.message));
  p.on("console", mensagem => {
    if (mensagem.type() === "error") erros.push(mensagem.text());
  });
  await p.goto(moldura);
  const quadro = p.frameLocator("iframe");
  await quadro.locator("h1").waitFor();
  const app = p.frames().find(quadroFrame => quadroFrame.url().startsWith(url));
  assert.ok(app, "iframe do app não encontrado");
  const acaoQuadro = nome => quadro.locator(`[data-acao="${nome}"]`).first().click();
  const enviarQuadro = () => quadro.locator('dialog [type="submit"]').click();
  const imagem = await gerarImagem(p, 240, 180);
  const base = () => estado(app);
  await criarLoja(app);

  // Cadastro pelo Enter no campo, sem depender do envio nativo do formulário.
  await acaoQuadro("novo-cliente");
  await quadro.locator('dialog [name="nome"]').fill("Ana Sandbox");
  await quadro.locator('dialog [name="codigo"]').fill("4321");
  await quadro.locator('dialog [name="identidade"]').check();
  await quadro.locator('dialog [name="nome"]').press("Enter");
  await novaSenha(app);
  await campo(app, "senhaLoja", senhaLoja);
  await quadro.locator('dialog [name="senhaLoja"]').press("Enter");
  await quadro.locator("h1", { hasText: "Ana Sandbox" }).waitFor();
  assert.equal((await base()).clientes[0].nome, "Ana Sandbox");

  // Edição pelo botão de salvar.
  await acaoQuadro("editar-cliente");
  await quadro.locator('dialog [name="nome"]').fill("Ana Editada");
  await campo(app, "senhaLoja", senhaLoja);
  await enviarQuadro();
  await quadro.locator("h1", { hasText: "Ana Editada" }).waitFor();
  assert.equal((await base()).clientes[0].nome, "Ana Editada");

  // Produto com foto: seleção de arquivo, processamento e botão de salvar.
  await quadro.locator('#areas [data-id="prod"]').click();
  await acaoQuadro("novo-prod");
  await quadro.locator('dialog [name="nome"]').fill("Furadeira sandbox");
  await quadro.locator('dialog [name="preco"]').fill("89,90");
  await quadro.locator("dialog [data-foto-arquivo]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: imagem.buffer });
  await quadro.locator("dialog [data-foto-previa] img").waitFor();
  await enviarQuadro();
  await quadro.locator(".item-catalogo .miniatura img").waitFor();
  const produto = (await base()).prod[0];
  assert.equal(produto.nome, "Furadeira sandbox");
  assert.equal(produto.preco, 89.9);
  assert.match(produto.foto, /^data:image\/(?:webp|jpeg);base64,/);

  // Consulta na prévia do cliente pelo botão.
  await acaoQuadro("modo");
  await quadro.locator("#codigo-consulta").fill("4321");
  await quadro.locator("#senha-consulta").fill(senhaCliente);
  await quadro.locator('#consulta [type="submit"]').click();
  await quadro.locator("h1", { hasText: "Ana Editada" }).waitFor();
});

test("configuração inicial, rotação de senha e recuperação só com a chave atual", async t => {
  const p = await abrir(t, { configurar: false, width: 1280, height: 800 });
  await registrarTela(p, "01-entrada");
  assert.equal(await pacote(p), null);
  await formularLoja(p, "fraca");
  await p.locator("#painel-seguro [type=submit]").click();
  assert.match(await ler(p, "#erro-acesso"), /12/);
  await formularLoja(p);
  await p.locator("#painel-seguro [name=repetirSenha]").fill("diferente");
  await p.keyboard.press("Enter");
  assert.match(await ler(p, "#erro-acesso"), /iguais/);
  const chave = await criarLoja(p);
  await criarCliente(p);
  const protegido = JSON.stringify(await pacote(p));
  for (const texto of [chave, senhaLoja, senhaCliente, "João da Silva", "90000-0001", loja]) assert.ok(!protegido.includes(texto));
  assert.doesNotMatch(await p.evaluate(() => JSON.stringify(history.state)), /João|0042|90000/);
  await acao(p, "preferencias");
  await acao(p, "trocar-loja");
  const nova = "Senha de teste renovada 29";
  await campo(p, "senhaLoja", senhaLoja);
  await novaSenha(p, nova);
  const segunda = await confirmarChave(p);
  assert.notEqual(chave, segunda);
  await acao(p, "bloquear");
  await registrarTela(p, "02-painel-bloqueado");
  await p.locator("#painel-seguro [name=senhaLoja]").fill(senhaLoja);
  await p.keyboard.press("Enter");
  await aguardarEnvio(p);
  assert.match(await ler(p, "#erro-acesso"), /incorreta/);
  await acao(p, "recuperacao");
  await campo(p, "chave", chave);
  await novaSenha(p, senhaLoja);
  assert.match(await ler(p, "#erro-form"), /chave de recuperação não confere/);
  await campo(p, "chave", segunda);
  await enviar(p);
  const terceira = await confirmarChave(p);
  assert.notEqual(terceira, segunda);
  await p.reload();
  await entrarLoja(p);
  assert.match(await ler(p, "button.cliente"), /João da Silva/);
});

test("legado local aguarda autorização, preserva o original ao cancelar e não ganha assinaturas retroativas", async t => {
  const base = exemplos();
  const json = JSON.stringify(base);
  const p = await abrir(t, {
    configurar: false,
    preparar: `if (localStorage.getItem("${CHAVE}") === null) localStorage.setItem("${CHAVE}", ${JSON.stringify(json)})`,
  });
  assert.doesNotMatch(await ler(p, "main"), /Marina|Paulo|184,90/);
  assert.deepEqual(await estado(p), base);
  await formularLoja(p);
  await p.locator("#painel-seguro [type=submit]").click();
  assert.match(await ler(p, "#erro-acesso"), /autoriza/);
  await p.locator("[name=converter]").check();
  await p.locator("#painel-seguro [type=submit]").click();
  await p.locator(".chave-resgate").waitFor();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /chave/);
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(chave => localStorage.getItem(chave), CHAVE), json);
  await formularLoja(p);
  await p.locator("[name=converter]").check();
  await p.locator("#painel-seguro [type=submit]").click();
  await confirmarChave(p);
  assert.deepEqual(await estado(p), base);
  assert.equal((await pacote(p)).formato, FORMATO);
  await acao(p, "modo");
  await entrarConta(p, "4821");
  assert.match(await ler(p, "#erro-consulta"), /Código ou senha/);
  await acao(p, "modo");
  await entrarLoja(p);
  await p.locator("#busca").fill("Marina");
  await acao(p, "abrir");
  assert.match(await ler(p, ".movimento"), /Anterior · sem assinatura/);
  await acao(p, "recibo");
  assert.equal(await p.locator("[data-via]").count(), 0);
  await acao(p, "cancelar");
  await acao(p, "comprar");
  assert.equal(await ler(p, "#titulo-folha"), "Ativar acesso");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /identidade/);
  await p.locator("[name=identidade]").check();
  await enviar(p);
  await novaSenha(p);
  await autorizar(p);
  assert.equal(await ler(p, ".valor-grande"), "R$ 184,90");
  await acao(p, "modo");
  await entrarConta(p, "4821");
  assert.equal(await ler(p, "h1"), "Marina Rocha");
  assert.equal(await p.locator(".modo-demo").count(), 0);
  assert.equal(await p.locator(".movimento").count(), 3);
});

test("entrega no balcão: assinatura, senha e aceite obrigatórios; via impressa isolada e sem duplicação", async t => {
  const p = await abrir(t, { width: 390, height: 844 });
  await p.evaluate(axe.source);
  await criarCliente(p, "Ana da Outra Ficha", "9283", "Senha de outra pessoa 24");
  await voltar(p);
  await criarCliente(p);
  await registrarTela(p, "03-ficha");
  await acao(p, "comprar");
  await campo(p, "valor", "79,90");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /Descreva/);
  await campo(p, "desc", "Conjunto de brocas de aço");
  await enviar(p);
  await registrarTela(p, "04-conferir-compra");
  await acessibilidade(p, "conferência da compra");
  assert.equal(await p.locator("#areas button, .resumo, .dados-cliente, #painel-seguro, #busca").count(), 0);
  assert.doesNotMatch(await ler(p, "body"), /Ana da Outra|9283|90000-0001/);
  assert.match(await ler(p, ".conferencia"), /79,90.*João da Silva.*Conjunto de brocas/);
  await p.locator("#assinatura").tap();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /assinatura/);
  await desenhar(p);
  await acao(p, "limpar-assinatura");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /assinatura/);
  await desenhar(p);
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /aceite/);
  await p.locator("[name=aceite]").check();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /senha/);
  await campo(p, "senhaCliente", "Senha de outra pessoa 24");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /Código ou senha/);
  assert.equal(await p.locator("[name=senhaCliente]").inputValue(), "");
  assert.equal((await estado(p)).lanc.length, 0);
  await campo(p, "senhaCliente", senhaCliente);
  await registrarTela(p, "05-assinatura");
  await enviar(p);
  assert.equal(await ler(p, "#titulo-folha"), "Devolva o aparelho à loja");
  assert.equal(await p.locator("[name=senhaCliente], .resumo, #areas button").count(), 0);
  await autorizar(p, senhaCliente);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  assert.equal((await estado(p)).lanc.length, 0);
  await campo(p, "senhaLoja", senhaLoja);
  await p.evaluate(() => {
    const botao = document.querySelector("dialog [type=submit]");
    botao.click();
    botao.click();
    botao.form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await p.locator("[data-via] img").waitFor();
  const numero = await ler(p, ".titulo-via span");
  assert.match(numero, /^C-/);
  const dados = await estado(p);
  assert.equal(dados.lanc.length, 1);
  assert.equal(dados.lanc[0].comprovante.numero, numero);
  assert.equal(dados.lanc[0].comprovante.assinatura, await p.locator("[data-via] img").getAttribute("src"));
  await registrarTela(p, "06-comprovante-compra");
  await acessibilidade(p, "comprovante");
  await p.emulateMedia({ media: "print" });
  await p.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  assert.equal(await p.locator("main").isVisible(), false);
  assert.equal(await p.locator("dialog").isVisible(), false);
  assert.equal(await p.locator("#impressao img").isVisible(), true);
  const via = await ler(p, "#impressao");
  assert.ok(via.includes(numero));
  assert.doesNotMatch(via, /90000-0001|0042|Ana da Outra|Estornar lançamento|Senha da loja/);
  await p.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  const pdf = await p.pdf({
    format: "A4",
    ...(process.env.FERRAGEM_EVIDENCIAS ? { path: join(process.env.FERRAGEM_EVIDENCIAS, "via-compra.pdf") } : {}),
  });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  assert.equal((pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length, 1);
  assert.equal(await p.locator("#impressao img").count(), 0);
  await p.emulateMedia({ media: "screen" });
  await acao(p, "cancelar");
  await acao(p, "comprar");
  await campo(p, "valor", "79,90");
  await campo(p, "desc", "Conjunto de brocas de aço");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /duplicação/);
  await p.locator("[name=repetido]").check();
  await enviar(p);
  await p.keyboard.press("Escape");
  assert.equal(await p.locator("#painel-seguro").count(), 1);
  assert.equal(await p.locator("dialog[open], .resumo, .dados-cliente, .movimento").count(), 0);
  await p.goBack();
  assert.equal(await p.locator(".resumo, .dados-cliente, .movimento").count(), 0);
  assert.equal((await estado(p)).lanc.length, 1);
});

test("pagamento Pix exige conferência e assinatura da loja; o cliente lê apenas a própria via", async t => {
  const p = await abrir(t, { width: 320, height: 640, escuro: true });
  await criarCliente(p);
  await acao(p, "comprar");
  await campo(p, "valor", "190");
  await campo(p, "desc", "Uma furadeira");
  await enviar(p);
  await conferirLargura(p);
  await concluirCompra(p);
  await acao(p, "receber");
  await campo(p, "valor", "85,37");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /forma de pagamento/);
  await p.locator("[name=meio]").selectOption("Pix");
  await campo(p, "desc", "Primeira parcela da furadeira");
  await enviar(p);
  await conferirLargura(p);
  await registrarTela(p, "07-pagamento");
  assert.match(await ler(p, ".nota"), /agendamento/);
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /quem recebeu/);
  await campo(p, "responsavel", "Maria da Loja");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /assinatura/);
  await p.locator("#assinatura").focus();
  for (const tecla of ["Space", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowDown", "ArrowRight", "Space"]) {
    await p.keyboard.press(tecla);
  }
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /recebido/);
  await p.locator("[name=aceite]").check();
  await autorizar(p, senhaCliente);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  await autorizar(p);
  await conferirLargura(p);
  const numero = await ler(p, ".titulo-via span");
  const via = await ler(p, "[data-via]");
  assert.match(via, /Recibo de pagamento.*85,37.*Pix.*Maria da Loja.*190,00.*104,63/);
  await registrarTela(p, "08-via-pix");
  await acao(p, "cancelar");
  await acao(p, "modo");
  await entrarConta(p);
  await conferirLargura(p);
  await registrarTela(p, "09-extrato-cliente");
  await acao(p, "recibo");
  assert.equal(await ler(p, ".titulo-via span"), numero);
  assert.equal(await ler(p, "[data-via]"), via);
  assert.equal(await p.locator("[data-acao=estornar], [data-acao=editar-cliente], [data-acao=receber]").count(), 0);
  await acao(p, "cancelar");
  await aba(p, "promo");
  await acao(p, "sair-conta");
  await p.goBack();
  assert.equal(await p.locator(".movimento").count(), 0);
  assert.equal(await p.locator("#codigo-consulta").inputValue(), "");
});

test("senha pessoal e redefinição no balcão preservam a assinatura e invalidam o acesso anterior", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  await acao(p, "comprar");
  await campo(p, "valor", "61,30");
  await campo(p, "desc", "Chave de grifo");
  await enviar(p);
  await concluirCompra(p);
  const antes = (await estado(p)).lanc[0];
  const segunda = "Nova frase pessoal de teste 51";
  const terceira = "Outra frase pessoal de teste 83";
  await acao(p, "modo");
  await entrarConta(p);
  await acao(p, "senha-pessoal");
  await campo(p, "senhaCliente", senhaLoja);
  await novaSenha(p, segunda);
  assert.match(await ler(p, "#erro-form"), /Código ou senha/);
  await campo(p, "senhaCliente", senhaCliente);
  await enviar(p);
  await autorizar(p);
  await acao(p, "modo");
  await entrarConta(p);
  assert.match(await ler(p, "#erro-consulta"), /Código ou senha/);
  await entrarConta(p, "0042", segunda);
  assert.equal(await ler(p, ".valor-grande"), "R$ 61,30");
  await acao(p, "modo");
  await entrarLoja(p);
  await acao(p, "abrir");
  await acao(p, "senha-cliente");
  assert.match(await ler(p, "dialog"), /Troca pelo titular/);
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /identidade/);
  await p.locator("[name=identidade]").check();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /Identifique/);
  await campo(p, "responsavel", "Atendente de teste");
  await autorizar(p, segunda);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  await autorizar(p);
  await novaSenha(p, terceira);
  await autorizar(p);
  await acao(p, "senha-cliente");
  assert.match(await ler(p, "dialog"), /Redefinição no balcão/);
  await acao(p, "cancelar");
  await acao(p, "modo");
  await entrarConta(p, "0042", segunda);
  assert.match(await ler(p, "#erro-consulta"), /Código ou senha/);
  await entrarConta(p, "0042", terceira);
  assert.match(await ler(p, ".aviso-senha"), /Senha redefinida no balcão/);
  await acao(p, "recibo");
  assert.equal(await ler(p, ".titulo-via span"), antes.comprovante.numero);
  assert.deepEqual((await estado(p)).lanc, [antes]);
});

test("pausa por tentativas, prazo dos perfis, bloqueio de aba e histórico sem acesso residual", async t => {
  const p = await abrir(t);
  await p.clock.install();
  await criarCliente(p);
  await acao(p, "modo");
  for (let i = 0; i < 5; i++) await entrarConta(p, "0042", "Senha de exemplo errada");
  assert.match(await ler(p, "#erro-consulta"), /Aguarde/);
  await p.reload();
  await acao(p, "modo");
  await entrarConta(p);
  assert.match(await ler(p, "#erro-consulta"), /Aguarde/);
  await p.clock.fastForward(31_000);
  await entrarConta(p);
  assert.equal(await ler(p, "h1"), "João da Silva");
  await p.evaluate(() => {
    const falsa = { ...history.state, aba: "backup", ficha: 1, previa: false };
    history.pushState(falsa, "");
    window.dispatchEvent(new PopStateEvent("popstate", { state: falsa }));
  });
  assert.equal(await p.locator("#areas button").count(), 2);
  assert.equal(await p.locator("[data-acao=baixar], [data-acao=editar-cliente]").count(), 0);
  await p.clock.fastForward(121_000);
  await p.locator("#consulta").waitFor();
  assert.doesNotMatch(await ler(p, "body"), /João da Silva/);
  await p.goBack();
  assert.equal(await p.locator(".resumo").count(), 0);
  await acao(p, "modo");
  await entrarLoja(p);
  await acao(p, "abrir");
  await acao(p, "editar-cliente");
  await p.clock.fastForward(301_000);
  await p.locator("#painel-seguro").waitFor();
  assert.equal(await p.locator("dialog[open], [name=tel], button.cliente").count(), 0);
  await entrarLoja(p);
  await p.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.equal(await p.locator("#painel-seguro").count(), 1);
  assert.equal(await p.locator(".resumo, .cliente").count(), 0);
});

test("cancelar durante a autorização e voltar durante a assinatura mantêm o histórico intacto", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  const original = await pacote(p);
  await acao(p, "comprar");
  await campo(p, "valor", "32");
  await campo(p, "desc", "Fio elétrico");
  await enviar(p);
  await p.goBack();
  await p.locator("#painel-seguro").waitFor();
  assert.equal(await p.locator(".resumo, #assinatura").count(), 0);
  await entrarLoja(p);
  await acao(p, "abrir");
  await acao(p, "comprar");
  await campo(p, "valor", "32");
  await campo(p, "desc", "Fio elétrico");
  await enviar(p);
  await desenhar(p);
  await campo(p, "senhaCliente", senhaCliente);
  await p.locator("[name=aceite]").check();
  await enviar(p);
  await autorizar(p, senhaCliente);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  await campo(p, "senhaLoja", senhaLoja);
  await p.evaluate(() => {
    document.querySelector("dialog [type=submit]").click();
    document.querySelector('dialog [data-acao="cancelar"]').click();
  });
  await p.locator("#painel-seguro").waitFor();
  // Esperar a tentativa válida pendente concluir e zerar o contador local.
  await p.waitForFunction(() => localStorage.getItem("ferragem-tentativas-loja") === "{}");
  assert.deepEqual(await pacote(p), original);
  assert.equal(await p.locator(".resumo, .movimento, [data-via]").count(), 0);
});

test("restauração do backup assinado em perfil novo conserva consulta e impede sobreposição", async t => {
  const origem = await abrir(t);
  await criarCliente(origem);
  await acao(origem, "comprar");
  await campo(origem, "valor", "42,03");
  await campo(origem, "desc", "Chave de catraca");
  await enviar(origem);
  await concluirCompra(origem);
  await aba(origem, "backup");
  const json = await baixar(origem, "baixar");
  assert.doesNotMatch(json.conteudo, /catraca|João|data:image|Cliente de teste/);
  const original = await estado(origem);
  const destino = await abrir(t);
  await aba(destino, "prod");
  await acao(destino, "novo-prod");
  await campo(destino, "nome", "Exemplo local");
  await campo(destino, "preco", "10");
  await enviar(destino);
  await aba(destino, "backup");
  await importar(destino, json.conteudo);
  await campo(destino, "senhaCopia", senhaLoja);
  await enviar(destino);
  await enviar(destino);
  assert.match(await ler(destino, "#erro-form"), /Confirme/);
  await destino.locator("[name=substituir]").check();
  await autorizar(destino);
  assert.deepEqual(await estado(destino), original);
  await acao(destino, "modo");
  await entrarConta(destino);
  assert.match(await ler(destino, ".movimento"), /Compra assinada/);
  await acao(destino, "recibo");
  assert.equal(await ler(destino, ".titulo-via span"), original.lanc[0].comprovante.numero);
  await acao(destino, "cancelar");
  await acao(destino, "modo");
  await entrarLoja(destino);
  await aba(destino, "backup");
  await importar(destino, vazio());
  assert.match(await ler(destino, "dialog"), /preservar o histórico/);
  assert.deepEqual(await estado(destino), original);
});

test("a loja precisa autorizar edições, exclusão de ficha vazia e exportação de dados pessoais", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  const antes = await pacote(p);
  await acao(p, "editar-cliente");
  await campo(p, "nome", "Novo nome de exemplo");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /senha/);
  await autorizar(p, senhaCliente);
  assert.match(await ler(p, "#erro-form"), /Senha da loja/);
  await acao(p, "pedir-exclusao");
  await acao(p, "cancelar");
  assert.equal(await p.locator("dialog [name=nome]").inputValue(), "Novo nome de exemplo");
  await acao(p, "cancelar");
  await aba(p, "backup");
  let downloads = 0;
  p.on("download", () => downloads++);
  for (const acaoDownload of ["baixar", "csv"]) {
    await acao(p, acaoDownload);
    await autorizar(p, senhaCliente);
    assert.match(await ler(p, "#erro-form"), /Senha da loja/);
    await acao(p, "cancelar");
  }
  assert.equal(downloads, 0);
  assert.deepEqual(await pacote(p), antes);
  await aba(p, "fiado");
  await acao(p, "abrir");
  await acao(p, "editar-cliente");
  await acao(p, "pedir-exclusao");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /senha/);
  await autorizar(p);
  assert.deepEqual(await estado(p), vazio());
  await acao(p, "modo");
  await entrarConta(p);
  assert.match(await ler(p, "#erro-consulta"), /Código ou senha/);
});

test("troca de nome e local da loja afeta só as vias novas; cancelamento de pagamento não dá baixa", async t => {
  const p = await abrir(t);
  await criarCliente(p);
  await acao(p, "comprar");
  await campo(p, "valor", "35");
  await campo(p, "desc", "Torneira");
  await enviar(p);
  await concluirCompra(p);
  await acao(p, "preferencias");
  await acao(p, "dados-loja");
  await campo(p, "nomeLoja", "Loja de teste atualizada");
  await campo(p, "localLoja", "Canoas, RS");
  await autorizar(p);
  await acao(p, "receber");
  await acao(p, "quitar");
  await p.locator("[name=meio]").selectOption("Pix");
  await enviar(p);
  await acao(p, "cancelar");
  assert.equal(await ler(p, ".valor-grande"), "R$ 35,00");
  assert.equal((await estado(p)).lanc.length, 1);
  await acao(p, "receber");
  await acao(p, "quitar");
  await p.locator("[name=meio]").selectOption("Dinheiro");
  await enviar(p);
  await concluirPagamento(p);
  const historico = (await estado(p)).lanc;
  assert.equal(historico[0].comprovante.loja, loja);
  assert.equal(historico[0].comprovante.local, "Porto Alegre, RS");
  assert.equal(historico[1].comprovante.loja, "Loja de teste atualizada");
  assert.equal(historico[1].comprovante.local, "Canoas, RS");
  assert.equal(await ler(p, ".valor-grande"), "R$ 0,00");
});

test("conferência de valor e ID do Pix recusa uma segunda baixa em outra ficha", async t => {
  const p = await abrir(t, { width: 360, height: 740 });
  const id = "E00000000202612241602testeABC123";
  await criarCliente(p);
  await acao(p, "receber");
  await campo(p, "valor", "47,95");
  assert.equal(await p.locator("[name=idPix]").isVisible(), false);
  await p.locator("[name=meio]").selectOption("Pix");
  await campo(p, "idPix", "00000000000");
  await p.locator("[name=credito]").check();
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /ID da transação Pix/);
  await campo(p, "idPix", id);
  await conferirLargura(p);
  await enviar(p);
  assert.match(await ler(p, ".conferencia"), /ABC123/);
  assert.ok(!(await ler(p, "dialog")).includes(id));
  await concluirPagamento(p);
  await voltar(p);
  await criarCliente(p, "Beatriz de teste", "0076", "Frase de teste de Beatriz 29");
  const original = await pacote(p);
  const dados = await estado(p);
  const numero = dados.lanc[0].comprovante.numero;
  assert.equal(JSON.stringify(dados).toUpperCase().includes(id.toUpperCase()), false);
  await acao(p, "receber");
  await campo(p, "valor", "29");
  await p.locator("[name=meio]").selectOption("Pix");
  await campo(p, "idPix", id.toLowerCase());
  await p.locator("[name=credito]").check();
  await enviar(p);
  assert.ok((await ler(p, "#erro-form")).includes(numero));
  assert.equal(await p.locator("#assinatura").count(), 0);
  await p.locator("[name=meio]").selectOption("Dinheiro");
  assert.equal(await p.locator("[name=idPix]").inputValue(), "");
  await acao(p, "cancelar");
  await voltar(p);
  await acao(p, "localizar-recibo");
  await campo(p, "numero", numero);
  await campo(p, "valorVia", "147,95");
  await enviar(p);
  assert.match(await ler(p, "#erro-form"), /valor.*não confere/);
  await campo(p, "numero", id);
  await campo(p, "valorVia", "47,95");
  await enviar(p);
  assert.equal(await ler(p, ".titulo-via span"), numero);
  assert.match(await ler(p, ".resultado-conferencia"), /já consta/);
  assert.match(await ler(p, "[data-via]"), /ABC123/);
  await registrarTela(p, "10-conferir-pix");
  await conferirLargura(p);
  assert.deepEqual(await pacote(p), original);
});

test("mostrar a via no balcão bloqueia o painel até depois de fechar, voltar ou expirar", async t => {
  const p = await abrir(t, { width: 320, height: 640 });
  await p.clock.install();
  await criarCliente(p);
  await acao(p, "comprar");
  await campo(p, "valor", "31,99");
  await campo(p, "desc", "Conjunto de chaves");
  await enviar(p);
  await concluirCompra(p);
  const gravado = await pacote(p);
  for (const fim of ["fechar", "voltar", "expirar"]) {
    await acao(p, "recibo");
    const antes = await ler(p, "[data-via]");
    await acao(p, "mostrar-via");
    assert.equal(await ler(p, "#titulo-folha"), "Via do cliente");
    assert.equal(await ler(p, "[data-via]"), antes);
    assert.equal(await p.locator("#areas button, #acoes-topo button, .resumo, .movimento, [data-acao=estornar], dialog [type=submit]").count(), 0);
    assert.doesNotMatch(await ler(p, "body"), /90000-0001|Código:|Backup/);
    await conferirLargura(p);
    if (fim === "fechar") {
      await registrarTela(p, "11-mostrar-via");
      await acao(p, "cancelar");
      assert.doesNotMatch(await ler(p, "body"), /cancelada|Nenhuma alteração/);
    } else if (fim === "voltar") await p.goBack();
    else await p.clock.fastForward(121_000);
    await p.locator("#painel-seguro").waitFor();
    assert.equal(await p.locator("[data-via], .resumo, .movimento, dialog[open]").count(), 0);
    assert.deepEqual(await pacote(p), gravado);
    await entrarLoja(p);
    await acao(p, "abrir");
    assert.equal(await ler(p, ".valor-grande"), "R$ 31,99");
  }
});

test("conferir backup distingue cópia atual, anterior, de outra loja e danificada sem restaurar", async t => {
  const p = await abrir(t, { width: 360, height: 740 });
  await criarCliente(p);
  await aba(p, "backup");
  await conferirLargura(p);
  const copia = await baixar(p, "baixar");
  const conferir = async (conteudo, senha = senhaLoja) => {
    const [seletor] = await Promise.all([p.waitForEvent("filechooser"), acao(p, "verificar-copia")]);
    await seletor.setFiles({ name: "conferir.json", mimeType: "application/json", buffer: Buffer.from(conteudo) });
    await campo(p, "senhaCopia", senha);
    await enviar(p);
    assert.equal(await p.locator("[name=substituir], dialog [name=senhaLoja]").count(), 0);
  };
  await conferir(copia.conteudo);
  assert.match(await ler(p, "dialog"), /mesmos registros/);
  assert.equal(await p.locator("dialog [type=submit]").count(), 0);
  await acao(p, "cancelar");
  await aba(p, "fiado");
  await acao(p, "abrir");
  await acao(p, "comprar");
  await campo(p, "valor", "18,90");
  await campo(p, "desc", "Parafusos");
  await enviar(p);
  await concluirCompra(p);
  await aba(p, "backup");
  const original = await pacote(p);
  await conferir(copia.conteudo);
  assert.match(await ler(p, "dialog"), /1 comprovante.*fora da cópia/);
  await registrarTela(p, "12-verificar-copia");
  await acao(p, "cancelar");
  const atual = await baixar(p, "baixar");
  await conferir(atual.conteudo);
  assert.match(await ler(p, "dialog"), /mesmos registros/);
  await acao(p, "cancelar");
  const outra = await abrir(t);
  await aba(outra, "backup");
  await conferir((await baixar(outra, "baixar")).conteudo);
  assert.match(await ler(p, "dialog"), /outra caderneta/);
  await acao(p, "cancelar");
  const alterada = JSON.parse(atual.conteudo);
  alterada.conteudo.caixa.dados = alterada.conteudo.caixa.dados.slice(4);
  await conferir(JSON.stringify(alterada));
  assert.match(await ler(p, "#erro-form"), /incorreta ou arquivo alterado/);
  await acao(p, "cancelar");
  const [seletor] = await Promise.all([p.waitForEvent("filechooser"), acao(p, "verificar-copia")]);
  await seletor.setFiles({ name: "antiga.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(vazio())) });
  await p.locator("dialog[open]").waitFor();
  assert.match(await ler(p, "dialog"), /backup protegido/);
  assert.equal(await p.locator("dialog [type=submit]").count(), 0);
  await acao(p, "cancelar");
  assert.deepEqual(await pacote(p), original);
});
