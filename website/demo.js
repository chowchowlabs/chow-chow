const starters = {
  photo: "Can you log this lunch?",
  voice: "I had chickpeas, squash, greens and rice for lunch.",
  text: "Lunch: chickpeas, squash, greens and rice.",
};

const questions = {
  photo: "I see chickpeas, squash, greens and rice. How much of the rice did you eat?",
  voice: "Got it. How much of the rice did you eat?",
  text: "I can start a lunch entry with that. How much of the rice did you eat?",
};

const demo = document.querySelector(".demo");
const starter = demo.querySelector("#starter");
const reply = demo.querySelector("#reply");
const portion = demo.querySelector("#portion");
const draft = demo.querySelector("#draft");
const summary = demo.querySelector("#summary");
const status = demo.querySelector("#demo-status");
const confirm = demo.querySelector("#confirm");
const reset = demo.querySelector("#reset");

function startExample(mode) {
  starter.querySelector("img").hidden = mode !== "photo";
  starter.querySelector("span").textContent = starters[mode];
  reply.textContent = questions[mode];
  portion.hidden = false;
  draft.hidden = true;
  reset.hidden = true;
  confirm.disabled = false;
  confirm.textContent = "Confirm example";
  status.textContent = "";
}

demo.addEventListener("change", (event) => {
  if (event.target.name === "mode") startExample(event.target.value);
});

portion.querySelectorAll("button").forEach((button) => {
  button.addEventListener("click", () => {
    summary.textContent = `Chickpeas, squash, greens and ${button.dataset.answer.toLowerCase()} the rice.`;
    portion.hidden = true;
    draft.hidden = false;
    reset.hidden = false;
    status.textContent = `Draft ready. ${summary.textContent}`;
    confirm.focus({ preventScroll: true });
  });
});

confirm.addEventListener("click", () => {
  confirm.disabled = true;
  confirm.textContent = "Confirmed";
  status.textContent = "Example confirmed. Your choices stay on this page.";
  reset.focus({ preventScroll: true });
});

reset.addEventListener("click", () => {
  const mode = demo.querySelector("input:checked");
  startExample(mode.value);
  mode.focus({ preventScroll: true });
});

demo.classList.add("enabled");

const crossContactVideo = document.querySelector("#cross-contact-video");
document.querySelectorAll("[data-video-time]").forEach((cue) => {
  cue.addEventListener("click", (event) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    crossContactVideo.pause();
    if (crossContactVideo.readyState === 0 && crossContactVideo.preload === "none") {
      crossContactVideo.preload = "auto";
      crossContactVideo.load();
    }
    crossContactVideo.currentTime = Number(cue.dataset.videoTime);
    crossContactVideo.focus({ preventScroll: true });
    crossContactVideo.scrollIntoView({ block: "nearest" });
  });
});
