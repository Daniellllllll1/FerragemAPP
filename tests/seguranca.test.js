import assert from "node:assert/strict";
import test from "node:test";
import {
  abrirCofre, abrirConta, abrirCopia, criarAcesso, criarCofre, criarCopia, lacrar, trocarProtecao,
} from "../src/cofre.js";
import {
  aceitarCompra, conferirHistorico, emitir, identificarPix, localizarComprovante, prepararLancamento,
} from "../src/comprovantes.js";
import { atualizar, indice, lerBackup, remover, vazio } from "../src/modelo.js";
import { abrirBanco, CHAVE } from "../src/armazenamento.js";
import { prepararEntrega } from "../src/atendimento.js";
import { abrirSenha, comTentativa, SENHA_EXEMPLO, validarSenha } from "../src/seguranca.js";

const loja = { nome: "Loja do exemplo", local: "Porto Alegre, RS" };
const senha = "Chaves e parafusos de teste 73";
const pessoal = "Caixa de teste 24";
const ana = { id: "ana", nome: "Ana Pessoa", tel: "000000000", codigo: "A410" };
const bruno = { id: "bruno", nome: "Bruno Exemplo", tel: "", codigo: "B280" };
const desenho = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAQAAABKfvVzAAAAEElEQVR42mNkYGAAYAIAABAAAf8zOw0AAAAASUVORK5CYII=";

async function amostra() {
  const { sessao, recuperacao } = await criarCofre(vazio(), loja, senha);
  const acesso = await criarAcesso(ana, pessoal, sessao.loja.publica);
  sessao.dados.clientes.push({ ...ana, acesso }, { ...bruno });
  return { sessao, recuperacao };
}

async function comprar(sessao) {
  const cliente = sessao.dados.clientes[0];
  const chave = await abrirSenha(cliente.acesso.entrada, pessoal, "titular");
  const item = prepararLancamento({
    cliente, loja, antes: indice(sessao.dados).contas.get(ana.id).saldo,
    tipo: "compra", valor: 52.1, desc: "Trena e uma broca", assinatura: desenho,
  });
  const assinado = await aceitarCompra(item, chave);
  sessao.dados = await emitir(sessao.dados, assinado, sessao.loja);
  return sessao.dados.lanc.at(-1);
}

test("senhas distintas do código e pausa após tentativas incorretas, sem guardar o que foi digitado", async () => {
  for (const fraca of ["", "curta", "0123456789012345", "aaaaaaaaaaaaaaaa", "              "]) {
    assert.throws(() => validarSenha(fraca, "loja"));
  }
  assert.throws(() => validarSenha(pessoal, "cliente", pessoal));
  assert.throws(() => validarSenha(SENHA_EXEMPLO, "cliente", "4821"));
  assert.doesNotThrow(() => validarSenha(pessoal, "cliente", "0123"));
  const registros = new Map();
  const memoria = {
    getItem: chave => registros.get(chave),
    setItem: (chave, item) => registros.set(chave, item),
  };
  let instante = 100;
  const tentar = (acao, papel = "cliente") => comTentativa(papel, acao, memoria, () => instante);
  const errar = async () => { throw new Error("inválida"); };
  for (let i = 0; i < 5; i++) await assert.rejects(tentar(errar));
  await assert.rejects(tentar(() => true), /Aguarde/);
  assert.equal(await tentar(() => true, "loja"), true);
  instante += 31_000;
  assert.equal(await tentar(() => true), true);
  assert.doesNotMatch(JSON.stringify([...registros]), /inválida/);
});

