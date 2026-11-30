// Preenche os dados da empresa (public/aberto/empresa.json) nas páginas públicas.
// Campo vazio no JSON = a linha não aparece. Nada de "[preencher]" no ar.
//   [data-empresa="identificacao"]  marca + razão social + CNPJ (termos e privacidade;
//                                   o Decreto 7.962/2013 pede o nome empresarial)
//   [data-empresa="rodape"]         nome fantasia + CNPJ (rodapés do site e do app, 30/11)
//   [data-empresa="contato"]        WhatsApp e e-mail, como links
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function preencherEmpresa() {
  let e;
  try { e = await (await fetch("/aberto/empresa.json")).json(); } catch { return null; }

  const cnpj = e.cnpj ? `CNPJ ${e.cnpj}` : "";
  const marca = e.nome && e.razaoSocial ? `${e.nome} é uma marca da ${e.razaoSocial}` : e.razaoSocial || e.nome;
  const linhas = {
    identificacao: [marca, cnpj].filter(Boolean).join(" · "),
    rodape: [e.nome, cnpj].filter(Boolean).join(" · "),
  };
  for (const [campo, texto] of Object.entries(linhas)) {
    document.querySelectorAll(`[data-empresa="${campo}"]`).forEach((el) => {
      el.textContent = texto;
      el.hidden = !texto;
    });
  }

  const links = [];
  if (e.whatsapp) links.push(`<a href="https://wa.me/${esc(e.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>`);
  if (e.email) links.push(`<a href="mailto:${esc(e.email)}">${esc(e.email)}</a>`);
  document.querySelectorAll('[data-empresa="contato"]').forEach((el) => {
    el.innerHTML = links.join(" · ");
    el.hidden = !links.length;
  });
  return e;
}
