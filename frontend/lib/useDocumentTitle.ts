import { useEffect } from "react";

/** Sets the tab title from a client page whose title depends on loaded data (an idea's name, say). */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · EntreSkill Hub`;
  }, [title]);
}
