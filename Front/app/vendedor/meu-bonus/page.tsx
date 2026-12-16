"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  Banknote,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Crown,
  Download,
  Flame,
  Gift,
  Loader2,
  Lock,
  ShoppingBag,
  Sparkles,
  Star,
  Trophy,
  Users,
  Wallet,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { AppShellNav } from "@/components/layout/AppShellNav"
import { MobileTabBar } from "@/components/layout/MobileTabBar"
import { useCountUp } from "@/hooks/useCountUp"
import {
  BonusApiError,
  fetchMeuBonus,
  fetchMeuExtrato,
  URL_EXPORTAR_MEU_EXTRATO,
  type ExtratoBonus,
  formatarData,
  formatarQuantidadeMetrica,
  formatarReais,
  METRICAS_BONUS,
  nomeMes,
  ROTULO_METRICA,
  rotuloMes,
  type ApuracaoMetrica,
  type FaixasBonus,
  type MesBonus,
  type MetricaBonus,
  type MeuBonus,
} from "@/lib/bonus"
import { getStoredUser, setStoredUser, type AuthUser } from "@/lib/user-session"

const ICONE_METRICA: Record<MetricaBonus, LucideIcon> = {
  pedidos: ShoppingBag,
  clientes: Users,
  valor: Banknote,
}

const COR_METRICA: Record<MetricaBonus, { barra: string; texto: string; fundo: string; borda: string }> = {
  pedidos: { barra: "from-sky-400 to-cyan-300", texto: "text-sky-200", fundo: "bg-sky-400/12", borda: "border-sky-300/20" },
  clientes: { barra: "from-emerald-400 to-lime-300", texto: "text-emerald-200", fundo: "bg-emerald-400/12", borda: "border-emerald-300/20" },
  valor: { barra: "from-amber-400 to-orange-300", texto: "text-amber-200", fundo: "bg-amber-400/12", borda: "border-amber-300/20" },
}

// Titulo do mes pelo percentual de degraus conquistados (soma dos tres indicadores).
function patenteDoMes(mes: MesBonus) {
  const { pedidos, clientes, valor } = mes.bonus
  const conquistados = pedidos.nivel + clientes.nivel + valor.nivel
  const total = pedidos.totalNiveis + clientes.totalNiveis + valor.totalNiveis
  const ratio = total > 0 ? conquistados / total : 0

  if (conquistados === 0) return { nome: "Aquecendo", cor: "text-white/55", icone: Flame }
  if (ratio < 0.34) return { nome: "Bronze", cor: "text-orange-300", icone: Star }
  if (ratio < 0.6) return { nome: "Prata", cor: "text-slate-200", icone: Star }
  if (ratio < 0.85) return { nome: "Ouro", cor: "text-amber-300", icone: Trophy }
  return { nome: "Diamante", cor: "text-cyan-200", icone: Crown }
}