test("cofre e consulta individual: segredo por pessoa, senha, código e painel independentes", async () => {
  const { sessao } = await amostra();
  const original = await comprar(sessao);
  const pacote = await lacrar(sessao);
  const json = JSON.stringify(pacote);
  for (const segredo of [ana.nome, ana.codigo, bruno.nome, pessoal, senha, original.desc, desenho, sessao.loja.privada]) {
    assert.equal(json.includes(segredo), false);
  }
  const aberto = await abrirCofre(pacote, senha);
  assert.deepEqual(aberto.dados, sessao.dados);
  const titular = await abrirConta(pacote, " a410 ", pessoal);
  assert.equal(titular.dados.clientes.length, 1);
  assert.equal(titular.dados.clientes[0].tel, "");
  assert.equal(titular.dados.clientes[0].acesso, undefined);
  assert.deepEqual(titular.dados.lanc, [original]);
  assert.equal(JSON.stringify(titular).includes(sessao.loja.privada), false);
  await assert.rejects(abrirCofre(pacote, pessoal));
  for (const [codigo, tentativa] of [[ana.codigo, ""], [ana.codigo, senha], [bruno.codigo, pessoal], ["inexistente", pessoal]]) {
    await assert.rejects(abrirConta(pacote, codigo, tentativa), /Código ou senha/);
  }
  const alterado = structuredClone(pacote);
  alterado.publico.contas[0].extrato.dados = alterado.publico.contas[0].extrato.dados.slice(4);
  await assert.rejects(abrirCofre(alterado, senha));
  await assert.rejects(abrirConta(alterado, ana.codigo, pessoal));
});

test("recuperação gira as chaves, restauração cifrada conserva o histórico e recusa alterações", async () => {
  const { sessao, recuperacao } = await amostra();
  await comprar(sessao);
  const pacote = await lacrar(sessao);
  assert.equal(JSON.stringify(pacote).includes(recuperacao), false);
  const recuperada = await abrirCofre(pacote, recuperacao, true);
  const novaSenha = "Frase de exemplo para trocar 39";
  const { sessao: trocada, recuperacao: novaChave } = await trocarProtecao(recuperada, novaSenha);
  assert.notEqual(novaChave, recuperacao);
  const novo = await lacrar(trocada);
  await assert.rejects(abrirCofre(novo, recuperacao, true));
  await assert.rejects(abrirCofre(novo, senha));
  assert.deepEqual((await abrirCofre(novo, novaSenha)).dados, sessao.dados);
  const copia = await criarCopia(trocada, novaSenha);
  assert.equal(JSON.stringify(copia).includes(ana.nome), false);
  assert.deepEqual((await abrirCopia(copia, novaSenha)).dados, sessao.dados);
  await assert.rejects(abrirCopia(copia, senha));
  copia.conteudo.caixa.dados = copia.conteudo.caixa.dados.slice(4);
  await assert.rejects(abrirCopia(copia, novaSenha));
});

test("assinatura pertence àquela compra, inclusive após troca de senha ou de nome", async () => {
  const { sessao } = await amostra();
  const compra = await comprar(sessao);
  for (const mudar of [
    item => { item.desc += "!"; }, item => { item.valor += 1; }, item => { item.comprovante.antes++; },
    item => { item.comprovante.assinatura = ""; }, item => { item.comprovante.quando = new Date(0).toISOString(); },
    item => { item.comprovante.aceite = ""; }, item => { item.clienteId = bruno.id; },
  ]) {
    const dados = structuredClone(sessao.dados);
    mudar(dados.lanc[0]);
    await assert.rejects(conferirHistorico(dados, sessao.loja.publica));
  }
  assert.throws(() => atualizar(sessao.dados, "lanc", { ...compra, valor: 1 }));
  assert.throws(() => remover(sessao.dados, "lanc", compra.id));
  assert.throws(() => remover(sessao.dados, "clientes", ana.id));
  assert.throws(() => lerBackup(JSON.stringify(sessao.dados)));
  const cliente = sessao.dados.clientes[0];
  cliente.nome = "Ana Atualizada";
  await assert.rejects(criarAcesso(cliente, "Outra senha de exemplo 21", sessao.loja.publica, "redefinicao"), /Identifique/);
  cliente.acesso = await criarAcesso(cliente, "Outra senha de exemplo 21", sessao.loja.publica, "redefinicao", "Caixa de teste");
  await conferirHistorico(sessao.dados, sessao.loja.publica);
  const pacote = await lacrar(sessao);
  await assert.rejects(abrirConta(pacote, cliente.codigo, pessoal));
  const consulta = await abrirConta(pacote, cliente.codigo, "Outra senha de exemplo 21");
  assert.equal(consulta.dados.lanc[0].comprovante.nome, ana.nome);
});

