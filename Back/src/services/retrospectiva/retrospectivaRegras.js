// Regras puras da retrospectiva "Meu mes passado": recebe numeros ja apurados e devolve os
// destaques em linguagem de vendedor (sem IA - tudo regra, previsivel e testavel).

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]

export function nomeDoMes(chave) {
  return NOMES_MES[Number(String(chave).slice(5, 7)) - 1] ?? chave
}

function arred(n, casas = 2) {
  const f = 10 ** casas
  return Math.round((Number(n) + Number.EPSILON) * f) / f
}

function reais(n) {
  return `R$ ${Math.round(Number(n)).toLocaleString("pt-BR")}`
}

function variacao(atual, anterior) {
  if (!(anterior > 0)) return null
  return arred(((atual - anterior) / anterior) * 100, 1)
}

/** Dias de seg a sab do mes - base simples de "dias uteis" para medir regularidade. */
export function diasUteisDoMes(chave) {
  const [ano, mes] = chave.split("-").map(Number)
  const total = new Date(ano, mes, 0).getDate()
  let dias = 0
  for (let d = 1; d <= total; d += 1) {
    if (new Date(ano, mes - 1, d).getDay() !== 0) dias += 1
  }
  return dias
}

const NOMES_DIA_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"]

export function resumirMes(chave, metricas, serieDiaria) {
  const dias = (serieDiaria ?? []).filter((d) => d.valor > 0)
  const melhor = dias.reduce((m, d) => (!m || d.valor > m.valor ? d : m), null)
  const pedidos = Number(metricas?.pedidos ?? 0)
  const valor = arred(metricas?.valor ?? 0)

  const porDiaSemana = new Map()
  for (const d of dias) {
    const dow = new Date(`${d.dia}T12:00:00`).getDay()
    porDiaSemana.set(dow, (porDiaSemana.get(dow) ?? 0) + d.valor)
  }
  const melhorDow = [...porDiaSemana.entries()].sort((a, b) => b[1] - a[1])[0]

  return {
    mes: chave,
    valor,
    pedidos,
    clientes: Number(metricas?.clientes ?? 0),
    ticketMedio: pedidos > 0 ? arred(valor / pedidos) : 0,
    diasComVenda: dias.length,
    diasUteis: diasUteisDoMes(chave),
    melhorDia: melhor ? { dia: melhor.dia, valor: arred(melhor.valor) } : null,
    melhorDiaSemana: melhorDow ? NOMES_DIA_SEMANA[melhorDow[0]] : null,
    concentracaoMelhorDia: melhor && valor > 0 ? arred((melhor.valor / valor) * 100, 1) : 0,
  }
}

