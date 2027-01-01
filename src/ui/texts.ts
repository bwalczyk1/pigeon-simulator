import type { MealKind } from "../life/meals.ts";
import type { RacePlan, RemarkTopic } from "../life/race.ts";
import type { RivalId } from "../life/rival.ts";
import type { Target } from "../life/score.ts";
import type { Trick } from "../life/skateboard.ts";
import type { SurfTrick } from "../life/surfboard.ts";
import type { LocalWords } from "../maps/map-plan.ts";
import type { Species } from "../pigeon/species.ts";

/** How the player's bird is called. */
export const BIRDS: Record<Species["id"], { name: string; Name: string; of: string; between: string; hurry: string; shout: string }> = {
  pigeon: { name: "gołąb", Name: "Gołąb", of: "gołębia", between: "gołębiami", hurry: "na ziemi bieg", shout: "Gołębie!!!" },
  gull: { name: "mewa", Name: "Mewa", of: "mewy", between: "mewami", hurry: "na ziemi bieg, na wodzie szybsze pływanie", shout: "Mewy!!!" },
};

const HIT_LABELS: Record<Target, string[]> = {
  bugler: ["Hejnał przerwany!", "Jak w legendzie!"],
  lajkonik: ["Lajkonik trafiony!", "Rok szczęścia!"],
  singer: ["Koncert przerwany!", "Fałszywa nuta!", "Bisu nie będzie!"],
  musician: ["Trafiony w takt!", "Nowa nuta!"],
  statue: ["Pomnik ożył!", "Neptun trafiony!"],
  rival: ["Rywal trafiony!", "Prosto w skrzydło!", "Czysta gra!"],
  person: ["Trafiony!", "Prosto w głowę!", "Celnie!"],
  dirtyPerson: ["I jeszcze raz!", "Poprawka!"],
  swimmer: ["Trafiony, zatopiony!", "Kąpiel z niespodzianką!"],
  sunbather: ["Opalenizna w kropki!", "Faktor 50!", "Olejek do opalania!"],
  diner: ["Śmietanka do kawy!", "Deser od mewy!"],
  waiter: ["Napiwek!", "Reklamacja przyjęta!"],
  carriage: ["Kurs z niespodzianką!", "Dorożka do mycia!"],
  christmasTree: ["Nowa bombka na choince!", "Bombka!"],
  stall: ["Grzaniec z wkładką!", "Promocja świąteczna!"],
  kiosk: ["Polewa gratis!", "Dodatkowa śmietana!"],
  parasol: ["Kocyk do prania!", "Krem z filtrem!"],
  car: ["Prosto z myjni!", "Nowy lakier!"],
  monument: ["Wieszcz trafiony!"],
  table: ["Zupa dnia!", "Smacznego!"],
  ground: [],
};

/** What appears above something that was hit. */
export const hitLabels = (target: Target, { souvenir }: LocalWords): string[] => (target === "person" ? [...HIT_LABELS.person, souvenir] : HIT_LABELS[target]);

const COMPLAINTS = [
  "Fuj!",
  "No nie!",
  "Ej!",
  "Moja fryzura!",
  "Bleee…",
  "Serio?!",
  "To na szczęście?",
  "Nowa koszula!",
];

/** What people say about it. */
export const complaintsAbout = (species: Species["id"]): string[] => [...COMPLAINTS, BIRDS[species].shout];

/** The same from those who wear nothing but a swimsuit. */
export const SWIMMER_COMPLAINTS = ["Fuj!", "Ratownik!", "Bleee…", "A woda była taka czysta!", "Dobrze, że tu się umyję!", "Mewy!!!"];
export const SUNBATHER_COMPLAINTS = ["Fuj!", "To nie ten krem!", "Mój ręcznik!", "A tak dobrze się leżało!", "Serio?!", "Mewy!!!"];

/** And from those who sit in a café or work there. */
export const DINER_COMPLAINTS = ["Kelner! Mewa w kawie!", "Tego nie było w karcie!", "Poproszę rachunek… i serwetkę!", "Fuj!", "Jedna gwiazdka!"];
export const WAITER_COMPLAINTS = ["To ma być napiwek?!", "Moja muszka!", "Ten stolik jest zarezerwowany!", "Składam wypowiedzenie!"];

/** What they shout when there are sharks. */
export const SHARK_CRIES = ["Rekin!!!", "Ratunku!", "Wszyscy z wody!", "Szybko, na brzeg!"];

/** What people say who have lost their food. */
const LOSSES: Record<MealKind, string[]> = {
  crumbs: [],
  pretzel: ["Mój obwarzanek!"],
  burger: ["Mój burger!"],
  waffle: ["Mój gofr!", "Oddawaj gofra!"],
  iceCream: ["Moje lody!", "To była kolejka na pół godziny!"],
  fries: ["Moje frytki!", "Wszystkie frytki?!"],
  corn: ["Moja kukurydza!", "To było na sprzedaż!"],
};

export const lossComplaints = (kind: MealKind): string[] => [...LOSSES[kind], ...LOSSES[kind], "Hej, to moje!", "Złodziej!", "To było śniadanie!"];

