import { FOTO_MAX } from "./modelo.js";

const TIPOS = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/bmp", "image/avif"]);
const EXTENSAO = /\.(?:jpe?g|png|webp|gif|bmp|avif)$/i;
const LIMITE_BYTES = 15 * 1024 * 1024;
// Tenta primeiro a maior foto; se o resultado passar do limite do backup, reduz.
const TENTATIVAS = [[640, .72], [560, .66], [480, .6], [400, .54], [320, .5]];

async function carregar(arquivo) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    } catch {
      // Safari antigo e alguns formatos ainda dependem do elemento de imagem.
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(arquivo);
    const imagem = new Image();
    imagem.onload = () => { URL.revokeObjectURL(url); resolve(imagem); };
    imagem.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não foi possível ler esta imagem.")); };
    imagem.src = url;
  });
}

// Recodifica no próprio aparelho: limita o tamanho, tira metadados (inclusive
// localização da foto) e devolve uma imagem pronta para o backup em JSON.
export async function prepararFoto(arquivo) {
  if (!arquivo) throw new Error("Escolha uma foto.");
  const tipo = String(arquivo.type || "").toLowerCase();
  if (tipo === "image/svg+xml" || /\.svg$/i.test(arquivo.name || "")) {
    throw new Error("Use uma foto em JPG, PNG, WebP ou AVIF, não um desenho SVG.");
  }
  if ((tipo && !TIPOS.has(tipo)) || (!tipo && !EXTENSAO.test(arquivo.name || ""))) {
    throw new Error("Use uma foto em JPG, PNG, WebP ou AVIF.");
  }
  if (arquivo.size === 0) throw new Error("O arquivo da foto está vazio.");
  if (arquivo.size > LIMITE_BYTES) throw new Error("A foto original passa de 15 MB. Escolha uma menor.");
  let imagem;
  try {
    imagem = await carregar(arquivo);
    const largura = imagem.width || imagem.naturalWidth;
    const altura = imagem.height || imagem.naturalHeight;
    if (!largura || !altura) throw new Error("Não foi possível ler as dimensões da foto.");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Este navegador não conseguiu preparar a foto.");
    try {
      for (const [lado, qualidade] of TENTATIVAS) {
        const escala = Math.min(1, lado / Math.max(largura, altura));
        canvas.width = Math.max(1, Math.round(largura * escala));
        canvas.height = Math.max(1, Math.round(altura * escala));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
        let saida = canvas.toDataURL("image/webp", qualidade);
        if (!saida.startsWith("data:image/webp")) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
          saida = canvas.toDataURL("image/jpeg", qualidade);
        }
        if (saida.startsWith("data:image/") && saida.length <= FOTO_MAX) return saida;
      }
    } finally {
      canvas.width = 1;
      canvas.height = 1;
    }
    throw new Error("A foto ficou pesada demais mesmo depois de reduzida. Tente outra imagem.");
  } catch (erro) {
    if (erro instanceof Error && erro.message) throw erro;
    throw new Error("Não foi possível ler esta imagem. Use uma foto em JPG, PNG ou WebP.");
  } finally {
    imagem?.close?.();
  }
}
