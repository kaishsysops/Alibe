// The seasonal animations bundled into the phone app. (The website fetches the
// same files from /seasons/ instead, so they don't weigh down its first load:
// see artSource.web.ts.)
export type ArtName = "crescent" | "lantern" | "incense" | "sheep" | "flag" | "fireworks" | "confetti" | "sparkles" | "lights";

const FILES: Record<ArtName, object> = {
  crescent: require("../../../public/seasons/crescent.json"),
  lantern: require("../../../public/seasons/lantern.json"),
  incense: require("../../../public/seasons/incense.json"),
  sheep: require("../../../public/seasons/sheep.json"),
  flag: require("../../../public/seasons/flag.json"),
  fireworks: require("../../../public/seasons/fireworks.json"),
  confetti: require("../../../public/seasons/confetti.json"),
  sparkles: require("../../../public/seasons/sparkles.json"),
  lights: require("../../../public/seasons/lights.json"),
};

export const loadArtFile = (name: ArtName): Promise<object> => Promise.resolve(FILES[name]);
