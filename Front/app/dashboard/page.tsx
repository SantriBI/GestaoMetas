"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  Activity,
  AlertTriangle,
  Calendar,
  CalendarDays,
  Download,
  History,
  LineChart,
  Loader2,
  MessageCircle,
  Percent,
  Search,
  Sparkles,
  Swords,
  Trophy,
  X,
  Zap,
} from "lucide-react"
import { Vendedor, VendedorProcessado, processVendedor, formatCurrency } from "@/lib/types"
import { AtualizacaoBaseInfo } from "@/components/atualizacao-base-info"
import { KPICards } from "@/components/dashboard/kpi-cards"
import { TeamStatus } from "@/components/dashboard/team-status"
import { RadarVendas } from "@/components/dashboard/RadarVendas"
import { RankingTable } from "@/components/dashboard/ranking-table"
import { PremiacaoEquipeSection } from "@/components/dashboard/premiacao-equipe"
import { BonusEquipeSection } from "@/components/dashboard/bonus-equipe"
import { BonusContaCorrenteSection } from "@/components/dashboard/bonus-conta-corrente"
import { Podium } from "@/components/dashboard/podium"
import { ProgressTrail } from "@/components/dashboard/progress-trail"
import { ShareRankingModal } from "@/components/dashboard/share-ranking-modal"
import { SidebarHUD } from "@/components/dashboard/sidebar-hud"
import { CardDashboard, dashboardCardThemes, dashboardCardThemesLight, type CardDashboardConfig } from "@/components/dashboard/CardDashboard"
import { DashboardSkeleton } from "@/components/dashboard/loading-skeleton"
import RankingAlerts from "@/components/RankingAlerts"
import { gerarResumoDiario } from "@/lib/diario"
import { AppShellNav } from "@/components/layout/AppShellNav"
import { MobileTabBar } from "@/components/layout/MobileTabBar"
import { AuthUser, setStoredUser } from "@/lib/user-session"
import { fetchMinhasLojas, TODAS_LOJAS_VALUE, type LojaAcesso } from "@/lib/loja-acesso"
import {
  fetchPremiacaoEquipe,
  fetchMesesDisponiveisPremiacao,
  PremiacaoVendedorApiError,
  type PremiacaoEquipe,
} from "@/lib/premiacao-vendedor"
import SeletorLoja from "@/components/SeletorLoja"

type ActiveView = "jornada" | "grandprix" | null

interface ComparativoVendedor {
  variacaoMesAnterior: number | null
  variacaoAnoAnterior: number | null
}

