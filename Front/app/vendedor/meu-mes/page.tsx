"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coins,
  Flag,
  Gift,
  LineChart,
  Loader2,
  Medal,
  Phone,
  Rocket,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { AppShellNav } from "@/components/layout/AppShellNav"
import { MobileTabBar } from "@/components/layout/MobileTabBar"
import { useCountUp } from "@/hooks/useCountUp"
import {
  fetchMinhaRetrospectiva,
  mesAnteriorDe,
  mesPassadoPadrao,
  proximoMesDe,
  type DestaqueRetrospectiva,
  type Retrospectiva,
} from "@/lib/retrospectiva"
import { getStoredUser, setStoredUser, type AuthUser } from "@/lib/user-session"

const ICONES: Record<string, LucideIcon> = {
  trophy: Trophy,
  target: Target,
  shopping: ShoppingBag,
  "trend-up": TrendingUp,
  "trend-down": TrendingDown,
  users: Users,
  phone: Phone,
  coins: Coins,
  sparkles: Sparkles,
  medal: Medal,
  flag: Flag,
  chart: LineChart,
  calendar: Calendar,
  alert: AlertTriangle,
  gift: Gift,
  rocket: Rocket,
}

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]

function rotulo(chave: string) {
  return `${NOMES_MES[Number(chave.slice(5, 7)) - 1]} de ${chave.slice(0, 4)}`
}

function reais(valor: number) {
  return `R$ ${Math.round(valor).toLocaleString("pt-BR")}`
}

function pontos(valor: number | null | undefined) {
  if (valor == null) return null
  return `${valor > 0 ? "+" : ""}${valor.toLocaleString("pt-BR")}%`
}

type Slide = { chave: string; tema: string; render: () => React.ReactNode }

export default function MeuMesPage() {
  const router = useRouter()
  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [mes, setMes] = useState(() => mesPassadoPadrao())
  const [dados, setDados] = useState<Retrospectiva | null>(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [indice, setIndice] = useState(0)
  const limite = mesPassadoPadrao()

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
    setStoredUser(user)
    setAuthUser(user)
  }, [router])

  useEffect(() => {
    if (!authUser) return
    let cancelado = false
    setLoading(true)
    setIndice(0)
    fetchMinhaRetrospectiva(mes)
      .then((d) => {
        if (cancelado) return
        setDados(d)
        setErro(null)
      })
      .catch((e) => {
        if (cancelado) return
        setDados(null)
        setErro(e instanceof Error ? e.message : "Não foi possível carregar.")
      })
      .finally(() => !cancelado && setLoading(false))
    return () => {
      cancelado = true
    }
  }, [authUser, mes])

  const slides = useMemo<Slide[]>(() => (dados?.temDados ? construirSlides(dados) : []), [dados])
  const avancar = useCallback(() => setIndice((i) => Math.min(i + 1, slides.length - 1)), [slides.length])
  const voltar = useCallback(() => setIndice((i) => Math.max(i - 1, 0)), [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") avancar()
      if (e.key === "ArrowLeft") voltar()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [avancar, voltar])

  if (!authUser) return null
  const slide = slides[indice]

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.14),transparent_28%),radial-gradient(circle_at_85%_10%,rgba(217,70,239,0.16),transparent_26%),linear-gradient(145deg,#080a18,#0b1020_45%,#0a1522)] pb-mobile-tabbar">
      <AppShellNav user={authUser} />
      <MobileTabBar user={authUser} />

      <main className="mx-auto max-w-[560px] space-y-4 px-4 py-6 sm:py-8">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-200/70">Retrospectiva</p>
            <h1 className="text-2xl font-black capitalize text-white">{rotulo(mes)}</h1>
          </div>
          <div className="flex gap-2">
            <button type="button" aria-label="Mês anterior" onClick={() => setMes(mesAnteriorDe(mes))} className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white hover:bg-white/10">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Próximo mês" disabled={mes >= limite} onClick={() => setMes(proximoMesDe(mes))} className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-white hover:bg-white/10 disabled:opacity-30">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 rounded-[28px] border border-white/10 bg-white/[0.03] py-24 text-white/60">
            <Loader2 className="h-5 w-5 animate-spin" /> Montando sua retrospectiva...
          </div>
        ) : erro ? (
          <div className="rounded-[24px] border border-rose-300/18 bg-rose-400/10 px-5 py-4 text-sm text-rose-50/90">{erro}</div>
        ) : dados && !dados.temDados ? (
          <div className="rounded-[28px] border border-white/10 bg-white/[0.04] px-6 py-16 text-center text-white/70">{dados.mensagem}</div>
        ) : slide ? (
          <>
            <div className="flex gap-1.5" aria-hidden>
              {slides.map((s, i) => (
                <button key={s.chave} type="button" onClick={() => setIndice(i)} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                  <span className={`block h-full rounded-full bg-white transition-all duration-500 ${i <= indice ? "w-full" : "w-0"}`} />
                </button>
              ))}
            </div>

            <section key={slide.chave} className={`relative min-h-[460px] overflow-hidden rounded-[32px] border border-white/10 p-6 shadow-[0_24px_70px_rgba(2,6,23,0.35)] animate-in fade-in slide-in-from-right-4 duration-500 sm:p-8 ${slide.tema}`}>
              {slide.render()}
              <button type="button" aria-label="Voltar" onClick={voltar} className="absolute inset-y-0 left-0 w-1/4" />
              <button type="button" aria-label="Avançar" onClick={avancar} className="absolute inset-y-0 right-0 w-1/4" />
            </section>

            <div className="flex items-center justify-between">
              <button type="button" onClick={voltar} disabled={indice === 0} className="rounded-xl border border-white/10 px-4 py-2 text-sm font-semibold text-white/80 hover:bg-white/10 disabled:opacity-30">Anterior</button>
              <span className="text-xs text-white/40">{indice + 1} / {slides.length}</span>
              {indice < slides.length - 1 ? (
                <button type="button" onClick={avancar} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-900">
                  Próximo <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button type="button" onClick={() => router.push("/vendedor")} className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-900">Ir para o painel</button>
              )}
            </div>
          </>
        ) : null}
      </main>
    </div>
  )
}