/** Above food out of somebody's hands. */
export const THEFT_LABELS: Record<MealKind, string[]> = {
  crumbs: [],
  pretzel: ["Obwarzanek zwędzony!"],
  burger: ["Burger na wynos!"],
  waffle: ["Gofr zwędzony!", "Z bitą śmietaną!"],
  iceCream: ["Lody na wynos!", "Bez kolejki!"],
  fries: ["Frytki na wynos!", "Z dostawą do dzioba!"],
  corn: ["Kukurydza zwędzona!", "Prosto z garnka!"],
};

/** What people shout who chase the bird away. */
export const SHOO_LABELS = ["Sio!", "A kysz!", "I nie wracaj!"];

/** What is shown above food that is worth flying to. */
export const FOOD_ICONS: Record<MealKind, string> = { crumbs: "🥨", pretzel: "🥨", burger: "🍔", waffle: "🧇", iceCream: "🍦", fries: "🍟", corn: "🌽" };

/** What the trumpeter says who never gets to the end. */
export const BUGLER_COMPLAINTS = ["Znowu nie skończę!", "Od wieków to samo!", "Moja trąbka!", "Tatarzy?!"];

/** What Lajkonik says, whose mace brings luck. */
export const LAJKONIK_COMPLAINTS = ["Moja czapka!", "Zaraz cię buławą!", "Na szczęście?!", "Tatarzy byli milsi!"];
export const PROCESSION_STARTED = "🎉 Lajkonik tańczy na Rynku!";

/** What the artists of the town say about a dropping: the singer, those with an instrument, and the living statue. */
export const SINGER_COMPLAINTS = ["Moje wysokie C!", "W Operze Leśnej nie ma mew!", "Kończę karierę!", "Kto wpuścił mewę?!"];
export const MUSICIAN_COMPLAINTS = ["Tego nie ma w nutach!", "Wystarczyłyby drobne!", "Ja tu gram!", "Każdy chce być krytykiem!"];
export const STATUE_COMPLAINTS = ["Na mój trójząb!", "Pomnik też człowiek!", "Dwie godziny malowania!", "W Gdańsku mnie szanują!"];

/** When a concert begins, and what the audience shouts at its end, or when there is none. */
export const CONCERT_STARTED = "🎤 Koncert w muszli koncertowej!";
export const APPLAUSE = ["Brawo!", "Bis! Bis!", "Jeszcze raz!", "Cudownie!"];
export const BOOS = ["Ej, to był najlepszy refren!", "Buuu, mewa!", "Oddajcie piosenkę!"];

/** What the seller on the beach shouts, and when there is nothing left to sell. */
export const SELLER_CALLS = [
  "Kukurydza! Gotowana kukurydza!",
  "Kukurydza, gorąca kukurydza!",
  "Komu kukurydzę, komu?",
  "Słodka kukurydza z masełkiem!",
  "Świeża kukurydza, prosto z garnka!",
];

export const SOLD_OUT_CALLS = ["Wyprzedane! Wszystko zjadły mewy!", "Kukurydza… była!", "Koniec kukurydzy!"];
export const SELLER_CAME = "🌽 Sprzedawca kukurydzy idzie plażą!";

/** When sharks come, when one has the gull in its mouth, when it lets go, and when it got nothing at all. */
export const SHARKS_CAME = "🦈 Rekiny! Startuj albo wskocz na deskę";
export const BITE_LABELS = ["Chaps!", "Mniam?"];
export const SPAT_LABELS = ["Fuj, same pióra!", "Tfu! Łaskocze!", "Ble, zero mięsa!"];
export const SHARK_ESCAPE_LABELS = ["Kłap! Pudło!", "Rekin obszedł się smakiem!", "Nie dziś, rekinie!"];

/** Around all rings of an obstacle course in time, or not. */
export const courseLabels = ({ champion }: LocalWords): string[] => ["Akrobata!", champion, "Tor zaliczony!"];
export const COURSE_FAILED = "Za późno! Kółka zniknęły";

/** Before, during and after a race. */
export const raceAnnouncement = ({ name }: RacePlan["words"]): string => `${name}! Poczekaj na start`;
export const RACE_STARTED = "Start!";
export const FALSE_START = "Falstart! Wróć na podest";
export const RACE_LOST = "Wyścig skończył się bez ciebie";
const RACE_LABELS = [["Srebro!", "O pióro od złota!"], ["Brąz!", "Podium!"]];
const MEDALS = ["🥇", "🥈", "🥉"];

/** For the place that somebody reached, from 1 on. */
export const raceLabels = (place: number, { victory }: RacePlan["words"]): string[] =>
  place === 1 ? victory : (RACE_LABELS[place - 2] ?? ["Meta!", "Następnym razem!"]);

/** Above the fin of a shark that waits for somebody who flies low. */
export const SHARK_AHEAD = "🦈 Leć wyżej!";

/** "🥇 1. miejsce, czas 1:52,3 – nowy rekord!" */
export const raceResult = (place: number, time: number, isRecord: boolean): string =>
  `${MEDALS[place - 1] ?? "🏁"} ${place}. miejsce, czas ${stopwatch(time)}${isRecord ? " – nowy rekord!" : ""}`;

