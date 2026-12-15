import { NavLink } from "react-router-dom";

export function MemberNavigation({ week }: { week?: string }) {
  const period = week && week !== "all" ? "?week=" + encodeURIComponent(week) : "";
  return (
    <nav className="member-navigation" aria-label="Seções de membros">
      <NavLink end to={"/membros" + period}>Elenco</NavLink>
      <NavLink to={"/membros/doacoes" + period}>Histórico de doações</NavLink>
    </nav>
  );
}
