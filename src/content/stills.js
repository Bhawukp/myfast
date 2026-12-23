import bigBuckBunny from "@/assets/stills/big-buck-bunny.jpg";
import charge from "@/assets/stills/charge.jpg";
import cosmosLaundromat from "@/assets/stills/cosmos-laundromat.jpg";
import elephantsDream from "@/assets/stills/elephants-dream.jpg";
import sintelHero from "@/assets/stills/sintel-hero.jpg";
import sintel from "@/assets/stills/sintel.jpg";
import spring from "@/assets/stills/spring.jpg";
import spriteFright from "@/assets/stills/sprite-fright.jpg";
import tearsOfSteel from "@/assets/stills/tears-of-steel.jpg";
import wingIt from "@/assets/stills/wing-it.jpg";

/** Key art extracted from each film by scripts/make-stills.sh. Static imports give Next a blur placeholder. */
const stills = {
  "big-buck-bunny": bigBuckBunny,
  charge,
  "cosmos-laundromat": cosmosLaundromat,
  "elephants-dream": elephantsDream,
  sintel,
  "sintel-hero": sintelHero,
  spring,
  "sprite-fright": spriteFright,
  "tears-of-steel": tearsOfSteel,
  "wing-it": wingIt,
};

export const stillFor = (id) => stills[id] ?? null;
