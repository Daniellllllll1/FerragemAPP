import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { build } from "esbuild";

const caminho = relativo => new URL(relativo, import.meta.url);
const fonteDir = "node_modules/@fontsource-variable/dm-sans/";
const ler = async arquivo => (await readFile(caminho(arquivo), "utf8")).replace(/\r\n/g, "\n");
const gravar = (arquivo, dados) => writeFile(caminho(arquivo), dados);
const saida = "../App Ferragem - revisado.html";

const [estrutura, estilo, marca, arte, fonte, licenca, programa, manifesto, worker] = await Promise.all([
  ler("src/index.html"), ler("src/estilos.css"), ler("src/marca.svg"), ler("src/arte.svg"),
  readFile(caminho(`${fonteDir}files/dm-sans-latin-wght-normal.woff2`), "base64"),
  ler(`${fonteDir}LICENSE`),
  build({
    absWorkingDir: fileURLToPath(caminho("./")),
    entryPoints: ["src/app.js"], bundle: true, write: false, format: "iife",
    platform: "browser", target: "es2022", charset: "utf8",
  }),
  ler("src/manifest.webmanifest"), ler("src/sw.js"),
]);

const js = programa.outputFiles[0].text.replace(/\r\n/g, "\n");
const hash = createHash("sha256").update(js).digest("base64");
const css = `/* ${licenca} */\n${estilo.replace("{{fonte}}", fonte)}`;
const favicon = `data:image/svg+xml;base64,${Buffer.from(marca).toString("base64")}`;
function montar(web) {
  const instalacao = web ? `<link rel="manifest" href="./manifest.webmanifest">
  <link rel="apple-touch-icon" href="./icone-192.png">` : "";
  const partes = { css, arte, js, hash, favicon, instalacao };
  return estrutura.replace(/(?:\/\*)?\{\{(\w+)\}\}(?:\*\/)?/g, (token, chave) => {
    if (!(chave in partes)) throw new Error(`Marcador desconhecido: ${token}`);
    return partes[chave];
  });
}

function icone(tamanho) {
  const marcaInterna = marca.slice(marca.indexOf("<path"), marca.indexOf("</svg>"));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84" width="${tamanho}" height="${tamanho}">
    <rect width="84" height="84" fill="#ffffff"/><g transform="translate(10 10)">${marcaInterna}</g>
  </svg>`;
  return new Resvg(svg).render().asPng();
}

const web = montar(true);
const pequeno = icone(192);
const grande = icone(512);
const versao = createHash("sha256").update(web).update(manifesto).update(pequeno).update(grande).update(worker).digest("hex").slice(0, 16);
await mkdir(caminho("web/"), { recursive: true });
await Promise.all([
  gravar(saida, montar(false)), gravar("web/index.html", web), gravar("web/manifest.webmanifest", manifesto),
  gravar("web/icone-192.png", pequeno), gravar("web/icone-512.png", grande),
  gravar("web/sw.js", worker.replace("{{versao}}", versao)),
]);
console.log(`HTML local: ${saida}\nPacote instalável: web/ (${versao})`);
