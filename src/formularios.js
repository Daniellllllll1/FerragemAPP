import {
  centavos, chaveCodigo, dataValida, decimal, emCentavos, hoje, indice, moeda, ordenarNome, totalDoItem,
} from "./modelo.js";
import { RAIO_MAX, RAIO_MIN } from "./avisos.js";
import { botao, dataCurta, esc, i, iconeBotao, valor } from "./interface.js";
import { contagens } from "./telas.js";

const nomes = { clientes: "cliente", prod: "produto", promo: "promoção", lanc: "lançamento" };

export class ErroCampo extends Error {
  constructor(campo, mensagem) {
    super(mensagem);
    this.campo = campo;
  }
}

export function gerarCodigo(clientes, atual = "") {
  const usados = new Set(clientes.map(c => c.codigo));
  usados.add(atual);
  let candidato = 100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000;
  while (usados.has(String(candidato))) candidato++;
  return String(candidato);
}

export function campo(nome, rotulo, inicial, config = {}) {
  const { tipo = "text", opcional = false, dica = "", attrs = "", extra = "", acao = "" } = config;
  return `<div class="grupo">
    <div class="label-grupo"><label class="campo" for="f-${nome}">${rotulo}${opcional ? " <span>(opcional)</span>" : ""}</label>${acao}</div>
    <div class="entrada">
      <input name="${nome}" id="f-${nome}" type="${tipo}" value="${esc(inicial ?? "")}" ${opcional ? "" : "required"}
        ${dica ? `aria-describedby="dica-${nome}"` : ""} ${attrs}>${extra}
    </div>${dica ? `<small id="dica-${nome}">${dica}</small>` : ""}
  </div>`;
}

export function senhaCampo(nome, rotulo, dica = "") {
  return campo(nome, rotulo, "", {
    tipo: "password", dica,
    attrs: 'maxlength="128" autocomplete="off" autocapitalize="none" spellcheck="false" autocorrect="off"',
  });
}

export const senhaDaLoja = ui => ui.demo ? "" : senhaCampo("senhaLoja", "Senha da loja");

function dinheiro(nome, rotulo, reais, config = {}) {
  const inicial = typeof reais === "number" ? decimal(emCentavos(reais)) : "";
  return campo(nome, `${rotulo} (R$)`, inicial,
    { attrs: 'inputmode="decimal" placeholder="0,00"', ...config });
}

export function dialogo(titulo, conteudo, confirmar, { cancelar = "Cancelar", destruir = false, excluir = "" } = {}) {
  const fechar = iconeBotao("fechar", "Fechar", "fechar");
  const botaoCancelar = botao("cancelar", cancelar, null, "secundario");
  const salvar = confirmar
    ? `<button type="submit" class="botao ${destruir ? "perigo" : "primario"}">${confirmar}</button>` : "";
  return `<form class="formulario" novalidate autocomplete="off">
    <div class="topo-folha"><h2 id="titulo-folha" tabindex="-1">${esc(titulo)}</h2>${fechar}</div>
    <div class="corpo-folha">${conteudo}${excluir}</div>
    <div class="rodape-folha">
      <div class="erro" role="alert" id="erro-form"></div>
      <div class="botoes">${botaoCancelar}${salvar}</div>
    </div>
  </form>`;
}

function camposCliente(c, dados) {
  return campo("nome", "Nome do cliente", c.nome, { attrs: 'autocapitalize="words"' })
    + campo("tel", "Telefone", c.tel, { tipo: "tel", opcional: true, attrs: 'placeholder="(00) 00000-0000"' })
    + campo("codigo", "Código do cliente", c.codigo || gerarCodigo(dados.clientes), {
      attrs: 'autocapitalize="none" spellcheck="false"',
      extra: iconeBotao("gerar", "Gerar outro código", "girar"),
      dica: "O cliente usa este código e a senha pessoal para consultar a conta.",
    });
}