export default function DashboardPage() {
  const router = useRouter()
  const [vendedores, setVendedores] = useState<VendedorProcessado[]>([])
  const [nomeUsuario, setNomeUsuario] = useState("")
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [empresaId, setEmpresaId] = useState<string | number | null>(null)
  const [lojas, setLojas] = useState<LojaAcesso[]>([])
  const [empresaAcesso, setEmpresaAcesso] = useState<string | null>(null)
  const [permiteTodasLojas, setPermiteTodasLojas] = useState(false)
  const [lojasResolvidas, setLojasResolvidas] = useState(false)
  const [premiacaoEquipe, setPremiacaoEquipe] = useState<PremiacaoEquipe | null>(null)
  const [premiacaoEquipeLoading, setPremiacaoEquipeLoading] = useState(false)
  const [premiacaoEquipeError, setPremiacaoEquipeError] = useState<string | null>(null)
  const [premiacaoMesSelecionado, setPremiacaoMesSelecionado] = useState("atual")
  const [premiacaoMesesDisponiveis, setPremiacaoMesesDisponiveis] = useState<string[]>([])
  const [dataReferencia, setDataReferencia] = useState<string | Date | number | null>(null)
  const [fallbackDataReferencia, setFallbackDataReferencia] = useState<string | Date | number | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<"mensal" | "diario">("mensal")
  const [activeView, setActiveView] = useState<ActiveView>(null)
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)
  const [feedbackTexto, setFeedbackTexto] = useState("")
  const [feedbackStatus, setFeedbackStatus] = useState<"idle" | "sending" | "success" | "error">("idle")
  const [gpPeriodo, setGpPeriodo] = useState<"atual" | "anterior">("atual")
  const [gpPeriodoCache, setGpPeriodoCache] = useState<Partial<Record<"mensal" | "diario", VendedorProcessado[]>>>({})
  const [gpPeriodoLoading, setGpPeriodoLoading] = useState(false)
  const [gpPeriodoError, setGpPeriodoError] = useState<string | null>(null)
  const [rkPeriodo, setRkPeriodo] = useState<"atual" | "anterior">("atual")
  const [rkPeriodoCache, setRkPeriodoCache] = useState<Partial<Record<"mensal" | "diario", VendedorProcessado[]>>>({})
  const [rkPeriodoLoading, setRkPeriodoLoading] = useState(false)
  const [rkPeriodoError, setRkPeriodoError] = useState<string | null>(null)
  const [comparativo, setComparativo] = useState<Record<number, ComparativoVendedor>>({})
  const grandPrixCaptureRef = useRef<HTMLDivElement | null>(null)
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)
  const resumoDiario = viewMode === "diario" ? gerarResumoDiario(vendedores) : null
  const hasMetaHerdada = vendedores.some((v) => v.metaHerdada === 1)
  const textoResumoDiario =
    resumoDiario &&
    `Resumo do dia, hoje:
  - ${resumoDiario.bateram} vendedores conseguiram bater a meta diaria
  - ${resumoDiario.devendo} vendedores ficaram devendo
  - No total, faltaram ${formatCurrency(resumoDiario.valorFaltante)} para fechar o dia no verde`

  function obterSaudacao() {
    const hora = new Date().getHours()
    if (hora >= 5 && hora < 12) return "Bom dia"
    if (hora >= 12 && hora < 18) return "Boa tarde"
    return "Boa noite"
  }

  function pareceCpf(valor: string) {
    return /^\d{11}$/.test(valor)
  }

  const saudacao = obterSaudacao()
  const dataReferenciaNormalizada = parseReferenceDate(dataReferencia ?? fallbackDataReferencia)
  const dataReferenciaValida = !!dataReferenciaNormalizada

  function parseReferenceDate(input: string | Date | number | null | undefined) {
    if (input === null || input === undefined) return null
    if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input
    if (typeof input === "number") {
      const d = new Date(input)
      return Number.isNaN(d.getTime()) ? null : d
    }
    if (typeof input !== "string") return null

    const trimmed = input.trim()
    if (!trimmed) return null

    const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
    if (brMatch) {
      const [, dd, mm, yyyy] = brMatch
      const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd))
      return Number.isNaN(d.getTime()) ? null : d
    }

    const d = new Date(trimmed)
    return Number.isNaN(d.getTime()) ? null : d
  }

  function formatDateBR(dateString: string | Date | number | null) {
    const d = parseReferenceDate(dateString)
    if (!d) return ""
    return d.toLocaleDateString("pt-BR")
  }

  function isToday(dateString: string | Date | number | null) {
    const ref = parseReferenceDate(dateString)
    if (!ref) return false
    const now = new Date()

    return (
      ref.getFullYear() === now.getFullYear() &&
      ref.getMonth() === now.getMonth() &&
      ref.getDate() === now.getDate()
    )
  }

  function extractDataReferencia(payload: unknown): string | Date | number | null {
    const obj = payload as Record<string, unknown>
    const rawData = (obj?.data ?? payload) as unknown
    const firstItem =
      Array.isArray(rawData) && rawData.length > 0
        ? (rawData[0] as Record<string, unknown>)
        : null

    const candidates: unknown[] = [
      obj?.dataReferencia,
      obj?.data_referencia,
      obj?.datareferencia,
      obj?.DATA_REFERENCIA,
      firstItem?.dataReferencia,
      firstItem?.data_referencia,
      firstItem?.datareferencia,
      firstItem?.DATA_REFERENCIA,
    ]

    for (const value of candidates) {
      if (typeof value === "string" && value.trim()) {
        return value
      }
      if (value instanceof Date || typeof value === "number") {
        return value
      }
    }

    return null
  }

  function buildRankingUrl(modo: "mensal" | "diario", periodo?: "atual" | "anterior") {
    const params = new URLSearchParams({ modo })
    if (periodo === "anterior") {
      params.set("periodo", "anterior")
    }
    if (empresaId !== null && empresaId !== undefined && String(empresaId).trim()) {
      params.set("empresa_id", String(empresaId))
    }
    if (empresaAcesso) {
      params.set("empresa_acesso", empresaAcesso)
    }

    return `/api/ranking-vendedores?${params.toString()}`
  }

  function buildComparativoUrl() {
    const params = new URLSearchParams()
    if (empresaId !== null && empresaId !== undefined && String(empresaId).trim()) {
      params.set("empresa_id", String(empresaId))
    }
    const qs = params.toString()
    return `/api/ranking-vendedores/comparativo${qs ? `?${qs}` : ""}`
  }

  async function parseApiError(response: Response) {
    try {
      const payload = await response.json()
      if (payload?.error) return String(payload.error)
      if (payload?.message) return String(payload.message)
    } catch {
      // Mantem a mensagem generica quando a resposta nao for JSON.
    }
    return "Falha ao carregar dados"
  }

  useEffect(() => {
    const userStr = sessionStorage.getItem("user")

    if (!userStr) {
      router.push("/login")
      return
    }

    const user = JSON.parse(userStr) as AuthUser

    if (user.role !== "GERENTE" && user.role !== "GERENTE_SISTEMAS") {
      router.push("/login")
      return
    }

    if (user.role === "GERENTE_SISTEMAS" && !user.empresa_id) {
      router.push("/gerente-sistemas")
      return
    }

    const nome = String(user.nome ?? user.NOME ?? "").trim()
    const normalizedUser = { ...user, nome }
    setAuthUser(normalizedUser)
    setNomeUsuario(nome)
    setStoredUser(normalizedUser)
    setEmpresaId(user.empresa_id ?? user.sk_empresa ?? null)

    async function carregarLojas() {
      try {
        const { lojas: lojasDoUsuario, permiteTodasLojas: podeVerTodas } = await fetchMinhasLojas()
        setLojas(lojasDoUsuario)
        setPermiteTodasLojas(podeVerTodas)
        // Sem mapeamento (0 lojas): sem seletor, comportamento identico ao atual.
        // 1 loja: seletor aparece so pra indicar qual loja e (sem opcao de trocar).
        // Multi-loja gerente: comeca consolidado (todas as lojas que gerencia), como hoje.
        if (lojasDoUsuario.length === 0) {
          setEmpresaAcesso(null)
        } else if (lojasDoUsuario.length === 1) {
          setEmpresaAcesso(lojasDoUsuario[0].empresaAcesso)
        } else {
          setEmpresaAcesso(podeVerTodas ? TODAS_LOJAS_VALUE : lojasDoUsuario[0].empresaAcesso)
        }
      } finally {
        // So dispara a busca do ranking depois disso: para gerentes multi-loja o backend exige
        // empresa_acesso, entao buscar antes de resolver a loja/consolidado sempre falhava com
        // 400 nessa primeira tentativa (mesmo ajuste feito em app/vendedor/page.tsx).
        setLojasResolvidas(true)
      }
    }

    carregarLojas()
  }, [router])

  useEffect(() => {
    async function fetchData() {
      if (!lojasResolvidas || !authUser) return

      setIsLoading(true)
      try {
        const response = await fetch(buildRankingUrl(viewMode), {
          credentials: "include",
          cache: "no-store",
        })

        if (!response.ok) {
          throw new Error(await parseApiError(response))
        }

        const json = await response.json()
        const data: Vendedor[] = json.data ?? json
        const dataRef = extractDataReferencia(json)
        const processed = data.map((v) => processVendedor(v, viewMode))

        setDataReferencia(dataRef ?? null)
        if (dataRef) {
          setFallbackDataReferencia(dataRef)
        } else if (viewMode === "mensal") {
          try {
            const dailyResponse = await fetch(buildRankingUrl("diario"), {
              credentials: "include",
              cache: "no-store",
            })
            if (dailyResponse.ok) {
              const dailyJson = await dailyResponse.json()
              const dailyRef = extractDataReferencia(dailyJson)
              setFallbackDataReferencia(dailyRef ?? null)
            }
          } catch {
            // Mantem o fallback atual quando a consulta diaria falhar.
          }
        }
        setVendedores(processed)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Erro desconhecido")
      } finally {
        setIsLoading(false)
      }
    }

    fetchData()
  }, [lojasResolvidas, viewMode, empresaId, empresaAcesso, authUser])

  useEffect(() => {
    if (!lojasResolvidas || !authUser || !authUser.featurePremiacaoHabilitada) return
    setPremiacaoMesSelecionado("atual")
    void carregarMesesDisponiveisPremiacao()
  }, [lojasResolvidas, empresaId, empresaAcesso, authUser])

  useEffect(() => {
    if (!lojasResolvidas || !authUser || !authUser.featurePremiacaoHabilitada) return
    void carregarPremiacaoEquipe(premiacaoMesSelecionado)
  }, [lojasResolvidas, empresaId, empresaAcesso, authUser, premiacaoMesSelecionado])

  async function carregarPremiacaoEquipe(mes: string) {
    setPremiacaoEquipeLoading(true)
    try {
      const data = await fetchPremiacaoEquipe(empresaAcesso, mes)
      setPremiacaoEquipe(data)
      setPremiacaoEquipeError(null)
    } catch (err) {
      const message =
        err instanceof PremiacaoVendedorApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Erro ao carregar a premiacao da equipe."
      setPremiacaoEquipeError(message)
      setPremiacaoEquipe(null)
    } finally {
      setPremiacaoEquipeLoading(false)
    }
  }

  async function carregarMesesDisponiveisPremiacao() {
    try {
      const { mesesDisponiveis } = await fetchMesesDisponiveisPremiacao(empresaAcesso)
      setPremiacaoMesesDisponiveis(mesesDisponiveis)
    } catch {
      // Seletor fica so com "Mes atual" se a consulta de meses disponiveis falhar - nao
      // impede a tela de premiacao do mes atual de funcionar.
      setPremiacaoMesesDisponiveis([])
    }
  }

  // O periodo do Grand Prix (atual/anterior) e independente do toggle Diario/Mensal
  // da pagina, mas sempre volta para "atual" quando o modo ou a empresa mudam.
  useEffect(() => {
    setGpPeriodo("atual")
    setGpPeriodoError(null)
  }, [viewMode])

  useEffect(() => {
    setGpPeriodoCache({})
    setGpPeriodo("atual")
    setGpPeriodoError(null)
  }, [empresaId])

  async function fetchGrandPrixAnterior(modo: "mensal" | "diario") {
    setGpPeriodoLoading(true)
    setGpPeriodoError(null)
    try {
      const response = await fetch(buildRankingUrl(modo, "anterior"), {
        credentials: "include",
        cache: "no-store",
      })

      if (!response.ok) {
        throw new Error(await parseApiError(response))
      }

      const json = await response.json()
      const data: Vendedor[] = json.data ?? json
      const processed = data.map((v) => processVendedor(v, modo))

      setGpPeriodoCache((prev) => ({ ...prev, [modo]: processed }))
    } catch (err) {
      setGpPeriodoError(err instanceof Error ? err.message : "Erro desconhecido")
    } finally {
      setGpPeriodoLoading(false)
    }
  }

  function handleToggleGpPeriodo() {
    if (gpPeriodo === "anterior") {
      setGpPeriodo("atual")
      return
    }

    setGpPeriodo("anterior")
    if (!gpPeriodoCache[viewMode]) {
      void fetchGrandPrixAnterior(viewMode)
    }
  }

  const gpPeriodoAnteriorLabel = viewMode === "diario" ? "Dia anterior" : "Mes anterior"
  const gpVoltarAtualLabel = viewMode === "diario" ? "Voltar para hoje" : "Voltar para o mes atual"
  const vendedoresGrandPrix = gpPeriodo === "anterior" ? gpPeriodoCache[viewMode] ?? [] : vendedores

  // O periodo do Ranking da equipe (atual/anterior) e independente do Grand Prix,
  // mas segue o mesmo padrao: sempre volta para "atual" quando o modo ou a empresa mudam.
  useEffect(() => {
    setRkPeriodo("atual")
    setRkPeriodoError(null)
  }, [viewMode])

  useEffect(() => {
    setRkPeriodoCache({})
    setRkPeriodo("atual")
    setRkPeriodoError(null)
  }, [empresaId])

  async function fetchRankingAnterior(modo: "mensal" | "diario") {
    setRkPeriodoLoading(true)
    setRkPeriodoError(null)
    try {
      const response = await fetch(buildRankingUrl(modo, "anterior"), {
        credentials: "include",
        cache: "no-store",
      })

      if (!response.ok) {
        throw new Error(await parseApiError(response))
      }

      const json = await response.json()
      const data: Vendedor[] = json.data ?? json
      const processed = data.map((v) => processVendedor(v, modo))

      setRkPeriodoCache((prev) => ({ ...prev, [modo]: processed }))
    } catch (err) {
      setRkPeriodoError(err instanceof Error ? err.message : "Erro desconhecido")
    } finally {
      setRkPeriodoLoading(false)
    }
  }

  function handleToggleRkPeriodo() {
    if (rkPeriodo === "anterior") {
      setRkPeriodo("atual")
      return
    }

    setRkPeriodo("anterior")
    if (!rkPeriodoCache[viewMode]) {
      void fetchRankingAnterior(viewMode)
    }
  }

  const vendedoresRanking = rkPeriodo === "anterior" ? rkPeriodoCache[viewMode] ?? [] : vendedores

  // Comparativo (% mes anterior / % ano anterior) so faz sentido no modo mensal
  // e na visao "atual"; busca em paralelo ao fetch principal do ranking.
  useEffect(() => {
    if (viewMode !== "mensal" || !authUser) {
      setComparativo({})
      return
    }

    let cancelled = false

    async function fetchComparativo() {
      try {
        const response = await fetch(buildComparativoUrl(), {
          credentials: "include",
          cache: "no-store",
        })
        if (!response.ok) throw new Error(await parseApiError(response))

        const json = await response.json()
        const rows: Array<{
          sk_vendedor: number | string
          variacao_mes_anterior: number | string | null
          variacao_ano_anterior: number | string | null
        }> = json.data ?? []

        if (cancelled) return

        const map: Record<number, ComparativoVendedor> = {}
        for (const row of rows) {
          const id = Number(row.sk_vendedor)
          if (!Number.isFinite(id)) continue
          map[id] = {
            variacaoMesAnterior:
              row.variacao_mes_anterior === null || row.variacao_mes_anterior === undefined
                ? null
                : Number(row.variacao_mes_anterior),
            variacaoAnoAnterior:
              row.variacao_ano_anterior === null || row.variacao_ano_anterior === undefined
                ? null
                : Number(row.variacao_ano_anterior),
          }
        }
        setComparativo(map)
      } catch {
        if (!cancelled) setComparativo({})
      }
    }

    void fetchComparativo()

    return () => {
      cancelled = true
    }
  }, [viewMode, empresaId, authUser])

  const mostrarComparativo = viewMode === "mensal" && rkPeriodo === "atual"

  const nomeFinal = pareceCpf(nomeUsuario) ? "" : nomeUsuario
  const fraseSaudacao = nomeFinal
    ? `${saudacao} ${nomeFinal}, acompanhe a performance da sua equipe em tempo real.`
    : `${saudacao}, acompanhe a performance da sua equipe em tempo real.`
  const showInitialSkeleton = isLoading && vendedores.length === 0
  const totalReceita = vendedores.reduce((sum, vendedor) => sum + vendedor.receita, 0)
  const totalMeta = vendedores.reduce((sum, vendedor) => sum + vendedor.meta, 0)
  const desempenhoEquipe = totalMeta > 0 ? Math.round((totalReceita / totalMeta) * 100) : 0
  const vendedoresAcimaMeta = vendedores.filter((vendedor) => vendedor.status === "achieved").length
  const vendedoresEmRisco = vendedores.filter((vendedor) => vendedor.status === "risk").length
  const vendedoresEmProgresso = vendedores.filter((vendedor) => vendedor.status === "progress").length
  const textoResumoMensal = `Resumo do mes:
- ${vendedoresAcimaMeta} vendedores ja bateram a meta
- ${vendedoresEmProgresso} seguem em progresso
- ${vendedoresEmRisco} precisam de atencao
- A equipe soma ${formatCurrency(totalReceita)} e esta em ${desempenhoEquipe}% da meta consolidada`
  const frentesEmReacao = resumoDiario?.devendo ?? vendedoresEmRisco
  const destaquePodio = Math.max(Math.min(vendedores.length, 3), 1)
  const managerDashboardCards: CardDashboardConfig[] = [
    {
      title: "Minha Jornada",
      description: "Veja o desempenho da equipe hoje e onde agir primeiro.",
      icon: LineChart,
      gradient: dashboardCardThemes.emerald,
      gradientLight: dashboardCardThemesLight.emerald,
      actionLabel: activeView === "jornada" ? "Fechar painel" : "Abrir painel",
      badge: desempenhoEquipe >= 100 ? "DESTAQUE" : "PRIORIDADE",
      tag: "VISAO GERAL",
      microcopy: `Meta consolidada: ${desempenhoEquipe}%`,
      active: activeView === "jornada",
      ariaExpanded: activeView === "jornada",
      onClick: () => handleToggleView("jornada"),
    },
    {
      title: "Grand Prix",
      description: "Veja quem esta puxando o resultado e quem precisa de apoio.",
      icon: Trophy,
      gradient: dashboardCardThemes.violet,
      gradientLight: dashboardCardThemesLight.violet,
      actionLabel: activeView === "grandprix" ? "Fechar corrida" : "Abrir corrida",
      badge: "DESTAQUE",
      tag: "RITMO DO TIME",
      microcopy: `Top ${destaquePodio} em destaque agora`,
      active: activeView === "grandprix",
      ariaExpanded: activeView === "grandprix",
      onClick: () => handleToggleView("grandprix"),
    },
    {
      title: "Desafios",
      description: "Acompanhe campanhas e ganhos por performance do time.",
      icon: Swords,
      gradient: dashboardCardThemes.amber,
      gradientLight: dashboardCardThemesLight.amber,
      actionLabel: "Ver desafios",
      badge: vendedoresEmRisco > 0 ? "PRIORIDADE" : undefined,
      tag: "PERFORMANCE",
      microcopy: `${vendedoresEmProgresso} em progresso e ${vendedoresEmRisco} em risco`,
      onClick: () => router.push("/desafios"),
    },
    {
      title: "Investigar Cliente",
      description: "Descubra o historico e a proxima melhor oferta.",
      icon: Search,
      gradient: dashboardCardThemes.cyan,
      gradientLight: dashboardCardThemesLight.cyan,
      actionLabel: "Buscar cliente",
      tag: "ANALISE",
      microcopy: `${vendedoresEmRisco} vendedor${vendedoresEmRisco === 1 ? "" : "es"} pedem atencao`,
      onClick: () => router.push("/investigar-cliente"),
    },
    {
      title: "Ativacao de Clientes",
      description: "Recupere clientes e aumente as vendas do time hoje.",
      icon: MessageCircle,
      gradient: dashboardCardThemes.rose,
      gradientLight: dashboardCardThemesLight.rose,
      actionLabel: "Reativar clientes",
      badge: "DESTAQUE",
      highlight: true,
      tag: "RETOMADA",
      microcopy: `${frentesEmReacao} frente${frentesEmReacao === 1 ? "" : "s"} pedem reacao`,
      onClick: () => router.push("/ativacao-clientes"),
    },
    ...(authUser?.featureComissoesHabilitada
      ? [
          {
            title: "Comissões",
            description: "Cadastre o % de premiação por grupo de produto.",
            icon: Percent,
            gradient: dashboardCardThemes.emerald,
            gradientLight: dashboardCardThemesLight.emerald,
            actionLabel: "Configurar percentuais",
            tag: "PREMIACAO",
            microcopy: "Defina o percentual em qualquer nivel do produto",
            onClick: () => router.push("/comissoes"),
          },
        ]
      : []),
  ]

  function handleToggleView(nextView: ActiveView) {
    setActiveView((current) => (current === nextView ? null : nextView))
  }

  function closeFeedback() {
    setIsFeedbackOpen(false)
    setFeedbackStatus("idle")
    setFeedbackTexto("")
  }

  async function handleEnviarFeedback() {
    if (!feedbackTexto.trim()) return
    setFeedbackStatus("sending")
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sk_vendedor: null,
          nome: authUser?.nome ?? null,
          feedback: feedbackTexto.trim(),
          tipo_usuario: "GERENTE",
        }),
      })
      if (!res.ok) throw new Error()
      setFeedbackStatus("success")
      setFeedbackTexto("")
      window.setTimeout(() => closeFeedback(), 2500)
    } catch {
      setFeedbackStatus("error")
    }
  }

  return (
    <div className="min-h-screen bg-background pb-mobile-tabbar">
      <AppShellNav user={authUser} />
      <MobileTabBar user={authUser} />

      <div className="flex">
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-3 py-5 sm:px-6 sm:py-8 xl:pr-[340px]">
          <section className="relative mb-6 overflow-hidden rounded-[28px] border border-emerald-200/70 bg-[radial-gradient(circle_at_top_right,rgba(34,197,94,0.12),transparent_28%),linear-gradient(145deg,rgba(255,255,255,0.98),rgba(240,253,244,0.96),rgba(248,250,252,0.98))] p-4 shadow-[0_18px_54px_rgba(15,23,42,0.08)] dark:border-emerald-500/18 dark:bg-[radial-gradient(circle_at_top_right,rgba(34,197,94,0.16),transparent_26%),linear-gradient(145deg,rgba(7,16,13,0.98),rgba(9,18,16,0.96),rgba(8,13,12,0.94))] dark:shadow-[0_30px_90px_rgba(0,0,0,0.28)] sm:mb-8 sm:rounded-[32px] sm:p-8">
            <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_center,rgba(34,197,94,0.08),transparent_58%)] dark:bg-[radial-gradient(circle_at_center,rgba(134,239,172,0.09),transparent_58%)]" />
            <div className="relative grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] xl:items-start">
              <div className="space-y-5">
                <div className="flex flex-col gap-2.5 rounded-2xl border border-emerald-200/60 bg-white/70 px-3.5 py-2.5 dark:border-emerald-400/15 dark:bg-white/[0.03] sm:flex-row sm:items-center sm:gap-3 sm:py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      Visao gerencial
                    </span>
                    {dataReferenciaValida ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-white/55">
                        <span className="h-3 w-px shrink-0 bg-slate-300 dark:bg-white/15" />
                        {isToday(dataReferenciaNormalizada) ? "Atualizado hoje" : `Base ${formatDateBR(dataReferenciaNormalizada)}`}
                      </span>
                    ) : null}
                    <AtualizacaoBaseInfo
                      empresaId={empresaId}
                      empresaAcesso={empresaAcesso}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200/60 bg-white/70 px-2 py-1 text-[11px] text-slate-500 transition hover:text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-white/55 dark:hover:text-white/80"
                    />
                  </div>
                  <SeletorLoja
                    lojas={lojas}
                    value={empresaAcesso ?? ""}
                    onValueChange={setEmpresaAcesso}
                    permiteTodasLojas={permiteTodasLojas}
                    className="h-8 w-full text-xs sm:ml-auto sm:w-56"
                  />
                </div>

                <div>
                  <h1 className="text-[1.85rem] font-bold tracking-tight text-slate-950 dark:text-white sm:text-4xl">Dashboard do Gerente</h1>
                  <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 dark:text-[#b6c6bc] sm:text-base">
                    {fraseSaudacao}
                  </p>
                </div>

              </div>

              <div className="grid gap-4">
                <div
                  className="inline-flex w-full max-w-sm items-center gap-1 justify-self-start rounded-xl border border-border bg-muted/60 p-1 shadow-sm"
                  role="group"
                  aria-label="Modo de acompanhamento"
                >
                  <button
                    onClick={() => setViewMode("diario")}
                    aria-pressed={viewMode === "diario"}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                      viewMode === "diario"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    }`}
                  >
                    <Calendar className="h-4 w-4" />
                    Diario
                  </button>
                  <button
                    onClick={() => setViewMode("mensal")}
                    aria-pressed={viewMode === "mensal"}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-all ${
                      viewMode === "mensal"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    }`}
                  >
                    <CalendarDays className="h-4 w-4" />
                    Mensal
                  </button>
                </div>
              </div>

              <div className="xl:col-span-2">
                <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 xl:mt-0">
                  {managerDashboardCards.map((card) => (
                    <CardDashboard
                      key={card.title}
                      title={card.title}
                      description={card.description}
                      icon={card.icon}
                      gradient={card.gradient}
                      actionLabel={card.actionLabel}
                      badge={card.badge}
                      highlight={card.highlight}
                      tag={card.tag}
                      microcopy={card.microcopy}
                      active={card.active}
                      ariaExpanded={card.ariaExpanded}
                      onClick={card.onClick}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>

          {error ? (
            <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-6 text-destructive">
              <p className="font-semibold">Erro ao carregar dados</p>
              <p className="mt-1 text-sm">{error}</p>
            </div>
          ) : showInitialSkeleton ? (
            <DashboardSkeleton />
          ) : (
            <div className="space-y-6">
              {hasMetaHerdada ? (
                <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-amber-700 dark:border-amber-600/50 dark:bg-amber-900/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <span className="text-sm">
                    Meta utilizada do mes anterior. A meta do mes atual ainda nao foi cadastrada no ADM.
                  </span>
                </div>
              ) : null}

              <section
                className={`overflow-hidden transition-all duration-500 ease-out ${
                  activeView === "jornada"
                    ? "max-h-[2600px] translate-y-0 scale-100 opacity-100"
                    : "pointer-events-none max-h-0 -translate-y-2 scale-[0.98] opacity-0"
                }`}
                aria-hidden={activeView !== "jornada"}
              >
                <div className="space-y-6 pt-1">
                  <KPICards vendedores={vendedores} />

                  <section className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.95fr)] xl:items-stretch">
                    <div className="space-y-3 xl:flex xl:flex-col">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Activity className="h-4 w-4 text-emerald-300" />
                        Radar e leitura tatica dos ultimos movimentos da equipe
                      </div>
                      <RadarVendas empresaId={empresaId} empresaAcesso={empresaAcesso} />
                    </div>
                    <div className="space-y-3 xl:flex xl:flex-col">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Sparkles className="h-4 w-4 text-emerald-300" />
                        Distribuicao da equipe
                      </div>
                      <TeamStatus vendedores={vendedores} viewMode={viewMode} />
                    </div>
                  </section>

                  <RankingAlerts role="GERENTE" empresaId={empresaId} />

                  <section className="space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Performance individual</p>
                        <h2 className="text-xl font-semibold text-foreground">Ranking da equipe</h2>
                      </div>
                      <p className="max-w-xl text-sm text-muted-foreground">
                        Toque em um vendedor para abrir o panorama detalhado e entender ritmo, receita e potencial.
                      </p>
                    </div>
                    <RankingTable
                      vendedores={vendedoresRanking}
                      viewMode={viewMode}
                      empresaId={empresaId}
                      empresaAcesso={empresaAcesso}
                      periodo={rkPeriodo}
                      periodoLoading={rkPeriodoLoading}
                      periodoError={rkPeriodoError}
                      onTogglePeriodo={handleToggleRkPeriodo}
                      onRetryPeriodo={() => void fetchRankingAnterior(viewMode)}
                      comparativo={mostrarComparativo ? comparativo : undefined}
                    />
                  </section>

                  {authUser?.featurePremiacaoHabilitada ? (
                    <section className="space-y-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Comissoes</p>
                        <h2 className="text-xl font-semibold text-foreground">Premiação da equipe</h2>
                      </div>
                      <PremiacaoEquipeSection
                        premiacao={premiacaoEquipe}
                        loading={premiacaoEquipeLoading}
                        error={premiacaoEquipeError}
                        onRetry={() => void carregarPremiacaoEquipe(premiacaoMesSelecionado)}
                        mesesDisponiveis={premiacaoMesesDisponiveis}
                        mesSelecionado={premiacaoMesSelecionado}
                        onSelecionarMes={setPremiacaoMesSelecionado}
                      />
                    </section>
                  ) : null}

                  {authUser?.featureBonusHabilitada ? (
                    <section className="space-y-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Bônus</p>
                        <h2 className="text-xl font-semibold text-foreground">Dinâmica de bônus e adiantamentos</h2>
                      </div>
                      <BonusEquipeSection empresaAcesso={empresaAcesso} pronto={lojasResolvidas} />
                      <div className="pt-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Conta corrente</p>
                        <h3 className="mb-3 text-lg font-semibold text-foreground">Fechamento, pagamentos e regime por vendedor</h3>
                        <BonusContaCorrenteSection empresaAcesso={empresaAcesso} pronto={lojasResolvidas} />
                      </div>
                    </section>
                  ) : null}
                </div>
              </section>

              <section
                className={`transition-all duration-500 ease-out ${
                  activeView === "grandprix"
                    ? "overflow-visible max-h-[4200px] translate-y-0 scale-100 opacity-100"
                    : "pointer-events-none overflow-hidden max-h-0 -translate-y-2 scale-[0.98] opacity-0"
                }`}
                aria-hidden={activeView !== "grandprix"}
              >
                <section className="mt-1 overflow-visible rounded-[28px] border border-violet-400/16 bg-[linear-gradient(180deg,rgba(92,39,160,0.09),rgba(13,10,20,0.96))] px-4 pt-4 pb-10 shadow-[0_28px_90px_rgba(89,28,135,0.2)] sm:rounded-[30px] sm:px-6 sm:pt-6 sm:pb-12">
                  <div className="mb-6 flex flex-col items-start gap-3 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-violet-200/70">Modo corrida</p>
                      <h2 className="mt-2 flex items-center gap-3 text-xl font-bold text-white sm:text-2xl">
                        <Trophy className="h-6 w-6 text-violet-300" />
                        Grand Prix de Vendas
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="animate-pulse rounded-full border border-violet-300/18 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-100 shadow-[0_0_24px_rgba(168,85,247,0.18)]">
                        Top 3 em destaque
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleGpPeriodo}
                        disabled={gpPeriodoLoading}
                        className="flex items-center gap-1.5 rounded-full border border-violet-300/25 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {gpPeriodoLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <History className="h-3.5 w-3.5" />
                        )}
                        {gpPeriodo === "anterior" ? gpVoltarAtualLabel : gpPeriodoAnteriorLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsShareModalOpen(true)}
                        className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-[0_0_18px_rgba(16,185,129,0.25)] transition-colors hover:bg-emerald-500"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar ranking
                      </button>
                    </div>
                  </div>

                  <div
                    ref={grandPrixCaptureRef}
                    className="space-y-6 overflow-visible rounded-[24px] border border-white/8 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(255,255,255,0.015))] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-5"
                  >
                    {gpPeriodo === "anterior" && gpPeriodoLoading ? (
                      <div className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-slate-300">
                        <Loader2 className="h-6 w-6 animate-spin text-violet-300" />
                        Carregando {viewMode === "diario" ? "o dia anterior" : "o mes anterior"}...
                      </div>
                    ) : gpPeriodo === "anterior" && gpPeriodoError ? (
                      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-sm text-slate-300">
                        <AlertTriangle className="h-6 w-6 text-red-400" />
                        <span>{gpPeriodoError}</span>
                        <button
                          type="button"
                          onClick={() => void fetchGrandPrixAnterior(viewMode)}
                          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    ) : (
                      <>
                        <Podium vendedores={vendedoresGrandPrix} viewMode={viewMode} />
                        <ProgressTrail vendedores={vendedoresGrandPrix} viewMode={viewMode} />
                      </>
                    )}
                  </div>
                </section>
              </section>

            </div>
          )}
        </main>

        {!showInitialSkeleton && !error ? (
          <SidebarHUD
            vendedores={vendedores}
            resumoDiario={textoResumoDiario ?? null}
            resumoMensal={textoResumoMensal}
            viewMode={viewMode}
          />
        ) : null}
      </div>

      <ShareRankingModal
        open={isShareModalOpen}
        onOpenChange={setIsShareModalOpen}
        captureRef={grandPrixCaptureRef}
        fileNameHint={`grand-prix-vendas-${viewMode}-${gpPeriodo}`}
      />

      {/* FEEDBACK FLUTUANTE */}
      {isFeedbackOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-sm dark:bg-black/40"
          onClick={closeFeedback}
        />
      )}
      {isFeedbackOpen && (
        <div className="fixed bottom-44 right-6 z-50 w-80 rounded-2xl border border-slate-200 bg-white/95 p-5 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-zinc-900/95 lg:bottom-24">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white">Sugestão de melhoria</h3>
              <p className="text-xs text-slate-500 dark:text-white/45">Sua opinião é muito importante!</p>
            </div>
            <button
              type="button"
              onClick={closeFeedback}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-white/45 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {feedbackStatus === "success" ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                <Zap className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-emerald-600 dark:text-emerald-300">Feedback enviado!</p>
              <p className="text-xs text-slate-500 dark:text-white/45">Obrigado pela sugestão 🙏</p>
            </div>
          ) : (
            <>
              <textarea
                value={feedbackTexto}
                onChange={(e) => setFeedbackTexto(e.target.value)}
                placeholder="Conte o que poderia ser melhor no sistema..."
                rows={4}
                className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500/50 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-white/30"
              />
              {feedbackStatus === "error" && (
                <p className="mt-1.5 text-xs text-red-400">Erro ao enviar. Tente novamente.</p>
              )}
              <button
                type="button"
                onClick={() => void handleEnviarFeedback()}
                disabled={feedbackStatus === "sending" || !feedbackTexto.trim()}
                className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-emerald-500 disabled:opacity-50"
              >
                {feedbackStatus === "sending" ? "Enviando..." : "Enviar sugestão"}
              </button>
            </>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => setIsFeedbackOpen((prev) => !prev)}
        className="fixed bottom-24 right-6 z-50 flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-900/40 transition-all hover:scale-105 hover:bg-emerald-500 active:scale-95 lg:bottom-6"
      >
        <MessageCircle className="h-4 w-4" />
        Feedback
      </button>
    </div>
  )
}
