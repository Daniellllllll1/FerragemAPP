import { ajustar, centavos, emCentavos, hoje, validar } from "./modelo.js";
import { assinar, resumo, verificar } from "./seguranca.js";

export const MEIOS = ["Dinheiro", "Pix", "Cartão de débito", "Cartão de crédito", "Transferência", "Outro"];
export const ACEITE = "Conferi os itens e o valor. Reconheço esta compra no fiado e aceito assinar nesta tela.";
export const RECEBIMENTO = "Conferi o recebimento do valor indicado e dou quitação dessa quantia na conta de fiado.";
export const REVERSAO = "Confirmo o estorno integral deste lançamento pelo motivo informado.";
export const declaracao = tipo => tipo === "compra" ? ACEITE : tipo === "pag" ? RECEBIMENTO : REVERSAO;
export const tituloTipo = tipo => tipo === "compra" ? "Compra" : tipo === "pag" ? "Pagamento" : "Estorno";
export const saldoDepois = l => ajustar(l.comprovante.antes, l);
const chaveNumero = numero => numero.replace(/[\s-]/g, "").toUpperCase();

// Para conferir repetição entre fichas basta comparar o ID dentro desta loja.
// O extrato e o backup conservam somente o resumo e os seis caracteres finais.
export async function identificarPix(texto, emissor) {
  if (!texto.trim()) return undefined;
  const id = chaveNumero(texto);
  if (!/^E\d{20}[A-Z0-9]{11}$/.test(id)) {
    throw new Error("Confira o ID da transação Pix no extrato da loja. Ele começa com E e tem 32 caracteres.");
  }
  return { resumo: await resumo(["Ferragem/Pix/1", emissor, id]), final: id.slice(-6) };
}

export async function localizarComprovante(dados, emissor, busca, valor = "") {
  const chave = chaveNumero(busca);
  let registro;
  if (chave.length === 32 && chave.startsWith("E")) {
    const pix = await identificarPix(chave, emissor);
    // Se o primeiro registro foi estornado e refeito, mostrar o mais recente.
    registro = dados.lanc.findLast(l => l.comprovante?.pix?.resumo === pix.resumo);
  } else {
    registro = dados.lanc.find(l => l.comprovante && chaveNumero(l.comprovante.numero) === chave);
  }
  if (!registro) throw new Error("Número não encontrado nesta caderneta. Confira a via e o extrato da loja.");
  if (valor.trim()) {
    const informado = centavos(valor);
    if (!informado) throw new Error("Confira o valor da via. Ex.: 25,50.");
    if (informado !== emCentavos(registro.valor)) {
      throw new Error("O valor da via não confere com o registro. Verifique o número e o extrato da loja antes de dar baixa.");
    }
  }
  return registro;
}

export function numero(tipo) {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `${tituloTipo(tipo)[0]}-${hex.match(/.{4}/g).join("-")}`;
}

export function horarioLocal(c) {
  // Preservar a hora que o aparelho indicava na emissão mesmo ao imprimir em outra região.
  const data = new Date(Date.parse(c.quando) - c.fuso * 60_000).toISOString();
  return `${data.slice(0, 10).split("-").reverse().join("/")} às ${data.slice(11, 19)}`;
}

export function prepararLancamento({
  cliente, loja, tipo, valor, desc = "", antes, assinatura = "", responsavel = "", meio = "", original, pix,
}) {
  const data = new Date();
  const estorno = tipo === "estorno";
  const item = {
    id: crypto.randomUUID(), clienteId: cliente.id, tipo, valor: estorno ? original.valor : valor,
    desc: desc.trim(), data: hoje(data),
    ...(estorno ? { estornoDe: original.id, tipoOriginal: original.tipo } : {}),
    comprovante: {
      numero: numero(tipo), quando: data.toISOString(), fuso: data.getTimezoneOffset(), antes,
      nome: cliente.nome, loja: loja.nome, local: loja.local, assinatura, responsavel: responsavel.trim(), meio,
      ...(pix ? { pix } : {}),
      referencia: estorno ? original.comprovante?.numero ?? original.numero ?? `Anterior: ${original.id}` : "",
      publica: "", aceite: "", selo: "",
    },
  };
  return item;
}

// A ordem é explícita e independente da ordenação das propriedades no backup.
// O selo da loja inclui a declaração mostrada, o desenho e todos os valores.
function conteudo(l) {
  const c = l.comprovante;
  return [
    "Ferragem/recibo/1", l.id, l.clienteId, l.tipo, emCentavos(l.valor), l.data, l.desc,
    l.estornoDe ?? "", l.tipoOriginal ?? "", c.referencia, c.numero, c.quando, c.fuso,
    c.nome, c.loja, c.local, c.antes, saldoDepois(l), c.responsavel, c.meio, c.publica,
    declaracao(l.tipo), c.assinatura, ...(c.pix ? ["Pix", c.pix.resumo, c.pix.final] : []),
  ];
}

