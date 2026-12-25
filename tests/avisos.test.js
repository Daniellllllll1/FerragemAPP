import assert from "node:assert/strict";
import test from "node:test";
import {
  assinaturaPromocao, COOLDOWN_PROXIMIDADE, distanciaMetros, formatarDistancia, lerAvisos, lerLoja,
  maximoVistas, normalizarAvisos, normalizarLoja, promocoesAtivas, promocoesPendentes, resumoPromocao,
  salvarAvisos, salvarLoja, validarLoja,
} from "../src/avisos.js";

const limpo = texto => texto.replace(/\u00a0/g, " ");

function memoria(inicial = {}) {
  const dados = new Map(Object.entries(inicial));
  return {
    getItem: chave => dados.get(chave) ?? null,
    setItem: (chave, valor) => dados.set(chave, valor),
  };
}

test("localização da loja aceita vírgula e recusa coordenadas ou raio fora do limite", () => {
  assert.deepEqual(
    validarLoja({ latitude: "-23,550000", longitude: " -46,630000 ", raio: "150", aberta: true }),
    { latitude: -23.55, longitude: -46.63, raio: 150, aberta: true },
  );
  assert.deepEqual(
    validarLoja({ latitude: "", longitude: "", raio: 30, aberta: false }),
    { latitude: null, longitude: null, raio: 30, aberta: false },
  );
  for (const loja of [
    { latitude: "91", longitude: "0", raio: 150, aberta: false },
    { latitude: "0", longitude: "-181", raio: 150, aberta: false },
    { latitude: "abc", longitude: "0", raio: 150, aberta: false },
    { latitude: "0", longitude: "", raio: 150, aberta: false },
    { latitude: "", longitude: "", raio: 150, aberta: true },
    { latitude: "", longitude: "", raio: 29, aberta: false },
    { latitude: "", longitude: "", raio: 5001, aberta: false },
    { latitude: "", longitude: "", raio: 150.5, aberta: false },
    { latitude: "", longitude: "", raio: "", aberta: false },
  ]) assert.throws(() => validarLoja(loja));
});

test("loja e avisos guardam só preferências normalizadas neste navegador", () => {
  const storage = memoria();
  const loja = salvarLoja({ latitude: -23.55, longitude: -46.63, raio: 200, aberta: true }, storage);
  assert.deepEqual(lerLoja(storage), loja);
  assert.equal(JSON.stringify(loja).includes("Cliente"), false);

  storage.setItem("ferragem-loja-v2", '{"latitude":91,"longitude":0,"raio":10,"aberta":true}');
  assert.deepEqual(lerLoja(storage), { latitude: null, longitude: null, raio: 150, aberta: false });
  storage.setItem("ferragem-loja-v2", "quebrado");
  assert.deepEqual(normalizarLoja(null), lerLoja(storage));

  const vistas = Array.from({ length: maximoVistas() + 5 }, (_, n) => `r1:${n}`);
  const avisos = normalizarAvisos({
    promos: true, proximidade: true, desdePromos: "2026-12-23T12:00:00.000Z", desdeProximidade: "inválida",
    vistas: [...vistas, 42, "", "x".repeat(121)], ultimoProximo: -5,
  });
  assert.equal(avisos.vistas.length, maximoVistas());
  assert.equal(avisos.vistas[0], "r1:5");
  assert.equal(avisos.desdeProximidade, "");
  assert.equal(avisos.ultimoProximo, 0);
  assert.deepEqual(avisos, salvarAvisos(avisos, storage));
  assert.deepEqual(lerAvisos(storage), avisos);
  assert.deepEqual(normalizarAvisos({ promos: "sim", proximidade: 1, vistas: "nada" }), {
    promos: false, proximidade: false, desdePromos: "", desdeProximidade: "", vistas: [], ultimoProximo: 0,
  });

  const bloqueado = { getItem: () => null, setItem: () => { throw new Error("Cheio"); } };
  assert.throws(() => salvarLoja({ latitude: "", longitude: "", raio: 150, aberta: false }, bloqueado), /localização/);
  assert.throws(() => salvarAvisos(avisos, bloqueado), /preferências de avisos/);
});

test("distância e texto de distância usam metros e quilômetros com arredondamento legível", () => {
  assert.equal(distanciaMetros(-23.55, -46.63, -23.55, -46.63), 0);
  assert.ok(Math.abs(distanciaMetros(0, 0, 0, 1) - 111194.9) < 2);
  const perto = distanciaMetros(-23.5505, -46.6305, -23.55, -46.63);
  assert.ok(perto > 70 && perto < 76, String(perto));
  assert.equal(formatarDistancia(0), "1 m");
  assert.equal(formatarDistancia(72.4), "72 m");
  assert.equal(formatarDistancia(96), "100 m");
  assert.equal(formatarDistancia(999), "1,0 km");
  assert.equal(formatarDistancia(1234), "1,2 km");
  assert.equal(formatarDistancia(12345), "12 km");
  assert.equal(formatarDistancia(NaN), "");
  assert.equal(COOLDOWN_PROXIMIDADE, 6 * 60 * 60 * 1000);
});

const dia = "2026-12-23";
const promos = [
  { id: "r1", titulo: "Brocas", texto: "Kit", precoDe: 34.9, preco: 27.5, ate: "2026-12-30" },
  { id: "r2", titulo: "Trena", texto: "", precoDe: 29.9, preco: 24.9, ate: "2026-12-22" },
  { id: "r3", titulo: "Tinta", texto: "", preco: 94, ate: null, foto: "data:image/png;base64,AAAA" },
];

test("assinatura e resumo acompanham a oferta real, não apenas o identificador", () => {
  const base = assinaturaPromocao(promos[0]);
  assert.equal(assinaturaPromocao({ ...promos[0], foto: "data:image/jpeg;base64,BBBB" }), base);
  for (const mudanca of [
    { titulo: "Brocas novas" }, { texto: "Outro kit" }, { preco: 26.9 }, { precoDe: 39.9 }, { ate: "2026-12-31" },
    { id: "r9" },
  ]) assert.notEqual(assinaturaPromocao({ ...promos[0], ...mudanca }), base);

  assert.equal(limpo(resumoPromocao(promos[0])), "Brocas: de R$ 34,90 por R$ 27,50");
  assert.equal(limpo(resumoPromocao(promos[2])), "Tinta: por R$ 94,00");
  assert.equal(resumoPromocao({ titulo: "Sem preço", preco: null, precoDe: null }), "Sem preço");
});

test("avisos de promoção disparam uma vez por oferta nova ou alterada", () => {
  const dados = { promo: promos };
  assert.deepEqual(promocoesAtivas(dados, dia).map(p => p.id), ["r1", "r3"]);
  assert.deepEqual(promocoesPendentes(dados, normalizarAvisos(null), dia).map(p => p.id), ["r1", "r3"]);

  const vistos = normalizarAvisos({ promos: true, vistas: [assinaturaPromocao(promos[0])] });
  assert.deepEqual(promocoesPendentes(dados, vistos, dia).map(p => p.id), ["r3"]);

  const alterada = { ...promos[0], preco: 26.9 };
  assert.deepEqual(promocoesPendentes({ promo: [alterada, ...promos.slice(1)] }, { ...vistos, vistas: [...vistos.vistas, assinaturaPromocao(promos[2])] }, dia).map(p => p.id), ["r1"]);

  const todos = { promos: true, vistas: promos.map(assinaturaPromocao) };
  assert.deepEqual(promocoesPendentes(dados, todos, dia), []);
});
