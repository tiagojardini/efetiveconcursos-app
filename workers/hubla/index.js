// Worker do webhook da Hubla. A lógica está em aviso.js (testada em
// tests/hubla.test.js); aqui só entra o envio pelo Email Routing.
import { EmailMessage } from "cloudflare:email";
import { tratar } from "./aviso.js";

export default {
  fetch(request, env) {
    return tratar(request, env, (de, para, bruto) => env.AVISO.send(new EmailMessage(de, para, bruto)));
  },
};
