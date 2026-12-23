// One design's way through, a step at a time. styles.css draws each step from data-step. A click on a
// step shows that one and stops there. index.html pins this file by its hash.
const story = document.getElementById("story");
const threads = document.getElementById("threads");
const hold = document.getElementById("hold");
const replay = document.getElementById("replay");
const buttons = [...document.querySelectorAll("#steps button")];
/** How long each step stays, in milliseconds. styles.css fills its line over the same time. */
const STAYS = [3000, 4600, 5200, 4400, 10_000];
/** On a narrow screen the parts sit one under another, so the whole story shows at once. */
const moves = matchMedia("(width > 1020px) and (prefers-reduced-motion: no-preference)");

let step = STAYS.length;
let timer = 0;

/** A curve from the right of one thing to the left of another, at the height of `beside` if given. */
function thread(from, to, name, beside = from) {
  const desk = story.querySelector(".desk").getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const x1 = a.right - desk.left;
  const level = beside.getBoundingClientRect();
  const y1 = level.top + level.height / 2 - desk.top;
  const x2 = b.left - desk.left;
  const y2 = b.top + b.height / 2 - desk.top;
  const bend = (x1 + x2) / 2;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", `M${x1} ${y1}C${bend} ${y1} ${bend} ${y2} ${x2} ${y2}`);
  path.setAttribute("pathLength", "1");
  path.setAttribute("class", name);
  return path;
}

function drawThreads() {
  const design = story.querySelector(".design");
  const readers = [...story.querySelectorAll(".reader")];
  const tile = (reader) => reader.querySelector(".tile");
  threads.replaceChildren(
    ...readers.slice(0, 4).map((reader) => thread(design, tile(reader), "reads")),
    thread(design, tile(readers[3]), "found-it", document.getElementById("line")),
    thread(readers[4], story.querySelector(".right"), "drafts"),
  );
}

function show(next) {
  step = next;
  story.dataset.step = String(step);
  drawThreads();
  buttons.forEach((button, index) => {
    if (index + 1 === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
}

function label(says, icon) {
  hold.querySelector("span").textContent = says;
  hold.querySelector("use").setAttribute("href", icon);
}

function play() {
  story.classList.add("playing");
  label("Pause", "#i-pause");
  timer = setTimeout(
    () => {
      show((step % STAYS.length) + 1);
      play();
    },
    STAYS[step - 1],
  );
}

function stop() {
  clearTimeout(timer);
  story.classList.remove("playing");
  label("Play", "#i-play");
}

buttons.forEach((button, index) => {
  button.addEventListener("click", () => {
    stop();
    show(index + 1);
  });
});
hold.addEventListener("click", () => {
  if (story.classList.contains("playing")) {
    stop();
    return;
  }
  show((step % STAYS.length) + 1);
  play();
});

replay.addEventListener("click", () => {
  stop();
  story.dataset.step = "";
  void story.offsetWidth; // So the first step starts over, even from itself.
  show(1);
  play();
});

document.getElementById("rail").hidden = false;
drawThreads();
new ResizeObserver(drawThreads).observe(story);
document.fonts.ready.then(drawThreads);

function begin() {
  stop();
  show(moves.matches ? 1 : STAYS.length);
  if (moves.matches) play();
}
moves.addEventListener("change", begin);
begin();
