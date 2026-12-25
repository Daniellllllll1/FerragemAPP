import { emCentavos, hoje, moeda, promocaoAtiva } from "./modelo.js";

// Preferências ficam fora do backup: permissões e consentimentos pertencem a
// este aparelho e não devem viajar junto com os dados da loja.
export const CHAVE_AVISOS = "ferragem-avisos-v2";
export const CHAVE_LOJA = "ferragem-loja-v2";
export const RAIO_MIN = 30;
export const RAIO_MAX = 5000;
export const RAIO_PADRAO = 150;
export const COOLDOWN_PROXIMIDADE = 6 * 60 * 60 * 1000;
const MAX_VISTAS = 200;

export class ErroLoja extends Error {
  constructor(campo, mensagem) {
    super(mensagem);
    this.campo = campo;
  }
}

const lerJson = (storage, chave) => {
  try {
    const bruto = storage?.getItem(chave);
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
};

export const lojaPadrao = () => ({ latitude: null, longitude: null, raio: RAIO_PADRAO, aberta: false });

export function normalizarLoja(valor) {
  const base = lojaPadrao();
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return base;
  const { latitude, longitude, raio, aberta } = valor;
  const temCoordenadas = Number.isFinite(latitude) && Number.isFinite(longitude)
    && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const distancia = Number.isInteger(raio) && raio >= RAIO_MIN && raio <= RAIO_MAX ? raio : RAIO_PADRAO;
  return {
    latitude: temCoordenadas ? latitude : null,
    longitude: temCoordenadas ? longitude : null,
    raio: distancia,
    aberta: temCoordenadas && aberta === true,
  };
}

export function validarLoja(loja) {
  if (!loja || typeof loja !== "object") throw new ErroLoja("latitude", "Confira a localização da loja.");
  const { latitude, longitude, raio, aberta } = loja;
  const vazia = v => v === null || v === undefined || v === "";
  let lat = null;
  let lon = null;
  if (!vazia(latitude) || !vazia(longitude)) {
    lat = typeof latitude === "number" ? latitude : Number(String(latitude).trim().replace(",", "."));
    lon = typeof longitude === "number" ? longitude : Number(String(longitude).trim().replace(",", "."));
    if (vazia(latitude) || !Number.isFinite(lat) || Math.abs(lat) > 90) {
      throw new ErroLoja("latitude", "Informe a latitude da loja entre -90 e 90. Ex.: -23,550000.");
    }
    if (vazia(longitude) || !Number.isFinite(lon) || Math.abs(lon) > 180) {
      throw new ErroLoja("longitude", "Informe a longitude da loja entre -180 e 180. Ex.: -46,630000.");
    }
  }
  const distancia = Number(typeof raio === "number" ? raio : String(raio ?? "").trim().replace(",", "."));
  if (!Number.isInteger(distancia) || distancia < RAIO_MIN || distancia > RAIO_MAX) {
    throw new ErroLoja("raio", `Escolha uma distância inteira entre ${RAIO_MIN} e ${RAIO_MAX} metros.`);
  }
  if (aberta === true && lat === null) {
    throw new ErroLoja("aberta", "Informe a localização da loja antes de marcá-la como aberta.");
  }
  return { latitude: lat, longitude: lon, raio: distancia, aberta: aberta === true };
}

export function lerLoja(storage = globalThis.localStorage) {
  return normalizarLoja(lerJson(storage, CHAVE_LOJA));
}

export function salvarLoja(loja, storage = globalThis.localStorage) {
  const normalizada = validarLoja(loja);
  try {
    storage.setItem(CHAVE_LOJA, JSON.stringify(normalizada));
  } catch {
    throw new Error("Não foi possível salvar a localização neste navegador. Confira o espaço e as permissões.");
  }
  return normalizada;
}

export const avisosPadrao = () => ({
  promos: false, proximidade: false, desdePromos: "", desdeProximidade: "", vistas: [], ultimoProximo: 0,
});

export function normalizarAvisos(valor) {
  const base = avisosPadrao();
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return base;
  const data = texto => typeof texto === "string" && Number.isFinite(Date.parse(texto)) ? texto : "";
  const promos = valor.promos === true;
  const proximidade = valor.proximidade === true;
  const vistas = Array.isArray(valor.vistas)
    ? [...new Set(valor.vistas.filter(item => typeof item === "string" && item.length > 0 && item.length <= 120))].slice(-MAX_VISTAS)
    : [];
  return {
    promos, proximidade,
    desdePromos: promos ? data(valor.desdePromos) : "",
    desdeProximidade: proximidade ? data(valor.desdeProximidade) : "",
    vistas,
    ultimoProximo: Number.isFinite(valor.ultimoProximo) && valor.ultimoProximo > 0 ? valor.ultimoProximo : 0,
  };
}

export function lerAvisos(storage = globalThis.localStorage) {
  return normalizarAvisos(lerJson(storage, CHAVE_AVISOS));
}

export function salvarAvisos(avisos, storage = globalThis.localStorage) {
  const normalizados = normalizarAvisos(avisos);
  try {
    storage.setItem(CHAVE_AVISOS, JSON.stringify(normalizados));
  } catch {
    throw new Error("Não foi possível salvar as preferências de avisos neste navegador.");
  }
  return normalizados;
}

export function maximoVistas() {
  return MAX_VISTAS;
}

export function distanciaMetros(latA, lonA, latB, lonB) {
  const rad = grau => grau * Math.PI / 180;
  const dLat = rad(latB - latA);
  const dLon = rad(lonB - lonA);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(latA)) * Math.cos(rad(latB)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function formatarDistancia(metros) {
  if (!Number.isFinite(metros) || metros < 0) return "";
  if (metros < 1000) {
    const arredondado = metros < 95 ? Math.max(1, Math.round(metros)) : Math.round(metros / 10) * 10;
    if (arredondado < 1000) return `${arredondado} m`;
    return `${(arredondado / 1000).toFixed(1).replace(".", ",")} km`;
  }
  return `${(metros / 1000).toFixed(metros >= 10000 ? 0 : 1).replace(".", ",")} km`;
}

// Identifica o conteúdo da oferta, não só o id: editar preço, texto ou prazo
// conta como uma nova oferta; trocar apenas a foto não dispara outro aviso.
export function assinaturaPromocao(p) {
  const texto = JSON.stringify([p.titulo, p.texto ?? "", p.precoDe ?? null, p.preco ?? null, p.ate ?? null]);
  let hash = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${p.id}:${(hash >>> 0).toString(36)}`;
}

export function promocoesAtivas(dados, dia = hoje()) {
  return dados.promo.filter(p => promocaoAtiva(p, dia));
}

export function promocoesPendentes(dados, avisos, dia = hoje()) {
  const vistas = new Set(avisos.vistas);
  return promocoesAtivas(dados, dia).filter(p => !vistas.has(assinaturaPromocao(p)));
}

export function resumoPromocao(p) {
  if (p.precoDe !== null && p.precoDe !== undefined && p.preco !== null && p.preco !== undefined) {
    return `${p.titulo}: de ${moeda(emCentavos(p.precoDe))} por ${moeda(emCentavos(p.preco))}`;
  }
  if (p.preco !== null && p.preco !== undefined) return `${p.titulo}: por ${moeda(emCentavos(p.preco))}`;
  return p.titulo;
}
