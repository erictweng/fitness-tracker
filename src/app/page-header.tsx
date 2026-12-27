import { Arrow } from "./arrow";
import { NavigationLink } from "./navigation-link";

export function PageHeader({ title, back }: { title: string; back?: { href: string; label: string } }) {
  return (
    <header className="flex flex-col">
      {back && <NavigationLink className="text-btn -ml-3 self-start text-muted" href={back.href} prefetch><Arrow back /> {back.label}</NavigationLink>}
      <h1 className="text-3xl">{title}</h1>
    </header>
  );
}
