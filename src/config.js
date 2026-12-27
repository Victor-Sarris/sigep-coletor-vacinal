export const PAINEL = {
  origem: "https://infoms.saude.gov.br",
  pagina:
    "/extensions/SEIDIGI_DEMAS_VACINACAO_CALENDARIO_NACIONAL_COBERTURA_RESIDENCIA/index.html",
  // App Qlik de produção que a própria página do painel abre.
  app: "c39051de-3ffe-47af-a43a-ae74f14be34f",
};

export const MUNICIPIO = { codigo: "220390", nome: "Floriano" };

export const USER_AGENT = "sigep-coletor-vacinal/1.0";

// As 19 vacinas dos cartões do painel, com a meta exibida em cada cartão.
export const VACINAS = {
  BCG: 90,
  HB_30: 95,
  VFA: 95,
  POLIO: 95,
  PNEUMO: 95,
  MENINGO: 95,
  PENTA: 95,
  ROTA: 90,
  HAINF: 95,
  DTP_1REF: 95,
  TRIPLICE_D1: 95,
  TRIPLICE_D2: 95,
  PNEUMO_1REF: 95,
  POLIO_1REF: 95,
  VARICELA: 95,
  MENINGO_1REF: 95,
  DTP_2REF: 95,
  VARICELA_D2: 95,
  VFA_1REF: 95,
};

// Existem na base do painel, mas não têm cartão próprio. São ignorados sem aviso.
export const IGNORADAS = new Set([
  "HB_1",
  "HB_2",
  "PNEUMO_10",
  "PNEUMO_10_1REF",
  "PNEUMO_20",
  "PNEUMO_20_1REF",
  "POLIO_2REF",
]);

export const DIAS_PAINEL_ATRASADO = 3;
