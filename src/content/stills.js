import bigBuckBunny from "@/assets/stills/big-buck-bunny.jpg";
import sintel from "@/assets/stills/sintel.jpg";
import sintelHero from "@/assets/stills/sintel-hero.jpg";
import tearsOfSteel from "@/assets/stills/tears-of-steel.jpg";

/** Key art extracted from each film by scripts/make-stills.sh. Static imports give Next a blur placeholder. */
const stills = {
  "big-buck-bunny": bigBuckBunny,
  sintel,
  "sintel-hero": sintelHero,
  "tears-of-steel": tearsOfSteel,
};

export const stillFor = (id) => stills[id] ?? null;
