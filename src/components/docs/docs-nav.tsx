"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import { DOC_GROUPS, DOC_PAGES } from "@/lib/docs/nav";
import { DocsSearch } from "./docs-search";

export function DocsNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const current = DOC_PAGES.find((page) => pathname === `/docs/${page.slug}`);

  const menuRef = useRef<HTMLElement>(null);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Bring the current page into view inside the menu without moving the page itself.
  useEffect(() => {
    const menu = menuRef.current;
    const link = menu?.querySelector<HTMLElement>("[aria-current=page]");
    if (!menu || !link) return;
    const box = menu.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.top < box.top || item.bottom > box.bottom) menu.scrollTop += item.top - box.top - box.height / 2;
  }, [pathname, menuOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <aside className="docs-side">
      <div className="docs-side-bar">
        <button type="button" className="docs-search-button" onClick={() => setSearchOpen(true)}>
          <Search aria-hidden="true" size={16} />
          <span>Search docs</span>
          <kbd aria-hidden="true">Ctrl K</kbd>
        </button>
        <button type="button" className="docs-menu-button" aria-expanded={menuOpen} aria-controls="docs-menu"
          onClick={() => setMenuOpen((open) => !open)}>
          {menuOpen ? <X aria-hidden="true" size={18} /> : <Menu aria-hidden="true" size={18} />}
          <span>{current?.title ?? "All pages"}</span>
        </button>
      </div>
      <nav ref={menuRef} id="docs-menu" className="docs-menu" data-open={menuOpen} aria-label="Documentation">
        {DOC_GROUPS.map((group) => (
          <div key={group.title}>
            <p>{group.title}</p>
            <ul>
              {group.pages.map((page) => (
                <li key={page.slug}>
                  <Link href={`/docs/${page.slug}`} aria-current={current?.slug === page.slug ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}>{page.title}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <DocsSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </aside>
  );
}
