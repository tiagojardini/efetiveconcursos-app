// Microsoft Clarity na aula grátis (08/12): gravação anônima das visitas e mapa
// de calor, para ver até onde a pessoa rola e onde ela se perde. Liga só com
// `venda.clarity` preenchido no concurso.json; vazio, nada da Microsoft carrega.
// O que a pessoa digita fica mascarado (configuração "Balanced" no painel).
export function ligarClarity(id) {
  if (!id || !/^[a-z0-9]{6,20}$/.test(String(id))) return false;
  if (window.clarity) return true;
  // Código padrão do Clarity: fila de chamadas até o script chegar.
  window.clarity = function () {
    (window.clarity.q = window.clarity.q || []).push(arguments);
  };
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.clarity.ms/tag/${id}`;
  document.head.appendChild(s);
  return true;
}
