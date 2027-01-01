import { load, save, type Store } from "./storage.ts";

export interface News {
  /** Version of the game that brought it. */
  version: string;
  /** Sentence above the list, if this version deserves its own. */
  intro?: string;
  changes: [icon: string, text: string][];
}

/** Fits every version. */
const INTRO = "Od Twojej ostatniej wizyty sporo się wydarzyło.";

export const introOf = ({ intro = INTRO }: News): string => intro;

/**
 * What players who come back should know, the newest version first. Add an entry before a release that is worth
 * telling about; it does not have to be there for every version.
 */
export const NEWS: readonly News[] = [
  {
    version: "0.8.0",
    intro: "Kto pierwszy, ten je!",
    changes: [
      ["🥨", "Wielki Wyścig o Obwarzanka: usiądź na podeście przy Mickiewiczu i ścigaj się z pięcioma gołębiami nad Starym Miastem"],
      ["🍟", "Mewy w Sopocie mają własny wyścig, o Złotą Frytkę. Jest trudniejszy: tunel pod molem, fale i skaczące rekiny"],
      ["🏁", "Kleks spowalnia rywala, a najlepszy czas zapisuje się w menu"],
      ["🎄", "W świąteczny wieczór wleć z rozpędu w choinkę. Ciekawe, ile bombek spadnie…"],
      ["🏖️", "W Sopocie ludzie kąpią się w morzu i opalają na ręcznikach. Trudno nie trafić"],
    ],
  },
  {
    version: "0.7.0",
    intro: "Lecimy nad morze!",
    changes: [
      ["🌊", "Nowa mapa: Sopot z molem i plażą. Otwiera ją 3000 punktów w rundzie w Krakowie"],
      ["🍟", "W Sopocie jesteś mewą: szybujesz na wietrze i kradniesz gofry, lody i frytki prosto z rąk"],
      ["🌽", "Po plaży chodzi sprzedawca kukurydzy. Jego kolby są warte najwięcej"],
      ["🦈", "Nie siedź za długo na wodzie, bo przypłyną rekiny. Podobno przy molo pływa deska surfingowa"],
      ["🏆", "Runda skończona przed czasem też liczy się do rekordu"],
    ],
  },
  {
    version: "0.6.0",
    intro: "Gołąb ma nowe zajęcia.",
    changes: [
      ["📸", "Tryb fotograficzny (klawisz F albo 📷): zatrzymaj świat, wybierz kadr i filtr, zapisz pocztówkę"],
      ["❄️", "W świąteczny wieczór dzieci rzucają śnieżkami w nisko lecące gołębie. Trafiony spada!"],
      ["🎉", "Co kilka minut przez Rynek tańczy Lajkonik z orszakiem. Traf go, zanim zniknie: 1000 punktów"],
      ["🏰", "Przez Bramę Floriańską i pod łukiem na Pijarskiej można przelecieć"],
      ["🛹", "Podobno ktoś zgubił deskorolkę na placu Szczepańskim. Szukaj, gdy nie ma śniegu"],
    ],
  },
  {
    version: "0.5.0",
    intro: "Na Rynku zrobiło się świątecznie.",
    changes: [
      ["🎄", "Na Rynku jest świąteczny wieczór: pada śnieg, świecą latarnie i stoi 15-metrowa choinka"],
      ["🛖", "Między Sukiennicami a Wieżą Ratuszową stanął jarmark: ponad 100 straganów, szopka i karuzela"],
      ["🎅", "Gołąb dostał czapkę Mikołaja, a turyści ciepłe kurtki"],
      ["☀️", "Wolisz słońce? Przełącz na zwykły dzień w menu"],
    ],
  },
  {
    version: "0.4.0",
    changes: [
      ["🐴", "Wokół Rynku jeżdżą dorożki. Usiądź na którejś i się przejedź"],
      ["⭕", "Nad Plantami wiszą kółka. Pierwsze włącza czas, komplet daje mnóstwo punktów"],
      ["🧒", "Uwaga na dzieci: chcą złapać gołębia! Odleć albo się wyrwij"],
      ["🍔", "Przed McDonald'sami leżą nadgryzione cheeseburgery"],
    ],
  },
  {
    version: "0.3.0",
    changes: [
      ["🎺", "Z wieży Mariackiej słychać hejnał. Ciekawe, czy da się go przerwać…"],
      ["🏛️", "Przez Sukiennice można przelecieć: wzdłuż i w poprzek"],
      ["🥨", "Trafiony albo potrącony turysta upuszcza obwarzanek. Smacznego!"],
      ["😋", "W żółtym okręgu gołąb je sam, bez żadnego klawisza"],
      ["🛬", "Dotknięcie ziemi, dachu albo ławki to od razu lądowanie"],
    ],
  },
];

const KEY = "pigeon-simulator.news";
/** Written by versions that did not remember which news were seen. */
const OLDER_KEYS = ["pigeon-simulator.settings", "pigeon-simulator.records"];

/** Whether the first version is newer than the second one. */
export function isNewer(version: string, other: string): boolean {
  const [a, b] = [version, other].map((text) => text.split(".").map(Number));
  const index = a.findIndex((part, i) => part !== (b[i] ?? 0));

  return index >= 0 && a[index] > (b[index] ?? 0);
}

/** Whether the browser already has a file, without asking the network for it. */
export async function isDownloaded(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { cache: "only-if-cached", mode: "same-origin" })).ok;
  } catch {
    return false;
  }
}

/**
 * News for somebody who has played an older version, once. Settings, records or a downloaded map give away players
 * from the time before the seen version was saved. `hasMap` is only asked when nothing else helps.
 */
export async function takeNews(
  store: Store | null,
  hasMap: () => Promise<boolean>,
  news: readonly News[] = NEWS,
): Promise<readonly News[]> {
  const [newest] = news;

  if (!store || !newest) {
    return [];
  }

  const { seen } = load(store, KEY, { seen: "" });
  const isReturning = seen !== "" || OLDER_KEYS.some((key) => store.getItem(key) !== null) || (await hasMap());

  if (seen === newest.version) {
    return [];
  }

  save(store, KEY, { seen: newest.version });

  // Where nothing can be saved, the same news would come up on every visit.
  if (!isReturning || load(store, KEY, { seen: "" }).seen !== newest.version) {
    return [];
  }

  return seen === "" ? [newest] : news.filter(({ version }) => isNewer(version, seen));
}
