import assert from "node:assert/strict";
import test from "node:test";
import {
  centavos, chaveCodigo, clientesVisiveis, extrato, FOTO_MAX, hoje, indice, lerBackup, moeda,
  montarCSV, promocaoAtiva, remover, reordenar, totalDoItem, validar, vazio,
} from "../src/modelo.js";
import { abrirBanco, CHAVE } from "../src/armazenamento.js";

const dia = "2026-12-23";
function amostra() {
  return {
    clientes: [
      { id: "a", nome: "João da Silva", codigo: "0042", tel: "(51) 90000-0001" },
      { id: "b", nome: "André", codigo: "0090", tel: "" },
      { id: "c", nome: "Tânia", codigo: "TC01", tel: "" },
    ],
    lanc: [
      { id: "l1", clienteId: "a", tipo: "compra", valor: 52.1, data: dia, desc: "Trena" },
      { id: "l2", clienteId: "a", tipo: "pag", valor: 20.05, data: dia, desc: "Pix" },
      { id: "l3", clienteId: "b", tipo: "pag", valor: 68, data: "2026-11-30", desc: "" },
    ],
    prod: [{ id: "p1", nome: "Trena", cat: "Medição", preco: 52.1 }],
    promo: [{ id: "r1", titulo: "Trena", texto: "", preco: 0, ate: dia }],
  };
}

test("entrada brasileira e teclado decimal: sem truncar nem aceitar frações de centavo", () => {
  for (const [valor, total] of [
    ["12,3", 1230], ["12.34", 1234], ["R$ 1.245,89", 124589], ["0,01", 1],
    ["1.234.567,00", 123456700], ["0", 0], ["002", 200], [",50", 50],
  ]) assert.equal(centavos(valor), total);
  for (const valor of ["", "  ", "-5", "11,456", "1,2,3", "12x", "1e6", "0.001", "1 2", "99999999999999999"]) {
    assert.equal(centavos(valor), null, valor);
  }
  assert.match(moeda(3205), /R\$\s32,05/);
});

test("o crédito de uma pessoa não abate a dívida das demais", () => {
  const dados = amostra();
  const ix = indice(dados, dia);
  assert.equal(ix.total, 3205);
  assert.equal(ix.abertos, 1);
  assert.equal(ix.recebido, 2005);
  assert.equal(ix.contas.get("b").saldo, -6800);
  assert.equal(ix.contas.get("c").saldo, 0);
  assert.deepEqual(extrato(dados, "a").map(l => l.id), ["l2", "l1"]);
  for (const valor of [0.1, 0.2, 0.3]) dados.lanc.push({ clienteId: "c", tipo: valor === 0.3 ? "pag" : "compra", data: dia, valor });
  assert.equal(indice(dados, dia).contas.get("c").saldo, 0);
});

test("preço por quantidade: unidade, metro e arredondamento ao centavo no total", () => {
  assert.deepEqual(totalDoItem(2390, "3"), { quantidade: "3", total: 7170 });
  assert.deepEqual(totalDoItem(1299, "2,500"), { quantidade: "2,5", total: 3248 });
  assert.deepEqual(totalDoItem(100, "0.125"), { quantidade: "0,125", total: 13 });
  assert.deepEqual(totalDoItem(30, "001,0"), { quantidade: "1", total: 30 });
  assert.deepEqual(totalDoItem(1, "0,12"), { quantidade: "0,12", total: 0 });
  for (const invalida of ["", "0", "0,000", "-1", "3m", "1,2,3", "2.3456", "1e2", "5.000,00"]) {
    assert.equal(totalDoItem(2390, invalida), null);
  }
  assert.equal(totalDoItem(99999999999999, "1,01"), null);
  assert.equal(totalDoItem(null, "3"), null);
});

test("consulta ignora acento, pontuação do telefone e caixa do código", () => {
  const dados = amostra();
  const ix = indice(dados);
  const listar = opts => clientesVisiveis(dados, ix, opts).map(c => c.id);
  assert.deepEqual(listar({ busca: " joao " }), ["a"]);
  assert.deepEqual(listar({ busca: "51900" }), ["a"]);
  assert.deepEqual(listar({ busca: "0042" }), ["a"]);
  assert.deepEqual(listar({ busca: "tc01" }), ["c"]);
  assert.deepEqual(listar({ ordem: "nome" }), ["b", "a", "c"]);
  assert.deepEqual(listar({ filtro: "aberto" }), ["a"]);
  assert.deepEqual(listar({ filtro: "dia" }), ["c"]);
  assert.deepEqual(listar({ filtro: "credito" }), ["b"]);
});

