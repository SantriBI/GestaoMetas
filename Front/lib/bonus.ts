export type MetricaBonus = "pedidos" | "clientes" | "valor"
export type StatusMesBonus = "fechado" | "parcial" | "futuro"

export const METRICAS_BONUS: MetricaBonus[] = ["pedidos", "clientes", "valor"]

export interface ApuracaoMetrica {
  metrica: MetricaBonus
  atual: number
  nivel: number
  totalNiveis: number
  premio: number
  premioMaximo: number
  pisoAtual: number
  proximo: { nivel: number; min: number; premio: number; falta: number; ganhoAdicional: number } | null
}

export interface BonusDoMes {
  pedidos: ApuracaoMetrica
  clientes: ApuracaoMetrica
  valor: ApuracaoMetrica
  total: number
  totalMaximo: number
}

export interface MesBonus {
  mes: string // AAAA-MM
  status: StatusMesBonus
  pedidos: number
  clientes: number
  valor: number
  bonus: BonusDoMes
  adiantamento: number
  liquido: number
  saldoDevedor: number
}

export interface AdiantamentoBonus {
  id: number
  skVendedor: number
  valor: number
  dataAdiantamento: string // AAAA-MM-DD
  mesDesconto: string // AAAA-MM
  observacao: string | null
  criadoPorNome: string | null
  criadoEm: string | null
  nomeVendedor?: string
}

export interface FaixaBonus {
  nivel: number
  min: number
  max: number | null
  premio: number
}

export type FaixasBonus = Record<MetricaBonus, FaixaBonus[]>

export interface MeuBonus {
  ano: number
  mesAtual: string
  meses: MesBonus[]
  totais: {
    bonusAno: number
    adiantamentosAno: number
    liquidoAno: number
    melhorMes: string | null
    mesesComBonus: number
    pedidosAno: number
    clientesAno: number
    valorAno: number
  }
  adiantamentos: AdiantamentoBonus[]
  aDescontar: { total: number; itens: AdiantamentoBonus[] }
  faixas: FaixasBonus
}

export interface BonusEquipeVendedor {
  skVendedor: number
  nome: string
  mes: MesBonus
  serie: { mes: string; status: StatusMesBonus; bonus: number; adiantamento: number; liquido: number }[]
  totaisAno: { bonus: number; adiantamentos: number }
  adiantamentosPendentes: number
}

export interface BonusEquipeResumo {
  mes: string
  status: StatusMesBonus
  totalVendedores: number
  vendedoresComBonus: number
  totalBonus: number
  totalAdiantamentos: number
  totalLiquido: number
  vendedoresComAdiantamento: number
  totalBonusAno: number
  totalAdiantamentosAno: number
}

export interface BonusEquipe {
  ano: number
  mesAtual: string
  mesSelecionado: string
  vendedores: BonusEquipeVendedor[]
  resumo: BonusEquipeResumo
  adiantamentos: AdiantamentoBonus[]
  faixas: FaixasBonus
}

export interface NovoAdiantamento {
  skVendedor: number
  valor: number
  dataAdiantamento?: string
  mesDesconto?: string
  observacao?: string
}

export class BonusApiError extends Error {
  status: number

  constructor(message: string, status = 500) {
    super(message)
    this.name = "BonusApiError"
    this.status = status
  }
}

async function request<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    cache: "no-store",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  })

  const payload = await response.json().catch(() => null)

  if (!response.ok) {
    throw new BonusApiError(payload?.error ?? "Erro ao carregar o bonus.", response.status)
  }

  return payload as T
}

function buildQuery(entries: Record<string, string | number | null | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(entries)) {
    if (value != null && value !== "") params.set(key, String(value))
  }
  const query = params.toString()
  return query ? `?${query}` : ""
}

export async function fetchMeuBonus(ano?: number) {
  const { data } = await request<{ data: MeuBonus }>(`/api/bonus/meu${buildQuery({ ano })}`)
  return data
}

export async function fetchBonusEquipe(opts: { ano?: number; mes?: string | null; empresaAcesso?: string | null }) {
  const { data } = await request<{ data: BonusEquipe }>(
    `/api/bonus/equipe${buildQuery({ ano: opts.ano, mes: opts.mes, empresa_acesso: opts.empresaAcesso })}`
  )
  return data
}

export async function criarAdiantamentoBonus(entrada: NovoAdiantamento, empresaAcesso?: string | null) {
  const { data } = await request<{ data: { id: number } }>(
    `/api/bonus/adiantamentos${buildQuery({ empresa_acesso: empresaAcesso })}`,
    { method: "POST", body: JSON.stringify(entrada) }
  )
  return data
}

export async function cancelarAdiantamentoBonus(id: number, empresaAcesso?: string | null) {
  await request<{ data: { id: number } }>(
    `/api/bonus/adiantamentos/${id}${buildQuery({ empresa_acesso: empresaAcesso })}`,
    { method: "DELETE" }
  )
}

// ---------------------------------------------------------------------------------------------
// Apresentacao
// ---------------------------------------------------------------------------------------------

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]

export function nomeMes(chave: string, curto = false) {
  const indice = Number(chave.slice(5, 7)) - 1
  const nome = NOMES_MES[indice] ?? chave
  return curto ? nome.slice(0, 3) : nome
}

export function rotuloMes(chave: string) {
  return `${nomeMes(chave)} de ${chave.slice(0, 4)}`
}

export function formatarData(iso: string) {
  const [ano, mes, dia] = iso.slice(0, 10).split("-")
  return `${dia}/${mes}/${ano}`
}

export const ROTULO_METRICA: Record<MetricaBonus, { titulo: string; unidade: string }> = {
  pedidos: { titulo: "Pedidos", unidade: "pedidos" },
  clientes: { titulo: "Clientes atendidos", unidade: "clientes" },
  valor: { titulo: "Valor vendido", unidade: "em vendas" },
}

export function formatarQuantidadeMetrica(metrica: MetricaBonus, valor: number) {
  if (metrica === "valor") return `R$ ${valor.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`
  return valor.toLocaleString("pt-BR")
}

export function formatarReais(valor: number) {
  return `R$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
