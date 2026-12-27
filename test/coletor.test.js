import assert from "node:assert/strict";
import { test } from "node:test";
import handler from "../api/coletar.js";
import { coletar } from "../src/coletor.js";
import { lerDestino } from "../src/envio.js";
import { AGORA, painelFalso, sigepFalso } from "./apoio.js";

const rapido = { agora: AGORA, pausas: [1, 1], opcoesEnvio: { pausa: 1 } };

test("abre a sessão, consulta Floriano e não envia sem destino", async (t) => {
  const p = await painelFalso();
  t.after(p.fechar);
  const r = await coletar({ painel: p.painel, ...rapido });
  assert.deepEqual([r.ok, r.enviado, r.pacote.lotes.length], [true, false, 2]);
  assert.match(JSON.stringify(p.visto.consultas[0]), /220390/);
});

test("tenta de novo quando o painel oscila", async (t) => {
  const p = await painelFalso({ quedas: 2 });
  t.after(p.fechar);
  assert.equal((await coletar({ painel: p.painel, ...rapido })).ok, true);
  assert.equal(p.visto.paginas, 3);
});

test("não insiste quando o acesso é recusado", async (t) => {
  const p = await painelFalso({ recusar: true });
  t.after(p.fechar);
  await assert.rejects(coletar({ painel: p.painel, ...rapido }), /403/);
  assert.equal(p.visto.paginas, 1);
});

test("não segue redirecionamento para fora do painel", async (t) => {
  const p = await painelFalso({ externo: true });
  t.after(p.fechar);
  await assert.rejects(coletar({ painel: p.painel, ...rapido }), /outro endereço/);
});

test("envia com token e repete se o SIGEP estiver acordando", async (t) => {
  const p = await painelFalso();
  const s = await sigepFalso(503, 200);
  t.after(() => (p.fechar(), s.fechar()));
  const r = await coletar({ painel: p.painel, destino: s.destino, ...rapido });
  assert.equal(r.enviado, true);
  assert.equal(s.recebidos.length, 2);
  assert.equal(s.recebidos[1].autorizacao, "Bearer segredo");
  assert.equal(s.recebidos[1].corpo.lotes[0].vacinas.length, 19);
});

test("token recusado pelo SIGEP vira falha, sem repetir", async (t) => {
  const p = await painelFalso();
  const s = await sigepFalso(401);
  t.after(() => (p.fechar(), s.fechar()));
  await assert.rejects(coletar({ painel: p.painel, destino: s.destino, ...rapido }), /401/);
  assert.equal(s.recebidos.length, 1);
});

test("configuração do destino", () => {
  assert.equal(lerDestino({}), null);
  assert.throws(() => lerDestino({ SIGEP_API_URL: "https://x.com" }), /juntos/);
  assert.throws(() => lerDestino({ SIGEP_API_URL: "http://x.com", SIGEP_API_TOKEN: "t" }), /https/);
});

test("rota da Vercel fica fechada sem o segredo certo", async (t) => {
  const antes = process.env.CRON_SECRET;
  t.after(() => (antes === undefined ? delete process.env.CRON_SECRET : (process.env.CRON_SECRET = antes)));
  const chamar = async (authorization) => {
    const res = { setHeader() {}, status(s) { this.s = s; return this; }, json() { return this; } };
    await handler({ method: "POST", headers: { authorization } }, res);
    return res.s;
  };
  delete process.env.CRON_SECRET;
  assert.equal(await chamar("Bearer undefined"), 401);
  process.env.CRON_SECRET = "certo";
  assert.equal(await chamar("Bearer errado"), 401);
  assert.equal(await chamar("Bearer certo"), 405); // passou do segredo, parou no método
});
