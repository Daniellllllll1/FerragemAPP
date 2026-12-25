// Criptografia exclusivamente pela Web Crypto do navegador. Os parâmetros são
// fixos para a versão 3: um arquivo recebido não pode diminuir o custo da senha.
const utf8 = new TextEncoder();
const texto = new TextDecoder("utf-8", { fatal: true });
const aes = { name: "AES-GCM", length: 256 };
const curva = { name: "ECDSA", namedCurve: "P-256" };
const algoritmo = { name: "ECDSA", hash: "SHA-256" };
const usos = ["encrypt", "decrypt"];
const serializar = valor => utf8.encode(JSON.stringify(valor));
// Senha de exemplo usada apenas na demonstração (dados fictícios). Nunca é
// credencial ativa nem é gravada no cofre/backup. Validação apenas rejeita
// senhas iguais a este valor para evitar uso da demo em produção.
export const SENHA_EXEMPLO = "Marina na demo";

function bytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

function base64(buffer) {
  const vetor = new Uint8Array(buffer);
  if (vetor.toBase64) return vetor.toBase64();
  let saida = "";
  for (let i = 0; i < vetor.length; i += 8192) {
    saida += String.fromCharCode(...vetor.subarray(i, i + 8192));
  }
  return btoa(saida);
}

function binario(dado, tamanho) {
  if (typeof dado !== "string" || !dado || dado.length > 24 * 1024 * 1024) throw new Error("Conteúdo protegido inválido.");
  const vetor = Uint8Array.fromBase64 ? Uint8Array.fromBase64(dado, { lastChunkHandling: "strict" })
    : Uint8Array.from(atob(dado), c => c.charCodeAt(0));
  if (tamanho && tamanho !== vetor.length) throw new Error("Tamanho inválido.");
  return vetor;
}

export const aleatorio = (n = 32) => base64(bytes(n));
export const resumo = async valor => base64(await crypto.subtle.digest("SHA-256", serializar(valor)));

export function validarSenha(senha, papel, codigo = "") {
  const minimo = papel === "loja" ? 12 : 8;
  if (typeof senha !== "string" || Array.from(senha.trim()).length < minimo || senha.length > 128) {
    throw new Error(`Use de ${minimo} a 128 caracteres. Uma frase longa é uma boa opção.`);
  }
  const simples = senha.trim().normalize("NFKC").toLocaleLowerCase("pt-BR");
  if (simples === codigo.trim().normalize("NFKC").toLocaleLowerCase("pt-BR")
    || simples === SENHA_EXEMPLO.toLowerCase()
    || /^(.)\1+$/u.test(simples) || /^\d+$/.test(simples)
    || ["password", "password123", "qwertyuiop", "12345678a", "senha123", "123456789abc", "abcdefgh"].includes(simples)) {
    throw new Error("Escolha uma frase diferente do código e do exemplo. Senhas só com números não são aceitas.");
  }
}

