import { areaAssinatura } from "./assinatura.js";
import {
  ACEITE, declaracao, horarioLocal, RECEBIMENTO, REVERSAO, saldoDepois, tituloTipo,
} from "./comprovantes.js";
import { campo, dialogo, senhaCampo, senhaDaLoja } from "./formularios.js";
import { botao, dataCurta, esc, i } from "./interface.js";
import { ajustar, emCentavos, moeda } from "./modelo.js";

const aceite = (texto, nome = "aceite") =>
  `<label class="aceite"><input type="checkbox" name="${nome}" required><span>${esc(texto)}</span></label>`;
const nota = texto => `<p class="nota">${i("escudo", 18)}<span>${esc(texto)}</span></p>`;
const linha = (rotulo, valor) => `<div><dt>${esc(rotulo)}</dt><dd>${esc(valor)}</dd></div>`;
const emReais = saldo => `${saldo < 0 ? "Crédito de " : ""}${moeda(Math.abs(saldo))}`;
const recebedor = () => campo("responsavel", "Nome de quem recebe pela loja", "", { attrs: 'maxlength="100" autocapitalize="words"' });
const lojaCampos = loja => campo("nomeLoja", "Nome da loja", loja?.nome, { attrs: 'maxlength="120" placeholder="Nome que vai no recibo"' })
  + campo("localLoja", "Local de atendimento", loja?.local, { attrs: 'maxlength="160" placeholder="Cidade e estado"' });

function novaSenha(loja) {
  const papel = loja ? "da loja" : "do cliente";
  return senhaCampo("novaSenha", `Nova senha ${papel}`, `Pelo menos ${loja ? 12 : 8} caracteres. Use uma frase que só você conheça.`)
    + senhaCampo("repetirSenha", "Repita a nova senha");
}

export function acessoLoja(tipo, mensagem = "") {
  const primeira = tipo !== "cofre";
  const anterior = tipo === "anterior";
  const titulo = primeira ? "Proteja sua caderneta" : "Entrar no painel";
  const chamada = anterior ? "Há registros anteriores sem senha. A pessoa responsável pela loja deve criar o acesso antes de entregar este aparelho a alguém."
    : primeira ? "Defina quem pode abrir o painel. O nome e o local da loja vão aparecer nos comprovantes."
      : "Use a senha da loja para abrir a caderneta neste navegador.";
  if (!globalThis.crypto?.subtle || !crypto.randomUUID) {
    return `<section class="painel consulta-codigo"><h1 tabindex="-1">Abra em um navegador seguro</h1>
      <p>Este ambiente não oferece a proteção necessária. Use o Chrome ou o Edge atualizado, pelo endereço local da loja ou em HTTPS. Nenhum registro foi alterado.</p></section>`;
  }
  return `<section class="entrada-loja${primeira ? " primeira" : ""}">
    <div class="apresentacao-loja">
      <div><h1 tabindex="-1">Caderneta de fiado</h1><p>${primeira ? "Compras assinadas e recibos de pagamento para a loja e para o cliente." : "O painel está bloqueado. Para consultar uma ficha, entre na área do cliente."}</p>
        ${botao("demo", "Testar com exemplos", "demo", "contorno")}</div>
      <svg class="gravura-acesso" viewBox="0 0 384 212" aria-hidden="true"><use href="#parafuso"/></svg>
      <span>${i("cadeado", 17)}${primeira ? "Uso local neste navegador" : "Dados protegidos neste navegador"}</span>
    </div>
    <div class="form-acesso">
      <h2>${titulo}</h2><p>${chamada}</p>
      ${mensagem ? `<p class="nota" role="status">${esc(mensagem)}</p>` : ""}
      <form id="painel-seguro" novalidate autocomplete="off">
        ${primeira ? `${lojaCampos()}${novaSenha(true)}` : senhaCampo("senhaLoja", "Senha da loja")}
        ${anterior ? aceite("Sou responsável pela loja e autorizo proteger os registros anteriores com esta senha.", "converter") : ""}
        <div class="erro" role="alert" id="erro-acesso"></div>
        <button type="submit" class="botao primario">${i(primeira ? "escudo" : "cadeado", 18)}${primeira ? "Criar acesso da loja" : "Entrar na loja"}</button>
      </form>
      ${primeira ? `<small>Você receberá uma chave de recuperação. Guarde-a fora do aparelho.</small>` : botao("recuperacao", "Esqueci a senha da loja", null, "texto")}
    </div>
  </section>`;
}

