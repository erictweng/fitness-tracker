import { Arrow } from "./arrow";
import { NavigationLink } from "./navigation-link";

/** `beside`: on a desktop the list this page came from is already on screen, so the way back is hidden. "deeper": one page further in, so it stays. */
export function PageHeader({ title, back, beside = false }: { title: string; back?: { href: string; label: string }; beside?: boolean | "deeper" }) {
  return (
    <header className="flex flex-col">
      {back && (
        <span className={beside === true ? "contents lg:hidden" : "contents"}>
          <NavigationLink className="text-btn -ml-3 self-start text-muted" href={back.href} prefetch><Arrow back /> {back.label}</NavigationLink>
        </span>
      )}
      <h1 className={`text-3xl ${beside ? "lg:text-2xl lg:leading-9" : ""}`}>{title}</h1>
    </header>
  );
}
