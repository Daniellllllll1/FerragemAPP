// Servidor de nuvem da Ferragem v3 — sincronização, fotos, auditoria, push e WebSocket.
// Requer Node.js >= 22. Variáveis em .env: PORTA, SENHA_LOJA, URL_FRONTEND.
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { createServer } from "http";
import { WebSocketServer } from "ws";
import { createHash } from "crypto";
import { readFile, writeFile, mkdir, stat, unlink } from "fs/promises";
import { join, extname } from "path";

const PORTA = Number(process.env.PORTA || 3333);
const SENHA_LOJA = process.env.SENHA_LOJA;
const URL_FRONTEND = process.env.URL_FRONTEND || "*";
const RAIZ = process.cwd();
const DIR_DADOS = join(RAIZ, "data");
const ARQUIVO_BANCO = join(DIR_DADOS, "banco.json");
const DIR_FOTOS = join(RAIZ, "uploads");
const LIMITE_FOTO = 15 * 1024 * 1024;

if (!SENHA_LOJA || SENHA_LOJA === "sua-senha-forte-aqui") {
  console.error("ERRO: defina SENHA_LOJA no .env antes de iniciar o servidor.");
  process.exit(1);
}

const hash = texto => createHash("sha256").update(texto).digest("hex");
const hashSenha = senha => hash(senha);
const TOKEN_CHAVE = hashSenha(SENHA_LOJA);

let banco = null;
let salvando = false;
const clientesWs = new Map(); // ws -> { token, tipo, lojaHash }

async function garantirDiretorios() {
  await mkdir(DIR_DADOS, { recursive: true });
  await mkdir(DIR_FOTOS, { recursive: true });
}

async function lerBanco() {
  try {
    await stat(ARQUIVO_BANCO);
    const texto = await readFile(ARQUIVO_BANCO, "utf8");
    return JSON.parse(texto || "{}");
  } catch {
    return { versao: 1, lojas: {}, fotos: {}, pushInscritos: [] };
  }
}

async function salvarBanco(novo) {
  if (salvando) return;
  salvando = true;
  try {
    banco = novo;
    const texto = JSON.stringify(novo, null, 2);
    await writeFile(ARQUIVO_BANCO + ".tmp", texto, "utf8");
    await writeFile(ARQUIVO_BANCO, texto, "utf8");
    try { await unlink(ARQUIVO_BANCO + ".tmp"); } catch { /* ok */ }
  } finally {
    salvando = false;
  }
}

async function inicializar() {
  await garantirDiretorios();
  banco = await lerBanco();
  if (!banco.lojas) banco.lojas = {};
  if (!banco.fotos) banco.fotos = {};
  if (!banco.pushInscritos) banco.pushInscritos = [];
  await salvarBanco(banco);
  console.log(`Banco de nuvem inicializado (${Object.keys(banco.lojas).length} lojas).`);
}

function obterLoja(token) {
  if (!token) return null;
  const chave = hash(token);
  return banco.lojas[chave] ?? null;
}

function autenticar(req, res, next) {
  const header = req.headers.authorization || "";
  const partes = header.split(" ");
  if (partes.length !== 2 || partes[0] !== "Bearer") {
    return res.status(401).json({ ok: false, erro: "Token da loja não informado." });
  }
  const loja = obterLoja(partes[1]);
  if (!loja) return res.status(403).json({ ok: false, erro: "Token inválido." });
  req.loja = loja;
  req.token = partes[1];
  req.lojaHash = hash(partes[1]);
  next();
}

function somenteDono(req, res, next) {
  if (req.loja.tipo !== "dono") {
    return res.status(403).json({ ok: false, erro: "Apenas o dono pode executar esta ação." });
  }
  next();
}

// ---------------------------------------------------------------------------
// Aplicação Express
// ---------------------------------------------------------------------------
const app = express();
app.use(helmet());
app.use(cors({ origin: URL_FRONTEND, credentials: true }));
app.use(express.json({ limit: "2mb" }));