/** What the other birds are called, and what they have to say. */
const RIVALS: Record<RivalId, { name: string; lines: Partial<Record<RemarkTopic, string[]>> }> = {
  turbo: { name: "Turbo", lines: { start: ["Zobaczycie tylko mój ogon!"], passing: ["Z drogi!", "Ziuuu!"], hit: ["Mój aerodynamiczny grzbiet!"] } },
  cwaniak: { name: "Cwaniak", lines: { shortCut: ["Znam skrót!", "Tędy szybciej!"], passing: ["Regulamin? Jaki regulamin?"], hit: ["To nie fair!"] } },
  lasuch: { name: "Łasuch", lines: { eating: ["Tylko gryza!", "Chwilka, coś tu leży!"], passing: ["Czuję obwarzanka!"], hit: ["To nie był sos!"] } },
  zenek: { name: "Pan Zenek", lines: { passing: ["Przepraszam, lewą wolną!"], hit: ["Panie, no!"] } },
  krysia: { name: "Babcia Krysia", lines: { passing: ["Szybciej, bo wystygnie!", "Za moich czasów latało się szybciej!"], hit: ["Łobuz!", "Świeżo po fryzjerze!"] } },
  kapitan: { name: "Kapitan", lines: { start: ["Cała naprzód!"], passing: ["Z wiatrem, szczury lądowe!"], bitten: ["Mewa za burtą!"], hit: ["Kto zabrudził mostek?!"] } },

  frytka: {
    name: "Frytka",
    lines: { eating: ["Ktoś tu zamawiał bez ketchupu?", "To moja porcja!"], passing: ["Czuję frytki na mecie!"], bitten: ["Ej, to ja tu jem!"], hit: ["To nie majonez!"] },
  },

  surfer: {
    name: "Surfer",
    lines: { start: ["Łapię falę!"], passing: ["Luz, to tylko wyścig!"], dunked: ["Bul, bul…", "Słona ta fala!"], bitten: ["Stary, to nie deska!"], hit: ["Moja fryzura od słońca!"] },
  },

  bosman: { name: "Bosman", lines: { passing: ["Powoli, a do portu!"], hit: ["Pokład do szorowania!"] } },

  turystka: {
    name: "Turystka z Gdyni",
    lines: { lost: ["Nawigacja mówi: cały czas prosto!", "Którędy na molo?"], passing: ["Przepraszam, gdzie tu jest meta?"], bitten: ["O, lokalna atrakcja!"], hit: ["Wystawię jedną gwiazdkę!"] },
  },
};

/** Something that a rival says, or an empty text. */
export function remarkOf(rival: RivalId, topic: RemarkTopic): string {
  const { name, lines } = RIVALS[rival];

  return lines[topic] ? `${name}: ${pick(lines[topic])}` : "";
}

export const NEAR_MISS_LABEL = "O włos!";

/** What the pigeon thinks of snowballs, and of those that missed. */
export const SNOWBALL_LABELS = ["Bęc!", "Brr!", "Śnieżka!", "Zimne!"];
export const DODGED_LABEL = "Unik!";

/** When no bauble is left on the Christmas tree. */
export const STRIPPED_LABELS = ["Choinka ogołocona!", "Ani jednej bombki!"];

/** On a skateboard or a surfboard. */
export const MOUNTED_LABEL = "Deskorolka!";
export const BOARDED_LABEL = "Deska surfingowa!";
export const TRICK_LABELS: Record<Trick | SurfTrick, string[]> = {
  bench: ["Ławka zaliczona!", "Ollie!", "Stylowo!"],
  fountain: ["Plusk!", "Skok do fontanny!"],
  hop: ["Z ławki na ławkę!", "Kolejna ławka!", "Nie do zatrzymania!"],
  down: ["Zeskok!"],
  kickflip: ["Kickflip!", "Czysty kickflip!"],
  carriage: ["Pod dorożką!", "Przejazd życia!"],
  wave: ["Skok z fali!", "Złapana fala!"],
  spin: ["Obrót 360!", "Pełny obrót!"],
  slalom: ["Slalom!", "Między palami!"],
  under: ["Pod molem!", "Na drugą stronę!"],
};

export const CRASH_LABELS = ["Gleba!", "Auć!"];
export const WIPEOUT_LABELS = ["Wywrotka!", "Plusk!", "Słone!"];

export function pick(choices: string[]): string {
  return choices[Math.floor(Math.random() * choices.length)];
}

/** "1 trafienie", "2 trafienia", "5 trafień". */
export function plural(count: number, one: string, few: string, many: string): string {
  const tens = count % 100;
  const ones = count % 10;

  if (count === 1) {
    return `${count} ${one}`;
  }

  return ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? `${count} ${few}` : `${count} ${many}`;
}

/** 95.27 seconds as "1:35,3". */
export function stopwatch(seconds: number): string {
  const tenths = Math.round(seconds * 10);

  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")},${tenths % 10}`;
}

/** 95 seconds as "1:35". */
export function clock(seconds: number): string {
  const whole = Math.ceil(seconds);

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
