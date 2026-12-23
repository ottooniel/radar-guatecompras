import type { AnchorHTMLAttributes, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import PaginaNoEncontrada from "./not-found";
import PaginaPrivacidad from "./(v4)/privacidad/page";

describe("páginas que no consultan la base", () => {
  it("la 404 no trae la fecha de los datos", () => {
    const html = renderToStaticMarkup(<PaginaNoEncontrada />);
    expect(html).toContain("No encontramos esta página");
    expect(html).not.toContain("Datos al");
    expect(html).not.toContain("Sin fecha de actualización");
  });

  it("privacidad dice que ver la bandeja y ¿Te sirve? no vencen", () => {
    const html = renderToStaticMarkup(<PaginaPrivacidad />);
    expect(html).toContain("«ver la bandeja»");
    expect(html).toContain("«¿Te sirve?»");
    expect(html).toContain("tampoco vencen");
    expect(html).toContain("dejar de recibir");
  });
});
