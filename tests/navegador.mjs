// Teste no navegador: Chrome headless via CDP, sem dependências.
// Uso: npm run dev:estatico (em outro terminal) e depois npm run teste:navegador
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2] || ".teste-navegador";
const BASE = "http://127.0.0.1:8788";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
mkdirSync(OUT, { recursive: true });
const prof = join(OUT, "perfil-" + Date.now());
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9333", `--user-data-dir=${prof}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let alvos;
for (let i = 0; i < 40; i++) {
  try { alvos = await (await fetch("http://127.0.0.1:9333/json")).json(); if (alvos.find((t) => t.type === "page")) break; } catch {}
  await espera(250);
}
const page = alvos.find((t) => t.type === "page");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = {}; const erros = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  if (d.method === "Runtime.exceptionThrown") erros.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") erros.push(d.params.args.map((a) => a.value || a.description).join(" "));
  if (d.method === "Log.entryAdded" && d.params.entry.level === "error") erros.push(d.params.entry.text + " " + (d.params.entry.url || ""));
};
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr + " -> " + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
const foto = async (nome, cheia = false) => { const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: cheia }); writeFileSync(join(OUT, nome + ".png"), Buffer.from(r.result.data, "base64")); };
const ir = async (url) => { await cdp("Page.navigate", { url }); await espera(1200); };
const tela = (w, h, mobile) => cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
const checa = [];
const ok = (cond, msg) => { checa.push(`${cond ? "OK  " : "FALHA"} ${msg}`); };