export function guardarRecuperacao(codigo) {
  return dialogo("Guarde a chave de recuperação", `<p>Use esta chave se esquecer a senha da loja. Anote e guarde em lugar seguro, longe do aparelho. Ela dá acesso a toda a caderneta.</p>
    <code class="chave-resgate">${esc(codigo)}</code>
    <small>Esta chave aparece uma vez. Ela vale para a caderneta atual, não para abrir backups antigos. Sem senha e sem chave, não há recuperação local.</small>
    ${aceite("Guardei a chave em local privado.")}`, "Salvar e abrir painel");
}

export function alterarSenhaLoja(recuperar) {
  const atual = recuperar
    ? senhaCampo("chave", "Chave de recuperação", "Digite a chave que você guardou ao proteger a caderneta. Os traços são opcionais.")
    : senhaCampo("senhaLoja", "Senha atual da loja");
  return dialogo(recuperar ? "Recuperar o painel" : "Alterar senha da loja",
    `${atual}${novaSenha(true)}
      ${nota("A chave de recuperação anterior deixará de valer. Baixe um novo backup depois da troca. As cópias antigas ainda exigem a senha da época.")}`,
    "Salvar nova senha");
}

export function dadosLoja(loja, ui) {
  return dialogo("Dados dos recibos", `${lojaCampos(loja)}
    <small>As alterações valem para os próximos comprovantes. Os já emitidos preservam os dados originais.</small>${senhaDaLoja(ui)}`, "Salvar dados");
}

export function acessoTitular(c, ui) {
  const ativo = Boolean(c.acesso);
  const eventos = { ativacao: "Senha criada", troca: "Troca pelo titular", redefinicao: "Redefinição no balcão", exemplo: "Exemplo" };
  const historico = ativo ? `<div><h3>Histórico da senha</h3><dl class="detalhes">${c.acesso.historico.slice().reverse()
    .map(h => linha(eventos[h.evento], `${new Date(h.quando).toLocaleString("pt-BR")}${h.responsavel ? ` · ${h.responsavel}` : ""}`)).join("")}</dl></div>` : "";
  return dialogo(ativo ? "Senha do cliente" : "Ativar acesso",
    `<p class="subtitulo-folha">${esc(c.nome)}</p>${historico}
    <p>${ativo ? "Se o cliente esqueceu a senha, confira a identidade dele antes de redefinir. A nova senha substitui a antiga, preservando as compras anteriores."
      : "Confira a identidade do titular. Só ele deve escolher a senha na próxima tela."}</p>
    ${aceite("Conferi a identidade do titular presente no balcão.", "identidade")}
    ${ativo ? campo("responsavel", "Nome de quem conferiu pela loja", "", { attrs: 'maxlength="100" autocapitalize="words"' }) : ""}
    ${ativo ? senhaDaLoja(ui) : ""}`,
    ativo ? "Redefinir senha" : "Entregar ao cliente");
}

export function escolherSenhaCliente(c, troca = false) {
  return dialogo(troca ? "Trocar minha senha" : "Crie sua senha",
    `<p class="subtitulo-folha">${esc(c.nome)}</p><p>Seu código é <strong>${esc(c.codigo)}</strong>. Digite sua senha sem mostrar a ninguém. Não a salve no navegador da loja.</p>
      ${troca ? senhaCampo("senhaCliente", "Sua senha atual") : ""}${novaSenha(false)}
      ${nota("Você usará código e senha para consultar a ficha e a senha para assinar compras. Depois de continuar, devolva o aparelho à loja para autorizar a gravação.")}`,
    "Continuar");
}