function campoFoto(foto, rotulo, dica) {
  const tem = Boolean(foto);
  return `<div class="grupo foto-grupo" role="group" aria-labelledby="rotulo-foto">
    <span class="campo" id="rotulo-foto">${rotulo} <span>(opcional)</span></span>
    <div class="foto-editor" data-foto-editor>
      <div class="foto-previa" data-foto-previa>${tem ? `<img src="${esc(foto)}" alt="Prévia da foto escolhida">`
        : `${i("camera", 26)}<span>Arraste uma foto aqui</span>`}</div>
      <div class="foto-controles">
        <div class="botoes">
          <button type="button" class="botao secundario" data-acao="escolher-foto">${i("camera", 18)}<span>${tem ? "Trocar foto" : "Escolher foto"}</span></button>
          <button type="button" class="botao texto" data-acao="remover-foto" ${tem ? "" : "hidden"}>Remover</button>
        </div>
        <small>${dica}</small>
      </div>
      <input type="hidden" name="foto" value="${esc(foto ?? "")}">
      <input type="file" data-foto-arquivo hidden accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp" aria-label="Escolher arquivo de foto">
    </div>
    <p class="erro" data-foto-erro role="alert"></p>
  </div>`;
}

export function aplicarFoto(form, foto) {
  const editor = form?.querySelector("[data-foto-editor]");
  if (!editor) return;
  const previa = editor.querySelector("[data-foto-previa]");
  const remover = editor.querySelector('[data-acao="remover-foto"]');
  const escolher = editor.querySelector('[data-acao="escolher-foto"] span');
  editor.querySelector('input[name="foto"]').value = foto || "";
  if (foto) {
    previa.innerHTML = `<img src="${esc(foto)}" alt="Prévia da foto escolhida">`;
    escolher.textContent = "Trocar foto";
    remover.hidden = false;
  } else {
    previa.innerHTML = `${i("camera", 26)}<span>Arraste uma foto aqui</span>`;
    escolher.textContent = "Escolher foto";
    remover.hidden = true;
  }
  const erro = form.querySelector("[data-foto-erro]");
  if (erro) erro.textContent = "";
}

export function copiarProdutoParaPromocao(form, produto) {
  if (!produto) return;
  form.elements.titulo.value = produto.nome;
  form.elements.precoDe.value = decimal(emCentavos(produto.preco));
  aplicarFoto(form, produto.foto || "");
  form.elements.preco.focus();
}

function camposProduto(p, dados) {
  const categorias = Array.from(new Set(dados.prod.map(item => item.cat).filter(Boolean)));
  return campo("nome", "Nome do produto", p.nome)
    + dinheiro("preco", "Preço", p.preco)
    + campo("cat", "Categoria", p.cat, { opcional: true, attrs: 'list="categorias" placeholder="Ex.: Ferramentas"' })
    + `<datalist id="categorias">${categorias.map(cat => `<option value="${esc(cat)}"></option>`).join("")}</datalist>`
    + campoFoto(p.foto, "Foto do produto", "Arraste uma imagem até a área ou escolha do aparelho. Ela é reduzida e pode ser copiada para uma promoção.");
}

function camposPromocao(p, dados, editando) {
  const produtos = !editando && dados.prod.length
    ? `<div class="grupo"><label class="campo" for="f-copiar-prod">Copiar de um produto cadastrado <span>(opcional)</span></label>
      <select name="copiarProduto" id="f-copiar-prod"><option value="">Preencher manualmente</option>
        ${dados.prod.slice().sort(ordenarNome).map(item => `<option value="${esc(item.id)}">${esc(item.nome)} · ${moeda(emCentavos(item.preco))}</option>`).join("")}
      </select>
      <small>Copia nome, foto e preço normal. Você ajusta o preço promocional antes de salvar.</small></div>` : "";
  return `${produtos}
    ${campo("titulo", "Título da promoção", p.titulo)}
    <div class="grupo"><label class="campo" for="f-texto">Descrição <span>(opcional)</span></label>
      <textarea rows="3" name="texto" id="f-texto">${esc(p.texto)}</textarea></div>
    <div class="grupo">
      <div class="precos-form">
        ${dinheiro("precoDe", "Preço de", p.precoDe, { opcional: true, attrs: 'inputmode="decimal" placeholder="Ex.: 59,90" aria-describedby="dica-precos"' })}
        ${dinheiro("preco", "Por", p.preco, { attrs: 'inputmode="decimal" placeholder="Ex.: 49,90" aria-describedby="dica-precos"' })}
      </div>
      <small id="dica-precos">O “por” é o valor promocional. Preencha o “de” só com o preço normal realmente praticado antes da oferta; deixe em branco se não quiser exibi-lo. O “de” precisa ser maior que o “por”.</small>
    </div>
    ${campo("ate", "Válida até", p.ate, { tipo: "date", opcional: true, dica: "Deixe em branco para uma oferta sem prazo." })}
    ${campoFoto(p.foto, "Foto da promoção", "Aparece no cartão da oferta. Arraste uma imagem até a área ou escolha do aparelho.")}`;
}

