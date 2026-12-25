import { moeda } from "./modelo.js";

const entidades = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (texto = "") => String(texto).replace(/[&<>"']/g, c => entidades[c]);
export const quantidade = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const dataCurta = iso => iso ? iso.split("-").reverse().join("/") : "Sem data";

const caminhos = {
  fiado: '<rect x="5" y="3" width="15" height="18" rx="2.5"/><path d="M3 7h4m-4 5h4m-4 5h4m4-10h5m-5 4h4"/>',
  prod: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm0 20V12m9-5-9 5-9-5m4.5-2.5 9 5V13"/>',
  promo: '<path d="M3 5a2 2 0 0 1 2-2h7l9 9a2 2 0 0 1 0 2.8l-6.2 6.2a2 2 0 0 1-2.8 0l-9-9Z"/><circle cx="8" cy="8" r="1.4"/>',
  backup: '<ellipse cx="11" cy="5" rx="8" ry="3"/><path d="M3 5v13c0 1.8 3.6 3 8 3m8-16v5M3 11.5c0 2 4 3 9 3m6-1.5v9m-4-4 4 4 4-4"/>',
  local: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 14h16M8 17h.01m3 0h.01"/>',
  fechar: '<path d="m6 6 12 12M18 6 6 18"/>',
  mais: '<path d="M5 12h14M12 5v14"/>',
  seta: '<path d="m9 5 7 7-7 7"/>',
  voltar: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  baixo: '<path d="m6 9 6 6 6-6"/>',
  sair: '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m6-13 5 5-5 5M8 12h12"/>',
  pessoa: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
  engrenagem: '<path d="m9.6 3 .6-1h3.6l.6 2c.6.2 1.3.5 1.9.9l2-.9 2.6 2.6-.9 2c.4.7.6 1.3.8 2l1.7.6v3.2l-2 .6-.8 1.6.8 1.9-2.5 2.4-2-.9-1.9.7-.6 1.6h-3.4l-.6-1.8-1.9-.9-2 .8-2.4-2.5.9-2-.8-1.9-1.8-.6V10l2-.6.8-1.8-.8-2 2.4-2.3 2.1.9 1.4-.5Z" transform="translate(1.2 1) scale(.9)"/><circle cx="12" cy="12" r="3.4"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  oculto: '<path d="m3 3 18 18M10 5.3 12 5c6.5 0 10 7 10 7s-.8 1.6-2.4 3.2M6 6.7C3.3 9 2 12 2 12s3.5 7 10 7c1.9 0 3.7-.6 5.1-1.6M10 10a3 3 0 0 0 4 4"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1"/>',
  busca: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  filtro: '<path d="M3 5h18M6 12h12M9 19h6"/>',
  ordem: '<path d="M7 20V4M3 8l4-4 4 4m6-4v16m-4-4 4 4 4-4"/>',
  compra: '<path d="M3 4h2l3.3 12h10L21 8H6.4"/><circle cx="10" cy="20" r="1"/><circle cx="17" cy="20" r="1"/>',
  pag: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
  editar: '<path d="m4 16 12-12a2.7 2.7 0 1 1 4 4L8 20l-5 1ZM14 6l4 4"/>',
  lixeira: '<path d="M3 6h18M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14M9 6V3h6v3m-5 4v7m4-7v7"/>',
  baixar: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  importar: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  planilha: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-18 5h18M10 9v11"/>',
  correto: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
  demo: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4Z"/>',
  girar: '<path d="M4 11a8 8 0 0 1 14-4l2 2m0-5v5h-5m5 4a8 8 0 0 1-14 4l-2-2m0 5v-5h5"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  lua: '<path d="M20.7 14.2A9 9 0 0 1 9.8 3.3a9 9 0 1 0 10.9 10.9Z"/>',
  sistema: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M12 18v3m-4 0h8"/>',
  imprimir: '<path d="M6 9V3h12v6M6 17H3v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6h-3M6 14h12v7H6zm11-2h.01"/>',
  sino: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10.3 21a2 2 0 0 0 3.4 0"/>',
  camera: '<path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',
  alca: '<circle cx="9" cy="6" r="1.45" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.45" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.45" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.45" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.45" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.45" fill="currentColor" stroke="none"/>',
  subir: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  descer: '<path d="M12 5v14m-6-6 6 6 6-6"/>',
  localizacao: '<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  alerta: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V13m0 4h.01"/>',
  escudo: '<path d="M12 3 4.5 6v5.2c0 4.6 3.2 8 7.5 9.8 4.3-1.8 7.5-5.2 7.5-9.8V6Z"/><path d="m9 12 2 2 4-4"/>',
  cadeado: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  recibo: '<path d="M5 3v18l3.5-2 3.5 2 3.5-2 3.5 2V3L15.5 5 12 3 8.5 5 5 3Zm4 6h6m-6 4h6"/>',
};

export function i(nome, tamanho = 20) {
  return `<svg width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" class="icone" aria-hidden="true">${caminhos[nome]}</svg>`;
}

export function arte(nome) {
  return `<svg class="desenho ${nome}" viewBox="0 0 240 152" aria-hidden="true"><use href="#${nome}"/></svg>`;
}

export function botao(acao, texto, icone, classe = "", id = "") {
  return `<button class="botao ${classe}" type="button" data-acao="${acao}"${id ? ` data-id="${esc(id)}"` : ""}>${icone ? i(icone, 18) : ""}${esc(texto)}</button>`;
}

export function iconeBotao(acao, texto, icone, classe = "") {
  return `<button class="so-icone ${classe}" type="button" data-acao="${acao}" title="${esc(texto)}" aria-label="${esc(texto)}">${i(icone)}</button>`;
}

export function verValores(oculto) {
  return iconeBotao("privacidade", oculto ? "Mostrar valores" : "Ocultar valores", oculto ? "oculto" : "olho", "ver-valores");
}

export function valor(n, oculto) {
  return oculto ? "R$ ••••" : moeda(n);
}

export function destaque(n, oculto, mensal = false) {
  const numero = valor(n, oculto).slice(3);
  // Proporção dos algarismos tabulares, separadores e prefixo no espaço disponível.
  const separadores = numero.match(/[.,]/g)?.length ?? 0;
  const largura = (mensal ? 1.6 : 1.15) + (numero.length - separadores) * .6 + separadores * .27;
  const ajuste = `style="--ajuste:${(100 / largura).toFixed(2)}cqi"`;
  const classe = numero.length > 12 ? " longo" : "";
  if (mensal) return `<strong class="valor-mes${classe}" ${ajuste}>R$ ${numero}</strong>`;
  return `<div class="valor-grande${classe}" ${ajuste}><span>R$</span> ${numero}</div>`;
}

export function titulo(texto, acao = "") {
  return `<div class="linha-titulo"><h1 tabindex="-1">${esc(texto)}</h1>${acao}</div>`;
}

export function semItens(desenho, chamada, instrucao, acoes = "") {
  return `<div class="vazio">${arte(desenho)}<h2>${chamada}</h2>
    <p>${instrucao}</p>${acoes ? `<div class="botoes">${acoes}</div>` : ""}</div>`;
}

export function selecionar(nome, rotulo, icone, opcoes, atual) {
  return `<label class="selecao">${i(icone, 18)}<select name="${nome}" aria-label="${esc(rotulo)}">
    ${opcoes.map(([chave, texto]) => `<option value="${esc(chave)}" ${atual === chave ? "selected" : ""}>${esc(texto)}</option>`).join("")}
    </select>${i("baixo", 16)}</label>`;
}

export function ferramentas(consulta, exemplo, seletores = "") {
  return `<div class="ferramentas">
    <div class="busca">${i("busca", 19)}
      <input type="search" id="busca" value="${esc(consulta.busca)}" aria-label="${esc(exemplo)}" placeholder="${esc(exemplo)}" autocomplete="off">
    </div>${seletores}
  </div>`;
}

export function semResultado(rotulo, detalhe, limpar = true) {
  return `<div class="sem-resultado"><h3>${rotulo}</h3><p>${detalhe}</p>
    ${limpar ? botao("limpar", "Limpar filtros", null, "texto") : ""}</div>`;
}