function Rotulo({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/60">{children}</p>
}

function Contador({ valor, formato }: { valor: number; formato: (n: number) => string }) {
  const exibido = useCountUp(Math.round(valor), 900)
  return <>{formato(exibido)}</>
}

function Delta({ valor }: { valor: number | null | undefined }) {
  const texto = pontos(valor)
  if (!texto) return null
  return <span className={`ml-2 text-xs font-bold ${(valor ?? 0) >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{texto}</span>
}

function Lista({ itens, cor }: { itens: DestaqueRetrospectiva[]; cor: string }) {
  return (
    <ul className="mt-5 space-y-3">
      {itens.map((item) => {
        const Icone = ICONES[item.icone] ?? Sparkles
        return (
          <li key={item.titulo} className="flex gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
            <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${cor}`}><Icone className="h-4.5 w-4.5" /></span>
            <div>
              <p className="font-bold text-white">{item.titulo}</p>
              <p className="mt-0.5 text-sm leading-6 text-white/65">{item.texto}</p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function construirSlides(d: Retrospectiva): Slide[] {
  const a = d.atual!
  const slides: Slide[] = []

  slides.push({
    chave: "abertura",
    tema: "bg-[linear-gradient(160deg,#1e1b4b,#312e81_45%,#0c4a6e)]",
    render: () => (
      <div className="flex h-full flex-col">
        <Rotulo>Seu {d.nomeMes} em números</Rotulo>
        <p className="mt-3 inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold text-amber-200"><Sparkles className="h-3.5 w-3.5" /> {d.selo?.nome}</p>
        <p className="mt-8 text-sm text-white/60">Você vendeu</p>
        <p className="text-5xl font-black text-white sm:text-6xl"><Contador valor={a.valor} formato={reais} /></p>
        <div className="mt-auto grid grid-cols-3 gap-3 pt-10 text-center">
          <div><p className="text-2xl font-black text-white">{a.pedidos}</p><p className="text-[11px] uppercase tracking-wider text-white/55">pedidos</p></div>
          <div><p className="text-2xl font-black text-white">{a.clientes}</p><p className="text-[11px] uppercase tracking-wider text-white/55">clientes</p></div>
          <div><p className="text-2xl font-black text-white">{reais(a.ticketMedio)}</p><p className="text-[11px] uppercase tracking-wider text-white/55">ticket médio</p></div>
        </div>
      </div>
    ),
  })

  if (d.meta) {
    const meta = d.meta
    const pct = Math.min(meta.atingimento, 100)
    slides.push({
      chave: "meta",
      tema: meta.batida ? "bg-[linear-gradient(160deg,#064e3b,#065f46_50%,#134e4a)]" : "bg-[linear-gradient(160deg,#451a03,#78350f_50%,#7c2d12)]",
      render: () => (
        <div>
          <Rotulo>A meta</Rotulo>
          <p className="mt-6 text-sm text-white/70">{meta.batida ? "Missão cumprida!" : "Você chegou a"}</p>
          <p className="text-6xl font-black text-white"><Contador valor={meta.atingimento} formato={(n) => `${n}%`} /></p>
          <div className="mt-6 h-3 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-white transition-all duration-1000" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-4 text-sm text-white/75">{reais(a.valor)} de {reais(meta.valor)}{meta.herdada ? " (meta do último mês cadastrado)" : ""}</p>
          {!meta.batida ? <p className="mt-2 text-sm text-white/75">Faltaram {reais(meta.valor - a.valor)}.</p> : null}
        </div>
      ),
    })
  }

  if (d.ranking) {
    const r = d.ranking
    slides.push({
      chave: "ranking",
      tema: "bg-[linear-gradient(160deg,#4a044e,#701a75_50%,#3b0764)]",
      render: () => (
        <div>
          <Rotulo>No time</Rotulo>
          <p className="mt-6 text-sm text-white/70">Você ficou em</p>
          <p className="text-7xl font-black text-white">{r.posicao}º</p>
          <p className="mt-2 text-white/75">entre {r.total} vendedores</p>
          <div className="mt-8 grid gap-3 text-sm">
            <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-white/80">Média do time: <b className="text-white">{reais(r.mediaTime)}</b> · você: <b className="text-white">{reais(a.valor)}</b></p>
            {r.posicao > 1 ? <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-white/80">Para subir uma posição faltaram <b className="text-white">{reais(r.diferencaParaProximo)}</b>.</p> : <p className="rounded-2xl border border-white/10 bg-black/20 p-4 text-amber-100">Você liderou o time. 👑</p>}
          </div>
        </div>
      ),
    })
  }

  if (d.anterior && d.variacoes) {
    const v = d.variacoes
    const linhas = [
      { rot: "Vendas", atual: reais(a.valor), ant: reais(d.anterior.valor), delta: v.valor },
      { rot: "Pedidos", atual: String(a.pedidos), ant: String(d.anterior.pedidos), delta: v.pedidos },
      { rot: "Clientes", atual: String(a.clientes), ant: String(d.anterior.clientes), delta: v.clientes },
      { rot: "Ticket médio", atual: reais(a.ticketMedio), ant: reais(d.anterior.ticketMedio), delta: v.ticketMedio },
    ]
    slides.push({
      chave: "evolucao",
      tema: "bg-[linear-gradient(160deg,#0c4a6e,#075985_50%,#164e63)]",
      render: () => (
        <div>
          <Rotulo>Comparado ao mês anterior</Rotulo>
          <ul className="mt-6 space-y-3">
            {linhas.map((l) => (
              <li key={l.rot} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-wider text-white/55">{l.rot}</p>
                <p className="mt-1 text-xl font-black text-white">{l.atual}<Delta valor={l.delta} /></p>
                <p className="text-xs text-white/45">mês anterior: {l.ant}</p>
              </li>
            ))}
          </ul>
        </div>
      ),
    })
  }

  if (a.melhorDia && d.serieDiaria?.length) {
    const serie = d.serieDiaria
    const maximo = Math.max(...serie.map((s) => s.valor), 1)
    slides.push({
      chave: "melhor-dia",
      tema: "bg-[linear-gradient(160deg,#422006,#713f12_50%,#365314)]",
      render: () => (
        <div>
          <Rotulo>Seu melhor dia</Rotulo>
          <p className="mt-6 text-4xl font-black text-white">{a.melhorDia!.dia.split("-").reverse().join("/")}</p>
          <p className="text-white/75">{reais(a.melhorDia!.valor)} em vendas{a.melhorDiaSemana ? ` · você vai bem às ${a.melhorDiaSemana}s` : ""}</p>
          <div className="mt-8 flex h-32 items-end gap-1">
            {serie.map((s) => (
              <div key={s.dia} title={`${s.dia}: ${reais(s.valor)}`} className={`flex-1 rounded-t ${s.dia === a.melhorDia!.dia ? "bg-amber-300" : "bg-white/35"}`} style={{ height: `${Math.max((s.valor / maximo) * 100, 3)}%` }} />
            ))}
          </div>
          <p className="mt-4 text-sm text-white/65">Vendeu em {a.diasComVenda} de {a.diasUteis} dias úteis.</p>
        </div>
      ),
    })
  }

  if (d.positivos?.length) {
    slides.push({
      chave: "fortes",
      tema: "bg-[linear-gradient(160deg,#052e16,#14532d_55%,#064e3b)]",
      render: () => (<div><Rotulo>O que você mandou bem</Rotulo><Lista itens={d.positivos!} cor="bg-emerald-400/20 text-emerald-200" /></div>),
    })
  }
  if (d.atencao?.length) {
    slides.push({
      chave: "atencao",
      tema: "bg-[linear-gradient(160deg,#431407,#7c2d12_55%,#451a03)]",
      render: () => (<div><Rotulo>Pontos de atenção</Rotulo><Lista itens={d.atencao!} cor="bg-amber-400/20 text-amber-200" /></div>),
    })
  }
  if (d.melhorar?.length) {
    slides.push({
      chave: "melhorar",
      tema: "bg-[linear-gradient(160deg,#172554,#1e3a8a_55%,#312e81)]",
      render: () => (<div><Rotulo>Onde dá para melhorar</Rotulo><Lista itens={d.melhorar!} cor="bg-sky-400/20 text-sky-200" /></div>),
    })
  }
  if (d.desafio) {
    slides.push({
      chave: "desafio",
      tema: "bg-[linear-gradient(160deg,#3b0764,#6b21a8_50%,#9d174d)]",
      render: () => (
        <div className="flex h-full flex-col">
          <Rotulo>E agora?</Rotulo>
          <Rocket className="mt-8 h-12 w-12 text-amber-200" />
          <p className="mt-4 text-3xl font-black text-white">{d.desafio!.titulo}</p>
          <p className="mt-3 text-white/80">{d.desafio!.texto}</p>
          <p className="mt-auto pt-10 text-4xl font-black text-amber-200">{reais(d.desafio!.alvoValor)}</p>
        </div>
      ),
    })
  }

  return slides
}