const limiteGeral = rateLimit({ windowMs: 60 * 1000, max: 120, message: "Muitas requisições. Tente novamente em 1 minuto." });
const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: "Muitas tentativas de login. Tente novamente em 15 minutos." });
app.use(limiteGeral);

// Arquivos de fotos enviados
app.use("/uploads", express.static(DIR_FOTOS));

// ---------------------------------------------------------------------------
// Rotas públicas
// ---------------------------------------------------------------------------
app.get("/status", (_req, res) => {
  res.json({ ok: true, online: true, servico: "ferragem-nuvem", versao: 3, hora: new Date().toISOString() });
});

app.post("/login", limiteLogin, async (req, res) => {
  try {
    const { senha } = req.body || {};
    if (!senha || senha !== SENHA_LOJA) {
      return res.status(401).json({ ok: false, erro: "Senha da loja incorreta." });
    }
    let loja = banco.lojas[TOKEN_CHAVE];
    if (!loja) {
      loja = {
        senhaHash: hashSenha(SENHA_LOJA),
        tipo: "dono",
        dados: { clientes: [], lanc: [], prod: [], promo: [] },
        versao: 0,
        atualizadoEm: new Date().toISOString(),
        fotos: [],
        auditoria: [],
        usuarios: {},
      };
      banco.lojas[TOKEN_CHAVE] = loja;
      await salvarBanco(banco);
    }
    res.json({ ok: true, dados: { token: SENHA_LOJA, tipo: "dono", lojaHash: TOKEN_CHAVE } });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao fazer login." });
  }
});

app.post("/usuarios", autenticar, somenteDono, async (req, res) => {
  try {
    const { senha, nome } = req.body || {};
    if (!senha || !nome) return res.status(400).json({ ok: false, erro: "Informe senha e nome do atendente." });
    const chave = hash(senha);
    banco.lojas[req.lojaHash].usuarios[chave] = { tipo: "atendente", nome, criadoEm: new Date().toISOString() };
    await salvarBanco(banco);
    res.json({ ok: true, dados: { token: senha, tipo: "atendente", nome, lojaHash: req.lojaHash } });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao cadastrar atendente." });
  }
});

// ---------------------------------------------------------------------------
// Rotas autenticadas
// ---------------------------------------------------------------------------
app.get("/sincronizar", autenticar, async (req, res) => {
  try {
    const desde = Number(req.query.desde || 0);
    const loja = req.loja;
    res.json({
      ok: true,
      dados: {
        clientes: loja.dados.clientes,
        lanc: loja.dados.lanc,
        prod: loja.dados.prod,
        promo: loja.dados.promo,
        versao: loja.versao,
        atualizadoEm: loja.atualizadoEm,
        fotos: loja.fotos,
      },
    });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao baixar dados da nuvem." });
  }
});

app.post("/sincronizar", autenticar, async (req, res) => {
  try {
    const corpo = req.body || {};
    const loja = req.loja;
    const enviados = corpo.dados || corpo;
    if (!enviados || !Array.isArray(enviados.clientes) || !Array.isArray(enviados.lanc)
      || !Array.isArray(enviados.prod) || !Array.isArray(enviados.promo)) {
      return res.status(400).json({ ok: false, erro: "Payload de sincronização inválido." });
    }
    loja.dados = {
      clientes: enviados.clientes,
      lanc: enviados.lanc,
      prod: enviados.prod,
      promo: enviados.promo,
    };
    loja.versao = Number(enviados.versao || loja.versao) + 1;
    loja.atualizadoEm = new Date().toISOString();
    await salvarBanco(banco);

    // Broadcast via WebSocket para clientes da mesma loja
    const mensagem = JSON.stringify({ tipo: "sincronizado", lojaHash: req.lojaHash, versao: loja.versao, hora: loja.atualizadoEm });
    for (const [ws, info] of clientesWs) {
      if (info.lojaHash === req.lojaHash && ws.readyState === 1) ws.send(mensagem);
    }

    res.json({ ok: true, dados: { versao: loja.versao, atualizadoEm: loja.atualizadoEm } });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao enviar dados para a nuvem." });
  }
});

