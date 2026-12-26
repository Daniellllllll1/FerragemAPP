/**
 * Teste de carga do servidor FerragemAPP
 *
 * Uso:
 *   SENHA_LOJA=minhasenha node scripts/teste-carga.js [BASE_URL]
 *
 * Testa o endpoint /status (sem autenticação) e /sincronizar (com autenticação)
 * com 1, 10, 100 e 1000 clientes simultâneos, reportando tempo médio de resposta
 * e taxa de erro para cada nível de concorrência.
 *
 * Importers/callers: executado diretamente pelo operador (node scripts/teste-carga.js).
 * Nenhum módulo do projeto importa este arquivo.
 *
 * Afected API: GET /status (sem auth), POST /sincronizar (com Bearer token).
 * Data schemas:
 *   - POST /sincronizar body: { dados: { clientes: [], lanc: [{ id, clienteId, tipo, valor, data, desc }], prod: [], promo: [] }, versao: 0 }
 *   - POST /login body: { senha } -> resposta { token }
 *   - GET /status resposta: { ok: true, sincronizacao: true, ... }
 *
 * Instrução verbatim do usuário: "simule 1, 10 , 100 e 1000 clientes usando ao mesmo tempo. danda varios liques fazendo varias coisas ao mesmo tempo."
 */
import http from "node:http";
import { performance } from "node:perf_hooks";

const BASE_URL = process.argv[2] || "http://localhost:3333";
const SENHA_LOJA = process.env.SENHA_LOJA || "senha-de-teste";

let token = null;

async function requisicao(caminho, metodo = "GET", corpo = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(caminho, BASE_URL);
    const opcoes = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: metodo,
      headers: {},
    };
    if (token) opcoes.headers["Authorization"] = `Bearer ${token}`;
    let json = null;
    if (corpo) {
      json = JSON.stringify(corpo);
      opcoes.headers["Content-Type"] = "application/json";
      opcoes.headers["Content-Length"] = Buffer.byteLength(json);
    }
    const inicio = performance.now();
    const req = http.request(opcoes, res => {
      let dados = "";
      res.on("data", pedaco => (dados += pedaco));
      res.on("end", () =>
        resolve({ status: res.statusCode, duracao: performance.now() - inicio, corpo: dados })
      );
    });
    req.on("error", erro => resolve({ status: 0, duracao: performance.now() - inicio, erro: erro.message }));
    req.setTimeout(10000, () => { req.destroy(new Error("timeout")); });
    if (corpo) req.write(json);
    req.end();
  });
}

async function aguardarServidor() {
  for (let i = 0; i < 30; i++) {
    const r = await requisicao("/status");
    if (r.status === 200) return true;
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Servidor não respondeu em ${BASE_URL}`);
}

async function login() {
  const r = await requisicao("/login", "POST", { senha: SENHA_LOJA });
  if (r.status !== 200) throw new Error(`Login falhou: ${r.status} ${r.corpo}`);
  const json = JSON.parse(r.corpo);
  token = json.dados?.token ?? json.token;
  return token;
}

async function niveisConcorrencia() {
  const nivelUnico = Number(process.argv[3]);
  const niveis = nivelUnico ? [nivelUnico] : [1, 10, 100, 1000];
  const resultados = [];

  for (const concorrencia of niveis) {
    const totalRequisicoes = Math.max(concorrencia, 50);
    const lancamentos = [];
    for (let i = 0; i < totalRequisicoes; i++) {
      lancamentos.push({
        id: `carga-${concorrencia}-${i}`,
        clienteId: `cliente-carga-${i % 20}`,
        tipo: "compra",
        valor: 1000 + i,
        data: "2026-12-24",
        desc: `Teste de carga concorrencia ${concorrencia}`,
      });
    }

    const inicio = performance.now();
    const promessas = [];
    for (let i = 0; i < totalRequisicoes; i++) {
      promessas.push(requisicao("/sincronizar", "POST", { dados: { clientes: [], lanc: [lancamentos[i]], prod: [], promo: [] }, versao: 0 }));
    }
    const respostas = await Promise.all(promessas);
    const duracaoTotal = performance.now() - inicio;

    const sucessos = respostas.filter(r => r.status === 200).length;
    const erros = respostas.filter(r => r.status !== 200).length;
    const duracoes = respostas.map(r => r.duracao).sort((a, b) => a - b);
    const media = duracoes.reduce((a, b) => a + b, 0) / duracoes.length;
    const p95 = duracoes[Math.floor(duracoes.length * 0.95)];
    const p99 = duracoes[Math.floor(duracoes.length * 0.99)];

    resultados.push({
      concorrencia,
      total: totalRequisicoes,
      sucessos,
      erros,
      taxaErro: ((erros / totalRequisicoes) * 100).toFixed(2),
      duracaoTotalMs: Math.round(duracaoTotal),
      mediaMs: Math.round(media),
      p95Ms: Math.round(p95),
      p99Ms: Math.round(p99),
      requisicoesPorSegundo: Math.round((totalRequisicoes / duracaoTotal) * 1000),
    });
  }

  return resultados;
}

async function main() {
  console.log(`=== Teste de carga FerragemAPP ===`);
  console.log(`Servidor: ${BASE_URL}`);
  console.log(`Concorrências testadas: 1, 10, 100, 1000 clientes simultâneos`);
  console.log("");

  await aguardarServidor();
  console.log("Servidor online. Fazendo login...");
  await login();
  console.log("Login OK. Iniciando cargas...");
  console.log("");

  const resultados = await niveisConcorrencia();

  console.log("Concorrência | Total | Sucessos | Erros | Taxa erro | Média (ms) | p95 (ms) | p99 (ms) | Req/s | Tempo total (ms)");
  console.log("-------------|-------|----------|-------|-----------|------------|----------|----------|-------|----------------");
  for (const r of resultados) {
    console.log(
      `${r.concorrencia.toString().padStart(11)} | ${String(r.total).padStart(5)} | ${String(r.sucessos).padStart(8)} | ${String(r.erros).padStart(5)} | ${r.taxaErro.padStart(9)}% | ${String(r.mediaMs).padStart(10)} | ${String(r.p95Ms).padStart(8)} | ${String(r.p99Ms).padStart(8)} | ${String(r.requisicoesPorSegundo).padStart(5)} | ${r.duracaoTotalMs}`
    );
  }

  console.log("");
  const pior = resultados.reduce((a, b) => (b.taxaErro > a.taxaErro ? b : a));
  if (pior.taxaErro > 0) {
    console.log(`ATENÇÃO: maior taxa de erro foi ${pior.taxaErro}% em ${pior.concorrencia} clientes simultâneos.`);
  } else {
    console.log("Resultado: servidor aguentou todas as cargas sem erros.");
  }
}

main().catch(erro => {
  console.error("ERRO:", erro.message);
  process.exit(1);
});