function camposMovimento(ctx, registro, tipo) {
  const { dados, ui } = ctx;
  const pagamento = tipo === "pag";
  const c = dados.clientes.find(item => item.id === ui.clienteId);
  const saldo = ctx.ix.contas.get(ui.clienteId).saldo;
  const acao = pagamento && saldo > 0 && !ui.oculto ? botao("quitar", "Usar saldo total", null, "texto") : "";
  const produtos = !pagamento && !registro.id && dados.prod.length
    ? `<div class="grupo"><label class="campo" for="f-produto">Usar produto do catálogo <span>(opcional)</span></label>
      <select name="produto" id="f-produto"><option value="">Preencher manualmente</option>
      ${dados.prod.slice().sort(ordenarNome).map(p => `<option value="${esc(p.id)}">${esc(p.nome)} · ${moeda(emCentavos(p.preco))}</option>`).join("")}
      </select></div>` : "";
  const preco = dinheiro("valor", pagamento ? "Valor recebido" : "Valor da compra", registro.valor, { acao });
  const valores = produtos ? `<div class="preco-compra">
    ${campo("quantidade", "Quantidade", "1", { attrs: 'inputmode="decimal" placeholder="Ex.: 2,5" disabled' })}
    ${preco}
    <div class="subtotal"><label for="total-compra">Total da compra</label>
      <output id="total-compra" for="f-quantidade f-valor"></output></div>
  </div>` : preco;
  return `<p class="subtitulo-folha">${esc(c.nome)} · ${dataCurta(hoje())}</p>
    ${produtos}${valores}
    ${campo("desc", pagamento ? "Referência" : "Descrição dos itens", registro.desc, {
      opcional: pagamento, attrs: pagamento ? 'maxlength="160" placeholder="Ex.: parcela de dezembro"' : 'maxlength="400" placeholder="Ex.: 2 dobradiças e 8 parafusos"',
      dica: pagamento ? "Evite dados de cartão, conta ou documento." : "O cliente vai conferir essa descrição antes de assinar.",
    })}
    <div class="previsao" aria-live="polite"></div>
    <label class="aceite" id="aceite-credito" hidden><input type="checkbox" name="credito">
      <span>Confirmo que a diferença ficará como crédito para o cliente.</span></label>
    <label class="aceite possivel-duplicado" id="aceite-repetido" hidden><input type="checkbox" name="repetido">
      <span>Já existe ${pagamento ? "um pagamento" : "uma compra"} desse valor hoje. Conferi que se trata de ${pagamento ? "outro pagamento" : "outra compra"}.</span></label>
    ${pagamento ? "" : `<p class="nota">${i("escudo", 18)}<span>Na próxima etapa, passe o aparelho ao cliente. O painel ficará bloqueado até você digitar a senha da loja.</span></p>`}`;
}

export function selecionarProduto(form, produto, operacao) {
  const campos = form.elements;
  if (produto && !operacao.manual) {
    operacao.manual = { valor: campos.valor.value, desc: campos.desc.value };
  }
  campos.quantidade.disabled = !produto;
  campos.quantidade.value = "1";
  campos.desc.value = produto ? produto.nome : operacao.manual?.desc ?? "";
  campos.valor.value = produto ? decimal(emCentavos(produto.preco)) : operacao.manual?.valor ?? "";
  form.querySelector(".preco-compra").classList.toggle("por-quantidade", Boolean(produto));
  form.querySelector('label[for="f-valor"]').textContent = produto ? "Preço unitário (R$)" : "Valor da compra (R$)";
  if (!produto) operacao.manual = null;
}

