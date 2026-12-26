// O JSON continua em reais, como na primeira versão. Cálculos e totais usam centavos.
export const vazio = () => ({ clientes: [], lanc: [], prod: [], promo: [] });
export const emCentavos = reais => Math.round(reais * 100);
export const decimal = valor => (valor / 100).toFixed(2).replace(".", ",");
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const moeda = valor => brl.format(valor / 100);
const nomes = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
const limite = 99_999_999_999_999;
// Fotos são reduzidas e recodificadas antes de salvar. O limite também vale para backups.
export const FOTO_MAX = 300_000;
const FORMATO_FOTO = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function centavos(entrada) {
  let texto = String(entrada).trim().replace(/^R\$\s*/i, "");
  if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(texto)) {
    texto = texto.replaceAll(".", "");
  }
  if (!/^(?:\d+|\d*[.,]\d{1,2})$/.test(texto)) return null;
  const [inteiro, fracao = ""] = texto.split(/[.,]/);
  const valor = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
  return Number.isSafeInteger(valor) && valor <= limite ? valor : null;
}

// A quantidade pode representar peças, metros ou quilos. Multiplicar em
// milésimos e arredondar uma só vez, no total da compra.
export function totalDoItem(preco, entrada) {
  if (!Number.isSafeInteger(preco) || preco < 0 || preco > limite) return null;
  const texto = String(entrada).trim();
  if (!/^(?:\d{1,12}|\d{0,12}[.,]\d{1,3})$/.test(texto)) return null;
  const [inteiro, fracao = ""] = texto.split(/[.,]/);
  const milesimos = BigInt(inteiro || "0") * 1000n + BigInt(fracao.padEnd(3, "0"));
  if (!milesimos) return null;
  const total = (BigInt(preco) * milesimos + 500n) / 1000n;
  if (total > limite) return null;
  const quantidade = String(Number(milesimos) / 1000).replace(".", ",");
  return { quantidade, total: Number(total) };
}