// O cliente confirma esta compra. O saldo anterior, que pode conter valores
// contestados, é informado no recibo e atestado separadamente pela loja.
function compraConferida(l) {
  const c = l.comprovante;
  return [
    "Ferragem/aceite/1", l.id, l.clienteId, c.numero, c.quando, c.fuso, c.publica,
    c.nome, c.loja, c.local, l.data, l.tipo, l.desc, emCentavos(l.valor), ACEITE, c.assinatura,
  ];
}

export async function aceitarCompra(item, credencial) {
  if (item.tipo !== "compra" || credencial.id !== item.clienteId) throw new Error("Confira o titular da compra.");
  const l = { ...item, comprovante: { ...item.comprovante, publica: credencial.publica } };
  l.comprovante.aceite = await assinar(credencial.privada, compraConferida(l));
  return l;
}

function conferirCampos(l) {
  const c = l.comprovante;
  const estorno = l.tipo === "estorno";
  const houveDesenho = typeof c.assinatura === "string" && c.assinatura.length <= 96_000
    && /^data:image\/(?:png;base64,iVBORw0KGgo|webp;base64,UklGR)[A-Za-z0-9+/]+={0,2}$/.test(c.assinatura);
  const hora = Date.parse(c.quando);
  if (!/^[CPE](-[A-F0-9]{4}){4}$/.test(c.numero) || c.numero[0] !== tituloTipo(l.tipo)[0]
    || !Number.isSafeInteger(c.antes) || !Number.isFinite(hora) || new Date(hora).toISOString() !== c.quando
    || !Number.isInteger(c.fuso) || Math.abs(c.fuso) > 840
    || new Date(hora - c.fuso * 60_000).toISOString().slice(0, 10) !== l.data
    || ![c.nome, c.loja, c.local].every(s => typeof s === "string" && s.trim())
    || (l.tipo !== "pag" && !l.desc.trim()) || (l.tipo === "pag" ? !MEIOS.includes(c.meio) : c.meio !== "")
    || (l.tipo !== "compra" && !c.responsavel?.trim())
    || (estorno ? c.assinatura !== "" : !houveDesenho)) {
    throw new Error("Confira os dados e a assinatura do comprovante.");
  }
}

async function conferirRegistro(l, emissor, historico) {
  const c = l.comprovante;
  conferirCampos(l);
  const corpo = conteudo(l);
  if (l.tipo === "compra") {
    if (!historico?.some(h => h.publica === c.publica) || !await verificar(c.publica, compraConferida(l), c.aceite)) {
      throw new Error("A assinatura do cliente não confere com a compra.");
    }
  } else if (c.publica || c.aceite) {
    throw new Error("Confirmação incorreta para este tipo de lançamento.");
  }
  if (!await verificar(emissor, [corpo, c.aceite], c.selo)) throw new Error("O selo da loja não confere com o comprovante.");
}

export async function conferirHistorico(base, emissor, historicoCliente) {
  const dados = validar(base, true);
  const historicos = new Map(dados.clientes.map(c => [c.id, c.acesso?.historico ?? historicoCliente]));
  const registros = new Map();
  for (const l of dados.lanc) {
    if (l.comprovante) {
      if (l.tipo === "estorno") {
        const original = registros.get(l.estornoDe);
        const referencia = original.comprovante?.numero ?? `Anterior: ${original.id}`;
        if (l.comprovante.referencia !== referencia) throw new Error("Referência de estorno inválida.");
      }
      await conferirRegistro(l, emissor, historicos.get(l.clienteId));
    }
    registros.set(l.id, l);
  }
  return dados;
}

export async function emitir(dados, item, loja) {
  const cliente = dados.clientes.find(c => c.id === item.clienteId);
  const c = item.comprovante;
  if (!cliente || !c || c.selo || c.nome !== cliente.nome || c.loja !== loja.nome || c.local !== loja.local
    || item.data !== hoje() || (item.tipo === "compra" && c.publica !== cliente.acesso?.historico.at(-1)?.publica)) {
    throw new Error("Os dados mudaram. Confira a ficha e faça a operação novamente.");
  }
  if (item.tipo === "estorno") {
    const original = dados.lanc.find(l => l.id === item.estornoDe);
    if (!original || c.referencia !== (original.comprovante?.numero ?? `Anterior: ${original.id}`)) {
      throw new Error("O lançamento original não confere.");
    }
  }
  const selo = await assinar(loja.privada, [conteudo(item), c.aceite]);
  const final = { ...item, comprovante: { ...c, selo } };
  const atualizados = validar({ ...dados, lanc: [...dados.lanc, final] }, true);
  await conferirRegistro(final, loja.publica, cliente.acesso?.historico);
  return atualizados;
}