test("hoje segue o relógio local e a promoção inclui o último dia", () => {
  assert.equal(hoje(new Date(2026, 11, 23, 23, 59)), dia);
  assert.ok(promocaoAtiva({ ate: dia }, dia));
  assert.ok(promocaoAtiva({ ate: null }, dia));
  assert.ok(!promocaoAtiva({ ate: dia }, "2026-12-24"));
});

test("o backup da versão anterior preserva códigos, datas, zeros e as quatro listas", () => {
  const dados = amostra();
  const lido = lerBackup(`\ufeff${JSON.stringify(dados)}`);
  assert.deepEqual(lido, dados);
  assert.equal("foto" in lido.prod[0], false);
  assert.equal("precoDe" in lido.promo[0], false);
  assert.deepEqual(lerBackup('{"clientes":[],"lanc":[]}'), vazio());
  dados.lanc[0].data = "";
  assert.equal(validar(dados).lanc[0].data, "");
  assert.equal(chaveCodigo("  tc01 "), "TC01");
});

test("dados incoerentes e arquivos inválidos não podem substituir a base", () => {
  for (const editar of [
    d => { d.prod = null; },
    d => { d.clientes[0].codigo = "0090"; },
    d => { d.clientes[1].nome = " "; },
    d => { d.clientes[0].id = 'a" onfocus="alert(1)'; },
    d => { d.prod[0].preco = -1; },
    d => { d.promo[0].ate = "2026-02-29"; },
    d => { d.lanc[0].valor = 1.239; },
    d => { d.lanc[0].tipo = "outro"; },
    d => { d.lanc[1].id = "l1"; },
    d => { d.lanc[2].clienteId = "ausente"; },
    d => { d.lanc[0].valor = "52.10"; },
  ]) {
    const dados = amostra();
    editar(dados);
    assert.throws(() => validar(dados));
  }
  for (const texto of ["{}", "null", "[]", "não sou JSON", '{"clientes":[],"lanc":{} }']) {
    assert.throws(() => lerBackup(texto));
  }
});

test("promoção aceita preço anterior maior que o promocional, mas não oferta enganosa", () => {
  const dados = amostra();
  dados.promo[0] = { ...dados.promo[0], precoDe: 69.9, preco: 52.1 };
  const lido = validar(dados);
  assert.equal(lido.promo[0].precoDe, 69.9);
  assert.equal(lido.promo[0].preco, 52.1);
  assert.deepEqual(validar({ ...dados, promo: [{ id: "r1", titulo: "Só por", texto: "", preco: 10, ate: null }] }).promo[0], {
    id: "r1", titulo: "Só por", texto: "", preco: 10, ate: null,
  });
  for (const promo of [
    { id: "r1", titulo: "Igual", texto: "", precoDe: 10, preco: 10, ate: null },
    { id: "r1", titulo: "Invertida", texto: "", precoDe: 8, preco: 10, ate: null },
    { id: "r1", titulo: "Sem por", texto: "", precoDe: 10, preco: null, ate: null },
    { id: "r1", titulo: "Sem por 2", texto: "", precoDe: 10, ate: null },
    { id: "r1", titulo: "Negativa", texto: "", precoDe: 10, preco: -1, ate: null },
    { id: "r1", titulo: "De negativo", texto: "", precoDe: -10, preco: 1, ate: null },
    { id: "r1", titulo: "Fração", texto: "", precoDe: 10.005, preco: 5, ate: null },
  ]) assert.throws(() => validar({ ...dados, promo: [promo] }), /promoções/);
});

test("fotos no backup exigem imagem raster reduzida dentro do limite", () => {
  const dados = amostra();
  for (const foto of ["data:image/png;base64,AAAA", "data:image/jpeg;base64,AA==", "data:image/webp;base64,AAAA"]) {
    dados.prod[0].foto = foto;
    dados.promo[0].foto = foto;
    const lido = validar(dados);
    assert.equal(lido.prod[0].foto, foto);
    assert.equal(lido.promo[0].foto, foto);
  }
  for (const foto of [
    "data:image/svg+xml;base64,AAAA", "javascript:alert(1)", "data:image/png,AAAA",
    `data:image/png;base64,${"A".repeat(FOTO_MAX)}`, 123, {}, ["data:image/png;base64,AAAA"],
  ]) {
    dados.prod[0].foto = foto;
    assert.throws(() => validar(dados), /Foto inválida/, String(foto).slice(0, 40));
    dados.prod[0].foto = "";
    dados.promo[0].foto = foto;
    assert.throws(() => validar(dados), /Foto inválida/, String(foto).slice(0, 40));
    dados.promo[0].foto = "";
  }
});

