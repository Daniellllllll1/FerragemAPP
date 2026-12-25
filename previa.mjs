import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const arquivos = new Map([
  ["/index.html", "text/html;charset=utf-8"],
  ["/sw.js", "text/javascript;charset=utf-8"],
  ["/icone-192.png", "image/png"],
  ["/icone-512.png", "image/png"],
  ["/manifest.webmanifest", "application/manifest+json"],
]);

// Servir exclusivamente a distribuição, inclusive quando o comando é chamado
// de outra pasta. Não listar diretórios nem receber dados da caderneta.
export function criarPrevia() {
  return createServer(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const caminho = req.url === "/" ? "/index.html" : req.url;
    if (!arquivos.has(caminho)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const conteudo = await readFile(new URL(`./web${caminho}`, import.meta.url));
      res.writeHead(200, {
        "Content-Type": arquivos.get(caminho),
        "Content-Length": conteudo.length,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-cache",
      }).end(req.method === "HEAD" ? undefined : conteudo);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain;charset=utf-8" }).end("Gere a pasta web com npm run build.");
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const servidor = criarPrevia();
  const porta = 8741;
  servidor.on("error", erro => {
    console.error(erro.code === "EADDRINUSE" ? `A porta ${porta} já está em uso.` : erro.message);
    process.exitCode = 1;
  });
  servidor.listen(porta, "127.0.0.1", () => {
    console.log(`Ferragem: http://127.0.0.1:${porta}/\nApenas neste computador. Para encerrar, pressione Ctrl+C.`);
  });
}
