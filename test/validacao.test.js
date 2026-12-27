import assert from "node:assert/strict";
import { test } from "node:test";
import { validar } from "../src/validacao.js";
import { AGORA, comoObjetos, exemplo } from "./apoio.js";

const base = () => {
  const { atualizadoEm, linhas } = exemplo();
  return { atualizadoEm, linhas: comoObjetos(linhas) };
};
const linha = (dados, ano, codigo) => dados.linhas.find((l) => l.ano === ano && l.codigo === codigo);

test("monta os dois anos com as 19 vacinas e recalcula os percentuais", () => {
  const { pacote, erros, avisos } = validar(base(), AGORA);
  assert.deepEqual([erros, avisos], [[], []]);
  assert.deepEqual(pacote.lotes.map((l) => [l.ano, l.mes_referencia, l.vacinas.length]), [
    [2026, "2026-10", 19],
    [2025, "2025-12", 19],
  ]);
  const v = Object.fromEntries(pacote.lotes[0].vacinas.map((x) => [x.codigo, x]));
  assert.equal(v.BCG.cobertura_percentual, 93.09);
  assert.equal(v.DTP_2REF.cobertura_percentual, 72.41);
  assert.deepEqual([v.BCG.meta, v.ROTA.meta, v.PENTA.meta], [90, 90, 95]);
  assert.equal(v.HB_1, undefined);
});

test("aceita cobertura acima de 100%", () => {
  const bcg = validar(base(), AGORA).pacote.lotes[1].vacinas.find((v) => v.codigo === "BCG");
  assert.equal(bcg.cobertura_percentual, 113.76);
});

for (const [nome, estragar] of Object.entries({
  "vacina faltando": (d) => (d.linhas = d.linhas.filter((l) => l !== linha(d, 2026, "BCG"))),
  "vacina repetida": (d) => d.linhas.push({ ...linha(d, 2026, "BCG") }),
  "população zero": (d) => (linha(d, 2026, "BCG").populacao = 0),
  "doses sem número": (d) => (linha(d, 2026, "BCG").doses = "NaN"),
  "outro município": (d) => (linha(d, 2026, "BCG").municipio = "320334 - Marechal Floriano"),
  "mês de outro ano": (d) => (linha(d, 2026, "BCG").mes = "2025-10"),
})) {
  test(`recusa só o ano com problema: ${nome}`, () => {
    const dados = base();
    estragar(dados);
    const { pacote, erros } = validar(dados, AGORA);
    assert.deepEqual(pacote.lotes.map((l) => l.ano), [2025]);
    assert.ok(erros.length > 0);
  });
}

test("avisa sobre vacina nova e painel parado", () => {
  const dados = base();
  dados.linhas.push({ ...linha(dados, 2026, "BCG"), codigo: "NOVA", nome: "Nova" });
  const { avisos, erros } = validar(dados, new Date("2027-01-05T09:30:00Z"));
  assert.equal(erros.length, 0);
  assert.equal(avisos.length, 2);
});

test("resposta vazia vira erro", () => {
  const { pacote, erros } = validar({ ...base(), linhas: [] }, AGORA);
  assert.equal(pacote.lotes.length, 0);
  assert.equal(erros.length, 1);
});
