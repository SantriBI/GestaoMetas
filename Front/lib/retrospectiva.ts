export interface ResumoMes {
  mes: string
  valor: number
  pedidos: number
  clientes: number
  ticketMedio: number
  diasComVenda: number
  diasUteis: number
  melhorDia: { dia: string; valor: number } | null
  melhorDiaSemana: string | null
  concentracaoMelhorDia: number
}

export interface DestaqueRetrospectiva {
  icone: string
  titulo: string
  texto: string
}

export interface Retrospectiva {
  mes: string
  temDados: boolean
  mensagem?: string
  nomeMes?: string
  selo?: { nome: string; descricao: string }
  atual?: ResumoMes
  anterior?: ResumoMes | null
  variacoes?: { valor: number | null; pedidos: number | null; clientes: number | null; ticketMedio: number | null }
  meta?: { valor: number; herdada: boolean; atingimento: number; batida: boolean } | null
  ranking?: { posicao: number; total: number; mediaTime: number; diferencaParaProximo: number } | null
  bonus?: { total: number } | null
  positivos?: DestaqueRetrospectiva[]
  atencao?: DestaqueRetrospectiva[]
  melhorar?: DestaqueRetrospectiva[]
  desafio?: { titulo: string; alvoValor: number; texto: string }
  serieDiaria?: Array<{ dia: string; valor: number; pedidos: number }>
}

export async function fetchMinhaRetrospectiva(mes?: string) {
  const query = mes ? `?mes=${encodeURIComponent(mes)}` : ""
  const response = await fetch(`/api/retrospectiva/meu${query}`, { cache: "no-store", credentials: "include" })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error ?? "Não foi possível carregar a retrospectiva.")
  return payload.data as Retrospectiva
}

export function mesAnteriorDe(chave: string) {
  const [ano, mes] = chave.split("-").map(Number)
  return mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, "0")}`
}

export function proximoMesDe(chave: string) {
  const [ano, mes] = chave.split("-").map(Number)
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, "0")}`
}

export function mesPassadoPadrao(agora = new Date()) {
  return mesAnteriorDe(`${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`)
}
