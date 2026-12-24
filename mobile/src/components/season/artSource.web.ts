// On the website the animations are fetched when first needed (public/seasons),
// and kept for the rest of the visit.
export type ArtName = "crescent" | "lantern" | "incense" | "sheep" | "flag" | "fireworks" | "confetti" | "sparkles" | "lights";

const files = new Map<ArtName, Promise<object>>();
export function loadArtFile(name: ArtName): Promise<object> {
  let p = files.get(name);
  if (!p) {
    p = fetch(`/seasons/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`seasons/${name}: ${r.status}`);
      return r.json();
    });
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return p;
}
