import { NavigationLink } from "./navigation-link";

export function PageHeader({ title, back }: { title: string; back?: { href: string; label: string } }) {
  return (
    <header className="flex flex-col">
      {back && <NavigationLink className="text-btn -ml-3 self-start text-muted" href={back.href}>‹ {back.label}</NavigationLink>}
      <h1 className="text-2xl font-bold">{title}</h1>
    </header>
  );
}