// Upload de foto
const storage = multer.diskStorage({
  destination: DIR_FOTOS,
  filename: (_req, arquivo, cb) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    cb(null, `${id}${extname(arquivo.originalname).toLowerCase()}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: LIMITE_FOTO },
  fileFilter: (_req, arquivo, cb) => {
    const permitido = /^image\/(jpeg|jpg|png|webp)$/i.test(arquivo.mimetype);
    cb(permitido ? null : new Error("Apenas imagens JPG, PNG ou WebP."), permitido);
  },
});
app.post("/fotos", autenticar, upload.single("foto"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ ok: false, erro: "Nenhuma foto enviada." });
    const url = `${req.protocol}://${req.get("host")}/uploads/${req.file.filename}`;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const registro = { id, nome: req.file.originalname, url, enviadoEm: new Date().toISOString(), lojaHash: req.lojaHash };
    req.loja.fotos = req.loja.fotos || [];
    req.loja.fotos.push(registro);
    await salvarBanco(banco);
    res.json({ ok: true, dados: { id, url } });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao enviar foto." });
  }
});

// Tratador de erros do multer (tamanho excedido, tipo inválido, etc.)
app.use((erro, _req, res, _next) => {
  if (erro instanceof multer.MulterError) {
    return res.status(400).json({ ok: false, erro: erro.message || "Falha no envio do arquivo." });
  }
  if (erro) {
    return res.status(400).json({ ok: false, erro: erro.message || "Falha no envio do arquivo." });
  }
  res.status(500).json({ ok: false, erro: "Erro inesperado." });
});

// Consultas rápidas por lista
app.get("/clientes", autenticar, (_req, res) => res.json({ ok: true, dados: req.loja.dados.clientes }));
app.get("/lancamentos", autenticar, (_req, res) => res.json({ ok: true, dados: req.loja.dados.lanc }));
app.get("/produtos", autenticar, (_req, res) => res.json({ ok: true, dados: req.loja.dados.prod }));
app.get("/promocoes", autenticar, (_req, res) => res.json({ ok: true, dados: req.loja.dados.promo }));

// Registros de auditoria: quem editou qual ficha e quando
app.post("/auditoria", autenticar, async (req, res) => {
  try {
    const { acao, alvo, idAlvo, detalhes } = req.body || {};
    if (!acao || !alvo) return res.status(400).json({ ok: false, erro: "Informe acao e alvo." });
    const evento = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      lojaHash: req.lojaHash,
      tipo: req.loja.tipo,
      usuario: req.loja.tipo === "atendente" ? (banco.lojas[req.lojaHash].usuarios[req.lojaHash]?.nome ?? "atendente") : "dono",
      acao,
      alvo,
      idAlvo: idAlvo ?? null,
      detalhes: detalhes ?? null,
      quando: new Date().toISOString(),
    };
    req.loja.auditoria = req.loja.auditoria || [];
    req.loja.auditoria.push(evento);
    // mantém apenas os últimos 1000 eventos por loja
    if (req.loja.auditoria.length > 1000) req.loja.auditoria = req.loja.auditoria.slice(-1000);
    await salvarBanco(banco);
    res.json({ ok: true, dados: evento });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao registrar auditoria." });
  }
});

app.get("/auditoria", autenticar, (_req, res) => {
  const limite = Number(_req.query.limite || 100);
  const eventos = (_req.loja.auditoria || []).slice().reverse().slice(0, limite);
  res.json({ ok: true, dados: eventos });
});

