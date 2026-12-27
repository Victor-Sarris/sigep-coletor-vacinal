#!/usr/bin/env node
import { coletar } from "../src/coletor.js";
import { lerDestino } from "../src/envio.js";

try {
  process.loadEnvFile();
} catch {
  // Sem .env: usa só as variáveis do ambiente.
}

try {
  const querEnviar = process.argv.includes("--enviar");
  const destino = querEnviar ? lerDestino() : null;
  if (querEnviar && !destino) throw new Error("Configure SIGEP_API_URL e SIGEP_API_TOKEN no .env.");

  const { ok, enviado, erros, avisos, pacote } = await coletar({ destino });
  console.log(`Painel atualizado em ${pacote.painel_atualizado_em}`);
  for (const lote of pacote.lotes) {
    console.log(`\n${pacote.municipio.nome}, ${lote.ano} (dados até ${lote.mes_referencia})`);
    console.table(
      lote.vacinas.map((v) => ({
        Vacina: v.nome,
        Doses: v.doses,
        População: v.populacao,
        "Cobertura %": v.cobertura_percentual.toFixed(2),
        "Meta %": v.meta,
      })),
    );
  }
  for (const a of avisos) console.warn(`AVISO: ${a}`);
  for (const e of erros) console.error(`ERRO: ${e}`);
  console.log(enviado ? "\nEnviado ao SIGEP." : "\nNada foi enviado ao SIGEP.");
  if (!ok) process.exitCode = 1;
} catch (erro) {
  const causa = erro.cause?.message ? ` (${erro.cause.message})` : "";
  console.error(`FALHOU: ${erro.message}${causa}`);
  process.exitCode = 1;
}
