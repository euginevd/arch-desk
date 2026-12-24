// One design's way through, a step at a time. styles.css draws each step from data-step. A click on a
// step shows that one and stops there. index.html pins this file by its hash.
const story = document.getElementById("story");
const says = document.getElementById("says");
const hold = document.getElementById("hold");
const replay = document.getElementById("replay");
const buttons = [...document.querySelectorAll("#steps button")];
/**
 * What happens, in order, and for how long in milliseconds: five seconds in all, then it rests on the
 * signed decision. A step's name says something has happened, so Alex signs before the last step
 * begins. styles.css fills each step's line over the same time.
 */
const PHASES = [
  { state: "1", step: 1, stays: 600, words: "Sam submits a design" },
  { state: "2", step: 2, stays: 1000, words: "AI reviewers read it" },
  { state: "3", step: 3, stays: 1100, words: "Security finds a risk" },
  { state: "4", step: 4, stays: 1000, words: "Sam fixes it" },
  { state: "signing", step: 4, stays: 1300, words: "Alex decides" },
  { state: "5", step: 5, words: "Alex approves version 2, with one condition" },
];
const LAST = PHASES.length - 1;
const moves = matchMedia("(prefers-reduced-motion: no-preference)");

let phase = LAST;
let timer = 0;

function show(next) {
  phase = next;
  const { state, step, words } = PHASES[phase];
  story.dataset.step = state;
  const line = document.createElement("span");
  line.textContent = words;
  says.replaceChildren(line);
  buttons.forEach((button, index) => {
    if (index + 1 === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
}

const after = () => (phase + 1) % PHASES.length;

function label(name, icon) {
  hold.setAttribute("aria-label", name);
  hold.querySelector("use").setAttribute("href", icon);
}

function play() {
  story.classList.add("playing");
  label("Pause", "#i-pause");
  timer = setTimeout(() => {
    show(after());
    if (phase === LAST) stop();
    else play();
  }, PHASES[phase].stays);
}

function stop() {
  clearTimeout(timer);
  story.classList.remove("playing");
  label("Play", "#i-play");
}

function restart() {
  stop();
  story.dataset.step = "";
  void story.offsetWidth; // So the first step starts over, even from itself.
  show(0);
  play();
}

buttons.forEach((button, index) => {
  button.addEventListener("click", () => {
    stop();
    show(PHASES.findIndex(({ step }) => step === index + 1));
  });
});
hold.addEventListener("click", () => {
  if (story.classList.contains("playing")) {
    stop();
    return;
  }
  show(after());
  play();
});
replay.addEventListener("click", restart);

function begin() {
  if (moves.matches) {
    restart();
    return;
  }
  stop();
  show(LAST);
}

/** The demo video in place of the film. The signed decision, the film's last step, is its thumbnail. */
function offer(video) {
  const watch = document.getElementById("watch");
  const film = document.querySelector(".film");
  show(LAST);
  story.classList.add("thumbnail");
  watch.hidden = false;
  const open = () => {
    const player = document.createElement("video");
    Object.assign(player, { src: video, controls: true, autoplay: true, playsInline: true });
    player.setAttribute("aria-label", "The arch-desk demo");
    film.replaceChildren(player);
    film.removeEventListener("click", open);
    watch.hidden = true;
    player.focus();
  };
  watch.addEventListener("click", open);
  film.addEventListener("click", open);
}

const video = document.querySelector('meta[name="demo-video"]').content;
if (video) offer(video);
else {
  moves.addEventListener("change", begin);
  document.getElementById("player").hidden = false;
  begin();
}

/** In a demo, each portal says who you'd be. Anywhere else the server has no such list, so nothing shows. */
async function sayWho() {
  const answer = await fetch("/api/work/test-accounts");
  if (!answer.ok) return;
  const people = await answer.json();
  for (const door of document.querySelectorAll("[data-try]")) {
    const person = people.find((each) => each.key === door.dataset.try);
    if (!person) continue;
    const line = document.createElement("small");
    line.textContent = `Try it as ${person.name.split(" ")[0]}`;
    door.querySelector(".door-words").append(line);
  }
}
sayWho().catch(() => {});