export default function MeuBonusPage() {
  const router = useRouter()
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [ano, setAno] = useState(() => new Date().getFullYear())
  const [bonus, setBonus] = useState<MeuBonus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mesSelecionado, setMesSelecionado] = useState<string | null>(null)

  useEffect(() => {
    const user = getStoredUser()

    if (!user || (user.role !== "VENDEDOR" && user.role !== "GERENTE_SISTEMAS")) {
      router.push("/login")
      return
    }

    if (user.role === "GERENTE_SISTEMAS" && (!user.empresa_id || !user.sk_vendedor)) {
      router.push("/gerente-sistemas")
      return
    }

    if (!user.featureBonusHabilitada) {
      router.push("/vendedor")
      return
    }

    setStoredUser(user)
    setAuthUser(user)
  }, [router])

  useEffect(() => {
    if (!authUser) return
    let cancelado = false

    async function carregar() {
      setLoading(true)
      try {
        const data = await fetchMeuBonus(ano)
        if (cancelado) return
        setBonus(data)
        setError(null)
        setMesSelecionado((atual) => {
          if (atual && atual.startsWith(`${data.ano}-`)) return atual
          return data.meses.some((m) => m.mes === data.mesAtual) ? data.mesAtual : `${data.ano}-12`
        })
      } catch (err) {
        if (cancelado) return
        const message = err instanceof Error ? err.message : "Nao foi possivel carregar o seu bonus agora."
        setBonus(null)
        setError(message)
        if (err instanceof BonusApiError && err.status >= 500) toast.error(message)
      } finally {
        if (!cancelado) setLoading(false)
      }
    }

    void carregar()
    return () => {
      cancelado = true
    }
  }, [authUser, ano])

  const mesDetalhe = useMemo(
    () => bonus?.meses.find((m) => m.mes === mesSelecionado) ?? null,
    [bonus, mesSelecionado]
  )
  const mesCorrente = bonus?.meses.find((m) => m.mes === bonus.mesAtual) ?? null
  const anoAtual = new Date().getFullYear()

  if (!authUser) return null

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(217,70,239,0.14),transparent_26%),radial-gradient(circle_at_85%_10%,rgba(245,158,11,0.16),transparent_24%),linear-gradient(145deg,#0a0714,#0b1020_45%,#0a1522)] pb-mobile-tabbar">
      <AppShellNav user={authUser} />
      <MobileTabBar user={authUser} />

      <main className="mx-auto max-w-[1100px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <Hero
          bonus={bonus}
          loading={loading}
          ano={ano}
          onAnoAnterior={() => setAno((a) => a - 1)}
          onProximoAno={() => setAno((a) => Math.min(a + 1, anoAtual))}
          podeAvancar={ano < anoAtual}
          mesCorrente={bonus && bonus.ano === anoAtual ? mesCorrente : null}
        />

        {error ? (
          <section className="rounded-[24px] border border-rose-300/18 bg-rose-400/10 px-5 py-4 text-sm leading-6 text-rose-50/90">
            {error}
          </section>
        ) : null}

        {loading && !bonus ? (
          <div className="flex items-center justify-center gap-3 rounded-[28px] border border-white/10 bg-white/[0.03] py-16 text-white/60">
            <Loader2 className="h-5 w-5 animate-spin" />
            Calculando seu bônus...
          </div>
        ) : null}

        {bonus ? (
          <>
            {bonus.aDescontar.total > 0 ? <AvisoAdiantamento bonus={bonus} mesCorrente={mesCorrente} /> : null}

            {mesCorrente && bonus.ano === anoAtual ? (
              <MesEmDestaque mes={mesCorrente} titulo="Mês em andamento" />
            ) : null}

            <section className="rounded-[32px] border border-white/10 bg-[linear-gradient(180deg,rgba(14,14,32,0.94),rgba(9,17,30,0.86))] p-5 shadow-[0_22px_60px_rgba(2,6,23,0.24)] sm:p-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
                  <CalendarDays className="h-5 w-5 text-fuchsia-200" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-white">Minha jornada em {bonus.ano}</h2>
                  <p className="text-sm text-white/56">Toque em um mês para ver a conta completa</p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {bonus.meses.map((mes) => (
                  <TileMes key={mes.mes} mes={mes} ativo={mes.mes === mesSelecionado} onSelect={() => setMesSelecionado(mes.mes)} />
                ))}
              </div>
            </section>

            {mesDetalhe && mesDetalhe.status !== "futuro" && !(mesDetalhe.mes === bonus.mesAtual && bonus.ano === anoAtual) ? (
              <MesEmDestaque mes={mesDetalhe} titulo={`Detalhe de ${nomeMes(mesDetalhe.mes)}`} />
            ) : null}

            <HistoricoAdiantamentos bonus={bonus} />

            <MeuExtrato />

            <ComoFunciona faixas={bonus.faixas} />
          </>
        ) : null}
      </main>
    </div>
  )
}