// Backup completo da loja
app.get("/backup", autenticar, (_req, res) => {
  res.json({ ok: true, dados: { lojaHash: _req.lojaHash, tipo: _req.loja.tipo, dados: _req.loja.dados, fotos: _req.loja.fotos, auditoria: _req.loja.auditoria, atualizadoEm: _req.loja.atualizadoEm } });
});

// ---------------------------------------------------------------------------
// Notificações push (registro de inscritos; envio via WebSocket para online)
//
app.post("/push/inscrever", autenticar, async (req, res) => {
  try {
    const { endpoint, keys } = req.body || {};
    if (!endpoint) return res.status(400).json({ ok: false, erro: "Endpoint da push não informado." });
    const inscrito = { endpoint, keys: keys ?? {}, lojaHash: req.lojaHash, inscritoEm: new Date().toISOString() };
    const ja = banco.pushInscritos.find(i => i.endpoint === endpoint && i.lojaHash === req.lojaHash);
    if (!ja) banco.pushInscritos.push(inscrito);
    await salvarBanco(banco);
    res.json({ ok: true, dados: { inscritos: banco.pushInscritos.filter(i => i.lojaHash === req.lojaHash).length } });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao inscrever push." });
  }
});

app.get("/push/inscritos", autenticar, somenteDono, (_req, res) => {
  const inscritos = banco.pushInscritos.filter(i => i.lojaHash === _req.lojaHash);
  res.json({ ok: true, dados: inscritos });
});

// Dispara notificação de nova promoção/pagamento para clientes conectados por WebSocket
app.post("/push/notificar", autenticar, somenteDono, async (req, res) => {
  try {
    const { tipo, titulo, corpo } = req.body || {};
    const mensagem = JSON.stringify({ tipo: "push", push: { tipo, titulo, corpo, quando: new Date().toISOString() } });
    let enviados = 0;
    for (const [ws, info] of clientesWs) {
      if (info.lojaHash === req.lojaHash && ws.readyState === 1) {
        ws.send(mensagem);
        enviados++;
      }
    }
    res.json({ ok: true, dados: { entregues: enviados } });
  } catch (erro) {
    res.status(500).json({ ok: false, erro: "Falha ao notificar." });
  }
});

// ---------------------------------------------------------------------------
// Servidor HTTP + WebSocket (sincronização em tempo real)
//
const servidorHttp = createServer(app);
const wss = new WebSocketServer({ server: servidorHttp, path: "/sincronizar-ws" });

wss.on("connection", (ws, requisicao) => {
  const url = new URL(requisicao.url || "", `http://localhost`);
  const token = url.searchParams.get("token");
  const loja = obterLoja(token);
  if (!loja) {
    ws.close(1008, "Token inválido");
    return;
  }
  clientesWs.set(ws, { token, tipo: loja.tipo, lojaHash: hash(token) });
  ws.send(JSON.stringify({ tipo: "conectado", lojaHash: hash(token), versao: loja.versao }));
  ws.on("message", dados => {
    try {
      const msg = JSON.parse(dados.toString());
      if (msg.tipo === "ping") ws.send(JSON.stringify({ tipo: "pong", hora: Date.now() }));
    } catch { /* ignora mensagens malformadas */ }
  });
  ws.on("close", () => clientesWs.delete(ws));
  ws.on("error", () => clientesWs.delete(ws));
});

servidorHttp.listen(PORTA, () => {
  console.log(`Servidor Ferragem v3 ouvindo na porta ${PORTA}`);
  console.log(`Painel: http://localhost:${PORTA} | WebSocket: ws://localhost:${PORTA}/sincronizar-ws`);
});

inicializar().catch(erro => {
  console.error("Falha ao iniciar o servidor:", erro);
  process.exit(1);
});

// Tratamento de erros não capturados
process.on("uncaughtException", erro => {
  console.error("Exceção não capturada:", erro);
});
process.on("unhandledRejection", erro => {
  console.error("Promessa rejeitada não tratada:", erro);
});
