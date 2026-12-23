// The sample clip: the button plays it once, then it goes back to its poster. A click on the picture
// plays or pauses it. index.html pins this file by its hash.
const clip = document.getElementById("clip");
const play = document.getElementById("play");

function toggle() {
  if (!clip.paused) {
    clip.pause();
    return;
  }
  clip.play().catch(() => {
    play.classList.remove("off"); // The browser blocked it, so the button stays.
  });
}

play.addEventListener("click", toggle);
clip.addEventListener("click", toggle);
clip.addEventListener("play", () => {
  play.classList.add("off");
});
clip.addEventListener("pause", () => {
  play.classList.remove("off");
});
clip.addEventListener("ended", () => {
  clip.load(); // Shows the poster again.
});
