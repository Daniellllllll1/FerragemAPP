import { botao, esc } from "./interface.js";

export function areaAssinatura(titular) {
  return `<div class="grupo assinatura">
    <div class="label-grupo"><span class="campo" id="rotulo-assinatura">Assinatura ${esc(titular)}</span>
      ${botao("limpar-assinatura", "Limpar", null, "texto")}</div>
    <div class="quadro-assinatura">
      <canvas width="640" height="216" id="assinatura" tabindex="0" role="application"
        aria-labelledby="rotulo-assinatura" aria-describedby="dica-assinatura teclado-assinatura">Área para assinar</canvas>
      <span class="mira" hidden></span>
      <span class="instrucao" aria-hidden="true">Assine aqui</span>
    </div>
    <small id="dica-assinatura" role="status">Use o dedo, uma caneta de tela ou o mouse.</small>
    <small id="teclado-assinatura">Teclado: use as setas para mover e espaço para iniciar ou parar o traço.</small>
  </div>`;
}

// Sem pressão, velocidade, horários de traço ou arquivo externo. A caneta guarda
// só a imagem final no quadro e os limites necessários para recusar um toque solto.
export function prepararAssinatura(form) {
  const canvas = form.querySelector("#assinatura");
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  const quadro = canvas.parentElement;
  const mira = quadro.querySelector(".mira");
  const status = form.querySelector("#dica-assinatura");
  const { width, height } = canvas;
  let cursor, ponteiro, desenhando, distancia, esquerda, direita, topo, base;
  const pronta = () => distancia >= 44 && Math.max(direita - esquerda, base - topo) >= 20
    && Math.min(direita - esquerda, base - topo) >= 5;

  function limpar() {
    ponteiro = null;
    desenhando = false;
    cursor = { x: width * .15, y: height * .5 };
    distancia = direita = base = 0;
    esquerda = width;
    topo = height;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = "#162330";
    ctx.lineWidth = 3.6;
    ctx.lineCap = ctx.lineJoin = "round";
    quadro.classList.remove("com-traco");
    mira.hidden = true;
    status.textContent = "Use o dedo, uma caneta de tela ou o mouse.";
    if (form.elements.aceite) form.elements.aceite.checked = false;
  }

  function mover(x, y, pintar) {
    const novoX = Math.max(1, Math.min(width - 1, x));
    const novoY = Math.max(1, Math.min(height - 1, y));
    if (pintar) {
      distancia += Math.hypot(novoX - cursor.x, novoY - cursor.y);
      esquerda = Math.min(esquerda, cursor.x, novoX);
      direita = Math.max(direita, cursor.x, novoX);
      topo = Math.min(topo, cursor.y, novoY);
      base = Math.max(base, cursor.y, novoY);
      ctx.beginPath();
      ctx.moveTo(cursor.x, cursor.y);
      ctx.lineTo(novoX, novoY);
      ctx.stroke();
      quadro.classList.add("com-traco");
    }
    cursor = { x: novoX, y: novoY };
  }

  function moverPonteiro(e, pintar) {
    const r = canvas.getBoundingClientRect();
    mover((e.clientX - r.left) * width / r.width, (e.clientY - r.top) * height / r.height, pintar);
  }

  function atualizar() {
    status.textContent = pronta() ? "Assinatura desenhada. Para refazer, toque em Limpar." : "Complete a assinatura na área acima.";
    canvas.dispatchEvent(new Event("input", { bubbles: true }));
  }

  canvas.addEventListener("pointerdown", e => {
    if (e.button !== 0 || ponteiro !== null) return;
    e.preventDefault();
    mira.hidden = true;
    desenhando = false;
    ponteiro = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    moverPonteiro(e, false);
  });
  canvas.addEventListener("pointermove", e => {
    if (e.pointerId === ponteiro) moverPonteiro(e, true);
  });
  canvas.addEventListener("pointerup", e => {
    if (e.pointerId !== ponteiro) return;
    moverPonteiro(e, true);
    ponteiro = null;
    atualizar();
  });
  canvas.addEventListener("lostpointercapture", e => {
    if (e.pointerId === ponteiro) ponteiro = null;
  });
  canvas.addEventListener("keydown", e => {
    const direcoes = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const delta = direcoes[e.key];
    if (!delta && e.key !== " ") return;
    e.preventDefault();
    if (delta) {
      const passo = e.shiftKey ? 3 : 12;
      mover(cursor.x + delta[0] * passo, cursor.y + delta[1] * passo, desenhando);
    } else if (!e.repeat) {
      desenhando = !desenhando;
      if (desenhando) status.textContent = "Traço ativo. Use as setas para desenhar.";
      else atualizar();
    }
    mira.hidden = false;
    mira.style.left = `${cursor.x * 100 / width}%`;
    mira.style.top = `${cursor.y * 100 / height}%`;
    mira.classList.toggle("ativa", desenhando);
  });
  canvas.addEventListener("blur", () => {
    mira.hidden = true;
    if (desenhando) atualizar();
    desenhando = false;
  });
  limpar();
  return {
    limpar,
    imagem() {
      if (!pronta() || ponteiro !== null) {
        canvas.focus();
        throw new Error("Faça a assinatura na área indicada. Um toque ou ponto não basta.");
      }
      // A versão compacta reduz o espaço ocupado por cada via. Em navegadores
      // sem codificador WebP o próprio canvas devolve PNG.
      const imagem = canvas.toDataURL("image/webp", .92);
      if (!/^data:image\/(?:png|webp);base64,/.test(imagem)) throw new Error("Não foi possível guardar o desenho. Assine novamente.");
      if (imagem.length > 96_000) throw new Error("Desenho muito extenso. Limpe a área e assine outra vez.");
      return imagem;
    },
  };
}
