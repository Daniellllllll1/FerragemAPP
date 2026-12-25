import { FORMATO, vitrine } from "./cofre.js";
import { lerBackup, vazio } from "./modelo.js";

// A ativação substitui o JSON v2 pela versão cifrada em uma única escrita.
// Não criar uma segunda cópia legível nem alterar o anexo ou a chave v1.
export const CHAVE = "ferragem-app-v2";
export const APARENCIA = "ferragem-aparencia-v2";
export const PRIVACIDADE = "ferragem-ocultar-v2";

export function abrirBanco(obter = () => window.localStorage) {
  let storage;
  let bruto = null;
  let pacote = null;
  let tipo = "novo";
  let publica = vazio();
  let erro = "";
  try {
    storage = obter();
    bruto = storage.getItem(CHAVE);
    if (bruto !== null) {
      const objeto = JSON.parse(bruto.replace(/^\uFEFF/, ""));
      if (objeto?.formato === FORMATO) {
        publica = vitrine(objeto);
        pacote = objeto;
        tipo = "cofre";
      } else {
        if (objeto?.formato) throw new Error();
        lerBackup(bruto);
        tipo = "anterior";
      }
    }
  } catch {
    tipo = "erro";
    erro = bruto === null
      ? "Este navegador bloqueou o armazenamento local. Permita salvar dados neste dispositivo e tente novamente."
      : "Não conseguimos ler a caderneta salva. As gravações estão bloqueadas para preservar o conteúdo original.";
  }
  return {
    get tipo() { return tipo; },
    get pacote() { return pacote; },
    get publica() { return publica; },
    get bruto() { return bruto; },
    erro,
    atual() {
      try { return storage.getItem(CHAVE) === bruto; } catch { return false; }
    },
    async salvar(cofre, autorizado = () => true) {
      if (erro) throw new Error(erro);
      if (cofre?.formato !== FORMATO) throw new Error("A gravação exige a caderneta protegida.");
      const proxima = vitrine(cofre);
      const json = JSON.stringify(cofre);
      const gravar = () => {
        if (!autorizado()) throw new Error("A sessão terminou. Confira a ficha antes de tentar novamente.");
        if (storage.getItem(CHAVE) !== bruto) {
          throw new Error("A caderneta mudou em outra aba. Abra o painel novamente e confira os dados.");
        }
        try {
          storage.setItem(CHAVE, json);
        } catch {
          throw new Error("Não foi possível salvar. Confira o espaço disponível e a permissão de armazenamento do navegador.");
        }
        bruto = json;
        pacote = cofre;
        publica = proxima;
        tipo = "cofre";
      };
      if (globalThis.window?.navigator.locks?.request) return navigator.locks.request(CHAVE, gravar);
      gravar();
    },
  };
}

export function preferencia(chave, padrao) {
  try { return localStorage.getItem(chave) ?? padrao; }
  catch { return padrao; }
}

export function guardarPreferencia(chave, valor) {
  try {
    localStorage.setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}