function resumoOperacao(item, cliente, loja, antes, mostrarSaldo) {
  const compra = item.tipo === "compra";
  return `<div class="conferencia">
    <div class="valor-documento"><small>${compra ? "Compra no fiado" : "Pagamento do fiado"}</small>
      <strong>${moeda(emCentavos(item.valor))}</strong></div>
    <dl class="detalhes">
      ${linha("Cliente", cliente.nome)}
      ${linha("Loja", loja.nome)}
      ${linha("Local", loja.local)}
      ${linha("Data", dataCurta(item.data))}
      ${item.desc ? linha(compra ? "Itens" : "Referência", item.desc) : ""}
      ${compra ? "" : linha("Forma", item.meio)}
      ${item.pix ? linha("ID do Pix", `Final ${item.pix.final}`) : ""}
      ${mostrarSaldo ? linha("Saldo antes", emReais(antes)) + linha("Saldo após", emReais(ajustar(antes, item))) : ""}
    </dl>
  </div>`;
}

export function assinarCompra({ item, cliente, loja }, ui) {
  return dialogo("Confira sua compra", `${resumoOperacao(item, cliente, loja, null, false)}
    <small>Se algo estiver errado, cancele. A loja guarda o desenho no comprovante desta compra para conferir o lançamento.</small>
    ${areaAssinatura("do cliente")}
    ${senhaCampo("senhaCliente", "Sua senha de cliente", ui.demo ? `Exemplo de Marina: ${ui.senhaExemplo}` : "Digite em particular. Não salve a senha neste aparelho.")}
    ${aceite(ACEITE)}`, "Assinar compra");
}

export function autorizarEntrega({ item, cliente, loja, antes, evento }, ui) {
  const compra = Boolean(item);
  const acao = compra ? "Registrar compra" : evento === "cadastro" ? "Cadastrar cliente" : "Salvar nova senha";
  return dialogo("Devolva o aparelho à loja", `
    <p class="nota">${i("cadeado", 18)}<span>${compra ? "Compra assinada" : "Senha escolhida"}. Falta a confirmação da loja. Nada foi gravado ainda.</span></p>
    ${compra ? `${resumoOperacao(item, cliente, loja, antes, true)}
      <div class="rubrica"><img src="${esc(item.comprovante.assinatura)}" alt="Assinatura feita pelo cliente"></div>`
      : `<p class="subtitulo-folha">${esc(cliente.nome)}</p><p>Código: ${esc(cliente.codigo)}</p>`}
    ${ui.demo ? nota("Demonstração: a confirmação da loja está simulada.") : senhaDaLoja(ui)}`, acao);
}

export function confirmarPagamento({ item, cliente, loja, antes }, ui) {
  return dialogo("Confirmar recebimento", `
    ${resumoOperacao(item, cliente, loja, antes, true)}
    ${recebedor()}${areaAssinatura("de quem recebeu")}
    ${senhaDaLoja(ui)}${aceite(RECEBIMENTO)}`, "Registrar recebimento");
}

export function confirmarEstorno(item, c, saldo, ui) {
  const depois = ajustar(saldo, { tipo: "estorno", tipoOriginal: item.tipo, valor: item.valor });
  return dialogo("Estornar lançamento", `
    <p class="subtitulo-folha">${esc(c.nome)}</p>
    <p>${tituloTipo(item.tipo)} de <strong>${moeda(emCentavos(item.valor))}</strong> · ${dataCurta(item.data)}<br>${esc(item.desc)}</p>
    ${item.comprovante ? `<p>Comprovante ${esc(item.comprovante.numero)}${item.comprovante.meio ? ` · ${esc(item.comprovante.meio)}` : ""}</p>` : ""}
    <div class="previsao"><span>Após o estorno</span><strong>${emReais(depois)}</strong></div>
    ${nota("O original continuará no extrato, marcado como estornado. Para corrigir o valor, faça um novo lançamento depois.")}
    ${campo("desc", "Motivo do estorno", "", { attrs: 'maxlength="300"' })}
    ${campo("responsavel", "Responsável pelo estorno", "", { attrs: 'maxlength="100"' })}
    ${senhaDaLoja(ui)}${aceite(REVERSAO)}`, "Confirmar estorno", { destruir: true });
}

