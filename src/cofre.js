import { conferirHistorico } from "./comprovantes.js";
import { chaveCodigo, validar, vazio } from "./modelo.js";
import {
  abrirSenha, aleatorio, assinar, cifrar, criarProtecao, decifrar, parAssinatura, recuperar, resumo,
  selarSenha, SENHA_EXEMPLO, validarSenha, verificar,
} from "./seguranca.js";

export const FORMATO = "Ferragem/cofre/3";
export const COPIA = "Ferragem/backup/3";
const falhaIntegridade = "A integridade da caderneta não pôde ser confirmada. Preserve o arquivo e confira o backup.";
const falhaCliente = "Código ou senha incorretos. Se ainda não tem senha, procure o balcão.";

export function identificarLoja({ nome, local }) {
  if (typeof nome !== "string" || !nome.trim() || nome.length > 120) throw new Error("Informe o nome da loja.");
  if (typeof local !== "string" || !local.trim() || local.length > 160) throw new Error("Informe o local de atendimento.");
  return { nome: nome.trim(), local: local.trim() };
}

export async function criarCofre(dados, loja, senha) {
  const ident = identificarLoja(loja);
  const { protecao, recuperacao } = await criarProtecao(senha);
  const emissor = { ...ident, ...await parAssinatura() };
  return { sessao: { protecao, dados: validar(dados), loja: emissor }, recuperacao };
}

export async function trocarProtecao(sessao, novaSenha) {
  const { protecao, recuperacao } = await criarProtecao(novaSenha);
  return { sessao: { ...sessao, protecao }, recuperacao };
}

// A chave de leitura também fica protegida pelo painel para a loja atualizar o
// extrato. Só a senha do cliente abre a chave privada que aceita novas compras.
export async function criarAcesso(cliente, senha, emissor, evento = "ativacao", responsavel = "") {
  if (evento !== "exemplo" || senha !== SENHA_EXEMPLO) validarSenha(senha, "cliente", cliente.codigo);
  if (evento === "redefinicao" && !responsavel.trim()) throw new Error("Identifique quem conferiu o titular no balcão.");
  const par = await parAssinatura();
  const leitura = aleatorio();
  const entrada = await selarSenha(senha, { ...par, leitura, emissor, id: cliente.id }, "titular");
  const anterior = cliente.acesso?.historico ?? [];
  const historico = [...anterior, {
    evento, quando: new Date().toISOString(), publica: par.publica,
    ...(evento === "redefinicao" ? { responsavel: responsavel.trim() } : {}),
  }];
  return { entrada, leitura, historico };
}

function validarAcesso(acesso) {
  if (!acesso?.entrada?.sal || !acesso.entrada.caixa?.dados || !acesso.leitura
    || !Array.isArray(acesso.historico) || !acesso.historico.length
    || !acesso.historico.every(h => h.publica && Number.isFinite(Date.parse(h.quando))
      && ["ativacao", "troca", "redefinicao"].includes(h.evento)
      && (h.evento !== "redefinicao" || (typeof h.responsavel === "string" && h.responsavel.trim())))) {
    throw new Error(falhaIntegridade);
  }
}

export async function autenticarCliente(entrada, senha, id, emissor) {
  try {
    const chave = await abrirSenha(entrada, senha, "titular");
    if (chave.id !== id || chave.emissor !== emissor) throw new Error();
    return chave;
  } catch {
    throw new Error(falhaCliente);
  }
}

const referencia = (sal, codigo) => resumo(["consulta/3", sal, chaveCodigo(codigo)]);
const contextoPainel = ({ trava, resgate, publico }) => resumo([FORMATO, trava, resgate, publico]);

// Uma ficha habilitada tem uma única cópia dos lançamentos, cifrada com uma
// chave própria. O painel guarda a ordem global, telefones, produtos e os
// registros de quem ainda não ativou a consulta. Promoções são públicas.
export async function lacrar({ protecao, loja, dados: base }) {
  const dados = validar(base, true);
  const { chave, trava, resgate } = protecao;
  const contas = [];
  const porCliente = new Map(dados.clientes.filter(c => c.acesso).map(c => [c.id, []]));
  const antigos = [];
  for (const l of dados.lanc) (porCliente.get(l.clienteId) ?? antigos).push(l);
  for (const c of dados.clientes) {
    if (!c.acesso) continue;
    validarAcesso(c.acesso);
    const { leitura, entrada, historico } = c.acesso;
    const ref = await referencia(trava.sal, c.codigo);
    const ficha = {
      cliente: { id: c.id, nome: c.nome, codigo: c.codigo, tel: "" },
      lanc: porCliente.get(c.id), historico,
    };
    const selo = await assinar(loja.privada, ["extrato/3", ref, ficha]);
    const extrato = await cifrar(leitura, { ficha, selo }, ["extrato/3", ref]);
    contas.push({ ref, entrada, extrato });
  }
  const publico = { promo: dados.promo, contas };
  const painel = { loja, clientes: dados.clientes, prod: dados.prod, antigos, ordem: dados.lanc.map(l => l.id) };
  const contexto = await contextoPainel({ trava, resgate, publico });
  const reservado = await cifrar(chave, painel, contexto);
  return { formato: FORMATO, trava, resgate, publico, reservado };
}