export function montarRetrospectiva({ mes, atual, anterior, meta, ranking, bonus = null }) {
  const positivos = []
  const atencao = []
  const melhorar = []
  const nomeMes = nomeDoMes(mes)
  const temVendas = atual.valor > 0 || atual.pedidos > 0

  if (!temVendas) {
    return {
      mes,
      temDados: false,
      mensagem: `Não encontramos vendas suas em ${nomeMes}. Assim que houver movimento, sua retrospectiva aparece aqui.`,
    }
  }

  // ----- Meta
  const temMeta = !!meta && meta.valor > 0
  const atingimento = temMeta ? arred((atual.valor / meta.valor) * 100, 1) : null
  const metaBatida = temMeta && atual.valor >= meta.valor
  if (metaBatida) {
    positivos.push({ icone: "trophy", titulo: "Meta batida!", texto: `Você fechou ${nomeMes} com ${atingimento}% da meta (${reais(atual.valor)} de ${reais(meta.valor)}).` })
  } else if (temMeta) {
    const falta = meta.valor - atual.valor
    atencao.push({ icone: "target", titulo: "Faltou pouco?", texto: `Você chegou a ${atingimento}% da meta. Faltaram ${reais(falta)}.` })
    if (atual.ticketMedio > 0) {
      const pedidosExtras = Math.ceil(falta / atual.ticketMedio)
      melhorar.push({ icone: "shopping", titulo: "Quanto faltou em pedidos", texto: `Com seu ticket médio de ${reais(atual.ticketMedio)}, bastavam ${pedidosExtras} pedido(s) a mais para bater a meta.` })
    }
  }

  // ----- Evolucao vs mes anterior
  const dValor = variacao(atual.valor, anterior?.valor)
  const dPedidos = variacao(atual.pedidos, anterior?.pedidos)
  const dClientes = variacao(atual.clientes, anterior?.clientes)
  const dTicket = variacao(atual.ticketMedio, anterior?.ticketMedio)

  if (dValor !== null) {
    if (dValor >= 5) positivos.push({ icone: "trend-up", titulo: "Vendas em alta", texto: `Suas vendas cresceram ${dValor}% em relação a ${nomeDoMes(anterior.mes)}.` })
    else if (dValor <= -5) atencao.push({ icone: "trend-down", titulo: "Vendas em queda", texto: `Suas vendas caíram ${Math.abs(dValor)}% em relação a ${nomeDoMes(anterior.mes)}.` })
  }
  if (dClientes !== null && dClientes >= 5) positivos.push({ icone: "users", titulo: "Carteira mais ativa", texto: `Você atendeu ${atual.clientes} clientes, ${dClientes}% a mais que em ${nomeDoMes(anterior.mes)}.` })
  if (dClientes !== null && dClientes <= -10) {
    atencao.push({ icone: "users", titulo: "Menos clientes atendidos", texto: `Foram ${atual.clientes} clientes contra ${anterior.clientes} no mês anterior.` })
    melhorar.push({ icone: "phone", titulo: "Reative sua carteira", texto: "Separe uma lista dos clientes que compraram no mês retrasado e não voltaram, e ligue para eles nesta semana." })
  }
  if (dPedidos !== null && dPedidos >= 5) positivos.push({ icone: "shopping", titulo: "Mais pedidos fechados", texto: `${atual.pedidos} pedidos, ${dPedidos}% acima do mês anterior.` })
  if (dTicket !== null && dTicket >= 5) positivos.push({ icone: "coins", titulo: "Ticket médio maior", texto: `Seu ticket médio subiu para ${reais(atual.ticketMedio)} (+${dTicket}%).` })
  if (dTicket !== null && dTicket <= -10) {
    atencao.push({ icone: "coins", titulo: "Ticket médio menor", texto: `Seu ticket médio caiu para ${reais(atual.ticketMedio)} (${dTicket}%).` })
    melhorar.push({ icone: "sparkles", titulo: "Venda mais por pedido", texto: "Ofereça um item complementar em cada pedido: pequenos acréscimos puxam o ticket médio para cima." })
  }

  // ----- Ranking
  if (ranking?.posicao && ranking.total > 1) {
    if (ranking.posicao <= 3) positivos.push({ icone: "medal", titulo: `Top ${ranking.posicao} do time`, texto: `Você ficou em ${ranking.posicao}º lugar entre ${ranking.total} vendedores em ${nomeMes}.` })
    else if (ranking.posicao > ranking.total / 2) {
      atencao.push({ icone: "medal", titulo: "Metade de baixo do ranking", texto: `Você ficou em ${ranking.posicao}º de ${ranking.total}.` })
    }
    if (ranking.diferencaParaProximo > 0 && ranking.posicao > 1) {
      melhorar.push({ icone: "flag", titulo: "Subir uma posição", texto: `Faltaram ${reais(ranking.diferencaParaProximo)} para ultrapassar o vendedor logo à frente.` })
    }
    if (ranking.mediaTime > 0 && atual.valor < ranking.mediaTime * 0.8) {
      melhorar.push({ icone: "chart", titulo: "Abaixo da média do time", texto: `A média do time foi ${reais(ranking.mediaTime)} e você vendeu ${reais(atual.valor)}.` })
    }
  }

  // ----- Regularidade
  const cobertura = atual.diasUteis > 0 ? arred((atual.diasComVenda / atual.diasUteis) * 100, 0) : 0
  if (cobertura >= 80) positivos.push({ icone: "calendar", titulo: "Constância de campeão", texto: `Você vendeu em ${atual.diasComVenda} de ${atual.diasUteis} dias úteis (${cobertura}%).` })
  else if (cobertura < 55) {
    atencao.push({ icone: "calendar", titulo: "Muitos dias sem venda", texto: `Vendas em apenas ${atual.diasComVenda} de ${atual.diasUteis} dias úteis.` })
    melhorar.push({ icone: "calendar", titulo: "Vender todo dia", texto: "Defina um mínimo diário (1 pedido já ajuda): a regularidade costuma valer mais que um dia excepcional." })
  }
  if (atual.concentracaoMelhorDia >= 25 && atual.diasComVenda >= 4) {
    atencao.push({ icone: "alert", titulo: "Mês dependente de um dia", texto: `Um único dia (${atual.melhorDia.dia.split("-").reverse().join("/")}) respondeu por ${atual.concentracaoMelhorDia}% das suas vendas.` })
  }

  // ----- Bonus (clientes com a dinamica ativa)
  if (bonus && bonus.total > 0) {
    positivos.push({ icone: "gift", titulo: "Bônus conquistado", texto: `Seu bônus de ${nomeMes} foi de ${reais(bonus.total)}.` })
  }

  if (!positivos.length) positivos.push({ icone: "sparkles", titulo: "Você manteve o jogo", texto: `Você fechou ${atual.pedidos} pedidos e atendeu ${atual.clientes} clientes em ${nomeMes}. Um bom ponto de partida!` })
  if (!melhorar.length) melhorar.push({ icone: "rocket", titulo: "Hora de subir a barra", texto: "Você foi bem em tudo que medimos. Que tal um desafio de +10% sobre este mês?" })

  const alvoProximoMes = arred(Math.max(atual.valor, temMeta ? meta.valor : 0) * 1.1, 0)

  // Titulo do mes (selo)
  const selo = metaBatida
    ? { nome: "Mês de campeão", descricao: "Meta batida" }
    : dValor !== null && dValor >= 5
      ? { nome: "Mês em ascensão", descricao: "Cresceu sobre o mês anterior" }
      : atingimento !== null && atingimento >= 80
        ? { nome: "Quase lá", descricao: "Mais de 80% da meta" }
        : { nome: "Mês de aprendizado", descricao: "Cada mês é uma nova chance" }

  return {
    mes,
    temDados: true,
    nomeMes,
    selo,
    atual,
    anterior: anterior ?? null,
    variacoes: { valor: dValor, pedidos: dPedidos, clientes: dClientes, ticketMedio: dTicket },
    meta: temMeta ? { valor: meta.valor, herdada: !!meta.herdada, atingimento, batida: metaBatida } : null,
    ranking: ranking ?? null,
    bonus: bonus ?? null,
    positivos,
    atencao,
    melhorar,
    desafio: {
      titulo: `Desafio de ${nomeDoMes(proximoMes(mes))}`,
      alvoValor: alvoProximoMes,
      texto: `Chegar a ${reais(alvoProximoMes)} em vendas — 10% acima do seu melhor ponto de partida.`,
    },
  }
}

export function proximoMes(chave) {
  const [ano, mes] = chave.split("-").map(Number)
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, "0")}`
}

export function mesAnterior(chave) {
  const [ano, mes] = chave.split("-").map(Number)
  return mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`
}
