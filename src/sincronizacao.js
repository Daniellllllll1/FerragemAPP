// Sincronização automática com o servidor de nuvem (Ferragem v3).
// Funciona offline-first: grava primeiro no navegador e depois sobe para a
// nuvem quando houver conexão. Suporta login da loja, pull (baixa da nuvem),
// push (envia para a nuvem) e upload de fotos. Autenticado por token da loja.

const CHAVE_TOKEN = "ferragem-token-v3";
const CHAVE_TIPO = "ferragem-tipo-v3";
const CHAVE_URL = "ferragem-url-v3";
const CHAVE_ULTIMO_SYNC = "ferragem-sync-v3";

let urlServidor = "";
let token = null;
let tipo = null; // "dono" | "atendente"
let sincronizando = false;
let ultimaSincronizacao = 0;
let listeners = [];

function lerPreferencia(chave) {
  try { return localStorage.getItem(chave); } catch { return null; }
}
function guardarPreferencia(chave, valor) {
  try { localStorage.setItem(chave, valor); return true; } catch { return false; }
}

function configurarServidor(url) {
  urlServidor = url.replace(/\/$/, "");
  guardarPreferencia(CHAVE_URL, urlServidor);
}

function carregarConfiguracao() {
  urlServidor = lerPreferencia(CHAVE_URL) || "";
  token = lerPreferencia(CHAVE_TOKEN) || null;
  tipo = lerPreferencia(CHAVE_TIPO) || null;
}

async function requisicao(caminho, metodo = "GET", corpo = null) {
  if (!urlServidor) throw new Error("Servidor não configurado.");
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (corpo) headers["Content-Type"] = "application/json";
  const resposta = await fetch(`${urlServidor}${caminho}`, {
    method: metodo,
    headers,
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  if (!resposta.ok) throw new Error(`Erro ${resposta.status}: ${resposta.statusText}`);
  return resposta.json();
}

// Login do dono da loja (senha da loja, rota /login)
async function loginDono(senhaLoja) {
  if (!urlServidor) throw new Error("Servidor não configurado.");
  const resposta = await fetch(`${urlServidor}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ senha: senhaLoja }),
  });
  if (!resposta.ok) throw new Error("Senha da loja incorreta.");
  const dados = await resposta.json();
  token = dados.dados.token;
  tipo = "dono";
  guardarPreferencia(CHAVE_TOKEN, token);
  guardarPreferencia(CHAVE_TIPO, tipo);
  return { token, tipo };
}

// Define o token de um atendente já cadastrado (senha do atendente)
function loginAtendente(senhaAtendente) {
  if (!urlServidor) throw new Error("Servidor não configurado.");
  token = senhaAtendente;
  tipo = "atendente";
  guardarPreferencia(CHAVE_TOKEN, token);
  guardarPreferencia(CHAVE_TIPO, tipo);
  return { token, tipo };
}

// Cadastra um novo atendente (requer autenticação de dono)
async function cadastrarAtendente(senha, nome) {
  if (!token) throw new Error("Faça login como dono primeiro.");
  if (tipo !== "dono") throw new Error("Apenas o dono pode cadastrar atendentes.");
  const resposta = await fetch(`${urlServidor}/usuarios`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ senha, nome }),
  });
  if (!resposta.ok) throw new Error(resposta.erro || "Falha ao cadastrar atendente.");
  const dados = await resposta.json();
  return dados.dados;
}

function obterTipo() {
  return tipo;
}

// Push: envia os dados do navegador para a nuvem
async function enviar(dadosLocais) {
  if (!token) throw new Error("Faça login no servidor primeiro.");
  const resposta = await requisicao("/sincronizar", "POST", dadosLocais);
  if (!resposta.ok) throw new Error(resposta.erro || "Falha ao enviar dados.");
  return resposta.dados;
}

// Pull: baixa os dados da nuvem para o navegador
async function puxar(dadosLocais) {
  if (!token) throw new Error("Faça login no servidor primeiro.");
  const desde = dadosLocais.versao || 0;
  const resposta = await requisicao(`/sincronizar?desde=${desde}`, "GET");
  if (!resposta.ok) throw new Error(resposta.erro || "Falha ao sincronizar.");
  return resposta.dados;
}

// Upload de foto para a nuvem
async function enviarFoto(arquivo) {
  if (!token) throw new Error("Faça login no servidor primeiro.");
  const form = new FormData();
  form.append("foto", arquivo);
  const resposta = await fetch(`${urlServidor}/fotos`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!resposta.ok) throw new Error("Falha ao enviar foto.");
  const dados = await resposta.json();
  return dados.dados.url;
}

// Sincronização completa: envia dados locais e depois baixa da nuvem
async function sincronizar(dadosParaEnviar = null) {
  if (sincronizando) return;
  if (!urlServidor || !token) return;
  sincronizando = true;
  try {
    if (dadosParaEnviar) await enviar(dadosParaEnviar);
    const remotos = await puxar(dadosParaEnviar || {});
    ultimaSincronizacao = Date.now();
    guardarPreferencia(CHAVE_ULTIMO_SYNC, String(ultimaSincronizacao));
    notificarListeners(remotos);
    return remotos;
  } finally {
    sincronizando = false;
  }
}

function notificarListeners(dados) {
  for (const cb of listeners) {
    try { cb(dados); } catch { /* ignorar erros de listener */ }
  }
}

function onSincronizacao(callback) {
  listeners.push(callback);
  return () => { listeners = listeners.filter(c => c !== callback); };
}

function estaConfigurado() {
  return Boolean(urlServidor && token);
}

function obterToken() {
  return token;
}

function obterUrlServidor() {
  return urlServidor;
}

function tempoDesdeUltimoSync() {
  return ultimaSincronizacao || 0;
}

export {
  configurarServidor,
  carregarConfiguracao,
  loginDono as login,
  loginDono,
  loginAtendente,
  cadastrarAtendente,
  obterTipo,
  obterToken,
  obterUrlServidor,
  puxar,
  enviar,
  enviarFoto,
  sincronizar,
  onSincronizacao,
  estaConfigurado,
  tempoDesdeUltimoSync,
};