export function vitrine(pacote) {
  if (!pacote) return vazio();
  if (pacote.formato !== FORMATO || !Array.isArray(pacote.publico?.contas) || !Array.isArray(pacote.publico.promo)
    || !pacote.trava?.sal || !pacote.trava.caixa?.dados || !pacote.resgate?.dados || !pacote.reservado?.dados) {
    throw new Error(falhaIntegridade);
  }
  return validar({ ...vazio(), promo: pacote.publico.promo });
}

async function lerExtrato(conta, chave, emissor) {
  const { ficha, selo } = await decifrar(chave, conta.extrato, ["extrato/3", conta.ref]);
  if (!await verificar(emissor, ["extrato/3", conta.ref, ficha], selo)) throw new Error(falhaIntegridade);
  return ficha;
}

export async function abrirConta(pacote, codigo, senha) {
  try {
    const publico = vitrine(pacote);
    const ref = await referencia(pacote.trava.sal, codigo);
    const conta = pacote.publico.contas.find(item => item.ref === ref);
    // Para um código ausente, fazer o mesmo trabalho de derivação sem abrir o painel.
    const chave = await abrirSenha(conta?.entrada ?? pacote.trava, senha, "titular");
    if (!conta) throw new Error();
    const { cliente, lanc, historico } = await lerExtrato(conta, chave.leitura, chave.emissor);
    if (cliente.id !== chave.id || chaveCodigo(cliente.codigo) !== chaveCodigo(codigo)
      || historico.at(-1).publica !== chave.publica) throw new Error();
    const dados = await conferirHistorico({ ...publico, clientes: [cliente], lanc }, chave.emissor, historico);
    return { dados, historico, entrada: conta.entrada, emissor: chave.emissor };
  } catch {
    throw new Error(falhaCliente);
  }
}

export async function conferirSenhaLoja(pacote, senha) {
  try {
    return await abrirSenha(pacote.trava, senha, "painel");
  } catch {
    throw new Error("Senha da loja incorreta ou caderneta inválida.");
  }
}

export async function abrirComChave(pacote, chave) {
  try {
    const { promo } = vitrine(pacote);
    const painel = await decifrar(chave, pacote.reservado, await contextoPainel(pacote));
    const { loja, clientes, prod, antigos, ordem } = painel;
    identificarLoja(loja);
    const contas = new Map(pacote.publico.contas.map(c => [c.ref, c]));
    const registros = new Map(antigos.map(l => [l.id, l]));
    for (const c of clientes) {
      if (!c.acesso) continue;
      validarAcesso(c.acesso);
      const ref = await referencia(pacote.trava.sal, c.codigo);
      const ficha = await lerExtrato(contas.get(ref), c.acesso.leitura, loja.publica);
      if (ficha.cliente.id !== c.id || ficha.cliente.nome !== c.nome || ficha.cliente.codigo !== c.codigo) throw new Error();
      for (const l of ficha.lanc) {
        if (l.clienteId !== c.id || registros.has(l.id)) throw new Error();
        registros.set(l.id, l);
      }
      contas.delete(ref);
    }
    if (contas.size || registros.size !== ordem.length) throw new Error();
    const lanc = ordem.map(id => registros.get(id));
    const dados = await conferirHistorico({ clientes, prod, promo, lanc }, loja.publica);
    return { dados, loja, protecao: { chave, trava: pacote.trava, resgate: pacote.resgate } };
  } catch {
    throw new Error(falhaIntegridade);
  }
}

export async function abrirCofre(pacote, senha, porRecuperacao = false) {
  if (!porRecuperacao) return abrirComChave(pacote, await conferirSenhaLoja(pacote, senha));
  let chave;
  try { chave = await recuperar(pacote.resgate, senha); } catch {
    throw new Error("A chave de recuperação não confere com esta caderneta.");
  }
  return abrirComChave(pacote, chave);
}

export async function criarCopia({ dados, loja }, senha) {
  const conteudo = await selarSenha(senha, { dados, loja }, "backup");
  return { formato: COPIA, conteudo };
}

export async function abrirCopia(copia, senha) {
  try {
    if (copia.formato !== COPIA) throw new Error();
    const { dados: base, loja } = await abrirSenha(copia.conteudo, senha, "backup");
    identificarLoja(loja);
    // Verificar se a cópia contém o par emissor necessário para novos recibos.
    const teste = aleatorio();
    if (!await verificar(loja.publica, teste, await assinar(loja.privada, teste))) throw new Error();
    const dados = await conferirHistorico(base, loja.publica);
    for (const c of dados.clientes) if (c.acesso) validarAcesso(c.acesso);
    return { dados, loja };
  } catch {
    throw new Error("Senha da cópia incorreta ou arquivo alterado. Os dados atuais foram mantidos.");
  }
}

// Somente para cópias que já passaram por abrirCopia. O sal, a recuperação e a
// senha do painel podem mudar sem alterar o conteúdo de um backup da loja.
export function compararCopia(atual, copia) {
  if (atual.loja.publica !== copia.loja.publica) return { situacao: "outra" };
  if (atual.loja.nome === copia.loja.nome && atual.loja.local === copia.loja.local
    && JSON.stringify(atual.dados) === JSON.stringify(copia.dados)) return { situacao: "igual" };
  const selos = new Set(copia.dados.lanc.map(l => l.comprovante?.selo));
  const faltam = atual.dados.lanc.filter(l => l.comprovante && !selos.has(l.comprovante.selo)).length;
  return { situacao: "diferente", faltam };
}