export function localizarRecibo() {
  return dialogo("Conferir comprovante", `
    ${campo("numero", "Número do comprovante ou ID do Pix", "", {
      attrs: 'autocapitalize="characters" spellcheck="false" maxlength="80" placeholder="P-XXXX-XXXX-XXXX-XXXX"',
      dica: "O ID do Pix só funciona se a loja o informou no recebimento.",
    })}
    ${campo("valorVia", "Valor na via (R$)", "", { opcional: true, attrs: 'inputmode="decimal" placeholder="0,00"' })}
    <p>Compare o titular, a data e a situação com a via apresentada. Em caso de dúvida, confira o extrato da loja.</p>`, "Conferir");
}

export function documento(ctx, item, { conferindo = false, somenteVia = false } = {}) {
  const { ui, ix, dados } = ctx;
  const c = item.comprovante;
  const estorno = ix.estornos.get(item.id);
  const compra = item.tipo === "compra";
  const reverte = item.tipo === "estorno";
  const tipo = reverte ? `Estorno de ${tituloTipo(item.tipoOriginal).toLowerCase()}` : compra ? "Compra no fiado" : "Recibo de pagamento";
  const resultado = estorno ? "Este lançamento foi estornado. Confira o motivo e a data abaixo."
    : compra ? "Este documento confirma uma compra. Para conferir um pagamento, procure o recibo de quem recebeu."
      : reverte ? "Este documento registra um estorno. Confira o lançamento original."
        : "Este pagamento já consta no extrato. Confira o titular e não dê baixa outra vez.";
  const situacao = estorno ? `<div class="aviso-estorno"><strong>Estornado integralmente</strong>
    <p>${esc(estorno.desc)} · ${horarioLocal(estorno.comprovante)}<br>${esc(estorno.comprovante.numero)}</p></div>` : "";
  const demo = ui.demo ? '<strong class="marca-demo">DEMONSTRAÇÃO · SEM VALOR</strong>' : "";
  const numeroVia = c?.numero ?? item.numero;
  const temVia = Boolean(c || numeroVia);
  const via = c ? `<article class="via" data-via>${demo}
    <div class="titulo-via"><h3>${tipo}</h3><span>${esc(c.numero)}</span></div>
    ${situacao}
    <div class="valor-documento"><small>${reverte ? "Valor estornado" : compra ? "Valor da compra" : "Valor recebido"}</small>
      <strong>${moeda(emCentavos(item.valor))}</strong></div>
    <dl class="detalhes">
      ${linha("Loja", c.loja)}${linha("Local", c.local)}${linha("Cliente", c.nome)}
      ${linha("Registro", horarioLocal(c))}
      ${c.referencia ? linha("Original", c.referencia) : ""}
      ${item.desc ? linha(reverte ? "Motivo" : compra ? "Itens" : "Referência", item.desc) : ""}
      ${c.meio ? linha("Forma", c.meio) : ""}
      ${c.pix ? linha("ID do Pix", `Final ${c.pix.final}`) : ""}
      ${c.responsavel ? linha("Responsável", c.responsavel) : ""}
      ${linha("Saldo antes", emReais(c.antes))}${linha("Saldo na emissão", emReais(saldoDepois(item)))}
    </dl>
    <p>${esc(declaracao(item.tipo))}</p>
    ${c.assinatura ? `<div class="rubrica"><img src="${esc(c.assinatura)}" alt="Assinatura ${compra ? "do cliente" : "de quem recebeu"}">
      <small>${esc(compra ? c.nome : c.responsavel)}</small></div>` : ""}
    <div class="selo-recibo">${i("escudo", 17)}${compra ? "Senha do cliente e selo da loja conferidos" : "Confirmado pela loja · selo local verificado"}</div>
    <small>${compra ? "Esta compra não comprova pagamento. " : ""}Horário do aparelho. Confira a situação pelo número no balcão. Este comprovante não substitui a nota fiscal.</small>
  </article>` : temVia ? `<article class="via" data-via>${demo}
    <div class="titulo-via"><h3>${tipo}</h3><span>${esc(numeroVia)}</span></div>
    <div class="valor-documento"><small>Valor recebido</small>
      <strong>${moeda(emCentavos(item.valor))}</strong></div>
    <dl class="detalhes">
      ${item.desc ? linha("Referência", item.desc) : ""}
    </dl>
    <p>Pagamento registrado na caderneta. Confira a situação pelo número no balcão.</small>
  </article>` : `<div class="via">${demo}${situacao}<h3>Lançamento anterior</h3>
    <p>${esc(dados.clientes.find(c => c.id === item.clienteId)?.nome)}</p>
    <p>${tituloTipo(item.tipo)} de ${moeda(emCentavos(item.valor))} · ${dataCurta(item.data)}</p>
    <p>${esc(item.desc)}</p>${nota("Este registro veio da versão anterior e não tem comprovante assinado neste aplicativo.")}</div>`;
  if (somenteVia) {
    return dialogo("Via do cliente", `${via}
      <small>O painel está bloqueado. Você pode fotografar a via. Ao terminar, toque em Concluir e devolva o aparelho.</small>`,
      "", { cancelar: "Concluir" });
  }
  const mostrar = c && !ui.previa
    ? botao("mostrar-via", "Bloquear e mostrar ao cliente", "cadeado", "secundario mostrar-via", item.id) : "";
  const corrigir = !ui.previa && !estorno && !reverte
    ? botao("estornar", "Estornar lançamento", "girar", "texto excluir", item.id) : "";
  const aviso = conferindo ? `<div class="resultado-conferencia" role="status">${nota(resultado)}</div>` : "";
  return dialogo(c ? "Comprovante" : "Detalhes", `${aviso}${mostrar}${via}${corrigir}`,
    c ? "Imprimir / salvar PDF" : "", { cancelar: "Concluir" });
}

