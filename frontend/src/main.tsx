import { WeeklyAwardDetail } from "./pages/WeeklyAwardDetail";
import { ImmortalClassification } from "./components/ImmortalSeason";
import { art, artInteraction } from "./components/royale";
import { LadderHistory } from "./pages/LadderHistory";
import React from "react";
import ReactDOM from "react-dom/client";
import {
  BrowserRouter,
  NavLink,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import {
  ChartNoAxesCombined,
  LayoutDashboard,
  Users,
  Swords,
  GitCompareArrows,
  ClipboardList,
  Trophy,
  Settings,
  RefreshCw,
  Activity,
  ClipboardCheck,
} from "lucide-react";
import { DonationHistory } from "./pages/DonationHistory";
import { WeeklyReview } from "./pages/WeeklyReview";
import { Overview } from "./pages/Overview";
import { Members, PlayerProfile } from "./pages/Players";
import { WarComparison } from "./pages/WarComparison";
import { Wars } from "./pages/Wars";
import { WarSeason } from "./pages/WarSeason";
import { Compare } from "./pages/Compare";
import { LegendaryManagement } from "./components/LegendaryAward";
import { Recommendations, Awards } from "./pages/Recommendations";
import { Rules } from "./pages/Rules";
import { AuthGate, useAdmin } from "./lib/auth";
import { Operations } from "./pages/Operations";
import { api } from "./lib/api";
import "./style.css";
import "./royale.css";
import "./leadership.css";
import "./fleet.css";
import "./product.css";
const client = new QueryClient();
type NavEntry = readonly [string, string, typeof Activity];
const navGroups: readonly { label: string; items: readonly NavEntry[] }[] = [
  {
    label: "Clã",
    items: [
      ["/", "Visão geral", LayoutDashboard],
      ["/membros", "Membros", Users],
      ["/guerras", "Guerras", Swords],
      ["/guerra-da-temporada", "Guerra da temporada", Activity],
      ["/recomendacoes", "Recomendações", ClipboardList],
      ["/expulsoes", "Revisão semanal", ClipboardCheck],
    ],
  },
  {
    label: "Análises",
    items: [
      ["/comparativo", "Comparativo", GitCompareArrows],
      ["/premiacoes", "Premiações", Trophy],
      ["/ladder", "Evolução da Ladder", ChartNoAxesCombined],
    ],
  },
  {
    label: "Administração",
    items: [
      ["/regras", "Regras", Settings],
      ["/operacoes", "Coletas", Activity],
    ],
  },
];
const nav = navGroups.flatMap(group => group.items);
function App() {
  const { pathname, search } = useLocation();
  const section = nav.find(([path]) => pathname === path || (path !== "/" && pathname.startsWith(path + "/")))?.[1] ?? (pathname === "/comparar" ? "Comparar jogadores" : "Painel do clã");
  const admin = useAdmin();
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", {}),
    onSuccess: async () => {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== "/auth/me" });
      await client.resetQueries({ queryKey: ["/auth/me"] });
    },
  });
  const sync = useMutation({
    mutationFn: () =>
      api<{ kind: string; status: string; errorCode: string | null }[]>(
        "/collections/sync",
        {},
      ),
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <div className="app">
      <a className="skip" href="#main">
        Pular para conteúdo
      </a>
      <aside className="sidebar">
        <Link className="brand" to="/">
          <img src="/assets/royale/clan-emblem.png" alt="" />
          <span>
            FROTA
            <br />
            <b>FANTASMA</b>
          </span>
        </Link>
        <div className="sidebar-identity">
          <span>CLÃ • CLASH ROYALE</span>
          <div className="identity-rule" />
        </div>

        <nav aria-label="Navegação principal">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-caption">{group.label}</span>
              {group.items
                .filter(([to]) => admin || to !== "/expulsoes")
                .map(([to, name, Icon]) => (
                  <NavLink key={to} to={to} end={to === "/"}>
                    <Icon size={19} />
                    {name}
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
        <div className={pathname === "/ladder" ? "sidebar-bottom ladder-companion" : "sidebar-bottom"} {...(pathname === "/ladder" ? artInteraction : {})}>
          <img
            className="sidebar-ghost"
            src={art(pathname === "/ladder" ? "golden-knight" : "royal-ghost")}
            alt=""
          />
          <span className="live-dot" /> Histórico do clã
          <small>Guerras, doações e atividade.</small>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="section-context">
            <span className="section-context-label">FROTA FANTASMA</span>
            <strong>{section}</strong>
          </div>
          <div className="account-menu">
            <button
              disabled={sync.isPending || !admin}
              onClick={() => sync.mutate()}
            >
              <RefreshCw size={15} className={sync.isPending ? "spin" : ""} />
              {sync.isPending ? "Coletando…" : "Atualizar dados"}
            </button>
            <button disabled={logout.isPending} onClick={() => logout.mutate()}>
              Sair
            </button>
          </div>
        </header>
        {logout.error && (
          <p role="alert" className="error">
            {logout.error.message}
          </p>
        )}
        {sync.error && (
          <div role="alert" className="error">
            {sync.error.message}
          </div>
        )}
        {sync.data && (
          <div className="sync-result" role="status">
            {sync.data.map((r, i) => (
              <span key={i}>
                {r.kind}: {r.status}
                {r.errorCode ? " (" + r.errorCode + ")" : ""}
              </span>
            ))}
          </div>
        )}
        <main id="main">
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/membros" element={<Members />} />
            <Route path="/membros/doacoes" element={<DonationHistory />} />
            <Route path="/doacoes" element={<Navigate replace to={"/membros/doacoes" + search} />} />
            <Route path="/membros/:tag" element={<PlayerProfile />} />
            <Route path="/guerras" element={<Wars />} />
            <Route path="/guerra-de-hoje" element={<Navigate to="/guerra-da-temporada" replace />} />
            <Route path="/guerra-da-temporada" element={<WarSeason />} />
            <Route path="/guerras/:id" element={<Wars />} />
            <Route
              path="/anciao"
              element={<Navigate to="/recomendacoes?tipo=candidatos" replace />}
            />
            <Route path="/comparativo" element={<WarComparison />} />
            <Route path="/comparar" element={<Compare />} />
            <Route path="/recomendacoes" element={<Recommendations />} />
            <Route path="/recomendacoes/:id" element={<Recommendations />} />
            <Route path="/premiacoes" element={<Awards />} />
            <Route path="/premiacoes/mestre-da-guerra" element={<WeeklyAwardDetail category="CAPITAO_DA_GUERRA" />} />
            <Route path="/premiacoes/guardiao-da-frota" element={<WeeklyAwardDetail category="GUARDIAO_DA_FROTA" />} />
            <Route path="/premiacoes/alma-imortal" element={<ImmortalClassification />} />
            <Route path="/premiacoes/fantasma-lendario" element={<LegendaryManagement />} />
            <Route path="/ladder" element={<LadderHistory />} />
            <Route path="/expulsoes" element={<WeeklyReview />} />
            <Route path="/operacoes" element={<Operations />} />
            <Route path="/regras" element={<Rules />} />
            <Route
              path="*"
              element={
                <>
                  <h1>Página não encontrada</h1>
                  <Link to="/">Voltar à visão geral</Link>
                </>
              }
            />
          </Routes>
        </main>
        <footer>
          <span>Frota Fantasma · Gestão do clã</span>
          <p>
            Conteúdo não oficial, não endossado pela Supercell. A Supercell não
            é responsável por este conteúdo.{" "}
            <a
              href="https://supercell.com/en/fan-content-policy/"
              target="_blank"
              rel="noreferrer"
            >
              Política de conteúdo de fãs
            </a>{" "}
            · <a href="/assets/royale/NOTICE.md">Créditos dos assets</a>
          </p>
        </footer>
      </div>
    </div>
  );
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <AuthGate>
          <App />
        </AuthGate>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