async function chaveDaSenha(senha, sal) {
  if (typeof senha !== "string" || !senha || senha.length > 128) throw new Error("Confira a senha.");
  const base = await crypto.subtle.importKey("raw", utf8.encode(senha.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({
    name: "PBKDF2", hash: "SHA-256", salt: binario(sal, 16), iterations: 600_000,
  }, base, aes, false, usos);
}

const chaveAES = chave => typeof chave === "string"
  ? crypto.subtle.importKey("raw", binario(chave, 32), aes, false, usos) : chave;

export async function cifrar(chave, conteudo, contexto) {
  const iv = bytes(12);
  const dados = await crypto.subtle.encrypt({
    name: aes.name, iv, additionalData: serializar(contexto), tagLength: 128,
  }, await chaveAES(chave), serializar(conteudo));
  return { iv: base64(iv), dados: base64(dados) };
}

export async function decifrar(chave, caixa, contexto) {
  const buffer = await crypto.subtle.decrypt({
    name: aes.name, iv: binario(caixa.iv, 12), additionalData: serializar(contexto), tagLength: 128,
  }, await chaveAES(chave), binario(caixa.dados));
  return JSON.parse(texto.decode(buffer));
}

export async function selarSenha(senha, conteudo, finalidade) {
  const sal = aleatorio(16);
  const caixa = await cifrar(await chaveDaSenha(senha, sal), conteudo, ["Ferragem", 3, finalidade]);
  return { sal, caixa };
}

export async function abrirSenha(entrada, senha, finalidade) {
  return decifrar(await chaveDaSenha(senha, entrada.sal), entrada.caixa, ["Ferragem", 3, finalidade]);
}

// Uma segunda forma de abrir a chave da loja. O texto apresentado à pessoa
// responsável é aleatório, nunca é anexado ao cofre ou à cópia de segurança.
export async function criarProtecao(senha) {
  validarSenha(senha, "loja");
  const chave = aleatorio();
  const trava = await selarSenha(senha, chave, "painel");
  const segredo = bytes(32);
  const resgate = await cifrar(base64(segredo), chave, "recuperacao-v3");
  const hex = Array.from(segredo, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return { protecao: { chave, trava, resgate }, recuperacao: hex.match(/.{8}/g).join("-") };
}

export async function recuperar(resgate, codigo) {
  const hex = codigo.replace(/[-\s]/g, "");
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error("Confira a chave de recuperação.");
  const segredo = Uint8Array.from(hex.match(/../g), par => Number.parseInt(par, 16));
  return decifrar(base64(segredo), resgate, "recuperacao-v3");
}

export async function parAssinatura() {
  const par = await crypto.subtle.generateKey(curva, true, ["sign", "verify"]);
  const privada = base64(await crypto.subtle.exportKey("pkcs8", par.privateKey));
  const publica = base64(await crypto.subtle.exportKey("spki", par.publicKey));
  return { privada, publica };
}

export async function assinar(privada, conteudo) {
  const chave = await crypto.subtle.importKey("pkcs8", binario(privada), curva, false, ["sign"]);
  return base64(await crypto.subtle.sign(algoritmo, chave, serializar(conteudo)));
}

export async function verificar(publica, conteudo, selo) {
  try {
    const chave = await crypto.subtle.importKey("spki", binario(publica), curva, false, ["verify"]);
    return await crypto.subtle.verify(algoritmo, chave, binario(selo, 64), serializar(conteudo));
  } catch {
    return false;
  }
}

// Pausa local por perfil de uso, inclusive para códigos desconhecidos. Não
// gravar o código consultado. Não substitui limitação no servidor em uso remoto.
const emCurso = new Set();
export async function comTentativa(papel, acao, storage = globalThis.localStorage, agora = Date.now) {
  const chave = `ferragem-tentativas-${papel}`;
  if (emCurso.has(chave)) throw new Error("Aguarde a conferência da senha.");
  let contador;
  try { contador = JSON.parse(storage.getItem(chave) || "null"); } catch { /* ausência de contador */ }
  const falhas = Number.isSafeInteger(contador?.falhas) && contador.falhas > 0 ? contador.falhas : 0;
  const pausa = data => {
    const segundos = Math.max(1, Math.min(300, Math.ceil((data - agora()) / 1000)));
    const erro = new Error(`Muitas tentativas. Aguarde ${segundos} s e tente novamente.`);
    erro.pausa = true;
    return erro;
  };
  if (contador?.ate > agora() && contador.ate <= agora() + 300_000) throw pausa(contador.ate);
  emCurso.add(chave);
  try {
    const resultado = await acao();
    if (falhas) storage.setItem(chave, "{}");
    return resultado;
  } catch (erro) {
    const n = falhas + 1;
    const ate = n < 5 ? 0 : agora() + Math.min(300_000, 30_000 * 2 ** Math.min(n - 5, 4));
    try { storage.setItem(chave, JSON.stringify({ falhas: n, ate })); } catch {
      throw new Error("Não foi possível registrar a tentativa. Confira o espaço e as permissões do navegador.");
    }
    if (ate) throw pausa(ate);
    throw erro;
  } finally {
    emCurso.delete(chave);
  }
}
