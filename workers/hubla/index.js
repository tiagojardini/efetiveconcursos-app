// Worker do webhook da Hubla e da resposta "O que falta" da aula grátis.
// A lógica está em aviso.js e falta.js (testadas em tests/); aqui só entram
// a separação por caminho e o envio pelo Email Routing.
import { EmailMessage } from "cloudflare:email";
import { tratar } from "./aviso.js";
import { tratarFalta, tratarDuvida } from "./falta.js";

export default {
  fetch(request, env) {
    const enviar = (de, para, bruto) => env.AVISO.send(new EmailMessage(de, para, bruto));
    const caminho = new URL(request.url).pathname;
    if (caminho === "/falta") return tratarFalta(request, env, enviar);
    if (caminho === "/duvida") return tratarDuvida(request, env, enviar);
    return tratar(request, env, enviar);
  },
};