test("reordenar troca só os itens visíveis e preserva as posições dos demais", () => {
  const dados = {
    ...vazio(),
    prod: ["p1", "p2", "p3", "p4"].map(id => ({ id, nome: id, cat: "", preco: 1 })),
    promo: ["r1", "r2", "r3"].map(id => ({ id, titulo: id, texto: "", preco: 1, ate: null })),
  };
  const parcial = reordenar(dados, "prod", ["p1", "p3"], ["p3", "p1"]);
  assert.deepEqual(parcial.prod.map(p => p.id), ["p3", "p2", "p1", "p4"]);
  assert.deepEqual(dados.prod.map(p => p.id), ["p1", "p2", "p3", "p4"]);
  const invertido = reordenar(parcial, "promo", ["r1", "r2", "r3"], ["r3", "r2", "r1"]);
  assert.deepEqual(invertido.promo.map(p => p.id), ["r3", "r2", "r1"]);
  assert.deepEqual(invertido.prod.map(p => p.id), ["p3", "p2", "p1", "p4"]);
  assert.deepEqual(reordenar(dados, "prod", ["p1", "p2", "p3", "p4"], ["p2", "p1", "p4", "p3"]).prod.map(p => p.id), ["p2", "p1", "p4", "p3"]);

  for (const [visiveis, ordem] of [
    [["p1", "p2"], ["p1"]],
    [["p1"], ["p1", "p2"]],
    [["p1", "p1"], ["p1", "p1"]],
    [["p1", "p2"], ["p1", "p1"]],
    [["p1", "p9"], ["p9", "p1"]],
    [["p1", "p2"], ["p1", "p9"]],
  ]) assert.throws(() => reordenar(dados, "prod", visiveis, ordem), /Ordem inválida|ausente/);
  assert.throws(() => reordenar(dados, "clientes", [], []), /Lista desconhecida/);
  assert.throws(() => reordenar({ ...dados, prod: null }, "prod", [], []), /Lista desconhecida/);
});

test("uma ficha só pode ser excluída se não tiver histórico financeiro", () => {
  const atual = amostra();
  assert.throws(() => remover(atual, "clientes", "a"), /histórico/);
  const proxima = remover(atual, "clientes", "c");
  assert.deepEqual(proxima.clientes.map(c => c.id), ["a", "b"]);
  assert.deepEqual(proxima.lanc, atual.lanc);
  assert.equal(atual.lanc.length, 3);
  assert.equal(indice(proxima).total, 3205);
});

test("CSV usa separador pt-BR, duplica aspas e evita fórmulas em texto do usuário", () => {
  const dados = amostra();
  dados.clientes[0].nome = '  =1+1;"teste"';
  dados.clientes[0].tel = "+551234";
  const csv = montarCSV(dados);
  assert.ok(csv.startsWith('\ufeff"Cliente";"Telefone";"Saldo"'));
  assert.ok(csv.includes(`"'  =1+1;""teste""";"'+551234";"32,05"`));
  assert.ok(csv.includes('"-68,00"'));
  assert.ok(!csv.includes("0042"));
});

function memoria() {
  const arquivos = new Map([["ferragem-app-v1", JSON.stringify(amostra())]]);
  return {
    getItem: chave => arquivos.get(chave) ?? null,
    setItem: (chave, texto) => arquivos.set(chave, texto),
  };
}

test("a primeira versão permanece isolada e não há gravação sem proteção", async () => {
  const storage = memoria();
  const a = abrirBanco(() => storage);
  assert.equal(a.tipo, "novo");
  assert.deepEqual(a.publica, vazio());
  await assert.rejects(a.salvar(amostra()), /protegida/);
  assert.equal(storage.getItem(CHAVE), null);
  assert.deepEqual(JSON.parse(storage.getItem("ferragem-app-v1")), amostra());
});

test("leitura inválida não produz confirmação falsa nem sobrescrita", async () => {
  const storage = memoria();
  storage.setItem(CHAVE, "incompleto");
  const quebrado = abrirBanco(() => storage);
  assert.ok(quebrado.erro);
  await assert.rejects(quebrado.salvar(amostra()));
  assert.equal(storage.getItem(CHAVE), "incompleto");
  assert.equal(quebrado.bruto, "incompleto");
  assert.ok(abrirBanco(() => { throw Error("Bloqueado"); }).erro);
});