export function atualizarPrevisao(form, ctx, operacao) {
  const { tipo } = operacao;
  const antes = ctx.ix.contas.get(ctx.ui.clienteId).saldo;
  const preco = centavos(form.elements.valor.value);
  let numero = preco || 0;
  if (form.elements.produto?.value) {
    const item = totalDoItem(preco, form.elements.quantidade.value);
    numero = item?.total ?? 0;
    form.querySelector("#total-compra").textContent = item ? moeda(item.total) : "—";
  }
  const previsao = antes + (tipo === "pag" ? -numero : numero);
  const novoCredito = tipo === "pag" && numero > 0 && previsao < 0;
  const rotulo = previsao < 0 ? "Crédito" : "Saldo";
  const depois = tipo === "pag" ? "após o pagamento" : "após a compra";
  form.querySelector(".previsao").innerHTML = `<span>${rotulo} ${numero ? depois : "atual"}</span>
    <strong>${valor(Math.abs(previsao), ctx.ui.oculto)}</strong>`;
  form.querySelector("#aceite-credito").hidden = !novoCredito;
  form.elements.credito.required = novoCredito;
  const repetido = numero > 0 && ctx.dados.lanc.some(l => l.clienteId === ctx.ui.clienteId && l.data === hoje()
    && l.tipo === tipo && emCentavos(l.valor) === numero && !ctx.ix.estornos.has(l.id));
  form.querySelector("#aceite-repetido").hidden = !repetido;
  form.elements.repetido.required = repetido;
  return antes;
}

export function editor(ctx, operacao) {
  const { lista, registro, tipo } = operacao;
  const editando = Boolean(registro.id);
  const pagamento = tipo === "pag";
  const temHistorico = lista === "clientes" && editando && ctx.ix.contas.get(registro.id).quantidade > 0;
  const excluir = editando && !temHistorico && lista !== "lanc"
    ? botao("pedir-exclusao", `Excluir ${nomes[lista]}`, "lixeira", "texto excluir") : "";
  let titulo;
  let corpo;
  let confirmar;
  if (lista === "clientes") {
    titulo = editando ? "Editar cliente" : "Novo cliente";
    corpo = camposCliente(registro, ctx.dados);
    if (editando) {
      corpo += senhaDaLoja(ctx.ui);
      if (temHistorico) corpo += "<small>Fichas com lançamentos mantêm o histórico. Mudanças de nome não alteram os comprovantes emitidos.</small>";
    } else {
      corpo += `<label class="aceite"><input type="checkbox" name="identidade" required><span>Conferi a identidade do titular presente no balcão.</span></label>
        <small>Na próxima tela, entregue o aparelho ao cliente para ele criar a senha. Você confirma o cadastro com a senha da loja.</small>`;
    }
    confirmar = "Criar senha do cliente";
  } else if (lista === "prod") {
    titulo = editando ? "Editar produto" : "Novo produto";
    corpo = camposProduto(registro, ctx.dados);
    confirmar = "Salvar produto";
  } else if (lista === "promo") {
    titulo = editando ? "Editar promoção" : "Nova promoção";
    corpo = camposPromocao(registro, ctx.dados, editando);
    confirmar = "Salvar promoção";
  } else {
    titulo = pagamento ? "Receber pagamento" : "Anotar compra";
    corpo = camposMovimento(ctx, registro, tipo);
    confirmar = pagamento ? "Conferir recebimento" : "Pedir assinatura";
  }
  return dialogo(titulo, corpo, editando ? "Salvar alterações" : confirmar, { excluir });
}