function Hero({
  bonus,
  loading,
  ano,
  onAnoAnterior,
  onProximoAno,
  podeAvancar,
  mesCorrente,
}: {
  bonus: MeuBonus | null
  loading: boolean
  ano: number
  onAnoAnterior: () => void
  onProximoAno: () => void
  podeAvancar: boolean
  mesCorrente: MesBonus | null
}) {
  // Ano em curso: a manchete e o mes atual (o "agora"); o total do ano vira apoio. Anos passados:
  // a manchete e o total do ano fechado.
  const emCurso = mesCorrente != null
  const valorPrincipal = emCurso ? mesCorrente.bonus.total : bonus?.totais.bonusAno ?? 0
  const acumulado = useCountUp(Math.round(valorPrincipal), 900)
  const totais = bonus?.totais

  return (
    <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[linear-gradient(135deg,rgba(20,10,36,0.96),rgba(14,18,38,0.9),rgba(112,26,117,0.34))] px-5 py-4 shadow-[0_20px_60px_rgba(2,6,23,0.3)] sm:px-6">
      <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-fuchsia-500/20 blur-3xl" />

      <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-300/22 bg-fuchsia-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-fuchsia-100/90">
          <Gift className="h-3.5 w-3.5" />
          Meu Bônus
        </div>

        <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] p-0.5">
          <button
            type="button"
            onClick={onAnoAnterior}
            aria-label="Ano anterior"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[3rem] text-center text-sm font-bold text-white">{ano}</span>
          <button
            type="button"
            onClick={onProximoAno}
            disabled={!podeAvancar}
            aria-label="Próximo ano"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className="text-sm font-medium capitalize text-white/60">
            {emCurso ? `Seu bônus em ${nomeMes(mesCorrente.mes)} até agora` : `Bônus conquistado em ${ano}`}
            {emCurso ? (
              <span
                className="ml-2 cursor-help rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold uppercase normal-case text-emerald-200"
                title="Conta as vendas até ontem e pode subir até o fim do mês."
              >
                parcial
              </span>
            ) : null}
          </p>
          <h1 className="mt-0.5 text-3xl font-black tracking-tight text-white sm:text-4xl">
            {loading && !bonus ? "—" : formatarReais(acumulado)}
          </h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {emCurso ? (
            <MiniStat rotulo={`Acumulado ${ano}`} valor={totais ? formatarReais(totais.bonusAno).replace(",00", "") : "—"} destaque />
          ) : null}
          <MiniStat rotulo="Meses com bônus" valor={totais ? `${totais.mesesComBonus}` : "—"} />
          <MiniStat rotulo="Melhor mês" valor={totais?.melhorMes ? nomeMes(totais.melhorMes) : "—"} capitalizar />
          {emCurso ? (
            <MiniStat rotulo="Pedidos no mês" valor={mesCorrente.pedidos.toLocaleString("pt-BR")} />
          ) : (
            <MiniStat rotulo="Pedidos no ano" valor={totais ? totais.pedidosAno.toLocaleString("pt-BR") : "—"} />
          )}
        </div>
      </div>
    </section>
  )
}

function MiniStat({ rotulo, valor, capitalizar, destaque }: { rotulo: string; valor: string; capitalizar?: boolean; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border px-3 py-1.5 ${destaque ? "border-amber-300/30 bg-amber-400/10" : "border-white/10 bg-white/[0.05]"}`}>
      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/45">{rotulo}</p>
      <p className={`text-sm font-black text-white ${capitalizar ? "capitalize" : ""}`}>{valor}</p>
    </div>
  )
}

function AvisoAdiantamento({ bonus, mesCorrente }: { bonus: MeuBonus; mesCorrente: MesBonus | null }) {
  const itens = bonus.aDescontar.itens

  return (
    <section className="rounded-[28px] border border-amber-300/22 bg-[linear-gradient(135deg,rgba(120,53,15,0.32),rgba(245,158,11,0.08))] p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-400/12">
          <Wallet className="h-5 w-5 text-amber-200" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-black text-white">
            Você tem {formatarReais(bonus.aDescontar.total)} de adiantamento a descontar
          </h2>
          <p className="mt-1 text-sm leading-6 text-amber-50/75">
            Esse valor sai do seu bônus no mês indicado abaixo — quem pediu adiantamento recebe o bônus já com o desconto.
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-2">
        {itens.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-semibold text-white">
                {formatarReais(item.valor)}{" "}
                <span className="font-normal text-white/55">· pedido em {formatarData(item.dataAdiantamento)}</span>
              </p>
              {item.observacao ? <p className="truncate text-xs text-white/50">{item.observacao}</p> : null}
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-xs font-semibold capitalize text-amber-100">
              Desconta em {rotuloMes(item.mesDesconto)}
              <ArrowRight className="h-3 w-3" />
            </span>
          </li>
        ))}
      </ul>

      {mesCorrente && mesCorrente.adiantamento > 0 ? (
        <p className="mt-4 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm leading-6 text-white/75">
          Em <strong className="capitalize text-white">{nomeMes(mesCorrente.mes)}</strong>: bônus{" "}
          <strong className="text-white">{formatarReais(mesCorrente.bonus.total)}</strong> − adiantamento{" "}
          <strong className="text-amber-200">{formatarReais(mesCorrente.adiantamento)}</strong> ={" "}
          <strong className={mesCorrente.liquido < 0 ? "text-rose-300" : "text-emerald-300"}>{formatarReais(mesCorrente.liquido)}</strong>
        </p>
      ) : null}
    </section>
  )
}

function MesEmDestaque({ mes, titulo }: { mes: MesBonus; titulo: string }) {
  const patente = patenteDoMes(mes)
  const IconePatente = patente.icone
  const total = useCountUp(Math.round(mes.bonus.total), 700)
  const parcial = mes.status === "parcial"

  return (
    <section className="rounded-[32px] border border-white/10 bg-[linear-gradient(180deg,rgba(14,14,32,0.94),rgba(9,17,30,0.86))] p-5 shadow-[0_22px_60px_rgba(2,6,23,0.24)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-fuchsia-200/70">{titulo}</p>
          <h2 className="mt-1 text-xl font-black capitalize text-white">{rotuloMes(mes.mes)}</h2>
          {parcial ? (
            <p className="mt-1 max-w-md text-xs leading-5 text-white/50">
              Parcial: conta as vendas recebidas até ontem e ainda pode subir até o fim do mês.
            </p>
          ) : null}
        </div>

        <div className="text-right">
          <div className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-bold ${patente.cor}`}>
            <IconePatente className="h-3.5 w-3.5" />
            {patente.nome}
          </div>
          <p className="mt-2 text-3xl font-black text-white">{formatarReais(total)}</p>
          <p className="text-xs text-white/45">de até {formatarReais(mes.bonus.totalMaximo)} possíveis</p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {METRICAS_BONUS.map((metrica) => (
          <CardMetrica key={metrica} metrica={metrica} apuracao={mes.bonus[metrica]} />
        ))}
      </div>

      {mes.adiantamento > 0 ? (
        <div className="mt-5 grid gap-3 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm sm:grid-cols-3">
          <Linha rotulo="Bônus do mês" valor={formatarReais(mes.bonus.total)} />
          <Linha rotulo="Adiantamento descontado" valor={`− ${formatarReais(mes.adiantamento)}`} cor="text-amber-200" />
          <Linha
            rotulo={mes.liquido < 0 ? "Saldo a compensar" : "A receber"}
            valor={formatarReais(mes.liquido)}
            cor={mes.liquido < 0 ? "text-rose-300" : "text-emerald-300"}
            destaque
          />
        </div>
      ) : null}
    </section>
  )
}