export function hoje(data = new Date()) {
  const dois = n => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`;
}

export function dataValida(iso) {
  if (typeof iso !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(iso)) return false;
  const data = new Date(`${iso}T12:00:00`);
  return Number.isFinite(data.getTime()) && hoje(data) === iso;
}

export const promocaoAtiva = (p, dia = hoje()) => !p.ate || p.ate >= dia;
export const textoBusca = texto => texto.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const ordenarNome = (a, b) => nomes.compare(a.nome, b.nome);
// Códigos são comparados sem diferenciar maiúsculas nem espaços nas pontas.
export const chaveCodigo = codigo => String(codigo).trim().toLocaleUpperCase("pt-BR");
export function ajustar(valor, l) {
  const subtrai = l.tipo === "pag" || (l.tipo === "estorno" && l.tipoOriginal === "compra");
  return valor + (subtrai ? -1 : 1) * emCentavos(l.valor);
}

export function indice(dados, dia = hoje()) {
  const contas = new Map(dados.clientes.map(c => [c.id, { saldo: 0, ultima: "", quantidade: 0 }]));
  const estornos = new Map(dados.lanc.filter(l => l.tipo === "estorno").map(l => [l.estornoDe, l]));
  const mes = dia.slice(0, 7);
  let recebido = 0;
  for (const l of dados.lanc) {
    const conta = contas.get(l.clienteId);
    conta.saldo = ajustar(conta.saldo, l);
    conta.quantidade++;
    if (l.data > conta.ultima) conta.ultima = l.data;
    if (l.tipo === "pag" && !estornos.has(l.id) && l.data.startsWith(mes)) recebido += emCentavos(l.valor);
  }
  let total = 0;
  let abertos = 0;
  for (const conta of contas.values()) {
    if (conta.saldo > 0) {
      total += conta.saldo;
      abertos++;
    }
  }
  return { contas, recebido, total, abertos, estornos };
}

export function extrato(dados, clienteId) {
  return dados.lanc.filter(l => l.clienteId === clienteId)
    .reverse().sort((a, b) => b.data.localeCompare(a.data));
}

export function clientesVisiveis(dados, ix, { busca = "", filtro = "todos", ordem = "saldo" } = {}) {
  const termo = textoBusca(busca);
  const telefone = /^[+()\d\s.-]+$/.test(termo) ? termo.replace(/\D/g, "") : "";
  const conta = c => ix.contas.get(c.id);
  return dados.clientes.filter(c => {
    const { saldo } = conta(c);
    if (filtro === "aberto" && saldo <= 0) return false;
    if (filtro === "dia" && saldo !== 0) return false;
    if (filtro === "credito" && saldo >= 0) return false;
    return !termo || textoBusca(c.nome).includes(termo) || textoBusca(c.codigo).includes(termo)
      || (telefone && c.tel.replace(/\D/g, "").includes(telefone));
  }).sort((a, b) => {
    if (ordem === "nome") return ordenarNome(a, b);
    if (ordem === "recente") return conta(b).ultima.localeCompare(conta(a).ultima) || ordenarNome(a, b);
    return conta(b).saldo - conta(a).saldo || ordenarNome(a, b);
  });
}

function lerFoto(foto) {
  if (foto === undefined || foto === null || foto === "") return "";
  if (typeof foto !== "string" || foto.length > FOTO_MAX || !FORMATO_FOTO.test(foto)) {
    throw new Error("Foto inválida. Use uma imagem JPG, PNG ou WebP reduzida pelo app.");
  }
  return foto;
}

function lerPrecosPromocao(p) {
  const preco = p.preco === null || p.preco === undefined ? null : valorValido(p.preco);
  const precoDe = p.precoDe === null || p.precoDe === undefined ? null : valorValido(p.precoDe);
  if (precoDe !== null) {
    if (preco === null) throw new Error("Informe o preço promocional (por) junto com o preço normal (de).");
    if (precoDe <= preco) throw new Error("O preço 'de' deve ser maior que o preço 'por'.");
  }
  return { precoDe, preco };
}

export function atualizar(dados, lista, item) {
  if (lista === "lanc") throw new Error("Para corrigir um lançamento, registre um estorno.");
  const itens = dados[lista].slice();
  const posicao = itens.findIndex(i => i.id === item.id);
  if (posicao === -1) itens.push(item);
  else itens[posicao] = item;
  return { ...dados, [lista]: itens };
}

export function remover(dados, lista, id) {
  if (lista === "lanc" || (lista === "clientes" && dados.lanc.some(l => l.clienteId === id))) {
    throw new Error("Não é possível excluir o histórico financeiro. Para corrigir um valor, registre um estorno.");
  }
  return { ...dados, [lista]: dados[lista].filter(item => item.id !== id) };
}

// Acrescenta um novo lançamento (por exemplo, um pagamento registrado fora do
// app) sem tocar no histórico já gravado. A validação completa ocorre ao salvar.
export function anexarLancamento(dados, item) {
  const itens = dados.lanc.slice();
  itens.push(item);
  return { ...dados, lanc: itens };
}

function campo(valor, nome, obrigatorio = false) {
  if ((valor === null || valor === undefined) && !obrigatorio) return "";
  if (typeof valor !== "string" || (obrigatorio && !valor.trim()) || valor.includes("\0")) {
    throw new Error(`Confira o campo ${nome}.`);
  }
  return valor;
}

function valorValido(valor, minimo = 0) {
  const n = emCentavos(valor);
  if (!Number.isFinite(valor) || n < minimo || n > limite || n / 100 !== valor) {
    throw new Error("Confira os valores em reais. Use até duas casas decimais.");
  }
  return valor;
}

function lerLista(itens, tipo, ler) {
  if (!Array.isArray(itens)) throw new Error(`Lista de ${tipo} ausente ou inválida.`);
  const ids = new Set();
  return itens.map((item, posicao) => {
    try {
      if (typeof item?.id !== "string" || !/^[a-z0-9_-]{1,128}$/i.test(item.id) || ids.has(item.id)) {
        throw new Error("Identificador inválido ou repetido.");
      }
      ids.add(item.id);
      return { id: item.id, ...ler(item) };
    } catch (erro) {
      throw new Error(`Registro ${posicao + 1} em ${tipo}: ${erro.message}`);
    }
  });
}

// A entrada em texto simples só permite registros antigos, sem credenciais,
// estornos ou selos. Os campos protegidos são conferidos também na abertura do cofre.
export function validar(base, protegida = false) {
  if (!base || typeof base !== "object" || Array.isArray(base)) throw new Error("Backup inválido.");
  const codigos = new Set();
  const clientes = lerLista(base.clientes, "clientes", c => {
    const codigo = campo(typeof c.codigo === "number" ? String(c.codigo) : c.codigo, "código", true).trim();
    const chave = chaveCodigo(codigo);
    if (codigos.has(chave)) throw new Error("Código de cliente repetido.");
    codigos.add(chave);
    if (!protegida && c.acesso != null) throw new Error("Acesso de cliente exige backup protegido.");
    const cliente = { nome: campo(c.nome, "nome", true), tel: campo(c.tel, "telefone"), codigo };
    if (c.acesso) cliente.acesso = c.acesso;
    return cliente;
  });
  const ids = new Set(clientes.map(c => c.id));
  const anteriores = new Map();
  const estornados = new Set();
  const numeros = new Set();
  const recebimentosPix = new Map();
  const saldos = new Map();
  let soma = 0;
  const lanc = lerLista(base.lanc, "lançamentos", l => {
    if (!ids.has(l.clienteId)) throw new Error("Cliente ausente.");
    if (!protegida && (l.comprovante != null || l.assinatura != null || l.estornoDe != null)) {
      throw new Error("Comprovantes e estornos exigem backup protegido.");
    }
    const estorno = protegida && l.tipo === "estorno";
    if (!estorno && l.tipo !== "compra" && l.tipo !== "pag") throw new Error("Tipo desconhecido.");
    // A primeira versão permitia limpar a data. Manter essas linhas, sem inventar um dia.
    if (l.data !== "" && !dataValida(l.data)) throw new Error("Data inválida.");
    const valor = valorValido(l.valor, 1);
    // Um estorno cancela um valor já contado. Mesmo uma compra no limite
    // precisa poder ser corrigida.
    if (!estorno) soma += emCentavos(valor);
    if (soma > limite) throw new Error("A soma dos lançamentos excede o limite da caderneta.");
    const item = { clienteId: l.clienteId, tipo: l.tipo, valor, desc: campo(l.desc, "descrição"), data: l.data, ...(l.numero ? { numero: l.numero } : {}) };
    const antes = saldos.get(l.clienteId) ?? 0;
    if (estorno) {
      const original = anteriores.get(l.estornoDe);
      if (!l.comprovante || !original || original.tipo === "estorno" || original.tipo !== l.tipoOriginal
        || original.valor !== l.valor || original.clienteId !== l.clienteId || estornados.has(l.estornoDe)) {
        throw new Error("Estorno inválido ou já registrado.");
      }
      item.estornoDe = l.estornoDe;
      item.tipoOriginal = l.tipoOriginal;
      estornados.add(l.estornoDe);
      if (original.comprovante?.pix) recebimentosPix.delete(original.comprovante.pix.resumo);
    }
    if (l.comprovante) {
      const { numero, pix } = l.comprovante;
      if (!l.data || l.comprovante.antes !== antes || numeros.has(numero)) throw new Error("Confira o número e o saldo do comprovante.");
      if (pix !== undefined) {
        if (l.tipo !== "pag" || l.comprovante.meio !== "Pix" || !pix || Object.keys(pix).length !== 2
          || !/^[A-Za-z0-9+/]{43}=$/.test(pix.resumo) || !/^[A-Z0-9]{6}$/.test(pix.final)) {
          throw new Error("Identificação de Pix inválida.");
        }
        if (recebimentosPix.has(pix.resumo)) throw new Error("Este Pix já foi registrado. Confira o primeiro recebimento.");
        recebimentosPix.set(pix.resumo, numero);
      }
      numeros.add(numero);
      item.comprovante = l.comprovante;
    } else if (numeros.size && l.tipo !== "pag") {
      // Um pagamento registrado depois de compras com comprovante é uma
      // quitação corrente, não um registro antigo reinserido no histórico.
      throw new Error("Um registro antigo não pode ser acrescentado depois de um comprovante.");
    }
    anteriores.set(l.id, item);
    saldos.set(l.clienteId, ajustar(antes, item));
    return item;
  });
  const prod = lerLista(base.prod === undefined ? [] : base.prod, "produtos", p => {
    const foto = lerFoto(p.foto);
    return {
      nome: campo(p.nome, "nome", true), cat: campo(p.cat, "categoria"), preco: valorValido(p.preco),
      ...(foto ? { foto } : {}),
    };
  });
  const promo = lerLista(base.promo === undefined ? [] : base.promo, "promoções", p => {
    const ate = p.ate ?? "";
    if (ate !== "" && !dataValida(ate)) throw new Error("Validade inválida.");
    const { precoDe, preco } = lerPrecosPromocao(p);
    const foto = lerFoto(p.foto);
    return {
      titulo: campo(p.titulo, "título", true), texto: campo(p.texto, "texto"),
      ...(precoDe !== null ? { precoDe } : {}), preco, ate: ate || null,
      ...(foto ? { foto } : {}),
    };
  });
  return { clientes, lanc, prod, promo };
}

// Move somente os itens visíveis (por exemplo, os de uma busca) e preserva as
// posições dos demais. A ordem manual fica gravada na própria lista do backup.
export function reordenar(dados, lista, idsVisiveis, novaOrdem) {
  if ((lista !== "prod" && lista !== "promo") || !Array.isArray(dados?.[lista])) {
    throw new Error("Lista desconhecida.");
  }
  const itens = dados[lista];
  const visiveis = new Set(idsVisiveis);
  const ordem = new Set(novaOrdem);
  if (visiveis.size !== idsVisiveis.length || ordem.size !== novaOrdem.length
    || idsVisiveis.length !== novaOrdem.length || novaOrdem.some(id => !visiveis.has(id))) {
    throw new Error("Ordem inválida.");
  }
  const porId = new Map(itens.map(item => [item.id, item]));
  if ([...visiveis].some(id => !porId.has(id))) throw new Error("Item ausente na ordem.");
  const posicoes = itens.flatMap((item, posicao) => visiveis.has(item.id) ? [posicao] : []);
  if (posicoes.length !== novaOrdem.length) throw new Error("Ordem inválida.");
  const novos = itens.slice();
  posicoes.forEach((posicao, indice) => { novos[posicao] = porId.get(novaOrdem[indice]); });
  return { ...dados, [lista]: novos };
}

export function lerBackup(texto) {
  let base;
  try {
    base = JSON.parse(texto.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Arquivo inválido. Escolha um backup JSON da Ferragem.");
  }
  return validar(base);
}

export function montarCSV(dados) {
  const ix = indice(dados);
  const proteger = texto => /^[\s\uFEFF]*[=+\-@]/u.test(texto) ? `'${texto}` : texto;
  const linhas = [["Cliente", "Telefone", "Saldo"]];
  for (const c of dados.clientes) {
    linhas.push([proteger(c.nome), proteger(c.tel), decimal(ix.contas.get(c.id).saldo)]);
  }
  const aspas = valor => `"${valor.replaceAll('"', '""')}"`;
  return `\uFEFF${linhas.map(l => l.map(aspas).join(";")).join("\r\n")}`;
}