export function confirmarDownload(tipo) {
  const vendas = tipo === "vendas";
  const planilha = tipo === "csv" || tipo === "fiado" || tipo === "estoque";
  return dialogo(vendas ? "Baixar relatório de vendas" : planilha ? "Baixar planilha" : "Baixar backup protegido",
    `<p>${vendas ? "O relatório lista os fiados registrados (vendas a receber). Ele não tem senha e contém dados pessoais: guarde-o em local privado." : planilha ? "A planilha ficará sem senha e contém dados pessoais. Guarde-a em local privado." : "A cópia inclui fichas, acessos e comprovantes. Para abri-la, guarde a senha da loja usada hoje, mesmo se mudar a senha depois."}</p>
    ${senhaCampo("senhaLoja", "Senha da loja")}`, vendas ? "Baixar relatório" : planilha ? "Baixar CSV" : "Baixar backup");
}

export function pedirSenhaCopia(conferir = false) {
  return dialogo("Abrir backup protegido", `
    ${senhaCampo("senhaCopia", "Senha do backup", "Use a senha da loja que valia quando você baixou a cópia.")}
    <p>${conferir ? "Vamos comparar o arquivo com a caderneta aberta. Nenhum registro será substituído."
      : "Você poderá conferir a cópia antes de restaurar."}</p>`, "Conferir cópia");
}

export function resultadoCopia({ situacao, faltam }, nome) {
  const texto = situacao === "outra" ? "O arquivo pertence a outra caderneta. Verifique se escolheu a cópia da loja certa."
    : situacao === "igual" ? "O arquivo contém os mesmos registros, acessos e comprovantes da caderneta aberta."
      : "O arquivo abre com essa senha, mas o conteúdo difere da caderneta aberta. Salve uma cópia atualizada e guarde a anterior.";
  const aviso = faltam ? `<p class="nota">${i("alerta", 18)}<span>${faltam === 1 ? "1 comprovante ficou" : `${faltam} comprovantes ficaram`} fora da cópia.</span></p>` : "";
  return dialogo(situacao === "igual" ? "Backup conferido" : "Backup diferente",
    `<p class="subtitulo-folha">${esc(nome)}</p><p>${texto}</p>${aviso}<small>Nenhum dado foi substituído.</small>`,
    "", { cancelar: "Concluir" });
}