function Linha({ rotulo, valor, cor = "text-white", destaque }: { rotulo: string; valor: string; cor?: string; destaque?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">{rotulo}</p>
      <p className={`mt-1 font-black ${destaque ? "text-xl" : "text-lg"} ${cor}`}>{valor}</p>
    </div>
  )
}

function CardMetrica({ metrica, apuracao }: { metrica: MetricaBonus; apuracao: ApuracaoMetrica }) {
  const Icone = ICONE_METRICA[metrica]
  if (apuracao.ativo === false) {
    return (
      <div className="rounded-[24px] border border-dashed border-white/10 bg-white/[0.02] p-5 opacity-70">
        <div className="flex items-center gap-2 text-white/60">
          <Icone className="h-4 w-4" />
          <span className="text-sm font-bold">{ROTULO_METRICA[metrica].titulo}</span>
        </div>
        <p className="mt-3 text-sm text-white/45">Este indicador não faz parte do seu bônus.</p>
      </div>
    )
  }
  const cor = COR_METRICA[metrica]
  const { proximo } = apuracao

  // Progresso dentro do degrau atual ate o proximo (0-100); no ultimo degrau a barra fica cheia.
  const progresso = proximo
    ? Math.max(0, Math.min(100, ((apuracao.atual - apuracao.pisoAtual) / (proximo.min - apuracao.pisoAtual)) * 100))
    : 100

  return (
    <div className={`rounded-[24px] border ${cor.borda} ${cor.fundo} p-4`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icone className={`h-4 w-4 ${cor.texto}`} />
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">{ROTULO_METRICA[metrica].titulo}</p>
        </div>
        <p className={`text-sm font-black ${apuracao.premio > 0 ? "text-white" : "text-white/40"}`}>
          {apuracao.premio > 0 ? `+ ${formatarReais(apuracao.premio)}` : "—"}
        </p>
      </div>

      <p className="mt-3 text-2xl font-black text-white">{formatarQuantidadeMetrica(metrica, apuracao.atual)}</p>

      <div className="mt-3 flex gap-1" aria-label={`Nível ${apuracao.nivel} de ${apuracao.totalNiveis}`}>
        {Array.from({ length: apuracao.totalNiveis }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${i < apuracao.nivel ? `bg-gradient-to-r ${cor.barra}` : "bg-white/10"}`}
          />
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-white/45">
        Nível {apuracao.nivel} de {apuracao.totalNiveis}
      </p>

      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${cor.barra} transition-[width] duration-700 ease-out`}
          style={{ width: `${progresso}%` }}
        />
      </div>

      <p className="mt-3 text-sm leading-6 text-white/70">
        {proximo ? (
          <>
            Faltam <strong className="text-white">{formatarQuantidadeMetrica(metrica, proximo.falta)}</strong> para o nível{" "}
            {proximo.nivel} <span className={cor.texto}>(+ {formatarReais(proximo.ganhoAdicional)})</span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
            <Crown className="h-4 w-4" /> Nível máximo conquistado!
          </span>
        )}
      </p>
    </div>
  )
}

function TileMes({ mes, ativo, onSelect }: { mes: MesBonus; ativo: boolean; onSelect: () => void }) {
  const futuro = mes.status === "futuro"
  const patente = patenteDoMes(mes)
  const IconePatente = patente.icone
  const ganhou = mes.bonus.total > 0

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={futuro}
      aria-pressed={ativo}
      className={`group relative rounded-[22px] border p-4 text-left transition-all duration-300 ${
        futuro
          ? "cursor-not-allowed border-white/6 bg-white/[0.02] opacity-55"
          : ativo
            ? "border-fuchsia-300/50 bg-fuchsia-400/12 shadow-[0_14px_34px_rgba(217,70,239,0.2)]"
            : "border-white/10 bg-white/[0.04] hover:-translate-y-0.5 hover:border-white/25"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-white/55">{nomeMes(mes.mes, true)}</span>
        {futuro ? (
          <Lock className="h-3.5 w-3.5 text-white/35" />
        ) : mes.status === "parcial" ? (
          <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-200">Em curso</span>
        ) : (
          <IconePatente className={`h-4 w-4 ${patente.cor}`} />
        )}
      </div>

      <p className={`mt-3 text-xl font-black ${ganhou ? "text-white" : "text-white/35"}`}>
        {futuro ? "—" : formatarReais(mes.bonus.total).replace(",00", "")}
      </p>

      {!futuro ? (
        <p className="mt-1 text-[11px] text-white/45">
          {mes.pedidos} pedidos · {mes.clientes} clientes
        </p>
      ) : null}

      {mes.adiantamento > 0 ? (
        <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-amber-300/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-100">
          <Wallet className="h-3 w-3" />− {formatarReais(mes.adiantamento).replace(",00", "")}
        </span>
      ) : null}
    </button>
  )
}

function HistoricoAdiantamentos({ bonus }: { bonus: MeuBonus }) {
  const itens = bonus.adiantamentos
  const totalPedido = itens.reduce((soma, item) => soma + item.valor, 0)
  const totalDescontado = itens.filter((item) => item.mesDesconto < bonus.mesAtual).reduce((soma, item) => soma + item.valor, 0)

  return (
    <section className="rounded-[32px] border border-white/10 bg-[linear-gradient(180deg,rgba(14,14,32,0.94),rgba(9,17,30,0.86))] p-5 shadow-[0_22px_60px_rgba(2,6,23,0.24)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
            <Wallet className="h-5 w-5 text-amber-200" />
          </div>
          <div>
            <h2 className="text-xl font-black text-white">Meus adiantamentos</h2>
            <p className="text-sm text-white/56">Todos os adiantamentos que você já pediu</p>
          </div>
        </div>

        {itens.length > 0 ? (
          <div className="flex gap-2">
            <MiniStat rotulo="Total pedido" valor={formatarReais(totalPedido)} />
            <MiniStat rotulo="Já descontado" valor={formatarReais(totalDescontado)} />
          </div>
        ) : null}
      </div>

      {itens.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white/56">
          Você não tem nenhum adiantamento registrado.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {itens.map((item) => {
            const descontado = item.mesDesconto < bonus.mesAtual
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white">
                    {formatarReais(item.valor)}{" "}
                    <span className="font-normal text-white/55">· pedido em {formatarData(item.dataAdiantamento)}</span>
                  </p>
                  {item.observacao ? <p className="truncate text-xs text-white/50">{item.observacao}</p> : null}
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
                    descontado
                      ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-100"
                      : "border-amber-300/25 bg-amber-400/10 text-amber-100"
                  }`}
                >
                  {descontado ? "Descontado em" : "Desconta em"} {rotuloMes(item.mesDesconto)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function ComoFunciona({ faixas }: { faixas: FaixasBonus }) {
  const [aberto, setAberto] = useState(false)

  return (
    <section className="rounded-[32px] border border-white/10 bg-[linear-gradient(180deg,rgba(14,14,32,0.94),rgba(9,17,30,0.86))] p-5 sm:p-6">
      <button type="button" onClick={() => setAberto((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
            <Sparkles className="h-5 w-5 text-amber-200" />
          </div>
          <div>
            <h2 className="text-xl font-black text-white">Como funciona o bônus</h2>
            <p className="text-sm text-white/56">Cada mês você soma o prêmio dos três indicadores</p>
          </div>
        </div>
        <ChevronRight className={`h-5 w-5 text-white/60 transition-transform ${aberto ? "rotate-90" : ""}`} />
      </button>

      {aberto ? (
        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          {METRICAS_BONUS.map((metrica) => {
            const Icone = ICONE_METRICA[metrica]
            const cor = COR_METRICA[metrica]
            return (
              <div key={metrica} className={`rounded-[22px] border ${cor.borda} ${cor.fundo} p-4`}>
                <div className="flex items-center gap-2">
                  <Icone className={`h-4 w-4 ${cor.texto}`} />
                  <p className="text-sm font-black text-white">{ROTULO_METRICA[metrica].titulo}</p>
                </div>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {faixas[metrica].map((faixa) => (
                    <li key={faixa.nivel} className="flex items-center justify-between gap-2 rounded-xl bg-black/20 px-3 py-2">
                      <span className="text-white/65">
                        {faixa.max == null
                          ? `${formatarQuantidadeMetrica(metrica, faixa.min)} ou mais`
                          : `${formatarQuantidadeMetrica(metrica, faixa.min)} a ${formatarQuantidadeMetrica(metrica, Math.floor(faixa.max))}`}
                      </span>
                      <strong className="text-white">{formatarReais(faixa.premio).replace(",00", "")}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}

function MeuExtrato() {
  const [extrato, setExtrato] = useState<ExtratoBonus | null>(null)

  useEffect(() => {
    fetchMeuExtrato().then(setExtrato).catch(() => setExtrato(null))
  }, [])

  if (!extrato) return null

  const linhas = [...extrato.linhas].reverse()
  const emApuracao = extrato.emApuracao.filter((m) => m.bonus > 0)

  return (
    <section className="rounded-[32px] border border-white/10 bg-[linear-gradient(180deg,rgba(14,14,32,0.94),rgba(9,17,30,0.86))] p-5 shadow-[0_22px_60px_rgba(2,6,23,0.24)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
            <Wallet className="h-5 w-5 text-emerald-200" />
          </div>
          <div>
            <h2 className="text-xl font-black text-white">Meu extrato</h2>
            <p className="text-sm text-white/56">Bônus dos meses fechados, adiantamentos e pagamentos</p>
          </div>
        </div>
        <a
          href={URL_EXPORTAR_MEU_EXTRATO}
          className="inline-flex items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
        >
          <Download className="h-4 w-4" /> Exportar Excel
        </a>
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">Saldo atual</p>
        <p className={`mt-1 text-3xl font-black ${extrato.saldo < 0 ? "text-amber-200" : "text-emerald-300"}`}>{formatarReais(extrato.saldo)}</p>
        <p className="mt-1 text-xs text-white/45">
          {extrato.saldo > 0 ? "Valor que a empresa ainda vai te pagar." : extrato.saldo < 0 ? "Você recebeu adiantado; será compensado nos próximos bônus." : "Tudo quitado."}
        </p>
        {emApuracao.length ? (
          <p className="mt-2 text-xs text-white/50">
            Ainda em apuração (entra no saldo quando o mês for fechado): {emApuracao.map((m) => `${nomeMes(m.competencia)} ${formatarReais(m.bonus)}`).join(" · ")}
          </p>
        ) : null}
      </div>

      {linhas.length ? (
        <ul className="mt-4 divide-y divide-white/8 overflow-hidden rounded-2xl border border-white/10">
          {linhas.map((l) => (
            <li key={l.chave} className="flex items-center justify-between gap-3 bg-white/[0.02] px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">{l.descricao}</p>
                <p className="text-xs text-white/45">{formatarData(l.data)}</p>
              </div>
              <div className="text-right">
                <p className={`font-black ${l.valor < 0 ? "text-amber-200" : "text-emerald-300"}`}>{l.valor < 0 ? "− " : "+ "}{formatarReais(Math.abs(l.valor))}</p>
                <p className="text-xs text-white/40">saldo {formatarReais(l.saldo)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-white/50">Ainda não há movimentações. Seu bônus entra aqui quando o gerente fechar o mês.</p>
      )}
    </section>
  )
}