export function lerRegistro(form, ctx, operacao) {
  const { lista, registro, tipo } = operacao;
  const ler = nome => form.elements.namedItem(nome).value.trim();
  const exigir = (nome, mensagem) => {
    const texto = ler(nome);
    if (!texto) throw new ErroCampo(nome, mensagem);
    return texto;
  };
  const lerCentavos = (nome, minimo = 0) => {
    const numero = centavos(ler(nome));
    if (numero === null || numero < minimo) {
      throw new ErroCampo(nome, minimo ? "Informe um valor maior que zero. Ex.: 25,50." : "Confira o preço. Ex.: 25,50.");
    }
    return numero;
  };
  const id = registro.id || (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"));
  if (lista === "clientes") {
    const nome = exigir("nome", "Informe o nome do cliente.");
    const codigo = exigir("codigo", "Informe ou gere um código para a ficha.");
    if (ctx.dados.clientes.some(c => c.id !== id && chaveCodigo(c.codigo) === chaveCodigo(codigo))) {
      throw new ErroCampo("codigo", "Outra ficha já usa este código. Escolha ou gere outro.");
    }
    if (!registro.id && !form.elements.identidade.checked) {
      throw new ErroCampo("identidade", "Confirme a identidade do titular antes de cadastrar.");
    }
    return { ...registro, id, nome, tel: ler("tel"), codigo };
  }
  if (lista === "prod") {
    return { id, nome: exigir("nome", "Informe o nome do produto."), cat: ler("cat"), preco: lerCentavos("preco") / 100, foto: ler("foto") };
  }
  if (lista === "promo") {
    const titulo = exigir("titulo", "Informe o título da promoção.");
    const ate = ler("ate") || null;
    if (form.elements.ate.validity.badInput || (ate && !dataValida(ate))) throw new ErroCampo("ate", "Confira a data de validade.");
    const textoDe = ler("precoDe");
    const textoPor = ler("preco");
    if (!textoPor) throw new ErroCampo("preco", "Informe o preço promocional (por). Se não houver desconto, deixe a oferta fora da aba Promoções.");
    const preco = lerCentavos("preco");
    const precoDe = textoDe ? lerCentavos("precoDe") : null;
    if (precoDe !== null && precoDe <= preco) {
      throw new ErroCampo("precoDe", "O preço “de” precisa ser maior que o preço “por”. Se não houve desconto real, apague o “de”.");
    }
    return {
      id, titulo, texto: ler("texto"),
      precoDe: precoDe === null ? null : precoDe / 100,
      preco: preco / 100,
      ate, foto: ler("foto"),
    };
  }
  let total = lerCentavos("valor", 1);
  let desc = ler("desc");
  if (form.elements.produto?.value) {
    const item = totalDoItem(total, ler("quantidade"));
    if (!item) throw new ErroCampo("quantidade", "Confira a quantidade. Use um número positivo com até três casas decimais, como 2,5.");
    if (item.total === 0) throw new ErroCampo("quantidade", "O total da compra deve ser de pelo menos R$ 0,01.");
    total = item.total;
    desc ||= ctx.dados.prod.find(p => p.id === ler("produto")).nome;
    if (item.quantidade !== "1") desc = `${item.quantidade} × ${desc}`;
  }
  if (tipo === "compra" && !desc) throw new ErroCampo("desc", "Descreva o que o cliente está levando.");
  atualizarPrevisao(form, ctx, operacao);
  if (form.elements.credito.required && !form.elements.credito.checked) {
    throw new ErroCampo("credito", "O pagamento ultrapassa o saldo. Confirme o crédito ou ajuste o valor.");
  }
  if (form.elements.repetido.required && !form.elements.repetido.checked) {
    throw new ErroCampo("repetido", "Já há um lançamento desse valor hoje. Confira para evitar duplicação.");
  }
  return { id, clienteId: ctx.ui.clienteId, tipo, valor: total / 100, desc, data: hoje() };
}

export function confirmarExclusao(ctx, { registro, lista }) {
  const nome = nomes[lista];
  const descricao = esc(registro.nome || registro.titulo);
  const texto = `<p class="subtitulo-folha">${descricao}</p><p>Esta ação não pode ser desfeita.</p>
    ${lista === "clientes" ? senhaDaLoja(ctx.ui) : ""}`;
  return dialogo(`Excluir ${nome}?`, texto, `Excluir ${nome}`, { destruir: true });
}

export function restauracao(ctx, nova, arquivo, loja) {
  const atual = Object.values(ctx.dados).some(itens => itens.length);
  const conteudo = `<p>Confira os registros de <strong>${esc(arquivo)}</strong>.</p>
    ${contagens(nova)}
    <div class="previsao"><span>Total a receber</span><strong>${valor(indice(nova).total, ctx.ui.oculto)}</strong></div>
    ${atual ? `<p>O arquivo vai substituir todos os dados deste navegador. As listas não serão mescladas.</p>
      <label class="aceite"><input type="checkbox" name="substituir" required><span>Quero substituir os dados atuais.</span></label>` : ""}
    ${loja ? `<p>Loja da cópia: <strong>${esc(loja.nome)}</strong> · ${esc(loja.local)}. A senha da loja e a chave de recuperação deste aparelho serão mantidas.</p>`
      : '<p>Backup antigo: as fichas ficarão sem acesso até o titular criar a senha no balcão. Os lançamentos continuam sem assinatura.</p>'}
    ${senhaDaLoja(ctx.ui)}`;
  return dialogo("Restaurar backup", conteudo, atual ? "Substituir dados" : "Restaurar backup", { destruir: atual });
}

export function configurarLoja(loja) {
  const coordenada = valor => typeof valor === "number" ? String(valor).replace(".", ",") : "";
  const conteudo = `<p>Cadastre onde a loja fica para o aviso <strong>Estamos abertos</strong> da área do cliente. O app guarda as coordenadas neste navegador.</p>
    <div class="grupo">
      <button type="button" class="botao secundario" data-acao="usar-localizacao">${i("localizacao", 18)}Usar localização deste aparelho</button>
      <small data-geo-status role="status" aria-live="polite">O navegador só informa a localização depois que você toca no botão.</small>
    </div>
    <div class="coordenadas">
      ${campo("latitude", "Latitude", coordenada(loja.latitude), { opcional: true, attrs: 'inputmode="decimal" placeholder="Ex.: -23,550000" autocomplete="off"' })}
      ${campo("longitude", "Longitude", coordenada(loja.longitude), { opcional: true, attrs: 'inputmode="decimal" placeholder="Ex.: -46,630000" autocomplete="off"' })}
    </div>
    <p class="nota">${i("info", 18)}<span>Preencha as duas coordenadas ou deixe ambas em branco. A localização fica salva só neste navegador.</span></p>
    <div class="grupo">
      <label class="campo" for="f-raio">Raio do aviso (metros)</label>
      <input name="raio" id="f-raio" type="number" inputmode="numeric" min="${RAIO_MIN}" max="${RAIO_MAX}" step="1" value="${esc(loja.raio)}" required>
      <small>De ${RAIO_MIN} a ${RAIO_MAX} metros. O GPS do celular pode variar dezenas de metros; use uma margem confortável.</small>
    </div>
    <label class="aceite"><input type="checkbox" name="aberta" ${loja.aberta ? "checked" : ""}><span>Loja aberta agora</span></label>
    <p class="nota">${i("alerta", 18)}<span>O aviso só aparece no aparelho de quem permitiu notificações e localização, com o app aberto e dentro do raio. Não funciona em segundo plano nem com o app fechado.</span></p>`;
  return dialogo("Loja e proximidade", conteudo, "Salvar localização", { cancelar: "Cancelar" });
}

export function configurarAvisos(avisos, loja, estado) {
  const temLoja = loja.latitude !== null && loja.longitude !== null;
  const textoPermissao = estado.permissao === "granted" ? "Permissão de notificações: permitida neste navegador."
    : estado.permissao === "denied" ? "Permissão de notificações: bloqueada. Libere nas configurações do site ou do navegador para ativar."
      : estado.permissao === "indisponivel" ? "Este navegador não oferece notificações; os avisos não podem ser ativados aqui."
        : "Ao salvar com um aviso marcado, o navegador pedirá permissão para mostrar notificações.";
  const textoLoja = !temLoja
    ? "A loja ainda não cadastrou a localização no painel. Por isso o aviso de proximidade não pode ser ativado."
    : `Loja cadastrada com raio de ${loja.raio} m e marcada como ${loja.aberta ? "aberta" : "fechada"} agora.`;
  const conteudo = `<p>Escolha quais avisos este aparelho pode mostrar. Nada é enviado para a loja nem para outros serviços.</p>
    <fieldset>
      <legend class="campo">Avisos que quero receber neste aparelho</legend>
      <div class="opcoes-avisos">
        <label class="opcao-aviso"><input type="checkbox" name="promos" ${avisos.promos ? "checked" : ""}>
          <span><strong>Novas promoções</strong><small>Quando uma oferta nova ou alterada entra em vigor, com o app aberto.</small></span></label>
        <label class="opcao-aviso"><input type="checkbox" name="proximidade" ${avisos.proximidade ? "checked" : ""}>
          <span><strong>Estamos abertos por perto</strong><small>Enquanto o app estiver aberto, usa sua localização para avisar quando você estiver a até ${loja.raio} m da loja e ela estiver aberta.</small></span></label>
      </div>
    </fieldset>
    <p class="nota">${i("sino", 18)}<span>${esc(textoPermissao)}</span></p>
    <p class="nota">${i("localizacao", 18)}<span>${esc(textoLoja)}</span></p>
    <div class="nota">
      <div><strong>Como funciona e limites</strong>
        <ul class="lista-ajuda">
          <li>Os avisos valem só neste aparelho e enquanto o app estiver aberto e visível. Não há envio em segundo plano, com o app fechado, por SMS ou por push de um servidor.</li>
          <li>A localização é usada apenas para calcular a distância até a loja. Sua posição não é gravada nem enviada; o app guarda só a data do último aviso.</li>
          <li>As promoções exibidas são as cadastradas pela loja neste app. Confira preço e prazo na aba Promoções.</li>
          <li>Desmarque os avisos e salve para desligar tudo e apagar o histórico de avisos. A permissão do navegador pode ser alterada nas configurações do site.</li>
        </ul>
      </div>
    </div>`;
  return dialogo("Avisos", conteudo, "Salvar avisos", { cancelar: "Cancelar" });
}

export function avisoFoto(mensagem) {
  return dialogo("Foto não anexada", `<p class="erro">${esc(mensagem)}</p><p>Escolha uma imagem JPG, PNG, WebP ou AVIF, ou tente outra foto.</p>`,
    "", { cancelar: "Fechar" });
}

export function preferencias(ui, podeInstalar) {
  const opcoes = [["sistema", "Sistema", "sistema"], ["light", "Claro", "sol"], ["dark", "Escuro", "lua"]];
  const aparencia = `<fieldset><legend>Aparência</legend><div class="temas">${opcoes.map(([chave, nome, icone]) =>
    `<label><input name="tema" type="radio" value="${chave}" ${ui.tema === chave ? "checked" : ""}>
      <span>${i(icone, 18)}${nome}</span></label>`).join("")}</div></fieldset>`;
  const exemplos = ui.demo ? botao("sair-demo", "Sair da demo", "sair", "secundario")
    : botao("demo", "Testar com exemplos", "demo", "secundario");
  const conteudo = `${aparencia}
    <section><h3>Segurança neste aparelho</h3>
      <p>${ui.previa ? "Seu extrato exige código e senha. Saia ao terminar. Após 2 minutos sem uso, a consulta será encerrada."
        : "O painel bloqueia após 5 minutos sem uso. Antes de entregar o aparelho, use a área do cliente ou a tela de assinatura."}</p>
      ${ui.previa || ui.demo ? "" : `<div class="acoes-protecao">${botao("dados-loja", "Dados dos recibos", "editar", "secundario")}
      ${botao("trocar-loja", "Alterar senha da loja", "cadeado", "secundario")}</div>`}
    </section>
    ${ui.demo ? "" : `<section><h3>Avisos e localização</h3>
      <p>${ui.previa ? "Escolha se este aparelho avisa sobre promoções novas e quando a loja estiver aberta por perto."
        : "Cadastre onde a loja fica para o aviso de proximidade e veja como os avisos funcionam."}</p>
      ${botao("avisos", ui.previa ? "Configurar meus avisos" : "Localização e avisos da loja", "sino", "secundario")}
    </section>`}
    ${ui.previa ? "" : exemplos}
    <section><h3>Atendente da loja (nuvem)</h3>
      <p>O atendente usa sua própria senha para acessar a caderneta na nuvem. Apenas o dono pode cadastrar novos atendentes.</p>
      <div class="acoes-protecao">
        ${botao("login-atendente", "Entrar como atendente", "pessoa", "secundario")}
        ${!ui.demo ? botao("cadastrar-atendente", "Cadastrar novo atendente", "usuario-adicionar", "secundario") : ""}
      </div>
    </section>
    ${podeInstalar ? botao("instalar", "Instalar neste aparelho", "baixar", "secundario") : ""}`;
  return dialogo("Preferências", conteudo, "", { cancelar: "Concluir" });
}

export function avisoArquivo(mensagem, repetir = true, titulo = "Não foi possível restaurar") {
  return dialogo(titulo, `<p>${esc(mensagem)}</p><p>Os dados atuais foram mantidos.</p>`,
    repetir ? "Escolher outro arquivo" : "", { cancelar: "Fechar" });
}
