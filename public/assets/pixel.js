// Pixel da Meta na aula grátis (30/11). Liga só com `venda.pixel` preenchido no
// concurso.json; vazio, nada da Meta carrega. A compra (Purchase) é medida pela
// Hubla, com o mesmo pixel e a API de Conversões, não por aqui.
let ativo = false;

export function ligarPixel(id) {
  if (!id || !/^\d{6,20}$/.test(String(id))) return false;
  if (!window.fbq) {
    // Código padrão da Meta: fila de chamadas até o fbevents.js chegar.
    const f = (window.fbq = function () {
      f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments);
    });
    window._fbq = window._fbq || f;
    f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  window.fbq("init", String(id));
  window.fbq("track", "PageView");
  ativo = true;
  return true;
}

export function marcar(evento, dados) {
  if (ativo && window.fbq) window.fbq("track", evento, dados);
}

// Marca o evento uma vez, quando o elemento aparece na tela.
export function marcarAoVer(el, evento, dados) {
  if (!ativo || !el || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((itens) => {
    if (itens.some((i) => i.isIntersecting)) { marcar(evento, dados); io.disconnect(); }
  }, { threshold: 0.4 });
  io.observe(el);
}
