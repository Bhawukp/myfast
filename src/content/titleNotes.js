/**
 * Programme-guide notes, written with AI at build time and checked against each film, then committed.
 * MyFAST never calls a paid model at run time: these ship as data, and on-device AI (Chrome's built-in
 * Prompt API, where present) only interprets what viewers type.
 *
 * - `synopsis`: 2–3 spoiler-light sentences for the guide and library.
 * - `moods`: from MOODS; `topics`: free words people search for; `dialogue`: none | little | lots.
 * - `audience`: "all" (fine for kids), "older-kids" (some scares or peril), "teens" (heavier themes).
 * - `warnings`: plain-language content notes, empty when there's nothing to flag.
 *
 * @typedef {{ synopsis: string, moods: string[], topics: string[], dialogue: "none"|"little"|"lots",
 *   audience: "all"|"older-kids"|"teens", warnings: string[] }} TitleNotes
 */

export const MOODS = ["funny", "heartwarming", "sad", "tense", "scary", "epic", "weird", "action", "chill"];

/** @type {Record<string, TitleNotes>} */
export const titleNotes = {
  "big-buck-bunny": {
    synopsis:
      "A huge, gentle rabbit just wants to enjoy a sunny morning, until three rodents start picking on the forest's smallest creatures. Big Buck sets up an elaborate, booby-trapped revenge. Pure slapstick, told entirely without words.",
    moods: ["funny", "heartwarming", "chill"],
    topics: ["rabbit", "animals", "forest", "revenge", "slapstick", "cartoon", "kids", "nature"],
    dialogue: "none",
    audience: "all",
    warnings: [],
  },
  sintel: {
    synopsis:
      "A young woman named Sintel crosses snowfields, deserts and cities in search of the baby dragon she once rescued and raised. Every lead brings her closer, and costs her more. An epic, melancholy fantasy with a famous final twist.",
    moods: ["epic", "sad", "tense", "action"],
    topics: ["dragon", "quest", "fantasy", "journey", "swords", "friendship", "loss"],
    dialogue: "little",
    audience: "teens",
    warnings: ["Sword fights and a creature's death", "An emotionally heavy ending"],
  },
  "tears-of-steel": {
    synopsis:
      "In a future Amsterdam overrun by giant robots, a team of scientists bets everything on one memory: the day a young couple broke up on a bridge. If they can change that moment, they might change the war. Live action with heavy visual effects.",
    moods: ["action", "tense", "weird"],
    topics: ["robots", "sci-fi", "science fiction", "future", "time travel", "amsterdam", "breakup", "live action", "vfx", "space"],
    dialogue: "lots",
    audience: "teens",
    warnings: ["Gunfire and robot violence", "Mild bad language"],
  },
  "elephants-dream": {
    synopsis:
      "Proog guides the younger Emo through an endless, living machine full of cables, birds and impossible rooms, insisting it's a wondrous place. Emo sees something else entirely. The very first open movie: strange, dreamlike and unsettling.",
    moods: ["weird", "tense"],
    topics: ["machine", "dream", "surreal", "abstract", "mind", "art", "sci-fi"],
    dialogue: "lots",
    audience: "older-kids",
    warnings: ["Unsettling imagery", "Brief violence between the two men"],
  },
  "cosmos-laundromat": {
    synopsis:
      "On a desolate island, a depressed sheep called Franck keeps trying to end it all, until a smooth-talking salesman named Victor offers him a lifetime of second chances. One snap of the fingers and Franck is somewhere, and someone, else. Darkly funny and very strange.",
    moods: ["weird", "funny", "sad"],
    topics: ["sheep", "island", "multiverse", "second chances", "dark comedy", "surreal", "animals"],
    dialogue: "little",
    audience: "teens",
    warnings: ["Suicide is a central theme (shown comically, but clearly)"],
  },
  spring: {
    synopsis:
      "A shepherd girl and her loyal dog climb into the mountains to face the ancient spirits that keep winter locked in place. A lush, painterly fable about grief and renewal, told entirely through image and music.",
    moods: ["epic", "heartwarming", "chill"],
    topics: ["dog", "spirits", "mountains", "seasons", "nature", "fable", "magic", "animals"],
    dialogue: "none",
    audience: "all",
    warnings: ["Brief peril and some looming spirits that may scare very young children"],
  },
  "sprite-fright": {
    synopsis:
      "A rowdy group of teenagers in 1980s Britain head into the woods to party, and trample the wrong mushrooms. The tiny, adorable sprites who live there are not amused. A cheerful horror-comedy with plenty of cartoon carnage.",
    moods: ["funny", "scary", "action"],
    topics: ["teenagers", "forest", "mushrooms", "horror", "80s", "britain", "creatures", "halloween"],
    dialogue: "lots",
    audience: "teens",
    warnings: ["Cartoon gore and violence", "Mild bad language"],
  },
  charge: {
    synopsis:
      "In a cold, power-starved future, an old man breaks into a heavily guarded battery factory to steal one charge. Standing in his way is a relentless security droid. A short, tense heist with a big heart at the end.",
    moods: ["action", "tense", "heartwarming"],
    topics: ["heist", "robot", "droid", "future", "dystopia", "sci-fi", "factory", "battery", "old man"],
    dialogue: "little",
    audience: "older-kids",
    warnings: ["Action violence and peril"],
  },
  "wing-it": {
    synopsis:
      "A cat and a dog on a farm decide to build a rocket out of whatever junk they can find in the barn. Nothing about the plan is safe, and nothing goes to plan. A short, loud, very silly comedy with barely a word spoken.",
    moods: ["funny", "chill"],
    topics: ["cat", "dog", "rocket", "space", "farm", "animals", "slapstick", "kids", "cartoon"],
    dialogue: "none",
    audience: "all",
    warnings: [],
  },
};
