// One design's way through, a step at a time. styles.css draws each step from data-step. A click on a
// step shows that one and stops there. index.html pins this file by its hash.
const story = document.getElementById("story");
const threads = document.getElementById("threads");
const hold = document.getElementById("hold");
const replay = document.getElementById("replay");
const buttons = [...document.querySelectorAll("#steps button")];
/**
 * What happens, in order, and for how long in milliseconds. A step's name says something has happened,
 * so Alex signs before the last step begins. styles.css fills each step's line over the same time.
 */
const PHASES = [
  { state: "1", step: 1, stays: 3000 },
  { state: "2", step: 2, stays: 4800 },
  { state: "3", step: 3, stays: 5200 },
  { state: "4", step: 4, stays: 4600 },
  { state: "signing", step: 4, stays: 5400 },
  { state: "5", step: 5, stays: 8000 },
];
const LAST = PHASES.length - 1;
/** On a narrow screen the parts sit one under another, so the whole story shows at once. */
const moves = matchMedia("(width > 1020px) and (prefers-reduced-motion: no-preference)");

let phase = LAST;
let timer = 0;

/** The lines, by name. Each is made once and then only moved, so it can change colour gently. */
const lines = new Map();

/** Draws a curve from the right of one thing to the left of another, starting level with `beside`. */
function thread(id, name, from, to, beside = from) {
  const desk = threads.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const level = beside.getBoundingClientRect();
  const x1 = a.right - desk.left;
  const y1 = level.top + level.height / 2 - desk.top;
  const x2 = b.left - desk.left;
  const y2 = b.top + b.height / 2 - desk.top;
  const bend = (x1 + x2) / 2;
  let path = lines.get(id);
  if (!path) {
    path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("pathLength", "1");
    path.setAttribute("class", name);
    lines.set(id, path);
    threads.append(path);
  }
  path.setAttribute("d", `M${x1} ${y1}C${bend} ${y1} ${bend} ${y2} ${x2} ${y2}`);
}

function drawThreads() {
  const design = story.querySelector(".design");
  const readers = [...story.querySelectorAll(".reader")];
  const tiles = readers.map((reader) => reader.querySelector(".tile"));
  tiles.slice(0, 4).forEach((tile, index) => {
    thread(`reads-${index}`, "reads", design, tile);
  });
  thread("found-it", "found-it", design, tiles[3], document.getElementById("line"));
  thread("drafts", "drafts", readers[4], story.querySelector(".right"));
}

function show(next) {
  phase = next;
  const { state, step } = PHASES[phase];
  story.dataset.step = state;
  drawThreads();
  buttons.forEach((button, index) => {
    if (index + 1 === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
}

const after = () => (phase + 1) % PHASES.length;

function label(says, icon) {
  hold.querySelector("span").textContent = says;
  hold.querySelector("use").setAttribute("href", icon);
}

function play() {
  story.classList.add("playing");
  label("Pause", "#i-pause");
  timer = setTimeout(() => {
    show(after());
    play();
  }, PHASES[phase].stays);
}

function stop() {
  clearTimeout(timer);
  story.classList.remove("playing");
  label("Play", "#i-play");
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

replay.addEventListener("click", () => {
  stop();
  story.dataset.step = "";
  void story.offsetWidth; // So the first step starts over, even from itself.
  show(0);
  play();
});

document.getElementById("rail").hidden = false;
drawThreads();
new ResizeObserver(drawThreads).observe(story);
document.fonts.ready.then(drawThreads);

function begin() {
  stop();
  show(moves.matches ? 0 : LAST);
  if (moves.matches) play();
}
moves.addEventListener("change", begin);
begin();