test("recebimento e estorno preservam o comprovante e não duplicam valores", async () => {
  const { sessao } = await amostra();
  const compra = await comprar(sessao);
  const cliente = sessao.dados.clientes[0];
  const pagamento = prepararLancamento({
    tipo: "pag", valor: 20.05, desc: "Parcela", antes: 5210, cliente, loja,
    meio: "Pix", responsavel: "Caixa de teste", assinatura: desenho,
  });
  sessao.dados = await emitir(sessao.dados, pagamento, sessao.loja);
  assert.equal(indice(sessao.dados).total, 3205);
  assert.equal(indice(sessao.dados).recebido, 2005);
  const estornar = (original, antes) => prepararLancamento({
    tipo: "estorno", original, cliente, loja, antes, desc: "Lançamento duplicado", responsavel: "Ana Teste",
  });
  sessao.dados = await emitir(sessao.dados, estornar(pagamento, 3205), sessao.loja);
  assert.equal(indice(sessao.dados).total, 5210);
  assert.equal(indice(sessao.dados).recebido, 0);
  await assert.rejects(emitir(sessao.dados, estornar(pagamento, 5210), sessao.loja));
  sessao.dados = await emitir(sessao.dados, estornar(compra, 5210), sessao.loja);
  assert.equal(indice(sessao.dados).total, 0);
  assert.equal(indice(sessao.dados).recebido, 0);
  assert.equal(sessao.dados.lanc.length, 4);
  await conferirHistorico(sessao.dados, sessao.loja.publica);
});

test("inicialização e gravação atômica: legado mantido até confirmar; sem sobrescrever outra aba", async () => {
  const anterior = JSON.stringify({ ...vazio(), clientes: [ana] });
  const itens = new Map([[CHAVE, anterior]]);
  const storage = {
    getItem: chave => itens.get(chave) ?? null,
    setItem: (chave, valor) => itens.set(chave, valor),
  };
  const a = abrirBanco(() => storage);
  const b = abrirBanco(() => storage);
  assert.equal(a.tipo, "anterior");
  assert.equal(itens.get(CHAVE), anterior);
  const { sessao } = await criarCofre(lerBackup(a.bruto), loja, senha);
  const cofre = await lacrar(sessao);
  await a.salvar(cofre);
  assert.equal(itens.get(CHAVE).includes(ana.nome), false);
  await assert.rejects(b.salvar(cofre), /outra aba/);
  await assert.rejects(a.salvar(vazio()));
  const c = abrirBanco(() => storage);
  assert.equal(c.tipo, "cofre");
  assert.deepEqual((await abrirCofre(c.pacote, senha)).dados.clientes, [ana]);
  storage.setItem = () => { throw Error("Sem espaço"); };
  await assert.rejects(c.salvar(await lacrar(sessao)), /salvar/);
  assert.equal(c.bruto, itens.get(CHAVE));
});

test("a entrega do aparelho exclui a chave da loja, o telefone, a chave de leitura e as demais fichas", async () => {
  const { sessao } = await amostra();
  const titular = sessao.dados.clientes[0];
  const entrega = prepararEntrega("compra", titular, sessao.loja, 0, { tipo: "compra", valor: 8.9, desc: "Lixa" });
  const texto = JSON.stringify(entrega);
  for (const dado of [sessao.loja.privada, sessao.protecao.chave, titular.tel, titular.acesso.leitura, bruno.nome]) {
    assert.equal(texto.includes(dado), false);
  }
  assert.equal(entrega.cliente.nome, ana.nome);
  assert.equal(entrega.loja.publica, sessao.loja.publica);
  assert.equal(entrega.item.valor, 8.9);
});

test("cada ficha ativa tem acesso próprio e o backup restaurado não revela as chaves de outras pessoas", async () => {
  const { sessao } = await amostra();
  const outraSenha = "Outro cliente de teste 89";
  sessao.dados.clientes[1].acesso = await criarAcesso(bruno, outraSenha, sessao.loja.publica);
  await comprar(sessao);
  const pacote = await lacrar(sessao);
  await assert.rejects(abrirConta(pacote, bruno.codigo, pessoal), /Código ou senha/);
  const segunda = await abrirConta(pacote, bruno.codigo, outraSenha);
  assert.deepEqual(segunda.dados.clientes, [bruno]);
  assert.deepEqual(segunda.dados.lanc, []);
  assert.equal(JSON.stringify(segunda).includes(ana.nome), false);
  assert.equal(JSON.stringify(segunda).includes(sessao.dados.clientes[0].acesso.leitura), false);
  const simulada = await abrirCopia(await criarCopia(sessao, senha), senha);
  assert.deepEqual(simulada.dados, sessao.dados);
});

