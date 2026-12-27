import { DIAS_PAINEL_ATRASADO, IGNORADAS, MUNICIPIO, VACINAS } from "./config.js";

const inteiro = (v) => Number.isInteger(v) && v >= 0;

function montarLote(ano, linhas) {
  const erros = [];
  const vacinas = [];
  const meses = new Set();

  for (const [codigo, meta] of Object.entries(VACINAS)) {
    const achadas = linhas.filter((l) => l.codigo === codigo);
    if (achadas.length !== 1) {
      erros.push(`${codigo}: ${achadas.length ? "veio repetida" : "não veio"}`);
      continue;
    }
    const { nome, doses, populacao, mes, municipio } = achadas[0];
    if (!String(municipio).startsWith(`${MUNICIPIO.codigo} `)) {
      erros.push(`${codigo}: município inesperado (${municipio})`);
    } else if (!inteiro(doses) || !inteiro(populacao) || populacao === 0) {
      erros.push(`${codigo}: doses ou população inválida (${doses}/${populacao})`);
    } else if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || Number(mes.slice(0, 4)) !== ano) {
      erros.push(`${codigo}: mês de referência inválido (${mes})`);
    } else {
      meses.add(mes);
      vacinas.push({
        codigo,
        nome,
        doses,
        populacao,
        // Acima de 100% é válido: há mais doses do que nascidos estimados.
        cobertura_percentual: Math.round((doses / populacao) * 10000) / 100,
        meta,
      });
    }
  }
  if (meses.size > 1) erros.push(`meses de referência diferentes: ${[...meses].join(", ")}`);
  return { erros, lote: { ano, mes_referencia: [...meses][0], vacinas } };
}

/** Transforma a resposta do painel no pacote do SIGEP. Ano com problema fica de fora. */
export function validar({ atualizadoEm, linhas }, agora = new Date()) {
  const atualizado = new Date(atualizadoEm);
  if (Number.isNaN(atualizado.getTime())) throw new Error("O painel não informou a data de atualização.");

  // O ano mais recente com dados e o anterior, que ainda pode ser corrigido pelo Ministério.
  const anos = [...new Set(linhas.map((l) => l.ano))]
    .filter((a) => Number.isInteger(a) && a <= agora.getUTCFullYear())
    .sort((a, b) => b - a)
    .slice(0, 2);

  const lotes = [];
  const erros = [];
  const avisos = [];
  for (const ano of anos) {
    const r = montarLote(ano, linhas.filter((l) => l.ano === ano));
    if (r.erros.length) erros.push(...r.erros.map((e) => `${ano} · ${e}`));
    else lotes.push(r.lote);
  }
  if (!anos.length) erros.push(`O painel não trouxe dados de ${MUNICIPIO.nome}.`);

  const novas = new Set(
    linhas
      .filter((l) => anos.includes(l.ano) && !(l.codigo in VACINAS) && !IGNORADAS.has(l.codigo))
      .map((l) => `${l.codigo} (${l.nome})`),
  );
  if (novas.size) avisos.push(`Vacina nova no painel: ${[...novas].join(", ")}`);

  const dias = Math.floor((agora - atualizado) / 86_400_000);
  if (dias > DIAS_PAINEL_ATRASADO) avisos.push(`O painel está há ${dias} dias sem atualizar.`);

  return {
    pacote: {
      versao: 1,
      municipio: MUNICIPIO,
      painel_atualizado_em: atualizado.toISOString(),
      coletado_em: agora.toISOString(),
      lotes,
    },
    erros,
    avisos,
  };
}
