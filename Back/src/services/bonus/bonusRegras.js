/**
 * Regras da "Dinamica de Bonus" (cliente Safra). Tres escadas independentes, apuradas por mes
 * calendario para cada vendedor; o bonus do mes e a SOMA dos tres premios atingidos:
 *
 *   - quantidade de pedidos (vendas) do mes;
 *   - quantidade de clientes atendidos (distintos) no mes;
 *   - valor vendido no mes (R$).
 *
 * Cada degrau vale a partir do seu `min` (inclusive) ate o `min` do degrau seguinte. Abaixo do
 * primeiro degrau o premio e zero. Os valores vieram da planilha da Safra - para mudar a
 * campanha basta editar FAIXAS_BONUS (nada mais no sistema conhece esses numeros).
 */

export const FAIXAS_BONUS = {
  pedidos: [
    { min: 50, premio: 100 },
    { min: 301, premio: 200 },
    { min: 601, premio: 300 },
    { min: 801, premio: 450 },
  ],
  clientes: [
    { min: 20, premio: 100 },
    { min: 101, premio: 200 },
    { min: 201, premio: 300 },
    { min: 301, premio: 450 },
    { min: 401, premio: 500 },
    { min: 501, premio: 750 },
  ],
  valor: [
    { min: 10000, premio: 100 },
    { min: 50000, premio: 200 },
    { min: 85000, premio: 300 },
    { min: 100000, premio: 450 },
    { min: 150000, premio: 600 },
    { min: 200000, premio: 750 },
    { min: 300000, premio: 1000 },
  ],
}

export const METRICAS_BONUS = Object.keys(FAIXAS_BONUS)

function arredondar(valor) {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100
}

/**
 * Apura uma metrica contra a sua escada. Retorna o degrau atingido (0 = ainda nao atingiu o
 * primeiro), o premio, e o proximo degrau com quanto falta - base da barra de progresso.
 */
export function apurarMetrica(metrica, quantidade, faixas = FAIXAS_BONUS) {
  const escada = faixas[metrica]
  if (!escada) throw new Error(`Metrica de bonus desconhecida: ${metrica}`)

  const atual = Number.isFinite(Number(quantidade)) ? Math.max(0, Number(quantidade)) : 0

  let nivel = 0
  for (let i = 0; i < escada.length; i += 1) {
    if (atual >= escada[i].min) nivel = i + 1
  }

  const proximo = nivel < escada.length ? escada[nivel] : null

  return {
    metrica,
    atual: metrica === "valor" ? arredondar(atual) : atual,
    nivel,
    totalNiveis: escada.length,
    premio: nivel > 0 ? escada[nivel - 1].premio : 0,
    premioMaximo: escada[escada.length - 1].premio,
    // Piso do degrau atual (0 antes do primeiro) - o front usa pra desenhar a barra entre degraus.
    pisoAtual: nivel > 0 ? escada[nivel - 1].min : 0,
    proximo: proximo
      ? {
          nivel: nivel + 1,
          min: proximo.min,
          premio: proximo.premio,
          falta: arredondar(proximo.min - atual),
          ganhoAdicional: proximo.premio - (nivel > 0 ? escada[nivel - 1].premio : 0),
        }
      : null,
  }
}

export const INDICADORES_PADRAO = { pedidos: true, clientes: true, valor: true }

/**
 * Bonus completo do mes de um vendedor. `indicadores` diz quais escadas contam para ele
 * (padrao: as tres). Indicador desligado nao paga e nao entra no maximo possivel.
 */
export function calcularBonusMes(
  { pedidos = 0, clientes = 0, valor = 0 } = {},
  faixas = FAIXAS_BONUS,
  indicadores = INDICADORES_PADRAO
) {
  const ativos = { ...INDICADORES_PADRAO, ...(indicadores ?? {}) }
  const aplicar = (metrica, quantidade) => {
    const apuracao = apurarMetrica(metrica, quantidade, faixas)
    if (ativos[metrica]) return { ...apuracao, ativo: true }
    return { ...apuracao, ativo: false, nivel: 0, premio: 0, premioMaximo: 0, proximo: null }
  }

  const apuracao = {
    pedidos: aplicar("pedidos", pedidos),
    clientes: aplicar("clientes", clientes),
    valor: aplicar("valor", valor),
  }

  const total = apuracao.pedidos.premio + apuracao.clientes.premio + apuracao.valor.premio
  const totalMaximo =
    apuracao.pedidos.premioMaximo + apuracao.clientes.premioMaximo + apuracao.valor.premioMaximo

  return { ...apuracao, total, totalMaximo }
}

/** Escada em formato de exibicao (faixa "de - ate") para a tela "Como funciona". */
export function descreverFaixas(faixas = FAIXAS_BONUS) {
  return Object.fromEntries(
    Object.entries(faixas).map(([metrica, escada]) => [
      metrica,
      escada.map((degrau, index) => ({
        nivel: index + 1,
        min: degrau.min,
        max: escada[index + 1] ? escada[index + 1].min - (metrica === "valor" ? 0.01 : 1) : null,
        premio: degrau.premio,
      })),
    ])
  )
}