test("o estorno de um registro anterior no limite mantém o saldo possível de corrigir", async () => {
  const { sessao } = await amostra();
  const original = { id: "antigo1", tipo: "compra", clienteId: ana.id, data: "", desc: "Anterior", valor: 999999999999.99 };
  sessao.dados.lanc.push(original);
  const item = prepararLancamento({
    tipo: "estorno", original, cliente: ana, loja, antes: 99999999999999,
    desc: "Valor incorreto no cadastro antigo", responsavel: "Exemplo",
  });
  const dados = await emitir(sessao.dados, item, sessao.loja);
  assert.equal(indice(dados).total, 0);
  assert.equal(dados.lanc[0].comprovante, undefined);
  assert.equal(dados.lanc[1].comprovante.referencia, "Anterior: antigo1");
  await conferirHistorico(dados, sessao.loja.publica);
});

test("Pix: um ID por recebimento válido na loja, com correção por estorno e conferência de valor", async () => {
  const { sessao } = await amostra();
  const id = "E00000000202612241602testeABC123";
  const pix = await identificarPix(id, sessao.loja.publica);
  assert.deepEqual(pix, await identificarPix(` ${id.toLowerCase()} `, sessao.loja.publica));
  assert.equal(pix.final, "ABC123");
  assert.equal(await identificarPix(" ", sessao.loja.publica), undefined);
  await assert.rejects(identificarPix("Um número de conta", sessao.loja.publica), /ID da transação Pix/);
  const pagar = (cliente, antes) => prepararLancamento({
    tipo: "pag", cliente, loja, antes, valor: 30.25, assinatura: desenho, meio: "Pix", responsavel: "Caixa Teste", pix,
  });
  const salvo = await emitir(sessao.dados, pagar(ana, 0), sessao.loja);
  const pagamento = salvo.lanc[0];
  const numero = pagamento.comprovante.numero;
  assert.deepEqual(pagamento.comprovante.pix, pix);
  assert.equal(JSON.stringify(salvo).toUpperCase().includes(id.toUpperCase()), false);
  await assert.rejects(emitir(salvo, pagar(bruno, 0), sessao.loja), /Pix.*registrado/);
  await assert.rejects(emitir(salvo, pagar(ana, -3025), sessao.loja), /Pix.*registrado/);
  const consultar = (dados, busca, valor) => localizarComprovante(dados, sessao.loja.publica, busca, valor);
  assert.equal((await consultar(salvo, id, "30,25")).id, pagamento.id);
  assert.equal((await consultar(salvo, numero.toLowerCase(), "30.25")).id, pagamento.id);
  await assert.rejects(consultar(salvo, numero, "130,25"), /valor.*não confere/);
  await assert.rejects(consultar(salvo, numero, "0,0009"), /valor/);
  const indevido = structuredClone(salvo);
  indevido.lanc[0].comprovante.pix.final = "ABC124";
  await assert.rejects(conferirHistorico(indevido, sessao.loja.publica), /selo/);
  const estorno = prepararLancamento({
    tipo: "estorno", antes: -3025, original: pagamento, cliente: ana, loja,
    desc: "Pagamento lançado na ficha errada", responsavel: "Caixa Teste",
  });
  const corrigido = await emitir(salvo, estorno, sessao.loja);
  assert.equal((await consultar(corrigido, id)).id, pagamento.id);
  const refeito = await emitir(corrigido, pagar(bruno, 0), sessao.loja);
  assert.equal((await consultar(refeito, id)).id, refeito.lanc[2].id);
  assert.equal((await consultar(refeito, numero)).id, pagamento.id);
  assert.equal(indice(refeito).recebido, 3025);
  await conferirHistorico(refeito, sessao.loja.publica);
});