await cdp("Runtime.enable"); await cdp("Page.enable"); await cdp("Log.enable");
// Relógio do navegador em 30/11/2026, 10h (dia em que as datas abaixo foram escritas),
// para o teste não depender do dia em que roda. O relógio anda a partir daí (os
// cronômetros do simulado funcionam) e segue contínuo entre as páginas.
const DESVIO = new Date("2026-11-30T10:00:00-03:00").getTime() - Date.now();
await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
  const D = Date, desvio = ${DESVIO};
  globalThis.Date = class extends D {
    constructor(...a) { a.length ? super(...a) : super(D.now() + desvio); }
    static now() { return D.now() + desvio; }
  };
})();` });
await tela(390, 844, true);

// 1. Primeiro acesso: montar o plano
await ir(BASE + "/curso/");
ok(await ev(`!!document.querySelector('#form-plano')`), "primeiro acesso abre 'Vamos montar seu plano'");
await foto("01-plano");
await ev(`(()=>{const f=document.querySelector('#form-plano');f.nome.value='Ana';f.inicio.value='2026-12-01';f.dispatchEvent(new Event('input'));return document.querySelector('#previa').textContent})()`)
  .then((t) => ok(/ter, 01\/12.*seg, 11\/01.*Sobram 9/.test(t), "prévia: " + t));
await ev(`document.querySelector('#form-plano button[type=submit]').click()`); await espera(500);
// 2. Hoje
const hoje = await ev(`document.querySelector('#app').innerText`);
ok(/Olá, Ana!/.test(hoje) && /Faltam \d+ dias/.test(hoje), "Hoje: saudação e prazo");
ok(/Hoje · Dia 1 de 30/i.test(hoje), "Hoje: Dia 1 de 30");
ok(await ev(`document.querySelector('.rodape-app').innerText.includes('Efetive Concursos · CNPJ 51.248.829/0001-49')`), "rodapé do app: nome fantasia + CNPJ");
await foto("02-hoje");
// 3. Aula 1
await ev(`document.querySelector('a.btn.prim').click()`); await espera(1500);
ok(await ev(`!!document.querySelector('.day-art h2')`), "Aula 1 carregou: " + (await ev(`document.querySelector('.day-art h2')?.textContent`)));
ok(await ev(`document.querySelectorAll('.fc').length`) === 10, "10 flashcards");
ok(await ev(`document.querySelectorAll('[data-check] .opt').length`) > 0, "pausas 'pare e responda' renderizadas");
await foto("03-aula-topo");
ok(await ev(`document.querySelector('.navaula .atual')?.textContent`) === "Dia 1 ▾" && !/← Dia/.test(await ev(`document.querySelector('.navaula').innerText`)), "A3: aula do Dia 1 mostra 'Dia 1' em destaque e nenhuma seta para trás");
// responde o quiz todo errando a 1ª
await ev(`(async()=>{for(let i=0;i<10;i++){const q=document.querySelectorAll('[data-quiz] .q')[i];const bs=q.querySelectorAll('.opt');(i===0?bs[bs.length-1]:bs[0]).click();await new Promise(r=>setTimeout(r,30));}})()`);
const placar = await ev(`document.querySelector('[data-score]').innerText`);
ok(/de 10 certas/.test(placar), "quiz respondido: " + placar.split("\n")[0]);
ok(await ev(`Object.keys(JSON.parse(localStorage.getItem('efetive:louveira-professor-2027:erros')||'{}')).length`) >= 1, "erro guardado em Meus erros");
await ev(`document.querySelector('[data-quiz]').scrollIntoView()`); await foto("04-quiz");
// A4: voltar ao Hoje sem concluir mostra "Continuar" e explica o "Concluir"
await ir(BASE + "/curso/#hoje"); await espera(300);
ok(/Continuar a aula do Dia 1/.test(await ev(`document.querySelector('#app').innerText`)) && /Concluir a aula/.test(await ev(`document.querySelector('#app').innerText`)), "A4: Hoje mostra 'Continuar a aula do Dia 1' e explica o Concluir");
await ev(`document.querySelector('a.btn.prim').click()`); await espera(1500);
await ev(`document.querySelector('#concluir').click()`); await espera(500);
const hoje2 = await ev(`document.querySelector('#app').innerText`);
ok(/Dia 2 de 30/i.test(hoje2) && hoje2.includes("Seu plano começa ter, 01/12") && /1 de 30/.test(hoje2), "depois de concluir: Dia 2, 1 de 30 feitas, aviso de início do plano");
await foto("05-hoje-dia2");
// 4. Cronograma
await ev(`document.querySelector('.tab[data-aba=cronograma]').click()`); await espera(500);
const crono = await ev(`document.querySelector('#app').innerText`);
ok(/Dia 30 · seg, 11\/01/.test(crono), "Dia 30 cai em seg, 11/01");
ok((crono.match(/Abrir a aula/g) || []).length === 30, "30 aulas prontas no cronograma");
ok(await ev(`document.querySelector('.linha.hoje')?.innerText.includes('Sua próxima aula') && getComputedStyle(document.querySelector('.linha.hoje')).backgroundColor !== 'rgb(255, 255, 255)'`), "A3: próxima aula destacada em verde no cronograma");
await foto("06-cronograma");
// 4b. Aba "Aula" a partir do Cronograma (bug de 30/11: ficava em "Abrindo a aula…")
await ev(`document.querySelector('.tab[data-aba=aula]').click()`); await espera(1500);
ok((await ev(`location.hash`)) === "#aula-2" && (await ev(`!!document.querySelector('.day-art h2')`)), "aba Aula abre a próxima aula (Dia 2) e o conteúdo carrega");
// 5. Simulado de 3 h (Dias 25, 27 e 29): tempo, meta e texto vêm da caixa (data-min, data-meta, data-textat).
// Bug de 08/12: o app lia "3:00:00" como 3 minutos.
await ir(BASE + "/curso/#aula-25"); await espera(1500);
ok(await ev(`document.querySelectorAll('[data-simq] .q').length`) === 50, "Dia 25: simulado com 50 questões");
ok(await ev(`document.querySelector('[data-simq]').firstElementChild.classList.contains('texto')`), "Dia 25: texto-base antes da questão 1");
await ev(`document.querySelector('[data-sim] [data-start]').click()`); await espera(1200);
ok(/^2:59:\d\d$|^3:00:00$/.test(await ev(`document.querySelector('[data-timer]').textContent`)), "Dia 25: cronômetro de 3 h rodando");
await ev(`(()=>{const b=document.querySelector('[data-sim] [data-submit]');b.click();b.click()})()`); await espera(200);
ok(/meta de 35/.test(await ev(`document.querySelector('[data-simresult]').innerText`)), "Dia 25: meta de 35 acertos");
// 5b. Simulado do Dia 7: correção só na entrega
await ir(BASE + "/curso/#aula-7"); await espera(1500);
ok(await ev(`document.querySelectorAll('[data-simq] .q').length`) === 25, "Dia 7: simulado com 25 questões");
ok(await ev(`document.querySelector('[data-simq]').innerText.includes('Errar também ensina')`), "Dia 7: texto-base de Português aparece");
await ev(`document.querySelector('[data-sim] [data-start]').click()`); await espera(1200);
ok(/^4\d:\d\d$|^50:00$/.test(await ev(`document.querySelector('[data-timer]').textContent`)), "Dia 7: cronômetro de 50 min rodando");
await ev(`document.querySelectorAll('[data-simq] .q')[0].querySelector('.opt').click()`);
ok(await ev(`!document.querySelector('[data-simq] .exp') && !!document.querySelector('[data-simq] .opt.sel')`), "Dia 7: resposta marcada sem mostrar o gabarito");
await ev(`document.querySelector('[data-sim] [data-submit]').click()`);
ok(/Faltam 24/.test(await ev(`document.querySelector('[data-sim] [data-submit]').textContent`)), "Dia 7: pede confirmação com questões em branco");
await ev(`document.querySelector('[data-sim] [data-submit]').click()`); await espera(200);
ok(/de 25 acertos/.test(await ev(`document.querySelector('[data-simresult]').innerText`)) && (await ev(`document.querySelectorAll('[data-simq] .exp').length`)) === 25, "Dia 7: entrega mostra nota, tabela por disciplina e as 25 correções");
await ev(`document.querySelector('[data-simresult]').scrollIntoView()`); await foto("06b-simulado");
ok(await ev(`Object.keys(JSON.parse(localStorage.getItem('efetive:louveira-professor-2027:erros')||'{}')).filter(k=>k.startsWith('s7-')).length`) >= 24, "Dia 7: erros e brancos do simulado vão para Meus erros");
// 5c. "Dia N ▾": qualquer aula em 2 toques
await ev(`window.scrollTo(0,0); document.querySelector('#escolher-dia').click()`); await espera(200);
ok(await ev(`document.querySelector('#dias').open && document.querySelectorAll('#dias .dia').length === 30 && document.querySelector('#dias .dia.aberto').dataset.dia === '7'`), "Dia 7 ▾ abre a grade com os 30 dias e o 7 em destaque");
await foto("06c-ir-para-o-dia");
await ev(`document.querySelector('#dias [data-dia="2"]').click()`); await espera(1500);
ok((await ev(`location.hash`)) === "#aula-2" && !(await ev(`document.querySelector('#dias').open`)) && /Dia 2 ▾/.test(await ev(`document.querySelector('#escolher-dia').textContent`)), "um toque no Dia 2 fecha a grade e abre a aula 2");
// 6. Meus erros
await ir(BASE + "/curso/#erros");
ok(/questão 1/.test(await ev(`document.querySelector('#app').innerText`)), "Meus erros lista a questão errada");
await foto("07-erros");
// 7. Mudar plano: começar tarde -> apertado
await ir(BASE + "/curso/#plano");
await ev(`(()=>{const f=document.querySelector('#form-plano');f.inicio.value='2027-01-10';f.dispatchEvent(new Event('input'))})()`);
ok(/até 3 aulas/.test(await ev(`document.querySelector('#previa').textContent`)), "plano apertado avisa 'até 3 aulas'");
// 8. Desktop
await tela(1280, 900, false);
await ir(BASE + "/curso/#hoje"); await foto("08-hoje-desktop");
// 9. Aula grátis
await tela(390, 844, true);
await ir(BASE + "/louveira/?utm_source=meta&utm_campaign=teste&fbclid=abc"); await espera(800);
ok(await ev(`!!document.querySelector('.day-art h2')`), "aula grátis carrega a Aula 1");
ok(await ev(`document.querySelector('footer.legal').innerText.includes('Efetive Concursos · CNPJ 51.248.829/0001-49') && !/TIXOOM/.test(document.querySelector('footer.legal').innerText)`), "rodapé da aula grátis: nome fantasia + CNPJ, sem razão social");
ok(await ev(`(()=>{const u=new URL(document.querySelector('[data-checkout]').href);return u.host==='pay.hub.la'&&u.searchParams.get('utm_source')==='meta'&&u.searchParams.get('utm_campaign')==='teste'&&u.searchParams.get('fbclid')==='abc'})()`), "UTMs do anúncio chegam ao link do checkout");
await foto("09-aula-gratis");
// Pixel da Meta: desligado com venda.pixel vazio; ligado, marca os eventos (fbq simulado, sem rede).
const pixelVazio = await ev(`fetch('/aberto/louveira-professor-2027/concurso.json').then(r=>r.json()).then(c=>!c.venda.pixel)`);
if (pixelVazio) ok(await ev(`typeof window.fbq === 'undefined' && !document.querySelector('script[src*="facebook"]')`), "sem venda.pixel, nada da Meta carrega");
else ok(await ev(`typeof window.fbq === 'function' && !!document.querySelector('script[src*="connect.facebook.net"]')`), "com venda.pixel, o fbevents.js da Meta carrega");
// Com o pixel real ligado, o script da Meta já está na página: só o fbq simulado é conferido.
ok(await ev(`(async()=>{const m=await import('/assets/pixel.js');const ch=[];const antes=window.fbq;window.fbq=(...a)=>ch.push(a);
  const recusa=m.ligarPixel('abc');const liga=m.ligarPixel('1234567890');m.marcar('AddToCart',{currency:'BRL'});window.fbq=antes;
  return !recusa&&liga&&ch[0][0]==='init'&&ch[0][1]==='1234567890'&&ch[1][1]==='PageView'&&ch[2][1]==='AddToCart'&&(${pixelVazio}?!document.querySelector('script[src*="facebook"]'):true)})()`), "pixel: recusa ID inválido; com ID, init + PageView + AddToCart");
await ev(`(async()=>{for(let i=0;i<10;i++){const q=document.querySelectorAll('[data-quiz] .q')[i];q.querySelectorAll('.opt')[0].click();await new Promise(r=>setTimeout(r,30));}})()`);
ok(await ev(`!!document.querySelector('#falta')`), "pergunta 'O que falta' aparece no fim do quiz");
await ev(`document.querySelector('#falta').scrollIntoView({block:'center'})`); await foto("10-pergunta");
await ev(`document.querySelector('.venda [data-duvida]').click()`); await espera(200);
ok(await ev(`document.querySelector('#duvida').open && document.activeElement.id === 'duvida-texto'`), "Dúvida? abre a caixa de texto, com o cursor na dúvida");
await ev(`document.querySelector('#duvida-texto').value='teste'; document.querySelector('#duvida-email').value='sem-arroba'; document.querySelector('#duvida-enviar').click()`);
ok(/Confira seu e-mail/.test(await ev(`document.querySelector('#duvida-status').textContent`)), "caixa de dúvida pede um e-mail válido antes de enviar");
await foto("11-duvida");
await ev(`document.querySelector('#duvida button[value=fechar]').click()`);
ok(await ev(`!document.querySelector('#duvida').open`), "Fechar fecha a caixa de dúvida");
// 10. Curso não deve carregar conteúdo fechado por /aberto
const st = await ev(`fetch('/aberto/louveira-professor-2027/dia-02.html').then(r=>r.status)`);
ok(st === 404, "Dia 2 não está na pasta aberta (status " + st + ")");

console.log(checa.join("\n"));
console.log(erros.length ? "ERROS NO CONSOLE:\n" + erros.join("\n") : "Console sem erros");
ws.close(); chrome.kill();
process.exit(0);
