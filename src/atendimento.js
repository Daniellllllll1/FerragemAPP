import { autenticarCliente, criarAcesso } from "./cofre.js";
import { aceitarCompra, emitir, prepararLancamento } from "./comprovantes.js";
import { exemplos } from "./exemplos.js";
import { ErroCampo } from "./formularios.js";
import { atualizar, chaveCodigo, hoje, indice, vazio } from "./modelo.js";
import { comTentativa, parAssinatura, SENHA_EXEMPLO, validarSenha } from "./seguranca.js";

export async function iniciarExemplos() {
  const dados = exemplos();
  const loja = { nome: "Ferragem de exemplo", local: "Balcão de demonstração", ...await parAssinatura() };
  const marina = dados.clientes.find(c => c.codigo === "4821");
  marina.acesso = await criarAcesso(marina, SENHA_EXEMPLO, loja.publica, "exemplo");
  return { dados, loja, exemplo: true };
}

export async function consultarExemplo({ dados, loja }, codigo, senha) {
  const c = dados.clientes.find(c => chaveCodigo(c.codigo) === chaveCodigo(codigo));
  if (!c?.acesso) throw new Error("Código ou senha incorretos. Para o exemplo de Marina, use a dica abaixo.");
  await autenticarCliente(c.acesso.entrada, senha, c.id, loja.publica);
  const cliente = { id: c.id, codigo: c.codigo, nome: c.nome, tel: "" };
  return {
    dados: { ...vazio(), promo: dados.promo, clientes: [cliente], lanc: dados.lanc.filter(l => l.clienteId === c.id) },
    historico: c.acesso.historico, entrada: c.acesso.entrada, emissor: loja.publica,
  };
}

export function exigirMarca(form, nome, mensagem) {
  if (!form.elements[nome]?.checked) throw new ErroCampo(nome, mensagem);
}

export function lerNovaSenha(form, papel, codigo) {
  const senha = form.elements.novaSenha.value;
  try { validarSenha(senha, papel, codigo); } catch (erro) {
    throw new ErroCampo("novaSenha", erro.message);
  }
  if (senha !== form.elements.repetirSenha.value) throw new ErroCampo("repetirSenha", "As duas senhas precisam ser iguais.");
  return senha;
}

export function lerSegredo(form, nome) {
  const campo = form.elements[nome];
  const senha = campo.value;
  campo.value = "";
  if (!senha) throw new ErroCampo(nome, nome === "chave" ? "Informe a chave de recuperação." : "Digite a senha para continuar.");
  return senha;
}

export function podeRestaurar(dados) {
  if (dados.lanc.length || dados.clientes.some(c => c.acesso)) {
    throw new Error("Esta caderneta já tem lançamentos ou acessos ativos. Restaure a cópia em outro perfil vazio do navegador para preservar o histórico.");
  }
}

// Não manter a ficha inteira, o telefone de um cliente existente, nem chaves da
// loja durante a entrega. O acesso anterior só fornece a entrada cifrada e o
// histórico de chaves públicas para a futura troca de senha.
export function prepararEntrega(evento, cliente, loja, antes, item, consulta, responsavel = "") {
  const { id, nome, codigo, tel } = cliente;
  const acesso = cliente.acesso ?? consulta;
  return {
    evento, cliente: { id, nome, codigo, ...(evento === "cadastro" ? { tel } : {}) },
    loja: { nome: loja?.nome, local: loja?.local, publica: loja?.publica ?? consulta?.emissor },
    entrada: acesso?.entrada, historico: acesso?.historico ?? [], antes, item, responsavel,
  };
}

function autenticarEntrega(entrega, senha, demo) {
  const conferir = () => autenticarCliente(entrega.entrada, senha, entrega.cliente.id, entrega.loja.publica);
  return demo ? conferir() : comTentativa("cliente", conferir);
}

export async function definirSenhaPessoal(entrega, form, demo) {
  const { cliente, evento, loja, historico } = entrega;
  const nova = lerNovaSenha(form, "cliente", cliente.codigo);
  if (evento === "troca") {
    const atual = lerSegredo(form, "senhaCliente");
    await autenticarEntrega(entrega, atual, demo);
    if (nova.normalize("NFC") === atual.normalize("NFC")) throw new ErroCampo("novaSenha", "Escolha uma senha diferente da atual.");
  }
  const acesso = await criarAcesso({ ...cliente, acesso: { historico } }, nova, loja.publica,
    evento === "cadastro" ? "ativacao" : evento, entrega.responsavel);
  return { ...entrega, acesso };
}

export async function colherAssinatura(entrega, form, quadro, demo) {
  const assinatura = quadro.imagem();
  exigirMarca(form, "aceite", "Leia e confirme o aceite da compra para assinar.");
  const chave = await autenticarEntrega(entrega, lerSegredo(form, "senhaCliente"), demo);
  if (entrega.item.data !== hoje()) throw new Error("O dia mudou. Cancele e confira a compra novamente.");
  const item = prepararLancamento({ ...entrega.item, ...entrega, assinatura });
  return { ...entrega, item: await aceitarCompra(item, chave) };
}

export async function concluirEntrega(painel, entrega) {
  const { loja, dados } = painel;
  const { evento, cliente, acesso, item } = entrega;
  const ficha = dados.clientes.find(c => c.id === cliente.id);
  if (loja.publica !== entrega.loja.publica || (evento === "cadastro" ? !!ficha
    : !ficha || ficha.codigo !== cliente.codigo || ficha.nome !== cliente.nome
      || ficha.acesso?.entrada.sal !== entrega.entrada?.sal)) {
    throw new Error("A ficha mudou. Cancele e confira o cadastro antes de continuar.");
  }
  if (evento === "compra") return { ...painel, dados: await emitir(dados, item, loja) };
  if (!acesso || !["ativacao", "cadastro", "troca", "redefinicao"].includes(evento)) throw new Error("Falta criar a senha do titular.");
  return { ...painel, dados: atualizar(dados, "clientes", { ...(ficha ?? cliente), acesso }) };
}

export function prepararRecebimento(detalhes, form) {
  const responsavel = form.elements.responsavel.value.trim();
  if (!responsavel) throw new ErroCampo("responsavel", "Informe o nome de quem recebeu pela loja.");
  exigirMarca(form, "aceite", "Confirme que o valor já foi recebido pela loja.");
  if (detalhes.item.data !== hoje()) throw new Error("O dia mudou. Cancele e confira o pagamento novamente.");
  return prepararLancamento({ ...detalhes.item, ...detalhes, responsavel });
}

export function prepararEstorno({ dados, loja }, original, form) {
  const desc = form.elements.desc.value.trim();
  const responsavel = form.elements.responsavel.value.trim();
  if (!desc) throw new ErroCampo("desc", "Descreva o motivo do estorno.");
  if (!responsavel) throw new ErroCampo("responsavel", "Informe a pessoa responsável pelo estorno.");
  exigirMarca(form, "aceite", "Confirme o estorno do lançamento indicado.");
  const cliente = dados.clientes.find(c => c.id === original.clienteId);
  const antes = indice(dados).contas.get(cliente.id).saldo;
  return prepararLancamento({ tipo: "estorno", original, desc, responsavel, antes, cliente, loja });
}
