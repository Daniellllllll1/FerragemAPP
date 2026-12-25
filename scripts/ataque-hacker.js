/**
 * Simulação de ataque hacker contra o servidor FerragemAPP
 *
 * Uso:
 *   SENHA_LOJA=minhasenha node scripts/ataque-hacker.js [BASE_URL]
 *
 * Simula vetores de ataque comuns e verifica se o servidor os resiste:
 * 1. Brute force no login (muitas senhas erradas -> deve acionar rate limit)
 * 2. Injeção de dados malformados (tentativa de corromper o banco JSON)
 * 3. XSS via campos de texto (scripts em nomes/descricoes -> devem ser rejeitados ou armazenados como texto)
 * 4. Path traversal (tentativa de ler arquivos fora de uploads/)
 * 5. Acesso a rotas protegidas sem token (deve retornar 401)
 * 6. Upload de arquivo não-imagem (deve ser recusado)
 *
 * Importers/callers: executado diretamente pelo operador (node scripts/ataque-hacker.js).
 * Nenhum módulo do projeto importa este arquivo.
 *
 * Afected API:
 *   GET /status, POST /login, GET/POST /sincronizar, POST /fotos,
 *   GET /clientes, /lancamentos, /produtos, /promocoes, /auditoria, /backup
 *
 * Data schemas:
 *   - POST /login body: { senha } -> { token } (ou 429 por rate limit)
 *   - POST /sincronizar body: { lancamentos: [...] } -> 200/400/422/500
 *   - GET /clientes, /lancamentos, /produtos, /promocoes, /auditoria, /backup -> exigem Authorization: Bearer <token>
 *   - POST /fotos: multipart/form-data com campo "foto" (apenas imagens, 15MB)
 *
 * Instrução verbatim do usuário: "simule um ataque de hacker tmb" e "auditar arquivos em busca de chaves/senhas/tokens expostos (simulação de ataque de hacker)".
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const BASE_URL = process.argv[2] || "http://localhost:3333";
const SENHA_LOJA = process.env.SENHA_LOJA || "senha-de-teste";

let falhas = 0;
let sucessos = 0;

function registrar(nome, ok, detalhe = "") {
  const status = ok ? "OK" : "FALHA";
  if (ok) sucessos++; else falhas++;
  console.log(`[${status}] ${nome}${detalhe ? ` - ${detalhe}` : ""}`);
}

async function requisicao(caminho, metodo = "GET", corpo = null, headers = {}) {
  return new Promise(resolve => {
    const url = new URL(caminho, BASE_URL);
    const opcoes = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: metodo,
      headers: { ...headers },
    };
    if (corpo) {
      if (typeof corpo === "string") {
        opcoes.headers["Content-Type"] = "text/plain";
        opcoes.headers["Content-Length"] = Buffer.byteLength(corpo);
      } else {
        const json = JSON.stringify(corpo);
        opcoes.headers["Content-Type"] = "application/json";
        opcoes.headers["Content-Length"] = Buffer.byteLength(json);
      }
    }
    const req = http.request(opcoes, res => {
      let dados = "";
      res.on("data", pedaco => (dados += pedaco));
      res.on("end", () => resolve({ status: res.statusCode, corpo: dados }));
    });
    req.on("error", () => resolve({ status: 0, corpo: "" }));
    req.setTimeout(8000, () => { req.destroy(new Error("timeout")); resolve({ status: 0, corpo: "timeout" }); });
    if (corpo) req.write(typeof corpo === "string" ? corpo : JSON.stringify(corpo));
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

async function main() {
  console.log(`=== Simulação de ataque hacker - FerragemAPP ===`);
  console.log(`Servidor: ${BASE_URL}`);
  console.log("");

  await aguardarServidor();
  console.log("Servidor online. Iniciando ataques simulados...");
  console.log("");

  // 1. Brute force no login
  console.log("--- 1. Brute force no login ---");
  let bloqueado = false;
  for (let i = 0; i < 25; i++) {
    const r = await requisicao("/login", "POST", { senha: `senha_errada_${i}` });
    if (r.status === 429) { bloqueado = true; break; }
  }
  registrar("Rate limit aciona após múltiplas tentativas de login", bloqueado, `bloqueado=${bloqueado}`);

  // Login válido ainda deve funcionar (ou rate limit por IP pode bloquear o teste seguinte)
  const rLogin = await requisicao("/login", "POST", { senha: SENHA_LOJA });
  const loginValido = rLogin.status === 200;
  registrar("Login com senha correta ainda funciona (ou limitado por IP)", loginValido, `status=${rLogin.status}`);

  // 2. Rotas protegidas sem token
  console.log("--- 2. Acesso sem autenticação ---");
  const rotas = ["/sincronizar", "/clientes", "/lancamentos", "/produtos", "/promocoes", "/auditoria", "/backup"];
  let todasNegadas = true;
  for (const rota of rotas) {
    const r = await requisicao(rota);
    if (r.status !== 401 && r.status !== 403) todasNegadas = false;
  }
  registrar("Todas as rotas protegidas recusam requisição sem token", todasNegadas);

  // 3. Dados malformados na sincronização
  console.log("--- 3. Injeção de dados malformados ---");
  const token = loginValido ? (() => { const j = JSON.parse(rLogin.corpo); return j.token; })() : null;
  const malformados = [
    { lancamentos: null },
    { lancamentos: "texto" },
    { lancamentos: [{ id: "<script>alert(1)</script>", clienteId: "' OR 1=1 --", tipo: "compra", valor: -999999999, data: "", desc: "" }] },
    { lancamentos: [{ id: "../../etc/passwd", clienteId: "", tipo: "invalido", valor: "abc", data: "2026-02-30", desc: "<img src=x onerror=alert(1)>" }] },
  ];
  let rejeitados = 0;
  for (const corpo of malformados) {
    const r = await requisicao("/sincronizar", "POST", corpo, token ? { Authorization: `Bearer ${token}` } : {});
    if (r.status === 400 || r.status === 422 || r.status === 500) rejeitados++;
  }
  registrar("Dados malformados são rejeitados (não corrompem o banco)", rejeitados === malformados.length, `${rejeitados}/${malformados.length} rejeitados`);

  // 4. XSS em campos de texto (armazenados, refletidos na resposta devem ser tratados como texto)
  console.log("--- 4. XSS via campos de texto ---");
  const xss = { lancamentos: [{ id: "xss1", clienteId: "<img src=x onerror=alert(1)>", tipo: "compra", valor: 100, data: "2026-12-24", desc: "<script>alert('xss')</script>" }] };
  const rXss = await requisicao("/sincronizar", "POST", xss, token ? { Authorization: `Bearer ${token}` } : {});
  // Se aceito, o script não deve ser executável (armazenado como texto bruto). Se rejeitado, também OK.
  registrar("Campos com payload XSS não quebram o servidor", rXss.status === 200 || rXss.status === 400, `status=${rXss.status}`);

  // 5. Path traversal em fotos e rotas estáticas
  console.log("--- 5. Path traversal ---");
  const rTraversal = await requisicao("/uploads/../../server/index.js");
  const traversalBloqueado = rTraversal.status === 404 || rTraversal.status === 403 || rTraversal.status === 400;
  registrar("Tentativa de path traversal em /uploads é bloqueada", traversalBloqueado, `status=${rTraversal.status}`);

  // 6. Upload de arquivo não-imagem
  console.log("--- 6. Upload de arquivo não-imagem ---");
  const boundary = "----FerragemBoundary";
  const corpo = `--${boundary}\r\nContent-Disposition: form-data; name="foto"; filename="malware.js"\r\nContent-Type: application/javascript\r\n\r\nalert(1)\r\n--${boundary}--\r\n`;
  const rUpload = await requisicao("/fotos", "POST", corpo, token ? {
    Authorization: `Bearer ${token}`,
    "Content-Type": `multipart/form-data; boundary=${boundary}`,
  } : {});
  const uploadRecusado = rUpload.status === 400 || rUpload.status === 415 || rUpload.status === 401 || rUpload.status === 403;
  registrar("Upload de arquivo não-imagem é recusado", uploadRecusado, `status=${rUpload.status}`);

  // 7. Resumo
  console.log("");
  console.log(`=== Resultado: ${sucessos} aprovados, ${falhas} falhas ===`);
  if (falhas > 0) {
    console.log("ATENÇÃO: algumas simulações não foram bloqueadas como esperado. Revisar endpoint envolvido.");
    process.exit(1);
  } else {
    console.log("O servidor resistiu a todos os vetores de ataque simulados.");
  }
}

main().catch(erro => {
  console.error("ERRO:", erro.message);
  process.exit(1);
});
