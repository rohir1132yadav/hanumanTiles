import { useEffect } from "react";
import { SITE } from "../config/site";

export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE.name}` : `${SITE.name} · Tiles, Marble, Granite & Sanitary Ware in Bhadohi`;
  }, [title]);
}