// Relatório de vendas: lançamentos de tipo "compra" (fiado registrado).
export function montarRelatorioVendas(dados) {
  const aspas = valor => `"${String(valor).replaceAll('"', '""')}"`;
  const linhas = [["Data", "Cliente", "Valor (R$)", "Descricao"]];
  for (const l of dados.lanc) {
    if (l.tipo !== "compra") continue;
    const cliente = dados.clientes.find(c => c.id === l.clienteId);
    linhas.push([
      l.data ?? "",
      protegerNome(cliente?.nome ?? ""),
      decimal(l.valor ?? 0),
      protegerTexto(l.desc ?? ""),
    ]);
  }
  return `\uFEFF${linhas.map(l => l.map(aspas).join(";")).join("\r\n")}`;
}

// Relatório de contas a receber: clientes com saldo em aberto.
export function montarRelatorioFiado(dados) {
  const ix = indice(dados);
  const aspas = valor => `"${String(valor).replaceAll('"', '""')}"`;
  const linhas = [["Cliente", "Telefone", "Saldo (R$)", "Ultimo lancamento"]];
  let total = 0;
  for (const c of dados.clientes) {
    const conta = ix.contas.get(c.id);
    if (conta.saldo > 0) {
      total += conta.saldo;
      linhas.push([protegerNome(c.nome), protegerTexto(c.tel ?? ""), decimal(conta.saldo), conta.ultima]);
    }
  }
  linhas.push(["Total a receber", "", decimal(total), ""]);
  return `\uFEFF${linhas.map(l => l.map(aspas).join(";")).join("\r\n")}`;
}

// Relatório de estoque: catálogo de produtos com preços de tabela.
export function montarRelatorioEstoque(dados) {
  const aspas = valor => `"${String(valor).replaceAll('"', '""')}"`;
  const linhas = [["Produto", "Categoria", "Preco (R$)", "Valor total (R$)"]];
  let total = 0;
  for (const p of [...dados.prod].sort(ordenarNome)) {
    const preco = p.preco ?? 0;
    total += preco;
    linhas.push([protegerNome(p.nome), p.cat ?? "", decimal(preco), decimal(preco)]);
  }
  linhas.push(["Total do catalogo (preço de tabela)", "", decimal(total), ""]);
  return `\uFEFF${linhas.map(l => l.map(aspas).join(";")).join("\r\n")}`;
}

function protegerNome(texto) {
  return /^[\s\uFEFF]*[=+\-@]/u.test(texto) ? `'${texto}` : texto;
}

function protegerTexto(texto) {
  return String(texto).replaceAll('"', '""');
}
