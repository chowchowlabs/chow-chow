import { bloatingRating, calendarDays, checkInTrend } from "./check-in-trend.mjs";
import {journalFoods, journalFoodFacts, replacementRecord, jsonRequest} from "./journal-food.mjs";
import {journalCards, bindJournalCards, foodSheet, bindFoodFacts, bindFoodSearch} from "./journal-food-view.mjs";
import chayoteIcon from "../../website/assets/chow-chow-mark.svg";
import {answerMarkup, replyToolbar, toolStep, finishStep, stepsMarkup} from "./chat-output.mjs";
import {voiceSession} from "./live-voice.mjs";
import {mealSpecialist} from "./meal-specialist.mjs";
import {flashTurn, historyFor} from "./gemini-session.mjs";
import {journalTools} from "./gemini-tools.mjs";
import "./GlassesChat.js";
import {logCard, logEditor, portionWeights} from "./food-log.mjs";
import "./browser-dictation.mjs";
import { guidancePassage, guidanceURL } from "./knowledge.mjs";
import { catalogRequest, calculateServing, loadChartReference } from './library/database-client.mjs';
import { mountLibrary } from './library/app.mjs';
import { recipeAt, recipeHash } from './library/recipe-route.mjs';
import { inflammationAt, inflammationHash } from "./library/inflammation-search.mjs";
import {libraryRecipe, libraryMeal, libraryMealRecord, storeLibraryRecipe} from './library/journal-adapter.mjs';
import { insightSnapshot, reviewFeed, reviewDetail, nextStep } from "./insight-cards.mjs";
import { collectEvidence } from "../chow-chow-host/dietitian/evidence.mjs";
import { homeReturns, homeSelection } from "./home-return.mjs";
import { mealShortcutJournal } from "./meal-shortcut.mjs";
import { hosted, journalStorage } from "./persistence.mjs";
import { liveHistory, syncLiveTranscripts } from "./live-history.mjs";
import { deleteProfile, hasProfile, initializeProfiles, profileNameFromInput } from "./profiles.mjs";
import { connectionHeader, newMeasurements, readConnectionFile } from "./connections.mjs";
import { loadTrendFoods } from "./trend-nutrients.mjs";
import { chartLayout, chartDayAt, chartPicker, compareMealRows, entriesBrowse, fullHealthDay, healthBounds, healthTimeText, journalPeriodControls, mealHealthDetails, metricPoints, shiftHealthPeriod, timelineModel, timelineView } from "./timeline.mjs";
import { enableCardDragging } from "./timeline-drag.mjs";
import { household, localDay, greeting, homeContext, referencesRecipe, cookingSteps } from "./home-context.mjs";
import { discoverThread, recordDiscoverTurn } from "./discovery-history.mjs";
import { labelMatch } from "./label-foods.mjs";
import { trackerGroups, fieldKinds, journalTrackers, entryTrackerId, entryGroup, trackerFields, repeatValues, readTrackerFields, readLabResults, repeatLab, trackerRecord } from "./trackers.mjs";
import { recipeSnapshot, ingredientsFromForm, recipePortion, recipeFromEntry } from "./recipes.mjs";
import hero from "./assets/chickpea-bowl.jpg";
import labelPhoto from "./assets/chickpea-label.jpg";
import {
  codes,
  bowl,
  analyze,
  foodsByCode,
  factors,
  situations,
  personalJournal, isUntouchedExample,
  shortDate,
  clockTime,
} from "./journal.mjs";
import { composerTask, correctsMeal, titles, reply, findIntent, prepareTurn } from "./conversations.mjs";
import { chatCitations, citationSources } from "./citations.mjs";

const $ = (q) => document.querySelector(q);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const attrs = (o) =>
  Object.entries(o)
    .map(([k, v]) => ` data-${k}="${esc(v)}"`)
    .join("");
const btn = (label, a, data = {}, cls = "chip") =>
  `<button type="button" class="${cls}" data-a="${a}"${attrs(data)}>${label}</button>`;
const paths = {
  menu: "M3 8h18M3 16h12",
  history: "M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v5l3 2",
  settings: "M3 7h6m4 0h8M3 17h10m4 0h4M9 4v6m8 4v6",
  home: "M3 11 12 3l9 8v9h-6v-6H9v6H3z",
  timeline: "M5 4v16M9 6h11M9 12h8M9 18h10",
  trend: "M3 17l6-6 4 4 8-8m-5 0h5v5",
  activity: "M2 12h5l3-7 4 14 3-7h5",
  moon: "M19 15a8 8 0 0 1-10-10A8 8 0 1 0 19 15z",
  chart: "M3 4v16h18M6 15l4-5 4 2 6-7",
  insights: "M9 18h6m-5 4h4M9 15.5a6.5 6.5 0 1 1 6 0",
  agent: "M12 2c0 6-3 9-9 10 6 1 9 4 9 10 1-6 4-9 9-10-5-1-8-4-9-10z",
  camera: "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v3M9 21h6",
  stop: "M7 7h10v10H7z",
  up: "M12 19V5m-6 6 6-6 6 6",
  right: "M4 12h15m-6-6 6 6-6 6",
  chevron: "m9 5 7 7-7 7",
  back: "M20 12H4m6-6-6 6 6 6",
  close: "m6 6 12 12M18 6 6 18",
  "shopping-bag": "M4 8h16l1 13H3z M8 9V7a4 4 0 0 1 8 0v2",
  bottle: "M10 2h4v5l3 4v10H7V11l3-4z M8 14h8",
  utensils: "M4 2v6q3 5 6 0V2M7 2v20m11-20c-4 5-4 9 0 10V2v20",
  cup: "M4 6h14v8a6 6 0 0 1-12 0L4 6z M18 7h2a3 3 0 0 1-2 6",
  book: "M3 4q6-2 9 2 3-4 9-2v15q-6-2-9 2-4-4-9-2z M12 6v14",
  lunch: "M3 9h18v12H3z M8 9V6a4 4 0 0 1 8 0v3M3 14h18",
  question: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9.5 9a2.5 2.5 0 1 1 4 2c-1 .6-1.5 1.3-1.5 2.5 M12 16v.5",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0m-1 5 6 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2",
  calendar: "M3 5h18v16H3zM7 2v6m10-6v6M3 10h18",
  attach: "m8 15 8-8a3 3 0 0 1 4 4L10 21a5 5 0 0 1-7-7L14 3",
  edit: "m3 16 13-13 5 5L8 21H3z",
  photo: "M3 3h18v18H3z M4 17l5-6 4 4 3-3 4 5",
  measure: "M4 16 16 4l4 4L8 20z M13 7l3 3m-7 1 2 2",
  check: "m4 12 5 5L20 6",
};
function icon(name) {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.agent}"/></svg>`;
}
const chayoteMark = '<img src="' + esc(chayoteIcon) + '" alt="" width="28" height="28">';
function brand() {
  return `<button class="logo" data-a="nav" data-page="home" aria-label="Chow Chow Home">${chayoteMark}<span class="logotype">Chow Chow</span></button>`;
}
const storage = "nourish-avocado-personal-studio-v1";
const sampleAssets = {
  "avocado:sample-bowl": hero,
  "avocado:sample-label": labelPhoto,
};
function packAsset(key, value) {
  if (key !== "src") return value;
  if (value === hero) return "avocado:sample-bowl";
  if (value === labelPhoto) return "avocado:sample-label";
  return value;
}
let db, liveTranscripts;
const transcriptsToAcknowledge = [];
let syncingTranscripts = false;
async function saveConflictedTranscripts() {
  if (!storageClient.conflicted || syncingTranscripts || !transcriptsToAcknowledge.length) return;
  syncingTranscripts = true;
  try {
    while (transcriptsToAcknowledge.length) {
      const batch = transcriptsToAcknowledge.slice();
      if (!await syncLiveTranscripts(batch,storageClient.journalKey)) return;
      liveTranscripts.acknowledge(batch);
      transcriptsToAcknowledge.splice(0,batch.length);
    }
  } catch { /* Leave the local transcript available for retry or recovery on reopen. */ }
  finally { syncingTranscripts = false; }
}
window.addEventListener("online",saveConflictedTranscripts);
const storageClient = journalStorage({
  key: storage,
  encode: (state) => JSON.stringify(state, packAsset),
  decode: (data) => JSON.parse(data, (key, value) =>
    key === "src" && Object.hasOwn(sampleAssets, value) ? sampleAssets[value] : value),
  onStatus: (status) => {
    if (status === "saved") liveTranscripts?.acknowledge(transcriptsToAcknowledge.splice(0));
    if (status === "conflict") void saveConflictedTranscripts();
    const element = $("#save-status");
    const messages = {
      saving: "Saving journal…",
      conflict: "This journal changed in another tab or device. Reload to see the saved version. Changes in this tab are pending.",
      signin: "Your session expired. Sign in again, then retry saving here.",
      full: "The journal exceeds the server’s size limit. Recent edits are pending.",
      error: "Chow Chow could not save your changes. Keep this page open and retry.",
    };
    element.hidden = status === "saved";
    element.innerHTML = messages[status] ?? "";
    if (status === "error" || status === "signin") element.innerHTML += btn("Retry save", "retry-save", {}, "link-btn");
    if (status === "signin") element.innerHTML += ' <a href="/join" target="_blank" rel="noopener">Sign in again</a>';
  },
});
if (hosted) window.chowChowMealShortcut = mealShortcutJournal(() => db, storageClient, render);
const health = { period: "week", date: localDay(), metric: null, focus: null };
let connectionPreview = null;
let journalEntryView = "browse";
let journalCustomRange = null;
let page = "home",
  activeThread = null,
  discoveryThreadId = null,
  selectedDay = localDay(),
  selectedMealId = null,
  range = { start: "2026-11-18", end: localDay() },
  sheetState = null,
  sheetStack = [],
  pendingMedia = null,
  voiceText = "",
  stagedQuestion = null,
  dictation = null,
  filter = "All",
  trackerFilter = "",
  sourceIndex = 0,
  noticeTimer,
  attachmentController;
const uid = () =>
  globalThis.crypto?.randomUUID?.() ||
  Date.now().toString(36) + Math.random().toString(36).slice(2);
// Older releases created a dedicated Live journal. Keep its history under an ordinary display name.
const journalLabel = name => ["Chow Chow Live Demo", "Avo Live Demo"].includes(name) ? "Chow Chow journal" : name;
const profileName = p => journalLabel(db.profiles[p] ?? (p === "mira" && storageClient.displayName || "My profile"));
const myEntries = () => db.entries.filter((e) => e.p === db.profile);
const getThread = () => db.threads.find((t) => t.id === activeThread);
const getEntry = (id) =>
  db.entries.find((e) => e.id === id && hasProfile(db, e.p));
function persist() {
  try {
    storageClient.write(db);
    return true;
  } catch {
    toast(
      "Browser storage is full. This change is available for this session.",
    );
    return false;
  }
}
function toast(msg) {
  $("#toast").textContent = msg;
  $("#toast").classList.add("on");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $("#toast").classList.remove("on"), 2600);
}
async function saveProfileChange(message) {
  if (!persist()) return;
  if (hosted) await storageClient.flush();
  if (!hosted || storageClient.synced) toast(message);
}
let geminiLive = null, geminiRequest = null, liveLabel = "";
let cameraView = null, showCameraIntro = false;
function endGemini() {
  geminiRequest?.abort();
  geminiLive?.stop();
}
function geminiThread() {
  const existing = page === "chat" && getThread();
  if (existing?.p === db.profile) return existing;
  const date = localDay();
  const journal = isJournalDay() ? {day:health.date, view:journalEntryView, filter, trackerFilter} : null;
  const origin = journal ? "entries" : ["timeline","insights"].includes(page) ? page : "home";
  const review = origin === "insights" && reviewContext().report;
  const dates = origin === "timeline" ? trendDateRange(health) : review ? {start:review.since,end:review.through} :
    {start:journal?.day || date,end:journal?.day || date};
  const thread = {id:uid(),p:db.profile,topic:"chat",title:"Talk to Chow Chow",origin,date,...dates,messages:[],
    ...(journal && {journal}), ...(origin==="timeline" && {trend:{...health}}), ...(review && {insights:insightSnapshot(review)})};
  db.threads.unshift(thread);
  activeThread = thread.id;
  go("chat");
  return thread;
}
let activeReply;
function newReply(thread, q = "", media) {
  const turn = {turnId:uid(), stamp:Date.now(), q, text:"", steps:[], ids:[], choices:[], kind:"chat", answeredBy:"gemini"};
  if (media) turn.media = media;
  const reply = {thread,turn};
  activeReply = reply;
  if (page === "chat" && getThread() === thread) { render(); focusLast(); }
  return reply;
}
function replyStatus(reply) {
  const {text, steps} = reply.turn;
  if (steps.length) return "";
  return reply.progress || (text ? "" : "Preparing your reply…");
}
function paintReply(reply) {
  if (reply.frame || activeReply !== reply) return;
  reply.frame = requestAnimationFrame(() => {
    reply.frame = 0;
    if (activeReply !== reply || page !== "chat" || getThread() !== reply.thread) return;
    const row = document.getElementById("pending-reply");
    if (!row) return;
    const follow = row.getBoundingClientRect().bottom <= $("#app-tray").getBoundingClientRect().top + 60;
    const {q,text,steps} = reply.turn;
    row.querySelector(".question-text").textContent = q;
    const body = row.querySelector(".answer-markdown");
    if (body.dataset.length !== String(text.length)) {
      body.innerHTML = answerMarkup(text);
      body.dataset.length = String(text.length);
    }
    const slot = row.querySelector(".tool-activity");
    const html = stepsMarkup(steps,esc,true);
    if (reply.stepHTML !== html) {
      const wasOpen = slot.firstElementChild?.open;
      const hadFocus = slot.contains(document.activeElement);
      slot.innerHTML = html;
      if (wasOpen !== undefined && slot.firstElementChild) slot.firstElementChild.open = wasOpen;
      if (hadFocus) slot.querySelector("summary")?.focus({preventScroll:true});
      reply.stepHTML = html;
    }
    const wait = row.querySelector(".reply-wait");
    const status = replyStatus(reply);
    if (wait.textContent !== status) wait.textContent = status;
    wait.hidden = !status;
    if (follow) {
      const overflow = row.getBoundingClientRect().bottom - $("#app-tray").getBoundingClientRect().top + 12;
      if (overflow > 0) window.scrollBy(0,overflow);
    }
  });
}
function completeReply(reply, ids, notice = "") {
  if (activeReply !== reply) return;
  activeReply = null;
  cancelAnimationFrame(reply.frame);
  const {thread,turn} = reply;
  if (db.profile !== thread.p || !db.threads.includes(thread)) return;
  for (const step of turn.steps) if (step.status === "Running") step.status = "Interrupted";
  turn.ids = ids;
  if (notice) turn.notice = notice;
  thread.messages.push(turn);
  if (thread.messages.length === 1 && turn.q) thread.title = turn.q.slice(0,70);
  if (reply.live) {
    const checkpoint = liveTranscripts?.checkpoint(thread,turn,true);
    if (checkpoint) transcriptsToAcknowledge.push(checkpoint);
  }
  persist();
  if (reply.live) void saveConflictedTranscripts();
  if (getThread() === thread && page === "chat") {
    render();
  }
}
function confirmMealRemoval(entry, signal) {
  if (signal.aborted) return Promise.resolve(false);
  const panel = document.createElement("section");
  panel.className = "meal-removal";
  panel.setAttribute("role","group");
  panel.setAttribute("aria-label","Confirm meal removal");
  panel.innerHTML = '<p></p><div><button type="button" class="outline">Keep meal</button> <button type="button" class="solid">Remove meal</button></div>';
  const when = [entry.date,entry.time].filter(Boolean).join(" at ");
  panel.querySelector("p").textContent = "Remove “" + entry.title + "”" + (when ? " (" + when + ")" : "") + " from your journal?";
  const form = $("#app-composer form");
  form.before(panel);
  const [keep,remove] = panel.querySelectorAll("button");
  keep.focus({preventScroll:true});
  return new Promise(resolve => {
    const finish = approved => {
      signal.removeEventListener("abort",cancel);
      const restoreFocus = panel.contains(document.activeElement);
      panel.remove();
      if (restoreFocus) form.querySelector(".send")?.focus({preventScroll:true});
      resolve(approved);
    };
    const cancel = () => finish(false);
    signal.addEventListener("abort",cancel,{once:true});
    keep.onclick = cancel;
    remove.onclick = () => finish(true);
    panel.onkeydown = event => {if (event.key === "Escape") cancel();};
  });
}
async function showTool(reply, execute, call, valid, signal) {
  const step = toolStep(call);
  reply.turn.steps.push(step);
  paintReply(reply);
  const result = await execute(call,valid,signal);
  if (valid && !valid()) step.status = "Interrupted";
  else finishStep(step,result);
  paintReply(reply);
  return result;
}
async function runMealWithStatus(reply, specialist, words, image) {
  let step;
  try {
    const result = await specialist.run(words, image, (label, tool) => {
      if (step) step.status = "Done";
      step = tool ? {tool, label:label.replace(/…$/, ""), status:"Running"} : null;
      if (step) reply.turn.steps.push(step);
      reply.progress = label;
      paintReply(reply);
    });
    if (step) step.status = "Done";
    return result;
  } catch (error) {
    if (step) step.status = error.name === "AbortError" ? "Interrupted" : "Failed";
    throw error;
  } finally {
    delete reply.progress;
    paintReply(reply);
  }
}
async function startGemini() {
  if (geminiLive) { geminiLive.stop(); return; }
  if (geminiRequest) return;
  // Start playback in the tap handler while WebKit still has user activation.
  const audio = new AudioContext();
  const unlocked = audio.resume();
  unlocked.catch(()=>{});
  const draft = voiceText;
  const thread = geminiThread();
  voiceText = draft;
  rememberTab();
  const controller = new AbortController();
  const tools = journalTools({db,thread,confirmRemoval:confirmMealRemoval,journal:window.chowChowMealShortcut,storage:storageClient,
    writer:render,signal:controller.signal});
  const specialist = mealSpecialist({db,thread,journal:window.chowChowMealShortcut,storage:storageClient,
    signal:controller.signal,capture:()=>geminiLive.capture(),otherTool:call=>showTool(current(),tools.execute,call,()=>!controller.signal.aborted),
    async manageJournal(words) {
      let text="";
      await flashTurn({profile:thread.p,history:historyFor(thread),question:words,signal:controller.signal,
        tool:call=>{
          if (call.name==="search_journal" ||
              (call.name==="delete_meal" && /\b(remov\w*|delet\w*|erase)\b/i.test(words)) ||
              (call.name==="update_meal" && /\b(updat\w*|renam\w*|add|change|note|title|call)\b/i.test(words)))
            return showTool(current(),tools.execute,call,()=>!controller.signal.aborted);
          return {error:"Ask the user which change they want."};
        },onText:delta=>{text+=delta;}});
      current().turn.ids.push(...tools.takeIds());
      return {text};
    }});
  let liveReply;
  const current = () => {
    if (!liveReply) {
      liveReply = newReply(thread);
      liveReply.live = true;
    }
    return liveReply;
  };
  liveLabel = "Connecting to Chow Chow…";
  geminiLive = voiceSession({audio,unlocked,profile:thread.p,threadId:thread.id,notice:toast,hasDraft:()=>!!thread.mealLoggingDraft,
    runMeal:async(words,image)=>{
      const reply = current();
      const result = await runMealWithStatus(reply,specialist,words,image);
      if (result.id && !reply.turn.ids.includes(result.id)) reply.turn.ids.push(result.id);
      return result;
    },
    onTranscript:(q,text)=>{
      const r = current();
      Object.assign(r.turn,{q,text});
      liveTranscripts?.checkpoint(thread,r.turn);
      paintReply(r);
    },
    onTurn:(q,text,notice)=>{const r=current(); Object.assign(r.turn,{q,text}); completeReply(r,r.turn.ids,notice); liveReply=null;},
    status:label=>{
      liveLabel = label;
      cameraView = {mode:"off",source:geminiLive.camera.source};
      renderComposer();
    },
    firstUse:()=>{
      const key = "avo-camera-intro:" + storageClient.journalKey;
      try {
        if (localStorage.getItem(key)) return false;
        localStorage.setItem(key,"1");
      } catch { /* Still explain voice-only mode when storage is unavailable. */ }
      showCameraIntro = true;
      paintLiveCamera();
      return true;
    },
    changed:view=>{cameraView=view; paintLiveCamera();},
    receipt:({src,source})=>{
      const reply = current();
      const photo = {src,name:"Sent to Chow Chow · " + source};
      if (reply.turn.media) (reply.turn.additionalPhotos ||= []).push(photo);
      else reply.turn.media = photo;
      liveTranscripts?.checkpoint(thread,reply.turn);
      if (page === "chat" && getThread() === thread) render();
    },
    ended:reason=>{controller.abort(); if(liveReply) completeReply(liveReply,tools.takeIds(),"Live session ended.");
      geminiLive=null;cameraView=null;showCameraIntro=false;liveLabel="";renderComposer();if(reason) toast(reason);}});
  renderComposer();
  await geminiLive.start();
}
function useGeminiChat() {
  if (!hosted || composerProvider() || !["chat","home"].includes(page)) return false;
  if (geminiLive) return true;
  if (stagedQuestion || pendingMedia?.document) return false;
  const last = page === "chat" && getThread()?.messages.at(-1);
  return !last || last.answeredBy === "gemini" || (!last.mealDraft && !last.needsMealDetails && !getThread()?.insights);
}
function dismissMobileKeyboard() {
  if (root.dataset.layout === "mobile") $("#question").blur();
}
async function typeGemini() {
  const q = $("#question").value.trim();
  if (!q && !pendingMedia) return;
  if (geminiRequest) {toast("Chow Chow is finishing your previous message.");return;}
  if (geminiLive) {
    if (pendingMedia) {toast("End Live to send an attachment in text chat.");return;}
    dismissMobileKeyboard();
    try {voiceText="";renderComposer();await geminiLive.type(q);} catch(e) {toast(e.message);}
    return;
  }
  if (pendingMedia && !pendingMedia.src?.startsWith("data:image/jpeg;base64,")) {
    toast("Choose a meal photo to send in chat.");return;
  }
  dismissMobileKeyboard();
  const image = pendingMedia?.src;
  const question = q || "Identify the attached meal.";
  const thread = geminiThread();
  const controller = new AbortController();
  geminiRequest=controller;
  const tools = journalTools({db,thread,confirmRemoval:confirmMealRemoval,journal:window.chowChowMealShortcut,storage:storageClient,writer:render,
    signal:controller.signal});
  const specialist = mealSpecialist({db,thread,journal:window.chowChowMealShortcut,storage:storageClient,
    signal:controller.signal,capture:()=>{throw Error("Attach a meal photo or use Talk to Chow Chow.");},otherTool:call=>showTool(reply,tools.execute,call,()=>!controller.signal.aborted)});
  let specialistResult;
  const attachment = pendingMedia;
  pendingMedia=null;voiceText="";
  const reply = newReply(thread,question,attachment);
  try {
    await flashTurn({profile:thread.p,history:historyFor(thread),question:question+(image ? " [Meal photo attached.]" : "")+
      (thread.mealLoggingDraft ? " [There is an active meal draft; delegate portion and save requests.]" : ""),
      tool:async call=>{
        if(call.name !== "meal_specialist") return showTool(reply,tools.execute,call,()=>!controller.signal.aborted);
        specialistResult ||= await runMealWithStatus(reply,specialist,question,image);
        return specialistResult;
      },onFinal:text=>{reply.turn.text=text;paintReply(reply);},signal:controller.signal,
      onText:delta=>{reply.turn.text+=delta;paintReply(reply);}});
    completeReply(reply,specialistResult?.id ? [specialistResult.id] : tools.takeIds());
  } catch(e) {
    completeReply(reply,tools.takeIds(),controller.signal.aborted ? "Reply stopped." : (e.message || "The reply was interrupted."));
  } finally {
    if (geminiRequest===controller) {geminiRequest=null;renderComposer();}
  }
}
window.addEventListener("pagehide",endGemini);
document.addEventListener("visibilitychange",()=>{if(document.hidden) endGemini();});
function selectProfile(id) {
  endGemini();
  attachmentController?.abort();
  db.profile = id;
  activeThread = pendingMedia = connectionPreview = logDraft = workMeal = null;
  discoveryThreadId = null;
  selectedMealId = myEntries().find(e => e.rows)?.id || null;
  selectedDay = localDay();
  Object.assign(health, {date:localDay(), period:page==="entries" ? "day" : "week",
    metric:null, focus:null, checkInDay:null, checkInRange:null});
  filter = "All";
  trackerFilter = voiceText = "";
  stagedQuestion = null;
  discoveryText = recipeQuestionText = "";
  discoveryMedia = null;
  range = journalDates();
  journalEntryView = page==="entries" ? "records" : "browse";
  journalCustomRange = null;
}
const profilePage = () => ["timeline", "insights", "entries", "library"].includes(page) ? page : "home";
function go(next, { keepTrendView = false, scroll = 0, keepRecipe = false, snapshotFile } = {}) {
  if (page === "chat") endGemini();
  cancelDictation();
  homeGate?.interrupt();
  if (next !== page || next === "chat") {
    if (stagedQuestion || page === "chat" || next === "chat") voiceText = "";
    stagedQuestion = null;
  }
  if (page === "library" && next !== page) discoveryComposerState = null;
  if ($("#sheet").open) closeSheet();
  page = next;
  if (next === "timeline" && !keepTrendView) {
    Object.assign(health, { metric: null, focus: null, checkInRange: null, date:localDay(), period:"week" });
  }
  const hash = { library: "#library", entries: entriesHash(), timeline: "#trends", insights: "#insights" }[next];
  if (!keepRecipe) {
    recipeOrigin = null;
    activeRecipeHash = "";
    libraryAssistant?.closeRecipe(next === "library");
  }
  if (!keepRecipe && (hash || location.hash.startsWith("#library/") || /^#(?:library|timeline|trends|insights|journal(?:\/.*)?)$/.test(location.hash))) {
    history.replaceState(null, "", location.pathname + location.search + (hash || ""));
  }
  render(snapshotFile);
  if (next === "home") void considerHome();
  rememberTab();
  window.scrollTo(0, scroll);
}
function chatDetails(t) {
  const subject = getEntry(t.entryId)?.title || t.subject;
  const dates = t.entryId ? [shortDate(t.date)] :
    journalView(chatOrigin(t)) || t.insights ? [...new Set([shortDate(t.start), shortDate(t.end)])] : [];
  return [subject, dates.join("–")].filter(Boolean).join(" · ");
}
function scope(t) {
  if (t.topic === "discover") return `${profileName(t.p)} · Discover · ${shortDate(t.date)}`;
  if (t.origin) return [profileName(t.p), chatOriginLabel(chatOrigin(t)), chatDetails(t)].filter(Boolean).join(" · ");
  return `${profileName(t.p)} · ${t.entryId ? (getEntry(t.entryId)?.title || "Selected record") + " · " + shortDate(t.date) : t.topic === "shop" ? "Grocery label" : titles[t.topic] || "Journal"} · ${shortDate(t.start)}–${shortDate(t.end)}`;
}
function makeThread(kind, question, data = {}) {
  if (data.p !== db.profile && hasProfile(db, data.p)) selectProfile(data.p);
  const prior = page === "chat" ? getThread() : null;
  const origin = page === "chat" ? chatOrigin(prior) : page;
  const report = origin === "insights" ? reviewContext().report : null;
  const dates = prior || (origin === "entries" ? entriesScope() :
    origin === "timeline" ? trendDateRange(health) : origin === "chart" ? range :
    report ? { start: report.since, end: report.through } : journalDates());
  let insights = prior?.insights;
  if (!prior && report) {
    insights = insightSnapshot(report, data.insightKey);
  }
  const t = {
    id: uid(),
    p: db.profile,
    topic: kind,
    title:
      kind === "chart" && data.entryId
        ? getEntry(data.entryId).title +
          " · " +
          shortDate(getEntry(data.entryId).date)
        : titles[kind] || question,
    start: data.start || dates.start,
    end: data.end || dates.end,
    entryId: data.entryId || null,
    date: data.date || getEntry(data.entryId)?.date || selectedDay,
    origin,
    ...(data.subject ? { subject: data.subject } : {}),
    ...(data.foodDetail ? {foodDetail:data.foodDetail} : {}),
    ...(origin === "entries" ? { journal: prior?.journal || {
      view: journalEntryView, range: journalCustomRange, period: health.period, date: health.date, filter, trackerFilter,
    } } : {}),
    ...(origin === "timeline" ? { trend: prior?.trend || { ...health } } : {}),
    ...(insights ? { insights } : {}),
    messages: [],
  };
  db.threads.unshift(t);
  activeThread = t.id;
  addTurn(question, kind, data, t);
  go("chat");
}
function stageQuestion(question, kind, data = {}, context = "", recipeInfo = "") {
  cancelDictation();
  closeSheet();
  stagedQuestion = { kind, data, context, recipeInfo };
  voiceText = question;
  renderComposer();
  $("#question").focus({ preventScroll: true });
}

function addTurn(q, kind, data = {}, t = getThread()) {
  if (!t) return;
  const r = prepareTurn(q, kind, t, db, data);
  r.media = pendingMedia;
  pendingMedia = null;
  r.scope = scope(t);
  r.sourceVersions = r.ids.map((id) => JSON.stringify(getEntry(id)));
  r.turnId = uid();
  if (kind === "knowledge") {
    const scope = data.guidanceScope || t.messages.at(-1)?.guidanceScope;
    if (scope) r.guidanceScope = scope;
  }
  if (data.recipeSnapshot) r.recipeSnapshot = data.recipeSnapshot;
  const now = new Date();
  r.localTime = localDay(now) + "T" + now.toTimeString().slice(0,5);
  if (kind === "mealCapture") {
    if (t.journal?.day || (t.journal?.period === "day" && !t.journal.range)) r.journalDate = t.journal.day || t.journal.date;
    const saved = homeContext(db, now).draft;
    if (!r.recipeSnapshot && referencesRecipe(q, saved)) {
      r.recipeId = saved.id;
      r.recipeSnapshot = recipeSnapshot(saved, foodName);
    }
  }
  if (hosted) r.answeredBy = "built-in";
  if (hosted && kind === "mealCapture" && !data.foodLogSeed) r.answerUnavailable = true;
  t.messages.push(r);
  persist();
  if (data.foodLogSeed) {
    Object.assign(r,{mealDraft:data.foodLogSeed.log,text:data.foodLogSeed.text,choices:[],ids:[],visual:"",answeredBy:"journal"});
    r.needsMealDetails = !r.mealDraft;
    persist();
  } else if (hosted && kind !== "file") void requestAnswer(t, r);
}
const navItems = [
  ["home", "home", "Home"],
  ["entries", "book", "Journal"],
  ["library", "utensils", "Library"],
  ["insights", "insights", "Insights"],
];
const journalView = screen => ["entries", "timeline", "chart"].includes(screen);
const journalTrendsRoutes = ["#timeline", "#trends"];
const journalEntriesRoute = /^#journal\/(entries|records|\d{4}-\d{2}-\d{2})$/;
const chatOrigin = thread => journalView(thread?.origin) ||
  navItems.some(([id]) => id === thread?.origin) ? thread.origin : "home";
const chatOriginLabel = origin => origin === "timeline" ? "Trends" : origin === "chart" ? "Meal composition" :
  origin === "entries" ? "Journal" : navItems.find(([id]) => id === origin)[2];
const isJournalDay = () => page === "entries" &&
  journalEntryView === "records" && health.period === "day" && !journalCustomRange;
const mobileChat = () => root.dataset.layout === "mobile" && ["home", "chat"].includes(page);
function header() {
  const name = esc(profileName(db.profile));
  const profileControl = `<button class="header-profile" type="button" data-a="switch-profile" aria-haspopup="dialog" aria-label="Switch profile, current profile ${name}" title="${name}"><span>${name}</span>${icon("chevron")}</button>`;
  const control = (label, glyph, action) =>
    `<button class="utility" type="button" aria-label="${esc(label)}" title="${esc(label)}" data-a="${action}">${icon(glyph)}</button>`;
  const historyButton = control("Conversation history", "history", "archive");
  const settingsButton = control("Settings and household memory", "settings", "settings");
  const bar = $("#header");
  const mobile = root.dataset.layout === "mobile";
  if (mobile) {
    const thread = page === "chat" && getThread();
    const title = thread
      ? `<button type="button" class="thread-back" data-a="chat-back" aria-label="Back to ${esc(chatOriginLabel(chatOrigin(thread)))}">${icon("back")}<span>${esc(thread.title)}</span></button>`
      : "";
    const live = hosted && (mobileChat() || isJournalDay() || ["insights","timeline"].includes(page)) ? `<button class="utility" id="header-live" type="button" data-a="chow-chow-live">${waveformIcon}</button>` : "";
    bar.innerHTML = `<div class="top"><button type="button" class="utility" data-a="open-drawer" aria-haspopup="dialog" aria-controls="journal-drawer" aria-label="Open menu">${icon("menu")}</button>${title}<div class="top-end">${live}</div></div>`;
  } else {
    bar.innerHTML = `<div class="top"><div class="identity">${historyButton}${brand()}</div><div class="top-end">${settingsButton}</div>${profileControl}</div>`;
  }
  $("#drawer-actions").innerHTML = mobile ?
    btn(icon("edit") + "New chat", "new-chat", {}, "drawer-new") +
    iconControl("search", "Search chats", "archive", {}, "utility") +
    iconControl("settings", "Settings and household memory", "settings", {}, "utility") : "";
  $("#drawer-profile").innerHTML = mobile ? profileControl : "";
  $("#drawer-journal-tools").innerHTML = mobile ? journalDestinations() : "";
  const screen = page === "chat" ? chatOrigin(getThread()) : page;
  const active = screen === "timeline" ? "insights" : screen === "chart" ? "entries" : screen;
  for (const nav of [$("#app-nav"), $("#drawer-nav")]) {
    if (!nav.firstElementChild) {
      nav.innerHTML = navItems.map(([id, glyph, label]) =>
        `<button type="button" data-a="nav" data-page="${id}" aria-label="${label}">${icon(glyph)}<span>${label}</span></button>`).join("");
    }
    for (const tab of nav.children) {
      if (tab.dataset.page === active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
  }
}
const pageHead = (title, right = "") =>
  `<div class="page-head"><h1>${title}</h1>${right}</div>`;
const sh = (h, action = "") =>
  `<div class="section-head"><h2>${h}</h2>${action}</div>`;
const attachedPhotos = new WeakMap();
let discoveryComposerState = null, discoveryText = "", discoveryMedia = null;
let recipeQuestionText = "";
const composerProvider = () => stagedQuestion ? null : discoveryComposerState;
const scopedLibraryDraft = provider => provider?.scope && provider.scope !== "discover";
const libraryComposerText = provider => scopedLibraryDraft(provider) ? recipeQuestionText : discoveryText;
function setLibraryComposerText(value, provider = composerProvider()) {
  if (scopedLibraryDraft(provider)) recipeQuestionText = value;
  else discoveryText = value;
}
function composerMedia() {
  const provider = composerProvider();
  if (provider?.textOnly) return null;
  return provider ? discoveryMedia : pendingMedia;
}
function iconControl(glyph, label, action, data = {}, cls = "capture-btn") {
  return `<button type="button" class="${cls} icon-control" data-a="${action}"${attrs(data)} aria-label="${esc(label)}" title="${esc(label)}">${icon(glyph)}</button>`;
}
function composer() {
  return `<form class="compose" id="compose"><label class="sr" for="question">Ask Chow Chow</label>
    <div class="compose-prompts" hidden><button type="button" class="soft" data-a="library-prompt"></button></div>
    <div class="compose-context" hidden><span></span>${btn("Clear", "clear-question-context", {}, "link-btn")}</div>
    <div class="compose-attachment" hidden></div>
    <textarea id="question" rows="1" enterkeyhint="send"></textarea>
    <div class="compose-dictation" hidden><span role="status"></span>${btn("Cancel", "cancel-dictation", {}, "link-btn")}</div>
    <section class="chow-chow-live-status" hidden aria-label="Voice and camera">
      <strong class="live-source" role="status"></strong>
      <small class="live-intro" hidden>Ask Chow Chow to look to share one photo.</small>
      <div class="live-image" hidden><img alt=""><small></small></div>
      <div class="live-controls">${btn("Show Chow Chow","chow-chow-photo",{},"soft")}${btn("Send photo","chow-chow-send-photo",{},"solid")}${btn("Cancel","chow-chow-camera-off",{},"soft")}${btn("Use phone camera","chow-chow-use-phone",{},"soft")}</div>
    </section>
    <div class="compose-tools">${iconControl("camera", "Take or attach a photo", "pick-composer-file", { input: "attach-photo" })}${iconControl("attach", "Attach a file", "pick-composer-file", { input: "attach-file" })}${iconControl("mic", "Dictate a voice note", "voice")}<button class="send" aria-label="Send question" type="submit">${icon("up")}</button></div></form>`;
}
const waveformIcon = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M4 10v4m4-8v12m4-15v18m4-15v12m4-8v4"/></svg>';
function updateComposerAction(form) {
  const send = form.querySelector(".send");
  const stopping = Boolean(geminiRequest && page === "chat" && activeReply?.thread === getThread());
  const headerLive = $("#header-live");
  if (headerLive) {
    headerLive.title = geminiLive ? "End Live" : "Talk to Chow Chow";
    headerLive.setAttribute("aria-label", headerLive.title);
    headerLive.setAttribute("aria-pressed", String(Boolean(geminiLive)));
    headerLive.disabled = !geminiLive && Boolean(geminiRequest || stagedQuestion || composerMedia());
  }
  const voice = !headerLive && hosted && !composerProvider() && ["home","chat"].includes(page) &&
    !stopping && !form.querySelector("textarea").value.trim() && !composerMedia();
  const endingLive = !headerLive && Boolean(geminiLive && (voice || activeReply));
  const action = endingLive ? "chow-chow-live" : stopping ? "stop-reply" : voice ? "chow-chow-live" : "";
  const label = endingLive ? "End Live" : stopping ? "Stop reply" : voice ? "Talk to Chow Chow" : "Send question";
  send.hidden = Boolean(headerLive && !stopping && !form.querySelector("textarea").value.trim() && !composerMedia());
  if (send.title === label) return;
  send.title = label;
  send.setAttribute("aria-label",label);
  send.type = action ? "button" : "submit";
  if (action) send.dataset.a = action; else delete send.dataset.a;
  send.classList.toggle("chow-chow-live",voice && !endingLive);
  send.classList.toggle("chow-chow-stop",stopping || endingLive);
  if (voice) send.setAttribute("aria-pressed",String(Boolean(geminiLive))); else send.removeAttribute("aria-pressed");
  send.innerHTML = stopping || endingLive ? '<span class="stop-square" aria-hidden="true"></span>' : voice ? waveformIcon : icon("up");
}
function paintLiveCamera() {
  const panel = document.querySelector(".chow-chow-live-status");
  if (!panel) return;
  panel.hidden = !liveLabel;
  if (panel.hidden) return;
  const {mode,source,last,preview,error} = cameraView || {};
  const showing = mode === "sharing", reviewing = mode === "preview";
  const status = !mode ? liveLabel : showing ? "Sharing · " + source :
    reviewing ? "Preview · Only on this device" : mode === "opening" ? "Opening " + source.toLowerCase() + "…" :
    (error ? error + " " : "") + "Camera off · " + liveLabel;
  const title = panel.querySelector(".live-source");
  if (title.textContent !== status) title.textContent = status;
  panel.querySelector(".live-intro").hidden = !(showCameraIntro && mode === "off" && !last && !error);
  const picture = panel.querySelector(".live-image");
  const src = preview || last?.src;
  picture.hidden = !src;
  const img = picture.querySelector("img");
  if (src && img.getAttribute("src") !== src) img.src = src;
  if (!src) img.removeAttribute("src");
  img.alt = reviewing ? "Photo preview" : "Last image sent to Chow Chow";
  picture.querySelector("small").textContent = reviewing ? source + " · Ready to send" :
    last ? last.source + " · Last sent " + new Date(last.time).toLocaleTimeString() + (showing ? " · About one image per second" : "") : "";
  const visible = {"chow-chow-photo":mode === "off","chow-chow-share":mode === "off" || reviewing,
    "chow-chow-send-photo":reviewing,"chow-chow-camera-off":mode && mode !== "off",
    "chow-chow-use-phone":error && source === "Glasses camera"};
  for (const button of panel.querySelectorAll("button")) button.hidden = !visible[button.dataset.a];
  panel.querySelector('[data-a="chow-chow-camera-off"]').textContent = showing ? "Stop sharing" : "Cancel";
}
let visibleAttachment = "";
function renderComposer() {
  const slot = $("#app-composer");
  if (!slot.firstElementChild) {
    slot.innerHTML = '<div class="composer-note" aria-live="polite" hidden></div>' + composer();
    draftWidthObserver?.observe(slot.querySelector("textarea"));
  }
  const form = slot.querySelector("form");
  const provider = composerProvider();
  const media = composerMedia();
  form.toggleAttribute("data-gemini",useGeminiChat());
  paintLiveCamera();
  const draft = provider ? libraryComposerText(provider) : voiceText;
  const question = form.querySelector("textarea");
  form.toggleAttribute("data-discovery", Boolean(provider));
  form.querySelectorAll("[data-a=pick-composer-file]").forEach(button => {
    button.hidden = provider?.textOnly ?? false;
  });
  if (provider) question.maxLength = provider.maxLength ?? 540;
  else question.removeAttribute("maxlength");
  const prompts = {home: "Ask about your day or log a meal…", chart: "Ask about meal composition…", library: "Search recipes or ask a question…", entries: "Ask about your journal…", timeline: "Ask about these trends…", insights: "Ask about your insights…"};
  question.placeholder = provider?.placeholder ?? (stagedQuestion ? "Ask Chow Chow…" :
    page === "chat" && getThread()?.messages.at(-1)?.mealDraft?.version===2 && !getThread().messages.at(-1).savedEntryId ? "Answer or change your log…" :
    page === "chat" ? "Ask a follow-up…" : prompts[page] || "Ask Chow Chow…");
  form.querySelector("label[for=question]").textContent = question.placeholder.replace(/…$/, "");
  const suggestions = form.querySelector(".compose-prompts");
  suggestions.hidden = !provider?.prompt;
  suggestions.firstElementChild.textContent = provider?.prompt || "";
  const note = provider?.note;
  const region = slot.firstElementChild;
  if (region._note !== note) {
    region._note = note;
    region.hidden = !note?.text;
    if (note?.text) {
      const citations = chatCitations(note.sources, esc, label => btn(label, "library-sources", {}, "citation"));
      const moreActions = (note.knowledge?.length || note.householdReason ? btn("Why this?", "library-guidance", {}, "link-btn") : "") +
        (note.reportable ? btn("Report this answer", "library-report", {}, "link-btn") : "");
      const actions = provider.pending ? "" : replyToolbar('data-a="rate-note"', note.reply || note, moreActions);
      const text = esc(note.text);
      region.innerHTML = note.text.length > 200
        ? `<details><summary>${esc(note.text.slice(0, 145).replace(/\s+\S*$/, ""))}…</summary><p>${text}${citations}</p>${actions}</details>`
        : text + citations + actions;
    } else region.replaceChildren();
  }
  question.rows = media?.capture || media?.sample === "label" ? 2 : 1;
  if (question.value !== draft) question.value = draft;
  sizeMobileDraft(question);
  updateComposerAction(form);
  const context = form.querySelector(".compose-context");
  context.hidden = !stagedQuestion?.context;
  context.firstElementChild.textContent = context.hidden ? "" : stagedQuestion.context;
  const status = media?.reading
    ? "Reading the label on this device…"
    : media?.code
      ? "Reference match · " + foodsByCode.get(media.code).name
      : media?.capture
        ? "Can’t identify the food yet. Type its name with your question."
        : media?.name;
  const attachment = media ? `<div class="attached">${media.src ? `<img src="${esc(media.src)}" alt="Attachment preview">` : icon("attach")}<span role="status">${esc(status)}</span>${btn("Remove", "remove-media", {}, "link-btn")}</div>` : "";
  if (attachment !== visibleAttachment) {
    const preview = form.querySelector(".compose-attachment");
    preview.innerHTML = attachment;
    preview.hidden = !attachment;
    visibleAttachment = attachment;
  }
  updateDictationControls();
}
function entrySummary(entry) {
  if (entry.foodLog) return (entry.foodLog.foods || entry.reportedFoods).map(f=>[f.eatenGrams!=null ? "≈"+f.eatenGrams+" g eaten" : f.amount,f.name].filter(Boolean).join(" ")).join(" · ");
  if (entry.type === "Meal" && entry.portion != null) return entry.portion + (entry.portion === 1 ? " serving" : " servings");
  if (entry.labResults?.length) return entry.labResults.length === 1 ? "1 result" : entry.labResults.length + " results";
  const value = entry.trackerValues?.find(field => (typeof field.value === "number" || field.unit) && field.value != null);
  if (value) return value.kind === "rating" ? value.value + "/5" : [value.value, value.unit].filter(part => part != null).join(" ");
  if (entry.type === "Measurement" && entry.value != null) return [String(entry.value), entry.unit].filter(Boolean).join(" ");
  return entry.trackerName === entry.title ? "" : entry.trackerName || entry.type;
}

function rows(list, { showDate = true } = {}) {
  return `<div class="list entry-list">${list.map((e) => btn(`<span class="swatch ${e.type === "Meal" ? "" : "plum"}">${icon(e.type === "Meal" ? "utensils" : e.type === "Drink" ? "cup" : e.type === "Measurement" ? "measure" : "timeline")}</span><span><strong>${esc(e.title)}</strong><small>${[showDate && shortDate(e.date), e.time && clockTime(e.time), esc(entrySummary(e))].filter(Boolean).join(" · ")}</small></span><span class="end">${icon("chevron")}</span>`, "entry", { id: e.id }, ["Meal","Drink"].includes(e.type) ? "row meal-tile" : "row")).join("") || '<p class="empty">No entries in these dates.</p>'}</div>`;
}
const recentEntryFirst = (a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")) ||
  (b.recordedAt || 0) - (a.recordedAt || 0);
function threads() {
  return db.threads.filter((t) => t.p === db.profile);
}
const examples = {
  oil: "Could I use canola oil instead?",
  log: "Help me log a meal.",
  family: "What could we add to idli?",
  drinks: "How do these drinks compare?",
  een: "How much formula was finished?",
  pattern: "What do my evening check-ins show?",
};
function homeHero(context) {
  const item = context.suggestion;
  if (!item) return "";
  const action = btn(esc(item.label), item.action, { id: item.target || "" }, "home-primary");
  const camera = item.camera
    ? iconControl("camera", item.camera === "ingredients" ? "Show ingredients for this recipe" : "Show the lunch bottle",
        item.camera === "ingredients" ? "home-ingredients" : "home-bottle", { id: item.target || "", photo: "1" }, "home-camera")
    : "";
  let second = "";
  if (item.id === "welcome") second = hosted ? btn("Log a drink","drink-log",{},"home-secondary") : btn("Save a recipe", "new-recipe", {}, "home-secondary");
  else if (item.target === context.meal?.id && item.action === "entry")
    second = context.symptom ? btn("View check-in", "entry", { id: context.symptom.id }, "home-secondary")
      : btn("Add a check-in", "home-symptom", { id: context.meal.id }, "home-secondary");
  else if (item.target === context.bottle?.id && item.action === "entry")
    second = btn("Add pickup note", "pickup-note", { id: context.bottle.id }, "home-secondary");
  let art = "";
  if (item.art === "bowl") art = `<img class="home-food" src="${hero}" alt="Illustration of a chickpea rice bowl">`;
  if (item.art === "bottle") art = `<div class="home-bottle-art" aria-hidden="true">${icon("bottle")}</div>`;
  const explain = item.why ? `<div class="home-options"><details><summary>Why this?</summary><p>${esc(item.why)}</p></details>${btn("Skip today","hide-forecast",{id:item.id},"home-text")}</div>` :
    context.dismissed.length ? btn("Restore today’s suggestions","restore-forecast",{},"home-text") : "";
  return `<section class="home-hero${art ? " with-art" : ""}" aria-label="Suggested now"><div class="home-copy">
    <span class="home-eyebrow">${icon(item.glyph)}${esc(item.section)}</span>
    <h2>${esc(item.title)}</h2><p>${esc(item.text)}</p><div class="home-actions">${action}${camera}${second}</div>${explain}</div>${art}</section>`;
}
// A meal may predate structured food logging. Keep its original title in that case.
function mealFoods(entry) { return journalFoods(entry); }
const isMealEntry = entry => ["Meal", "Drink"].includes(entry.type) && !entry.formula;
function mealStamp(entry) {
  const occasion = entry.mealPeriod ?? entry.foodLog?.mealPeriod;
  return [occasion, entry.time && clockTime(entry.time)].filter(Boolean).map(esc).join(" · ");
}
function latestMealCard(today) {
  const entries = myEntries();
  const meal = entries.filter(e => isMealEntry(e) && e.date && e.date <= today).sort(recentEntryFirst)[0];
  const log = btn("+ Log entry", "capture", {}, "journal-log");
  const heading = '<div class="meal-section-heading"><h2>Latest meal</h2>' + log + '</div>';
  if (!meal) return heading + '<p class="sub">Your first logged meal will appear here.</p>';
  const id = "meal-" + meal.id;
  if (db.dismissed?.[db.profile]?.[today]?.includes(id)) {
    return heading + btn("Show latest meal", "restore-meal", {id}, "link-btn");
  }
  const symptom = entries.filter(e => e.type === "Symptom" && e.meal === meal.id).sort(recentEntryFirst)[0];
  const check = symptom ? btn("View check-in", "entry", {id:symptom.id}, "meal-check") :
    btn("Add a check-in", "home-symptom", {id:meal.id}, "meal-check");
  const date = meal.date === today ? "" : shortDate(meal.date);
  const meta = [date, mealStamp(meal)].filter(Boolean).join(" · ") || "Today";
  return heading + `<section class="latest-meal-card" aria-label="Latest logged meal">
    <div class="meal-meta"><small>${meta}</small><details class="meal-menu"><summary aria-label="Meal options">⋯</summary>
    <div><p>Your latest saved meal.</p>${btn("Skip today", "hide-forecast", {id}, "link-btn")}</div></details></div>
    ${mealFoods(meal).map((food,i) => btn(icon(meal.type === "Drink" ? "cup" : "utensils") +
      `<span><strong>${esc(food.name)}</strong>${food.amount ? `<small>${esc(food.amount)}</small>` : ""}</span>` + icon("chevron"),
      "food-detail", {id:meal.id,i}, "meal-food")).join("")}
    ${check}</section>`;
}
const homeName = () => journalLabel(db.profiles[db.profile] || storageClient.displayName);
function visibleHome(now = new Date()) {
  const context = homeContext(db, now);
  const suggestion = homeSelection(context, db.homeCards?.[db.profile], localDay(now));
  return {...context, suggestion};
}
function home() {
  const now = new Date();
  const heading = `<h1>${esc(greeting(homeName(), now))}</h1>`;
  if (mobileChat()) {
    const today = localDay(now);
    return `<div class="assistant-home mobile-welcome"><header class="home-heading">${heading}
      <p>What’s on your mind?</p></header>
      <div id="latest-meal" data-day="${today}">${latestMealCard(today)}</div></div>`;
  }
  const context = visibleHome(now);
  const log = btn("+ Log an entry", "capture", {}, "solid home-log");
  const brief = `<div id="home-brief" data-item="${esc(context.suggestion?.id || "")}">${homeHero(context)}</div>`;
  return `<div class="assistant-home"><header class="home-heading">
    <div><p class="home-date">${esc(now.toLocaleDateString("en-US", {weekday:"long",month:"long",day:"numeric"}))}</p>${heading}</div>
    ${log}</header>${brief}</div>`;
}
function panelTrigger(label, panel, cls) {
  return `<button type="button" class="${cls}" data-a="toggle-panel" aria-controls="${panel}" aria-expanded="false">${label}</button>`;
}

function togglePanel(trigger) {
  const panel = document.getElementById(trigger.getAttribute("aria-controls"));
  const open = panel.hidden;
  for (const other of document.querySelectorAll('.journal-day-tools [aria-expanded="true"]')) {
    other.setAttribute("aria-expanded", "false");
    document.getElementById(other.getAttribute("aria-controls")).hidden = true;
  }
  trigger.setAttribute("aria-expanded", String(open));
  panel.hidden = !open;
  const week = panel.querySelector(".date-week");
  if (open && week) week.scrollLeft = week.scrollWidth;
}

function rangeForm(dates) {
  return `<form id="range-form" class="stack"><div class="fields">${field("From", input("start", dates.start, "date", "required"))}${field("Through", input("end", dates.end, "date", "required"))}</div><button class="solid">Apply dates</button></form>`;
}
function journalDates() {
  const dates = myEntries().filter(entry => entry.metric !== "glucose").map(entry => entry.date).filter(Boolean).sort();
  const today = localDay();
  return { start: dates[0] < today ? dates[0] : today, end: dates.at(-1) > today ? dates.at(-1) : today };
}
function journalPage() {
  const entries = page === "entries";
  const records = entries && journalEntryView === "records";
  const browsing = entries && journalEntryView === "browse";
  const entryMetric = entries && !records && !browsing ? journalEntryView : null;
  if (isJournalDay()) return journalDayPage();
  if (!entries && health.metric === "bloating") return bloatingTrendPage();
  const view = entries ? { ...health, metric: entryMetric } : health;
  const ui = { btn, icon, esc };
  const entriesForProfile = myEntries();
  const model = records ? null : timelineModel(entriesForProfile, view, currentLayout());
  if (hosted && model) {
    const profile = db.profile;
    const [first, after] = model.bounds.map(stamp => new Date(stamp).toISOString().slice(0,10));
    void loadTrendFoods(entriesForProfile.filter(e => e.date >= first && e.date < after)).then(changed => {
      if (changed && db.profile === profile && (page === "timeline" || page === "entries")) render();
    });
  }
  const action = browsing ? btn("All entries", "journal-records", {}, "outline") :
    !entries && !view.metric ? chartPicker(model, esc) : "";
  const mealEntries = entryMetric === "meal"
    ? rows(entriesInScope().filter(e => e.type === "Meal").sort(recentEntryFirst)) : undefined;
  const content = records ? journalEntries() : browsing ? entriesBrowse(view, model, ui) :
    timelineView(view, model, ui, { fromEntries: entries, mealEntries });
  return `<div class="health-page journal-surface">
      ${entries ? pageHead("Journal", btn("+ Log entry", "capture", {}, "journal-primary")) : insightsHeader()}
      ${dateControls(action)}
      ${!entries && !view.metric && myEntries().some(bloatingRating) ? btn(icon("trend")+" Bloating check-ins "+icon("chevron"), "check-in-trend", {}, "checkin-link") : ""}
      ${content}
      <div class="compact health-secondary">${entries ? journalDestinations() :
        btn("View entries for this period", "journal-records", {}, "outline")}</div>
    </div>`;
}

function journalDestinations() {
  return [["Browse categories","journal-categories","timeline"],["Connections","connections","attach"],
    ["Trackers","tracker-settings","settings"],["Recipe library","drafts","utensils"]]
    .map(([label,action,glyph])=>btn(icon(glyph)+label,action,{},"journal-destination")).join("");
}

function insightsHeader() {
  return `<header class="rv-heading"><h1>Insights</h1><div class="view-switch" role="group" aria-label="Insights views">${[["insights","For you"],["timeline","Trends"]].map(([id,label])=>
    `<button type="button" data-a="insights-tab" data-page="${id}" aria-pressed="${page===id}">${label}</button>`).join("")}</div></header>`;
}

function dateControls(action = "") {
  const chart = page === "chart";
  const records = page === "entries" && journalEntryView === "records";
  const custom = records ? journalCustomRange : null;
  const period = chart ? range : custom || trendDateRange(health);
  const label = period.start === period.end ? fullHealthDay(period.end) : shortDate(period.start)+" – "+shortDate(period.end);
  const customDates = records ? `<details class="custom-dates"><summary>Custom dates</summary>${rangeForm(period)}</details>` : "";
  return `<div class="journal-day-tools">${panelTrigger(esc(label)+icon("chevron"), "date-panel", "journal-date-link")}${action}</div>
    <section class="inline-panel" id="date-panel" aria-label="Choose dates" hidden>
      ${dateWeek(custom || chart ? period.end : health.date, period.start === period.end)}
      ${chart ? rangeForm(period) : journalPeriodControls(health, {btn,esc,icon}, custom)}
      ${customDates}</section>`;
}

function bloatingTrendPage() {
  const scope = health.checkInRange || trendDateRange(health);
  return `<div class="health-page journal-surface">${insightsHeader()}
    ${btn(icon("back")+" All trends","health-back",{key:"bloating"},"back")}
    ${health.checkInRange ? `<p class="trend-scope">Linked check-ins · ${shortDate(scope.start)} – ${shortDate(scope.end)}</p>` :
      dateControls()}
    ${checkInTrend(myEntries(),scope,health.checkInDay,{btn,esc,shortDate})}</div>`;
}

function trendDateRange(view) {
  if (page === "timeline" && view.metric === "bloating" && view.checkInRange) return {start:view.checkInRange.start,end:view.checkInRange.end};
  const [start, end] = healthBounds(view);
  return { start: new Date(start).toISOString().slice(0, 10), end: new Date(end - 1).toISOString().slice(0, 10) };
}

function entriesScope() {
  return journalCustomRange || trendDateRange(health);
}

function entriesInScope() {
  const { start, end } = entriesScope();
  return myEntries().filter(e => e.date >= start && e.date <= end);
}

function entriesHash() {
  if (journalEntryView !== "records") return "#journal/entries";
  return "#journal/" + (health.period === "day" && !journalCustomRange ? health.date : "records");
}

function restoreEntriesRoute(route) {
  journalEntryView = route === "entries" ? "browse" : "records";
  journalCustomRange = null;
  if (Number.isFinite(Date.parse(route)) && new Date(route).toISOString().slice(0, 10) === route) {
    Object.assign(health, { date: route, period: "day", focus: null });
  }
}

function updateJournalPeriod(change, control, keepPicker = false) {
  const fromPicker = $("#date-panel")?.hidden === false;
  Object.assign(health, change, { focus: null });
  journalCustomRange = null;
  if (page === "entries") history.replaceState(null, "", entriesHash());
  render();
  const trigger = $('[aria-controls="date-panel"]');
  if (fromPicker && keepPicker) togglePanel(trigger);
  const target = fromPicker && !keepPicker ? trigger : $(control);
  target?.focus({ preventScroll: true });
}

function openJournalDay(date) {
  Object.assign(health, { date, period: "day", focus: null, metric:null, checkInRange:null });
  openJournalRecords();
}

function openJournalRecords() {
  journalEntryView = "records";
  journalCustomRange = null;
  filter = "All";
  trackerFilter = "";
  go("entries");
  $("#journal-day-heading")?.focus({ preventScroll: true });
}

function dayAtAGlance(list) {
  const sections = new Map();
  for (const entry of list) {
    const hour = entry.time ? Number(entry.time.split(":")[0]) : NaN;
    const label = !Number.isFinite(hour) ? "Time not recorded" : hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
    if (!sections.has(label)) sections.set(label, []);
    const food = isMealEntry(entry);
    const names = food ? mealFoods(entry).map(f => f.name) : [entry.title];
    const stamp = food ? mealStamp(entry) : [entry.type, entry.time && clockTime(entry.time)].filter(Boolean).map(esc).join(" · ");
    const summary = !food && entrySummary(entry);
    const glyph = food ? (entry.type === "Drink" ? "cup" : "utensils") : "timeline";
    sections.get(label).push(btn(icon(glyph) +
      `<span>${stamp ? `<small>${stamp}</small>` : ""}${names.map(name=>`<strong>${esc(name)}</strong>`).join("")}${summary && summary !== entry.type ? `<small>${esc(summary)}</small>` : ""}</span>` + icon("chevron"),
      "entry", {id:entry.id}, "day-entry"));
  }
  return Array.from(sections, ([label, cards]) =>
    `<section class="day-section"><h3>${esc(label)}</h3>${cards.join("")}</section>`).join("");
}
function journalDayPage() {
  const today = health.date === localDay();
  const dated = entriesInScope();
  const hasEntries = dated.length > 0;
  const category = trackerFilter ? trackerById(trackerFilter)?.name : trackerGroups[filter] || (filter==="note" ? "Notes" : "");
  const filterButton = hasEntries || category ? panelTrigger(
    (category ? esc(category)+" " : '<span class="sr">Filter entries</span>')+icon("settings"), "filter-panel", "day-filter"
  ) : "";
  return `<div class="health-page day-journal journal-surface">
    <header><div class="meal-section-heading"><h1 id="journal-day-heading" tabindex="-1">${today ? "Today" : esc(shortDate(health.date))}</h1>
      ${hasEntries ? btn("+ Log entry", "capture", {}, "journal-primary") : ""}</div>
      ${dateControls(filterButton)}
      ${filterButton ? `<section class="inline-panel" id="filter-panel" aria-label="Filter entries" hidden>${categoryFilters()}</section>` : ""}</header>
    ${journalEntries(true, dated)}
    <div class="desktop-journal-destinations">${journalDestinations()}</div></div>`;
}

function categoryFilters() {
  const groups = { All: "All", ...trackerGroups, note: "Notes" };
  return `<div class="compact" aria-label="Entry categories">${Object.entries(groups).map(([value,label]) =>
    btn(esc(label),"filter",{value},value===filter ? "soft" : "chip").replace("<button ",`<button aria-pressed="${value===filter}" `)).join("")}</div>`;
}

function dateWeek(end, singleDay) {
  const days = calendarDays(shiftHealthPeriod({date:end,period:"day"},-6),end);
  const logged = new Set(myEntries().map(e=>e.date));
  return `<div class="date-week" role="group" aria-label="Recent days">${days.map(date=>{
    const weekday = new Date(date).toLocaleDateString("en-US",{weekday:"short",timeZone:"UTC"});
    return `<button type="button" class="trend-date" data-a="pick-date" data-date="${date}" aria-pressed="${singleDay && date===end}" aria-label="${fullHealthDay(date)}${logged.has(date)?", entries recorded":""}"><small>${weekday}</small><b>${Number(date.slice(-2))}</b><i class="${logged.has(date) ? "logged" : ""}"></i></button>`;
  }).join("")}</div>`;
}

function journalEntries(dayView = false, dated = entriesInScope()) {
  const trackers = journalTrackers(db);
  const oneDay = !journalCustomRange && health.period === "day";
  const list = dated.filter(e =>
    e.metric !== "glucose" &&
    (filter === "All" || entryGroup(e, trackers) === filter) &&
    (!trackerFilter || entryTrackerId(e) === trackerFilter),
  ).sort(recentEntryFirst);
  const days = [...new Set(list.map(e => e.date))];
  const glucose = oneDay && !trackerFilter && ["All", "measurement"].includes(filter)
    ? dated.filter(e => e.metric === "glucose").sort(recentEntryFirst) : [];
  const tools = `<div class="journal-records-toolbar">
    ${btn(icon("back") + " Categories", "journal-categories", {}, "back")}
    </div>
    <h2 id="journal-day-heading" tabindex="-1">${oneDay ? fullHealthDay(health.date) : "All entries"}</h2>`;
  const categories = categoryFilters() + (trackerFilter ? `<div class="compact journal-tools">Showing ${esc(trackers.find(t => t.id === trackerFilter)?.name || "tracker history")} ${btn("Show all entries", "filter", { value: "All" }, "link-btn")}</div>` : "");
  const cards = dayView ? dayAtAGlance(list) : days.map(d =>
    (oneDay ? "" : `<h3 class="entry-date">${btn(shortDate(d) + icon("chevron"), "journal-day", {date:d}, "journal-date-link")}</h3>`) +
    rows(list.filter(e => e.date === d), {showDate:!oneDay})).join("");
  const filtered = filter !== "All" || trackerFilter;
  const empty = filtered ? `<p class="empty">No entries match this filter.</p>${btn("Show all entries","filter",{value:"All"},"link-btn")}` :
    dayView ? `<div class="journal-empty">${icon("book")}<h2>Nothing logged yet</h2><p>Start with a meal, how you felt, a measurement, or a note.</p>${btn("+ Log first entry","capture",{},"journal-primary")}</div>` :
    '<p class="empty">No entries for this period.</p>';
  return `${dayView ? "" : tools}<section class="journal-records">${dayView ? "" : categories}
      ${cards || (glucose.length ? "" : empty)}
      ${glucose.length ? `<details class="journal-readings"><summary>Glucose readings (${glucose.length})</summary>${rows(glucose, { showDate: false })}</details>` : ""}
    </section>`;
}
function currentLayout() {
  return chartLayout(db.timelineLayouts?.[db.profile], db.healthMetrics?.[db.profile]);
}
function changeCharts(key, action, position) {
  const layout = currentLayout();
  const { enabled, metrics } = timelineModel(myEntries(), health, layout);
  if (!Object.hasOwn(metrics, key)) return;
  const index = enabled.indexOf(key);
  const keep = list => list.filter(k => k !== key);
  if (action === "add" || action === "remove") {
    const add = action === "add";
    layout.pinned = add ? [...keep(layout.pinned), key] : keep(layout.pinned);
    layout.hidden = add ? keep(layout.hidden) : [...keep(layout.hidden), key];
    if (add && index < 0) enabled.push(key);
    if (!add && index >= 0) enabled.splice(index, 1);
  } else {
    const to = action === "up" ? index - 1 : action === "down" ? index + 1 : position;
    if (index < 0 || !Number.isInteger(to) || to < 0 || to >= enabled.length || to === index) return;
    enabled.splice(index, 1);
    enabled.splice(to, 0, key);
  }
  layout.order = [...new Set([...enabled, ...layout.order])];
  (db.timelineLayouts ??= {})[db.profile] = layout;
  persist();
  render();
  const grip = document.querySelector(`[data-health-grip="${key}"]`);
  (grip || $("#health-add") || $('[data-a="health-pin"]'))?.focus({ preventScroll: true });
}
function chartHTML() {
  const list = myEntries()
    .filter(
      (e) =>
        e.rows &&
        !e.unmatched?.length &&
        e.date >= range.start &&
        e.date <= range.end,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length)
    return '<p class="empty">No composition estimates in these dates.</p>';
  const start = Date.parse(range.start),
    end = Date.parse(range.end);
  const W =
    window.innerWidth < 681 ? Math.max(246, window.innerWidth - 76) : 600;
  const x = (d) =>
    45 + ((Date.parse(d) - start) / Math.max(86400000, end - start)) * (W - 77);
  const measured = myEntries().filter(
    (e) =>
      e.type === "Measurement" && !e.metric && e.date >= range.start && e.date <= range.end,
  );
  const measures = measured
    .map(
      (e) =>
        '<g class="dot" role="button" tabindex="0" data-a="dot-entry" data-id="' +
        esc(e.id) +
        '" aria-label="' +
        esc(e.title) +
        " " +
        esc(e.value) +
        " " +
        esc(e.unit) +
        '"><rect x="' +
        (x(e.date) - 12) +
        '" y="155" width="24" height="22" fill="transparent"/><path d="M' +
        x(e.date) +
        ' 158l5 6-5 6-5-6z" fill="var(--dim)"/></g>',
    )
    .join("");
  const current =
    list.find((e) => e.id === selectedMealId) ||
    list.find((e) => e.date === selectedDay) ||
    list.at(-1);
  selectedMealId = current.id;
  selectedDay = current.date;
  const selectedX = x(current.date);
  const marks = list
    .map((e) => {
      const score = analyze(e.rows).rank.rank,
        y = 112 - score * 0.85,
        s = myEntries().find((a) => a.meal === e.id);
      return `<g class="dot" role="button" tabindex="0" data-a="point" data-id="${e.id}" aria-label="${shortDate(e.date)}, ${esc(e.title)}, index ${Math.round(score)}"><title>${shortDate(e.date)} · ${esc(e.title)} · ${Math.round(score)}</title><rect x="${x(e.date) - 10}" y="12" width="20" height="140" fill="transparent"/><circle cx="${x(e.date)}" cy="${y}" r="${e.id === current.id ? 7 : 5}" fill="var(--interactive)"/>${s ? `<rect x="${x(e.date) - 4}" y="139" width="8" height="8" role="button" tabindex="0" class="dot" data-a="dot-entry" data-id="${s.id}" aria-label="Open ${esc(s.title)} check-in on ${shortDate(e.date)}" fill="${s.title === "Bloating" ? "var(--action)" : "var(--panel)"}" stroke="var(--action)"/>` : ""}</g>`;
    })
    .join("");
  return `<div class="paper chartbox"><p class="eyebrow">Meal composition · per 100 g</p><h3>Food Inflammation Index</h3><svg class="plot" viewBox="0 0 ${W} 205" role="group" aria-label="Select a meal to inspect the estimate and evening check-in"><rect x="${selectedX - 10}" y="12" height="140" width="20" rx="5" fill="var(--wash)"/>${[0, 50, 100].map((v) => `<line x1="40" x2="${W - 25}" y1="${112 - v * 0.85}" y2="${112 - v * 0.85}" stroke="var(--line)"/><text x="3" y="${116 - v * 0.85}">${v}</text>`).join("")}<text x="3" y="146">PM</text>${marks}${measures}<text x="3" y="168">Lab /</text><text x="3" y="181">other</text><text x="40" y="201">${shortDate(range.start)}</text><text x="${W - 25}" y="201" text-anchor="end">${shortDate(range.end)}</text></svg><div class="chart-legend"><span><i class="legend-dot"></i> Meal score</span><span><i class="legend-dot sym"></i> Bloating</span><span>□ No bloating · blank = no check-in</span><span>◆ Dated measurement</span></div><div class="rule"></div><div class="between"><label class="field">Selected meal<select id="chart-entry">${list.map((e) => '<option value="' + e.id + '" ' + (e.id === current.id ? "selected" : "") + ">" + shortDate(e.date) + " · " + esc(e.title) + "</option>").join("")}</select></label>${btn("Open entry", "entry", { id: current.id }, "link-btn")}</div><div class="compact edit-line">${btn("What happened here?", "view-ask", { id: current.id }, "solid")}</div></div>`;
}
let currentReview = null;
const reviewCache = new Map();
function reviewContext() {
  const report = currentReview?.profileId === db.profile ? currentReview.report : null;
  return { report, esc, icon, shortDate,
    entries: myEntries(), drafts: db.drafts.filter(d => d.p === db.profile) };
}
function reviewFinding(key, context) {
  return context.report?.findings.find(f => f.key === key);
}
function redrawReview() {
  const section = $("#dietitian-review");
  if (!section) return;
  const moreWasOpen = section.querySelector(".rv-more")?.open;
  const context = reviewContext();
  section.innerHTML = reviewFeed(context.report, context);
  if (moreWasOpen && section.querySelector(".rv-more")) section.querySelector(".rv-more").open = true;
}
async function loadDietitianReview(section, profileId) {
  const present = (report) => {
    if (!section.isConnected || profileId !== db.profile) return;
    currentReview = { report, profileId };
    redrawReview();
  };
  if (!hosted) {
    const through = range.end;
    const { cards, since } = collectEvidence(db, profileId, through);
    present({
      since, through, findings: cards,
      highlights: cards.slice(0, 3).map((finding) => finding.key),
    });
    return;
  }
  const cached = reviewCache.get(profileId);
  if (cached) {
    present(cached.report);
    if (Date.now() - cached.loaded < 60000) return;
  }
  try {
    const response = await fetch("/api/insights?profile=" + encodeURIComponent(profileId));
    if (!response.ok) throw Error();
    const {report} = await response.json();
    if (!section.isConnected || profileId !== db.profile) return;
    reviewCache.set(profileId, { report, loaded: Date.now() });
    present(report);
  } catch {
    if (section.isConnected && !cached)
      section.innerHTML = '<p class="rv-empty">The review could not load. <button class="link-btn" data-a="nav" data-page="insights">Try again</button></p>';
  }
}
function insights() {
  return `<div class="review-page journal-surface">${insightsHeader()}
    <section id="dietitian-review" aria-label="Dietitian review"><p class="rv-empty" role="status">Loading your review…</p></section></div>`;
}
function sources(ids, limit = 4) {
  const shown = ids.slice(0, limit);
  return `<div class="sources">${shown
    .map((id) => {
      const e = getEntry(id);
      return e
        ? btn(
            `${shortDate(e.date)} · ${esc(e.title)} · ${clockTime(e.time)}`,
            "entry",
            { id },
            "source",
          )
        : "";
    })
    .join(
      "",
    )}${ids.length > limit ? btn("All " + ids.length + " entries", "all-sources", { ids: ids.join(",") }, "source") : ""}</div>`;
}
function band(name, low, high) {
  return `<div class="range-row"><div class="between"><strong>${esc(name)}</strong><b>${low}–${high}</b></div><div class="bandline"><i style="left:${low}%;width:${high - low}%"></i></div></div>`;
}
function visual(r, i) {
  const d = r.data;
  switch (r.visual) {
    case "scan":
      return `<section class="scan-result"><p class="score-label">Estimated Food Inflammation Index</p><div class="score-item"><span>Your can</span>${band(d.base.name, ...d.base.band)}</div><div class="score-item alternative"><span>One substitute</span>${band(d.alternative.name, ...d.alternative.band)}</div><div class="ends"><span>0 · Lower rank</span><span>100 · Higher rank</span></div><small>Equal weight · 100 g of each</small><details class="scan-sources"><summary>Food references</summary><p>${esc(d.base.reference)} · USDA ${d.base.code}</p><p>${esc(d.alternative.reference)} · USDA ${d.alternative.code}</p></details></section>`;
    case "rank":
      return `<div class="paper"><p class="eyebrow">Estimated Food Inflammation Index</p>${band(d.name, ...d.band)}<div class="ends"><span>0 · Lower rank</span><span>100 · Higher rank</span></div><p class="sub">USDA ${d.code} · Per 100 g</p></div>`;
    case "compare":
      return `<div class="paper"><p class="eyebrow">Composition rank · equal weight</p>${d.rows.map((row) => band(...row)).join("")}</div>`;
    case "oil":
      return `<div class="paper"><p class="eyebrow">Raw points · 4.5 g in each option</p>${d.rows.map(([n, v]) => `<div class="between range-row"><span>${n}</span><b>${v.toFixed(3)}</b></div>`).join("")}</div>`;
    case "plan":
      return `<div class="note"><strong>Care context</strong><p class="sub">${esc(d.detail)}</p></div>`;
    case "gap":
      return `<div class="note">Evidence gap · Keep the question open</div>`;
    case "formula":
      return `<div class="paper scroll-table"><table><thead><tr>${["Setting", "All", "Half", "None", "Unknown"].map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${d.rows.map((row) => `<tr>${row.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    case "adoption":
      return `<div class="paper week-summary"><span>${d.planned} planned variations</span><span>${d.logged} meal${d.logged === 1 ? "" : "s"} eaten</span><span>${d.scored} composition estimates</span></div>`;
    case "drinks":
      return `<div class="paper"><label class="field">Comparison volume<select data-volume="${i}">${[125, 250, 330].map((v) => `<option ${v === d.ml ? "selected" : ""} value="${v}">${v} mL</option>`).join("")}</select></label><div class="between range-row"><span>Juice · sugar</span><b>${d.ml / 10} g</b></div><div class="between"><span>Sparkling water · sugar</span><b>0 g</b></div></div>`;
    case "pattern":
      return `<div class="paper"><p class="eyebrow">Bloating · evenings with a check-in</p>${d.rows.map(([name, b, n, missing]) => `<div class="between range-row"><strong>${esc(name)}</strong><b>${b} of ${n}</b></div><div class="bandline"><i style="left:0;width:${n ? (100 * b) / n : 0}%"></i></div><small>${missing} missing check-in${missing === 1 ? "" : "s"}</small>`).join("")}</div>`;
    default:
      return "";
  }
}
function chatReply(r, i) {
  const builtIn = r.answeredBy === "built-in" && !pendingTurns.has(r.turnId);
  const author = `<span class="agent-mark${builtIn ? "" : " chat-author"}">${chayoteMark}Chow Chow${builtIn ? " · Built-in reply" : ""}</span>`;
  if (activeReply?.turn === r) {
    const status = replyStatus(activeReply);
    return author + '<div class="tool-activity">' + stepsMarkup(r.steps,esc,true) +
      '</div><div class="answer-markdown">' + answerMarkup(r.text) + '</div><small role="status" class="reply-wait"' +
      (status ? "" : " hidden") + '>' + esc(status) + '</small>';
  }
  if (pendingTurns.has(r.turnId)) return author+'<p role="status">' + (r.kind === "mealCapture" ? "Updating your log…" : "Thinking…") + "</p>";
  const draft = r.mealDraft;
  const mealCard = !draft ? "" : r.savedEntryId ? (profileEntry(r.savedEntryId)
    ? btn(getEntry(r.savedEntryId)?.type==="Drink" ? "View saved drink" : "View saved meal", "entry", {id:r.savedEntryId}, "soft") : "<small>Entry removed from Journal.</small>") :
    r.superseded ? "<small>Updated in the next draft.</small>" :
    draft.version === 2 ? (currentFoodTurn(i) ? logCard(draft,i,esc,btn) : (getThread()?.messages.slice(i+1).some(n=>pendingTurns.has(n.turnId)) ? logCard(draft,i,esc,btn,true) : "")) :
    `<section class="paper stack legacy-meal-review"><strong>${esc(draft.title)}</strong><ul>${draft.foods.map(f=>`<li>${esc([f.amount,f.name].filter(Boolean).join(" "))}</li>`).join("")}</ul>
    <small>${esc([draft.date, draft.mealPeriod, draft.time].filter(Boolean).join(" · "))}${draft.portion != null ? " · " + esc(draft.portion) + " serving(s)" : ""}</small>
    ${btn("Save meal", "save-chat-meal", {i}, "solid")}</section>`;
  const retry = r.answerUnavailable ? btn("Try again", "retry-chat-turn", {i}, "soft") : "";
  const actions = r.choices.map((choice, j) => {
    if (choice.act === "visit") return "";
    const label = choice.act === "timeline" ? "Open Trends" : choice.label;
    return btn(esc(label), "choice", { i, j }, j === 0 ? "soft" : "chip");
  }).join("");
  const citations = chatCitations(r.catalogSources, esc, label => btn(label, "citation-sources", { i }, "citation"));
  const entries = r.ids.filter(getEntry);
  const journal = entries.length === 1 ? btn("1 journal entry", "entry", { id: entries[0] }, "citation") :
    entries.length ? btn(`${entries.length} journal entries`, "all-sources", { ids: entries.join(",") }, "citation") : "";
  const passages = r.kind === "knowledge" && r.knowledge?.length ? r.knowledge.map(card=>
    `<p>${esc(card.text)} <a class="citation" href="${esc(guidanceURL(card))}" target="_blank" rel="noopener">${esc(card.title)} · ${esc(card.source?.issuer)}</a></p>`).join("") : "";
  const why = r.knowledge?.length || r.householdReason
    ? btn("Why this?", "answer-guidance", { i }, "link-btn") : "";
  const report = hosted && r.text && !r.example && !r.mealDraft && !r.needsMealDetails
    ? btn("Report this answer", "report-answer", { i }, "link-btn") : "";
  const inflammation = r.inflammationSearch ? `<div class="reply-actions inflammation-actions">${(r.inflammationItems || []).map(item => {
    if (!item.route || !["catalog", "starter"].includes(item.route.type)) return "";
    const href = recipeHash(item.route) + "?section=chart" + (r.inflammationSearch.method && r.inflammationSearch.method !== "fii" ? "&method=" + encodeURIComponent(r.inflammationSearch.method) : "");
    return `<a class="soft" href="${esc(href)}" data-inflammation-link>Chart for ${esc(item.title)}</a>`;
  }).join("")}<a class="soft" href="${esc(inflammationHash(r.inflammationSearch))}" data-inflammation-link>View ${esc(r.inflammationSearch.type)} in Library</a></div>` : "";
  return `${author}${passages || `<div class="answer-markdown">${answerMarkup(r.text)}</div>${citations || journal ? `<div>${citations} ${journal}</div>` : ""}`}${stepsMarkup(r.steps,esc,false,r.ids.length > 0)}${r.notice ? `<small role="status">${esc(r.notice)}</small>` : ""}${r.catalogRecipe && /^[a-z0-9-]{1,180}$/.test(r.catalogRecipe.slug) ? `<a class="soft" href="/library/recipe/${encodeURIComponent(r.catalogRecipe.slug)}" data-catalog-recipe="${esc(r.catalogRecipe.slug)}">Open ${esc(r.catalogRecipe.title)}</a>` : ""}${inflammation}${mealCard}${retry}${visual(r, i)}${r.householdMemory ? `<details class="memory-used"><summary>Household memory shared</summary><p>${esc(r.householdMemory)}</p></details>` : ""}${r.sourceVersions?.some((v, j) => v !== JSON.stringify(getEntry(r.ids[j]))) ? btn("Source edited · Check again", "recheck", { i }, "soft") : ""}${actions ? `<div class="choices">${actions}</div>` : ""}${r.text || passages ? replyToolbar(`data-a="rate-answer" data-i="${i}"`, r, why + report) : ""}`;
}
function sentAttachment(media, index, extra) {
  if (!media) return "";
  const name = esc(media.name);
  if (media.document && /^[A-Za-z0-9+/=]+$/.test(media.document)) {
    return `<div class="attached">${icon("attach")}<a href="data:application/octet-stream;base64,${media.document}" download="${name}">${name}</a></div>`;
  }
  const preview = media.src
    ? btn('<img src="' + esc(media.src) + '" alt="Open attached image">', "attachment-view", extra === undefined ? {i:index} : {i:index,extra}, "image-button")
    : icon("attach");
  return `<div class="attached">${preview}<span>${name}</span></div>`;
}
function chat() {
  const t = getThread();
  if (!t) {
    page = "home";
    return home();
  }
  const details = chatDetails(t);
  const pending = activeReply?.thread === t ? activeReply.turn : null;
  const messages = pending ? [...t.messages,pending] : t.messages;
  const first = messages[0];
  const repeatedTitle = first?.answeredBy === "gemini" && first.q?.startsWith(t.title);
  return `<div class="chat-view">
    ${btn(icon("back") + " " + chatOriginLabel(chatOrigin(t)), "chat-back", {}, "back")}
    <div class="chat-head"><h1${repeatedTitle ? ' class="sr"' : ""}>${repeatedTitle ? "Conversation with Chow Chow" : esc(t.title)}</h1>${details ? `<p class="chat-context">${esc(details)}</p>` : ""}${t.entryId ? btn("Return to chart", "open-chart", {}, "link-btn") : ""}</div>
    <div class="thread">${messages.map((r, i) => `<article class="turn" id="${r === pending ? "pending-reply" : "turn-"+i}"><div class="question">${sentAttachment(r.media, i)}${(r.additionalPhotos || []).map((photo,j)=>sentAttachment(photo,i,j)).join("")}<span class="question-text">${esc(r.q)}</span></div><div class="reply">${chatReply(r,i)}</div></article>`).join("")}</div>
  </div>`;
}
const viewKey = "avocado.view";
const viewOptions = [["auto", "Automatic"], ["mobile", "Mobile"], ["desktop", "Desktop"]];
const narrowViewport = window.matchMedia("(max-width: 680px)");
const phone = navigator.userAgentData?.mobile || /\b(?:iPhone|iPod|Android.+Mobile)\b/.test(navigator.userAgent);
const viewport = $('meta[name="viewport"]');
const deviceViewport = viewport.content;
const root = document.documentElement;
let viewPreference = new URLSearchParams(location.search).get("preview") === "phone" ? "mobile" : "auto";
try {
  const saved = localStorage.getItem(viewKey);
  if (viewOptions.some(([value]) => value === saved)) viewPreference = saved;
} catch { /* The default layout still works without browser storage. */ }

function applyView() {
  const viewportContent = viewPreference === "desktop" ? "width=1024,viewport-fit=cover" : deviceViewport;
  if (viewport.content !== viewportContent) viewport.content = viewportContent;
  const previousLayout = root.dataset.layout;
  root.dataset.layout = viewPreference === "auto"
    ? (phone || narrowViewport.matches ? "mobile" : "desktop")
    : viewPreference;
  if (previousLayout !== root.dataset.layout && db) {
    if ($("#journal-drawer").open) $("#journal-drawer").close();
    if (["home", "chat", "entries"].includes(page)) render();
    else header();
  }
  const viewSelect = $("#journal-view");
  if (viewSelect) viewSelect.value = viewPreference;
}
function setView(preference) {
  viewPreference = preference;
  try { localStorage.setItem(viewKey, preference); } catch { /* Keep this tab's choice. */ }
  applyView();
}
function syncDiscoveryComposer(config) {
  if (page !== "library") return;
  if (discoveryComposerState?.send !== config?.send || discoveryComposerState?.scope !== config?.scope) cancelDictation();
  if (scopedLibraryDraft(config) && discoveryComposerState?.scope !== config.scope) recipeQuestionText = "";
  discoveryComposerState = config;
  renderComposer();
}
// Older WebKit versions need an explicit height for a growing textarea.
function sizeMobileDraft(field) {
  if (CSS.supports("field-sizing", "content")) return;
  if (root.dataset.layout !== "mobile") { field.style.removeProperty("height"); return; }
  field.style.height = "0px";
  field.style.height = field.scrollHeight + "px";
}
const tray = $("#app-tray");
let draftWidth;
const draftWidthObserver = CSS.supports("field-sizing", "content") ? null : new ResizeObserver(([entry]) => {
  if (entry.contentRect.width !== draftWidth) {
    draftWidth = entry.contentRect.width;
    sizeMobileDraft(entry.target);
  }
});
// Keep the composer under the pointer until its button receives the tap.
tray.addEventListener("mousedown", event => {
  if (root.dataset.layout === "mobile" && document.activeElement?.id === "question" &&
      event.target.closest("#compose button")) event.preventDefault();
});
document.addEventListener("focusin", event => {
  if (event.target.id === "question") event.target.form.setAttribute("data-editing", "");
});
document.addEventListener("focusout", event => {
  const form = event.target.closest("#compose");
  if (form && !form.contains(event.relatedTarget)) form.removeAttribute("data-editing");
});
const trayObserver = new ResizeObserver(([entry]) => {
  root.style.setProperty("--app-tray-height", entry.target.offsetHeight + "px");
});
trayObserver.observe(tray);
// Some phone keyboards shrink only the visual viewport. Keep the Library bar within it.
if (window.visualViewport) {
  const viewport = window.visualViewport;
  const updateVisibleHeight = () => {
    const obscured = viewport.scale === 1 ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    root.style.setProperty("--keyboard-inset", obscured + "px");
    if (viewport.scale === 1) root.style.setProperty("--library-visible-height", viewport.height + "px");
    else root.style.removeProperty("--library-visible-height");
  };
  viewport.addEventListener("resize", updateVisibleHeight);
  viewport.addEventListener("scroll", updateVisibleHeight);
  updateVisibleHeight();
}
narrowViewport.addEventListener("change", applyView);
applyView();
let libraryAssistant;
let recipeOrigin;
let activeRecipeHash = "";
const recipeBackLabels = {
  home: "Back to Home", insights: "Back to Insights", entries: "Back to Journal",
  timeline: "Back to Trends", chart: "Back to Trends", chat: "Back to conversation",
};
function captureRecipeOrigin(restoreSheet) {
  const focus = document.activeElement;
  return {
    page, scroll: window.scrollY, voiceText,
    sheet: restoreSheet && sheetState, stack: restoreSheet ? [...sheetStack] : [],
    sheetScroll: $("#sheet").scrollTop, moreInsights: $(".rv-more")?.open,
    action: focus?.dataset.a, id: focus?.dataset.id, key: focus?.dataset.key,
  };
}
function openRecipePage(recipe, { replace = false, section = "", method, restoreSheet = true } = {}) {
  if (page !== "library") recipeOrigin = captureRecipeOrigin(restoreSheet);
  const hash = recipeHash(recipe) + (section === "chart" ? "?section=chart" + (method && method !== "fii" ? "&method=" + encodeURIComponent(method) : "") : "");
  if (location.hash !== hash) {
    const update = replace ? "replaceState" : "pushState";
    history[update]({ recipeBack: !replace || history.state?.recipeBack || false, section }, "", hash);
  }
  displayRecipeLocation();
}
function displayRecipeLocation() {
  const recipe = recipeAt(location.hash);
  const search = inflammationAt(location.hash);
  if (search && !activeRecipeHash) {
    if (page !== "library") go("library", {keepRecipe: true});
    libraryAssistant?.openInflammation(search);
    return;
  }
  if (recipe) {
    if (page !== "library") {
      recipeOrigin ||= captureRecipeOrigin(true);
      go("library", { keepRecipe: true });
    }
    activeRecipeHash = location.hash;
    libraryAssistant?.showRecipe(recipe, {
      section: recipe.section || history.state?.section,
      method: recipe.method,
      backLabel: recipeBackLabels[recipeOrigin?.page],
    });
    return;
  }
  if (!activeRecipeHash || page !== "library") return;
  activeRecipeHash = "";
  const origin = recipeOrigin;
  if (!origin) {
    const journalRoute = location.hash.match(journalEntriesRoute);
    if (location.hash === "#journal") { openJournalDay(localDay()); return; }
    const destination = journalTrendsRoutes.includes(location.hash) ? "timeline" :
      journalRoute ? "entries" :
      location.hash === "#insights" ? "insights" : null;
    if (journalRoute) restoreEntriesRoute(journalRoute[1]);
    if (destination) go(destination, { keepTrendView: true });
    else {
      libraryAssistant?.closeRecipe();
      if (search) libraryAssistant?.openInflammation(search);
    }
    return;
  }
  go(origin.page, { keepTrendView: true, scroll: origin.scroll });
  voiceText = origin.voiceText;
  renderComposer();
  if (origin.moreInsights && $(".rv-more")) $(".rv-more").open = true;
  if (origin.sheet) {
    showSheet(origin.sheet.kind, origin.sheet.data);
    sheetStack = origin.stack;
    $("#sheet").scrollTop = origin.sheetScroll;
  }
  const scope = origin.sheet ? $("#sheet") : $("#main");
  const focus = [...scope.querySelectorAll("[data-a]")].find(el =>
    el.dataset.a === origin.action && el.dataset.id === origin.id && el.dataset.key === origin.key);
  focus?.focus({ preventScroll: true });
}
function closeRecipePage() {
  if (history.state?.recipeBack) history.back();
  else {
    history.replaceState(null, "", "#library");
    displayRecipeLocation();
  }
}
window.addEventListener("hashchange", () => {
  if (db && location.hash !== activeRecipeHash) displayRecipeLocation();
});

function openInflammationPage(search) {
  if (!search) return;
  const hash = inflammationHash(search);
  if (activeRecipeHash) {
    activeRecipeHash = "";
    recipeOrigin = null;
    libraryAssistant?.closeRecipe(false);
  }
  if (location.hash !== hash) history.pushState(null, "", hash);
  displayRecipeLocation();
}

async function renderLibrary(snapshotFile) {
  const profileId = db.profile;
  const area = $("#main");
  if (area.firstElementChild?.id === "chow-chow-recipe-workspace" &&
      area.firstElementChild.dataset.profile === profileId) return;
  discoveryComposerState = null;
  area.innerHTML = '<section id="chow-chow-recipe-workspace" aria-label="Recipe library"><div class="av-body" data-main></div><div class="av-announce" aria-live="polite"></div><dialog class="nutrient-map" aria-labelledby="nutrient-map-heading"></dialog></section>';
  const workspace = area.firstElementChild;
  workspace.dataset.profile = profileId;
  libraryAssistant=null;
  let starters,catalog;
  if(hosted){
    workspace.querySelector('[data-main]').textContent="Opening your recipe library…";
    try{const response=await fetch('/api/library/starters');if(!response.ok)throw Error();[starters,catalog]=await Promise.all([response.json(),fetch('/api/library/catalog?paged=1').then(r=>{if(!r.ok)throw Error();return r.json();}),loadChartReference()]);}
    catch{
      if(workspace.isConnected){workspace.querySelector('[data-main]').innerHTML='<p>Library could not connect to the database.</p><button data-a="retry-library">Retry</button>';}
      return;
    }
    if(!workspace.isConnected)return;
  }
  libraryAssistant = mountLibrary(workspace, {
    starters,catalog,profile:profileId,journalKey:storageClient.journalKey,
    libraryTurnAction(action, turn, button) {
      if (action === "sources") showCitationSources(turn.sources);
      if (action === "guidance") showSheet("why-answer", turn);
      if (action === "report") openAnswerReport("library", turn);
      if (action === "rate") rateAnswer(turn.reply || turn, button);
    },
    discoveryComposer(config) {
      if (workspace.isConnected) syncDiscoveryComposer(config);
    },
    focusDiscoveryComposer(prompt) {
      const question = $("#compose[data-discovery] textarea");
      if (!question) return;
      if (prompt) {
        setLibraryComposerText(prompt);
        question.value = prompt;
      }
      question.focus({ preventScroll: true });
    },
    clearDiscoveryComposer() {
      cancelDictation();
      attachmentController?.abort();
      discoveryText = "";
      discoveryMedia = null;
      renderComposer();
    },
    discoveryHistory: {
      thread: discoverThread(db, profileId, discoveryThreadId),
      id: uid,
      select(id) {
        if (db.profile !== profileId) return;
        discoveryThreadId = id;
        rememberTab();
      },
      record(id, message, search) {
        const saved = recordDiscoverTurn(db, profileId, id, message, search);
        if (saved) persist();
        return saved;
      },
      ready() {
        if (!storageClient.revision && storageClient.synced) persist();
        return storageClient.flush();
      },
    },
    recipes: personalRecipes().map(draft => libraryRecipe(draft, foodName)),
    meals: () => myEntries().filter(e => e.type === "Meal" && (e.recipeSnapshot || e.rows?.length)).slice().reverse().map(e => libraryMeal(e, foodName)),
    recipe(id) {
      const draft = currentDraft(id);
      return draft && libraryRecipe(draft, foodName);
    },
    openRecipe: openRecipePage,
    openInflammation: openInflammationPage,
    closeRecipe: closeRecipePage,
    setCookingStep(id, step) {
      const draft = currentDraft(id);
      if (!draft) return;
      for (const other of personalRecipes()) delete other.step;
      if (db.homeCards) delete db.homeCards[profileId];
      draft.step = step;
      draft.touchedAt = Date.now();
      persist();
    },
    reviewMeal(id) {
      if (!currentDraft(id)) return;
      buildLog({ draftId: id });
      showSheet("log");
    },
    reviewIngredients(id) {
      if (currentDraft(id)) showSheet("home-ingredients", { id });
    },
    reviewLoggedIngredients(id) { editLoggedComposition(id); },
    onlineRecipes: hosted,
    preferences: db.libraryPreferences?.[profileId] || {},
    readPhoto: file => imagePreview(file, hosted ? 1280 : 540),
    readSnapshot: hosted ? async image => {
      const response = await fetch("/api/library/snapshot", {method:"POST", headers:{"content-type":"application/json"},
        body:JSON.stringify({image}), signal:AbortSignal.timeout(95000)});
      if (!response.ok) throw Error("Could not read the photo.");
      return response.json();
    } : null,
    savePreferences(value) {
      (db.libraryPreferences ||= {})[profileId] = value;
      persist();
    },
    saveRecipe(recipe) { storeLibraryRecipe(db, recipe); persist(); },
    logMeal(recipe, portion, meal, nutrition) {
      const draft = currentDraft(recipe.id);
      if (draft) delete draft.step;
      addRecord({
        ...libraryMealRecord(recipe, portion, meal),
        ...(draft ? { draftId: draft.id, notes: draft.kitchen || "" } : {}),
        ...(nutrition ? { nutritionSnapshot: nutrition } : {}),
      }, "Meal saved to Journal");
      openJournalDay(localDay());
    },
    ask(question, recipe) {
      const ingredients = recipe?.ingredients.map(i => [i.amount,i.unit,i.name].filter(Boolean).join(" ")).join(", ");
      const recipeInfo = recipe ? `\n${recipe.title} (${recipe.yield} servings)\n${ingredients}` : "";
      stageQuestion(question, "recipeQuestion", {}, recipe?.title || "Recipe question", recipeInfo);
    },
  });
  if (snapshotFile) libraryAssistant.openSnapshot(snapshotFile);
  else if (recipeAt(location.hash) || inflammationAt(location.hash)) displayRecipeLocation();
}
function render(snapshotFile) {
  tray.hidden = false;
  header();
  if (page === "library") renderLibrary(snapshotFile);
  else $("#main").innerHTML = (
    {
      home, timeline: journalPage, entries: journalPage, insights, chat,
      chart: () => pageHead("Meal composition") + dateControls() + chartHTML(),
    }[page] || home
  )();
  renderComposer();
  const review = $("#dietitian-review");
  if (review) void loadDietitianReview(review, db.profile);
}

let workMeal = null,
  logDraft = null;
const field = (label, content, wide = false) =>
  `<label class="field ${wide ? "wide-field" : ""}">${label}${content}</label>`;
const input = (name, value, type = "text", extra = "") =>
  `<input name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;
const select = (name, values, value) =>
  `<select name="${name}">${values.map((x) => `<option ${String(x) === String(value) ? "selected" : ""} value="${esc(x)}">${esc(x)}</option>`).join("")}</select>`;

const profileEntry = id => myEntries().find(e => e.id === id);
const trackerById = id => journalTrackers(db).find(tracker => tracker.id === id);
const foodName = code => foodsByCode.get(code)?.name || String(code);
const nowTime = () => new Date().toTimeString().slice(0, 5);
const captureDay = () => isJournalDay() ? health.date : localDay();
const datedEntry = (entry, lab = false) => {
  const date = entry?.date ?? (lab ? "" : captureDay());
  const time = entry?.time ?? (lab ? "" : nowTime());
  return `<div class="fields">${field(lab ? "Collection date" : "Date", input("date", date, "date", "required"))}${field(lab ? "Collection time (optional)" : "Time", input("time", time, "time", lab ? "" : "required"))}</div>`;
};
const noteField = (notes = "", label = "Notes") =>
  field(label, `<textarea name="notes" maxlength="2000">${esc(notes)}</textarea>`);
const choices = (name, options, selected) =>
  `<select name="${name}">${Object.entries(options).map(([value, label]) =>
    `<option value="${esc(value)}" ${selected === value ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;

function captureChoices() {
  const trackers = journalTrackers(db);
  const pins = (db.trackerPins?.[db.profile] || []).filter(id => trackers.some(t => t.id === id));
  const recent = [...new Set(myEntries().slice().sort((a, b) =>
    (b.recordedAt || 0) - (a.recordedAt || 0) || (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")))
    .map(entryTrackerId))].filter(id => !pins.includes(id) && trackers.some(t => t.id === id)).slice(0, 4);
  const buttons = list => list.map(t =>
    btn(esc(t.name), "log-tracker", { id: t.id }, "outline")).join("");
  const groups = Object.entries(trackerGroups).map(([group, label]) => ({
    label, choices: buttons(trackers.filter(t => t.group === group && !pins.includes(t.id) && !recent.includes(t.id))),
  })).filter(group => group.choices);
  return `<div class="stack tracker-picker">
    ${hosted ? `<div class="compact">${btn("Log a meal","new-meal",{},"solid")}${btn("Log a drink","drink-log",{},"outline")}</div>` : ""}
    ${pins.length ? `<section><h3>Pinned</h3><div class="compact">${buttons(pins.map(trackerById))}</div></section>` : ""}
    ${recent.length ? `<section><h3>Recent</h3><div class="compact">${buttons(recent.map(trackerById))}</div></section>` : ""}
    ${groups.map(({ label, choices }) => `<section><h3>${label}</h3><div class="compact">${choices}</div></section>`).join("")}
    <div class="compact">${!pins.includes("note") && !recent.includes("note") ? buttons([trackerById("note")]) : ""}
      ${hosted ? "" : btn("Other beverage", "drink-log", {}, "outline")}${btn("Recipe library", "drafts", {}, "outline")}${btn("Create a tracker", "tracker-editor", {}, "outline")}</div>
  </div>`;
}

function trackerSettings() {
  const pins = db.trackerPins?.[db.profile] || [];
  return `<div class="stack">${btn("Create a tracker", "tracker-editor", {}, "solid")}
    <div class="list">${journalTrackers(db).map(tracker => `<div class="journal-list-row">
      <strong>${esc(tracker.name)}</strong><div class="compact">
        ${btn("History", "tracker-history", { id: tracker.id }, "link-btn")}
        ${btn(pins.includes(tracker.id) ? "Unpin" : "Pin", "tracker-pin", { id: tracker.id }, "link-btn")}
        ${tracker.p ? btn("Edit", "tracker-editor", { id: tracker.id }, "link-btn") : ""}
      </div></div>`).join("")}</div></div>`;
}

function formRows(kind, rows, draw, addLabel) {
  return `<div data-form-rows="${kind}" class="stack">
    <div class="stack" data-row-list>${(rows.length ? rows : [{}]).map(draw).join("")}</div>
    <template>${draw({})}</template>
    <button class="outline" type="button" data-add-form-row>${addLabel}</button>
  </div>`;
}

const removableRow = (label, fields) => `<fieldset data-form-row class="journal-fields"><legend>${label}</legend>
  <div class="fields">${fields}</div><button class="link-btn" type="button" data-remove-form-row>Remove</button>
</fieldset>`;

function trackerFieldRow(row) {
  return removableRow("Field",
    input("field-id", row.id, "hidden") +
    field("Field name", input("field-label", row.label, "text", 'required maxlength="60"')) +
    field("Field type", choices("field-kind", fieldKinds, row.kind || "number")) +
    `<div data-field-config="number" ${!row.kind || row.kind === "number" ? "" : "hidden"}>${
      field("Unit (optional)", input("field-unit", row.unit, "text", 'maxlength="24"'))}</div>
    <div data-field-config="choice" ${row.kind === "choice" ? "" : "hidden"}>${
      field("Choices, separated by commas", input("field-options", row.options?.join(", "), "text", 'maxlength="300"'))}</div>` +
    `<label class="journal-check"><input type="checkbox" name="field-repeat" ${row.repeat ? "checked" : ""}> Prefill next time</label>
    <label class="journal-check"><input type="checkbox" name="field-optional" ${row.optional ? "checked" : ""}> Optional field</label>`);
}

function trackerEditor(tracker) {
  return `<form class="stack" id="tracker-editor-form">
    ${field("Tracker name", input("name", tracker?.name, "text", 'required maxlength="60"'))}
    ${field("Group", choices("group", trackerGroups, tracker?.group || "activity"))}
    ${formRows("fields", tracker?.fields || [], trackerFieldRow, "Add a field")}
    <p class="form-error" role="alert" hidden></p><button class="solid">Save tracker</button>
  </form>`;
}

function valueField(spec, value) {
  const label = spec.label + (spec.unit ? " (" + spec.unit + ")" : "") + (spec.optional ? " (optional)" : "");
  const required = spec.optional ? "" : "required";
  const name = "value-" + spec.id;
  if (["rating", "choice"].includes(spec.kind)) {
    const options = spec.kind === "rating" ? ["1", "2", "3", "4", "5"] : spec.options;
    return field(label, `<select name="${name}" ${required}><option value="">Choose</option>${options.map(option =>
      `<option value="${esc(option)}" ${String(value) === option ? "selected" : ""}>${esc(option)}</option>`).join("")}</select>`);
  }
  const numeric = spec.kind === "number" || spec.kind === "duration";
  const limits = [spec.min == null ? "" : `min="${spec.min}"`, spec.max == null ? "" : `max="${spec.max}"`].join(" ");
  return field(label, input(name, value, numeric ? "number" : "text",
    numeric ? `${required} ${limits} step="any" inputmode="decimal"` : `${required} maxlength="160"`));
}

function labRow(row) {
  return removableRow("Result",
    field("Test name", input("lab-name", row.name, "text", 'required maxlength="100"')) +
    field("Result", input("lab-value", row.value, "text", 'required maxlength="100" placeholder="<5 or Negative"')) +
    field("Unit (if applicable)", input("lab-unit", row.unit, "text", 'maxlength="24"')));
}

function trackerForm({ tracker, entry, repeat, previous }) {
  const editing = entry && !repeat;
  const lab = tracker.id === "lab", note = tracker.id === "note";
  const fields = editing && entry.trackerValues ? entry.trackerValues : tracker.fields;
  const values = editing ? Object.fromEntries(trackerFields({ ...tracker, fields }, entry).map(({ id, value }) => [id, value])) :
    repeatValues(tracker, entry || previous);
  const labRows = editing ? (entry.labResults || [{ name: entry.title, value: entry.value, unit: entry.unit }]) : repeatLab(entry);
  return `<form class="stack" id="tracker-log-form">
    ${lab || note ? field(lab ? "Panel name (optional)" : "Title (optional)",
      input("name", lab && !entry?.labResults ? "" : entry?.title, "text", 'maxlength="100"')) : ""}
    ${datedEntry(editing ? entry : null, lab)}
    ${lab ? formRows("lab", labRows, labRow, "Add a test result") : fields.map(spec => valueField(spec, values[spec.id])).join("")}
    ${lab ? `${field("Lab report (optional)", '<input id="lab-report-file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png">')}
      <p data-lab-report-name role="status">${editing && entry.labReport ? esc(entry.labReport.name) : ""}</p>
      ${editing && entry.labReport ? '<label class="journal-check"><input type="checkbox" name="removeReport"> Remove saved report</label>' : ""}` : ""}
    ${note ? field("Note", `<textarea name="notes" required maxlength="2000">${esc(editing ? entry.notes : "")}</textarea>`) : noteField(editing ? entry.notes : "")}
    <p class="form-error" role="alert" hidden></p><button class="solid" type="submit">${editing ? "Save changes" : "Save entry"}</button>
  </form>`;
}

function readRows(form, kind, read) {
  return Array.from(form.querySelectorAll(`[data-form-rows="${kind}"] [data-row-list] > [data-form-row]`), row =>
    read(name => row.querySelector(`[name="${name}"]`)?.value, name => row.querySelector(`[name="${name}"]`)?.checked));
}

function formError(form, message) {
  const status = form.querySelector(".form-error");
  status.hidden = false;
  status.textContent = message;
}

function ingredientRow(row) {
  return removableRow("Ingredient",
    field("Ingredient name", input("ingredient-name", row.name, "text", 'maxlength="100" list="recipe-foods"')) +
    field("Amount", input("ingredient-amount", row.amount, "number", 'min="0.001" step="any" inputmode="decimal"')) +
    field("Unit", input("ingredient-unit", row.unit, "text", 'maxlength="24" placeholder="g, cup, tbsp…"')));
}

function recipeIngredients(ingredients) {
  return formRows("ingredients", ingredients, ingredientRow, "Add an ingredient") + '<datalist id="recipe-foods"></datalist>';
}

function readIngredients(form, prior) {
  const rows = readRows(form, "ingredients", get => ({
    name: get("ingredient-name"), amount: get("ingredient-amount"), unit: get("ingredient-unit"),
  }));
  return ingredientsFromForm(rows, prior, name => [...foodsByCode.values()].find(food =>
    food.name.toLowerCase() === name.toLowerCase())?.code);
}

function recipeEditor(draft, entry) {
  const recipe = draft ? recipeSnapshot(draft, foodName) : entry ? recipeFromEntry(entry, foodName) : null;
  return `<form id="new-recipe-form" class="stack">
    ${field("Recipe name", input("name", recipe?.name, "text", 'required maxlength="100"'))}
    ${field("Servings this recipe makes", input("yield", recipe?.yield ?? 1, "number", 'required min="0.01" max="1000" step="any" inputmode="decimal"'))}
    <p class="sub">Enter ingredient amounts for the whole recipe.</p>
    ${recipeIngredients(recipe?.ingredients || [])}
    ${field("Cooking steps (optional)", `<textarea name="steps" rows="3" maxlength="3000" placeholder="One step per line">${esc(draft?.steps?.join("\n"))}</textarea>`)}
    <p class="form-error" role="alert" hidden></p><button class="solid">Save recipe</button>
  </form>`;
}

const personalRecipes = () => db.drafts.filter(draft => draft.p === db.profile);

function mealPicker() {
  const recipes = personalRecipes();
  const recent = myEntries().filter(entry => entry.type === "Meal" && !entry.formula).sort(recentEntryFirst);
  const titles = new Set();
  const unique = recent.filter(entry => {
    const title = entry.title.trim().toLowerCase();
    if (titles.has(title)) return false;
    titles.add(title);
    return true;
  }).slice(0, 5);
  return `<div class="stack">${btn("Enter a meal or food", "new-meal", {}, "solid")}
    ${recipes.length ? `<section><h3>Saved recipes</h3><div class="list">${recipes.map(draft =>
      btn(`<span><strong>${esc(draft.recipe)}</strong></span><span class="end">${icon("chevron")}</span>`,
        "review-draft", { id: draft.id }, "row")).join("")}</div></section>` : ""}
    ${unique.length ? `<section><h3>Recent meals and foods</h3><div class="list entry-list">${unique.map(entry =>
      btn(`<span class="swatch picker-meal-icon">${icon("utensils")}</span><span><strong>${esc(entry.title)}</strong><small>${shortDate(entry.date)}</small></span><span class="end">${icon("chevron")}</span>`,
        "log-again", { id: entry.id }, "row meal-tile")).join("")}</div></section>` : ""}
    ${btn("Recipe library", "drafts", {}, "outline")}</div>`;
}
function showSheet(kind, data = {}, nested = false) {
  cancelDictation();
  if (!nested) sheetStack = [];
  else if (sheetState) sheetStack.push(sheetState);
  sheetState = { kind, data };
  drawSheet();
  if (!$("#sheet").open) $("#sheet").showModal();
  else if (nested) $("#modal-title").focus({ preventScroll: true });
  $("#sheet").scrollTop = 0;
}
function showCitationSources(raw) {
  const sources = citationSources(raw);
  if (sources.length) showSheet("citation-sources", { sources });
}
function rateAnswer(reply, button) {
  if (!reply) return;
  const value = button.dataset.rating;
  if (reply.rating === value) delete reply.rating;
  else reply.rating = value;
  // A recipe reply can appear in both the Library transcript and the composer note.
  const toolbar = button.closest(".reply-toolbar");
  const id = toolbar.dataset.replyId;
  const controls = id ? document.querySelectorAll(`[data-reply-id="${CSS.escape(id)}"] [data-rating]`) :
    toolbar.querySelectorAll("[data-rating]");
  for (const control of controls) {
    control.setAttribute("aria-pressed", String(control.dataset.rating === reply.rating));
  }
  persist();
}
function openAnswerReport(surface, reply) {
  showSheet("answer-report", {
    surface, id: crypto.randomUUID(), question: reply.question || "", answer: reply.text,
  });
}
function closeSheet() {
  if ($("#sheet").open) $("#sheet").close();
  sheetStack = [];
  sheetState = null;
}
function sheetBack() {
  if (sheetStack.length) {
    sheetState = sheetStack.pop();
    drawSheet();
    $("#modal-title").focus({ preventScroll: true });
    $("#sheet").scrollTop = 0;
  } else closeSheet();
}
function startCase(id, question) {
  const s = situations.find((x) => x[0] === id);
  if (!s || (id === "een" && !hasProfile(db, "leo"))) return;
  const prompts = {
    shop: "What’s the inflammation index of this chickpea can?",
    oil: "Olive oil or canola for tonight’s bowl?",
    log: "Help me log what I ate.",
    family: "How can we adapt our usual meals?",
    drinks: "How do these two drinks compare?",
    een: "Check the formula packed for school.",
    pattern: "Will this food affect me?",
  };
  const p = db.profile;
  stageQuestion(question || prompts[id], id, { p }, "Sample question · " + profileName(p));
}
const returnedOptions = ["Full bottle", "About half", "Empty bottle", "Not sure"];
const currentDraft = id => db.drafts.find(d => d.id === id && d.p === db.profile);
function buildLog(data = {}) {
  const draft = currentDraft(data.draftId);
  const prior = data.entryId ? profileEntry(data.entryId) : null;
  const snapshot = draft ? recipeSnapshot(draft, foodName) :
    prior?.recipeSnapshot || (prior?.rows ? recipeFromEntry(prior, foodName) : null);
  if (draft?.kitchen && snapshot) snapshot.needsConfirmation = true;
  const rows =
    draft?.rows ||
    prior?.rows?.map(([food, g]) => [food, g / Number(prior.portion || 1)]) ||
    bowl();
  const media =
    !data.suggested &&
    !draft &&
    getThread()?.messages.findLast(
      (m) =>
        m.media?.src &&
        m.media.sample !== "label" &&
        !m.media.capture &&
        !m.media.src.startsWith("data:image/svg"),
    )?.media;
  const custom = media && media.src !== hero;
  logDraft = {
    title:
      draft?.recipe ||
      prior?.title ||
      (data.suggested ? "" : custom ? "My meal" : "Chickpea bowl"),
    rows,
    portion: String(prior?.portion ?? 1),
    before: media || null,
    after: null,
    date: captureDay(),
    time: new Date().toTimeString().slice(0, 5),
    drink: !data.suggested ? "Water" : "None",
    notes: draft?.kitchen || "",
    draftId: draft?.id || null,
    snapshot,
    recipeKnown: data.suggested
      ? Boolean(prior?.rows)
      : !custom && (!draft || (!!draft.rows && !draft.kitchen)),
  };
}
function mealForm() {
  const d = logDraft;
  const portionRows = d.snapshot ? recipePortion(d.snapshot, Number(d.portion)) :
    d.recipeKnown ? d.rows.map(([code, grams]) => [code, grams * Number(d.portion)]) : null;
  return `<form id="logmeal" class="stack">
    <div class="fields">${field("Meal", input("title", d.title, "text", 'required maxlength="100"'), true)}
      ${field("Date", input("date", d.date, "date", "required"))}${field("Time", input("time", d.time, "time", "required"))}
      ${field("Servings eaten", input("portion", d.portion, "number", 'required min="0" max="100" step="any" inputmode="decimal"'))}
      ${field("Beverage", select("drink", ["Water", "Sparkling water", "Juice", "Formula", "Other", "None"], d.drink))}
    </div>
    ${d.snapshot ? `<details class="history-card"><summary>Ingredients for this meal</summary><div class="stack">
      <p class="sub">Enter amounts for the whole recipe. Changes here apply to this meal.</p>
      ${field("Servings this recipe makes", input("yield", d.snapshot.yield, "number", 'required min="0.01" max="1000" step="any" inputmode="decimal"'))}
      ${recipeIngredients(d.snapshot.ingredients)}
      <label class="journal-check"><input type="checkbox" name="saveVariation"> Save these ingredients as a new recipe version</label>
    </div></details>` : ""}
    ${d.snapshot?.needsConfirmation ? '<label class="journal-check"><input type="checkbox" name="confirmIngredients"> The ingredients above include any changes for this meal</label>' : ""}
    <div class="paper"><p class="eyebrow">Estimated meal energy</p><strong id="kcal">${mealEnergy(portionRows)}</strong><p class="tiny">Based on the matched meal and portion. Drinks can be logged separately.</p></div>
    <div class="fields">${["before", "after"].map(k => field(k === "before" ? "Before eating" : "After eating",
      `<span data-photo-preview="${k}">${d[k] ? `<img class="thumb" src="${esc(d[k].src)}" alt="${k} photo">` : ""}</span><input type="file" accept="image/*" data-meal-photo="${k}">`)).join("")}</div>
    ${noteField(d.notes, "Notes or barriers")}<p class="form-error" role="alert" hidden></p>
    <button class="solid" type="submit">Save eaten meal</button>
  </form>`;
}

function mealEnergy(rows) {
  if (!rows?.length || !rows.some(([, grams]) => grams > 0)) return "Recipe amounts needed";
  return Math.round(analyze(rows).result.nutrients.energy[0]) + " kcal";
}

function mealRecipe(form, data) {
  if (!logDraft.snapshot) return null;
  const ingredients = readIngredients(form, logDraft.snapshot.ingredients);
  const yieldCount = Number(data.yield);
  return {
    ...logDraft.snapshot,
    yield: yieldCount,
    ingredients,
    customized: Boolean(logDraft.snapshot.customized || yieldCount !== logDraft.snapshot.yield ||
      JSON.stringify(ingredients) !== JSON.stringify(logDraft.snapshot.ingredients)),
    needsConfirmation: Boolean(logDraft.snapshot.needsConfirmation && !data.confirmIngredients),
  };
}

function chosenMealRows(snapshot, portion, title) {
  if (snapshot) return snapshot.needsConfirmation ? null : recipePortion(snapshot, portion);
  if (!logDraft.recipeKnown || !portion || title.trim() !== logDraft.title) return null;
  return logDraft.rows.map(([code, grams]) => [code, grams * portion]);
}

function saveRecipeVersion(previous, { name, yield: servings, ingredients, steps }) {
  const draft = previous || { id: uid(), p: db.profile };
  const recipeVersion = (draft.recipeVersion || (previous ? 1 : 0)) + 1;
  Object.assign(draft, { recipe: name, recipeVersion, ingredients, yield: servings, steps, touchedAt: Date.now() });
  draft.rows = recipePortion({ ingredients, yield: servings }, 1);
  if (!previous) db.drafts.unshift(draft);
  return draft;
}
function currentFoodTurn(index) {
  const t=getThread(), turn=t?.messages[index];
  if (t?.p!==db.profile || !turn?.mealDraft || turn.savedEntryId || turn.superseded ||
      t.messages.slice(index+1).some(r=>r.kind==="mealCapture" && !r.savedEntryId)) return null;
  return turn;
}

function startFoodLog(type, entry=null, editing=false) {
  let log=null;
  if (entry) {
    log=structuredClone(entry.foodLog || {version:2,type:entry.type,title:entry.title,
      foods:entry.reportedFoods?.length ? entry.reportedFoods.map(f=>({...f,known:true})) :
        [{name:entry.title,amount:entry.ml ? entry.ml+" mL" : "",known:true}]});
    if (!editing) {
      delete log.mealPeriod;
      delete log.servingPhotoId;
      delete log.quantityCheck;
      delete log.awaitingLeftoverConfirmation;
      delete log.beforeEating;
      log.foods=log.foods.map(({photoWeight,servingEstimateGrams,scaleGrams,eatenGrams,eatenSource,leftGrams,remainingPercent,...food})=>food);
    }
    Object.assign(log,{logId:uid(),asked:0,date:editing ? entry.date : captureDay(),time:editing ? entry.time : "",
      mealPeriod:editing ? (entry.mealPeriod ?? log.mealPeriod ?? "") : "",
      repeatName:editing ? "" : entry.title,repeatId:editing ? "" : entry.id,
      editingEntryId:editing ? entry.id : null,keepRecipe:false});
  }
  const text=editing ? "What would you like to change?" : entry ? "Same ingredients and amount this time, or did anything change?" :
    type==="Drink" ? "What did you drink? You can tell me or add a photo." : "What did you have? You can tell me or add a photo.";
  makeThread("mealCapture",editing ? "Edit "+entry.title : entry ? "Log "+entry.title+" again" :
    type==="Drink" ? "Log a drink" : "Log a meal",{foodLogSeed:{text,log}});
  $("#question")?.focus({preventScroll:true});
}

const savingFoodLogs=new Set();
async function saveFoodLog(index) {
  const t=getThread(),turn=currentFoodTurn(index),log=turn?.mealDraft;
  if (!log?.foods.length || savingFoodLogs.has(log.logId)) return;
  const id=log.editingEntryId || "food-log-"+log.logId;
  if (!log.editingEntryId && getEntry(id)) return;
  savingFoodLogs.add(log.logId);
  const button=document.querySelector('#turn-'+index+' [data-a=save-food-log]');
  if (button) {button.disabled=true;button.textContent="Saving…";}
  try {
    const quantities=log.foods.map(f=>({amount:f.eatenGrams!=null && !/^\d.*\b(?:g|grams?|kg|ml|oz|cups?)\b/i.test(f.amount)
      ? f.eatenGrams+" g" : f.amount,reference:f.reference}));
    const result=await catalogRequest("confirmed-log",{foods:quantities});
    if (t!==getThread() || turn!==currentFoodTurn(index) || turn.mealDraft!==log) return;
    const foods=log.foods.map((f,i)=>({...f,...result.items[i],...(quantities[i].amount!==f.amount ? {basis:"Estimated eaten weight"} : {})}));
    const nutrition=result.nutrition;
    const complete=k=>nutrition.coverage[k]===nutrition.count ? nutrition.nutrients[k] : undefined;
    const record={id,title:log.title,type:log.type,date:log.date,time:log.time,mealPeriod:log.mealPeriod,
      foodLog:{...log,foods},reportedFoods:foods.map(f=>({name:f.name,amount:f.amount,reference:f.reference})),
      nutritionSnapshot:nutrition,portion:1};
    if (log.type==="Drink" && foods.length===1) Object.assign(record,{ml:foods[0].ml,sugar:complete(2000) ?? complete(269),calories:complete(1008)});
    const sourceRecipe=turn.recipeSnapshot;
    if (log.useSelectedRecipe && sourceRecipe && log.portion>0) {
      record.recipeSnapshot=sourceRecipe;
      record.rows=recipePortion(sourceRecipe,log.portion);
      record.portion=log.portion;
      record.nutritionSnapshot.portion=log.portion;
    }
    if (t!==getThread() || turn!==currentFoodTurn(index) || turn.mealDraft!==log) return;
    const prior=log.editingEntryId && profileEntry(id);
    if (log.editingEntryId && !prior) return;
    if (log.keepRecipe) {
      const ingredients=foods.map(f=>({name:f.name,amount:f.grams ?? f.quantity,unit:f.grams!=null ? "g" : f.unit,reportedAmount:f.amount,
        ...(f.reference?.kind==="ref" ? {code:f.reference.id} : f.reference?.kind==="catalog" ? {catalogId:f.reference.id} : f.reference ? {fdcId:f.reference.id} : {})}));
      const existing=db.drafts.find(d=>d.p===db.profile && d.recipe===log.title && d.yield===1 &&
        JSON.stringify(d.ingredients)===JSON.stringify(ingredients));
      const draft=existing || saveRecipeVersion(null,{name:log.title,yield:1,ingredients,steps:[]});
      record.draftId=draft.id;record.recipeSnapshot=recipeSnapshot(draft,foodName);
    }
    turn.savedEntryId=id;turn.ids=[id];turn.choices=[];turn.visual="";
    if (prior) {
      if (record.type==="Meal" && prior.draftId && !record.recipeSnapshot) record.basedOnRecipeId=prior.draftId;
      for (const k of ["ml","sugar","calories","rows","recipeSnapshot","draftId","unmatched"]) delete prior[k];
      Object.assign(prior,record,{revised:true}); persist();render();toast("Changes saved to Journal");
    } else addRecord(record,"Saved to Journal");
  } catch {toast("Couldn’t verify the nutrition reference. Your draft is here to retry.");}
  finally {savingFoodLogs.delete(log.logId);if(button?.isConnected){button.disabled=false;button.textContent=log.editingEntryId?"Confirm changes":"Confirm & save";}}
}

const foodFactsCache=new WeakMap();
function loadItemFacts(food,entry) {
  let cache=foodFactsCache.get(entry);
  if (!cache) foodFactsCache.set(entry,cache=new Map());
  const key=JSON.stringify([food.name,food.reference,food.amount,food.eatenGrams,food.grams,food.itemNutrition,food.foodDbNutrition]);
  if (!cache.has(key)) cache.set(key,journalFoodFacts(food,entry).catch(error=>{cache.delete(key);throw error;}));
  return cache.get(key);
}
function journalFoodLogs(entry,body) {
  const updates=(entry.matchUpdates || []).map(u=>'<li>'+esc(u.food)+' · '+esc(u.from || "Unmatched")+' → '+esc(u.to)+'</li>').join("");
  return '<details class="jf-logs"><summary>Logs</summary>'+body+(updates?'<ul>'+updates+'</ul>':'')+'</details>';
}
async function saveFoodMatch(entry,data,choice) {
  const unchanged=()=>profileEntry(data.id)===entry && JSON.stringify(entry)===data.original && sheetState?.data===data;
  if (!unchanged()) throw Error("This entry changed. Reopen it before replacing the match.");
  if (entry.intakeProfileId) {
    await storageClient.flush();
    if (!storageClient.synced || !unchanged()) throw Error("Refresh the journal before replacing the match.");
    const edits={title:entry.title,date:entry.date,time:entry.time || "",notes:entry.notes || "",version:entry.intakeVersion};
    edits.items=journalFoods(entry).map((f,i)=>({id:f.intakeItemId,name:f.name,amount:f.amount || "",
      reference:i===Number(data.i)?choice.id:f.reference?.id ?? null}));
    await jsonRequest("/api/profiles/"+encodeURIComponent(entry.intakeProfileId)+"/entries/"+encodeURIComponent(entry.id)+"/edit-meal",
      {method:"PATCH",headers:{"Content-Type":"application/json","X-Companion-Request":"1"},body:JSON.stringify(edits)});
    const profile=db.profile;
    const fresh=await storageClient.read(state=>state.profile===profile);
    if (!fresh || db.profile!==profile) throw Error("Match saved. Refresh to see the updated journal.");
    Object.assign(db,fresh);
  } else {
    const next=await replacementRecord(entry,Number(data.i),choice);
    if (!unchanged()) throw Error("This entry changed. Reopen it before replacing the match.");
    db.entries[db.entries.indexOf(entry)]=next;
    if (db.homeCards) delete db.homeCards[db.profile];
    if (!persist()) throw Error("Could not store the updated match on this device.");
    await storageClient.flush();
    if (hosted && !storageClient.synced) throw Error("Match changed locally. Check journal sync before continuing.");
  }
  if (sheetState?.data===data) sheetBack();
  render();toast("Food match updated");
}
function entryView(e) {
  let body = `<p class="detail-meta">${[esc(profileName(e.p)), shortDate(e.date), e.time && clockTime(e.time), esc(e.trackerName || e.type)].filter(Boolean).join(" · ")}</p>`;
  const foodEntry=isMealEntry(e);
  if (foodEntry) body+=journalCards(e,{esc,btn,icon});
  const logStart=body.length;
  if (e.id === "lunch-11-29")
    body += `<img class="recipe-image" src="${hero}" alt="Illustrative chickpea bowl">`;
  body += `<p>${esc(e.notes || "")}</p>`;
  if (e.foodLog) {
    body+=`<ul class="intake-saved">${(e.foodLog.foods || e.reportedFoods || []).map(f=>`<li><strong>${esc(f.name)}</strong> · ${esc(f.amount || (f.eatenGrams!=null ? "Photo portion estimate" : "Amount unknown"))}<small>${esc(f.reference ? "Confirmed Food DB match · "+f.reference.name : "No confirmed reference")}</small>${portionWeights(f,esc)}</li>`).join("")}</ul>`;
    const n=e.nutritionSnapshot;
    if (n) {
      const labels=[[1008,"Energy","kcal"],[1003,"Protein","g"],[1079,"Fiber","g"],[1093,"Sodium","mg"]];
      const values=labels.filter(([k])=>n.coverage[k]===n.count).map(([k,name,unit])=>name+" "+Number(n.nutrients[k].toFixed(1))+" "+unit);
      if (Number.isFinite(n.index)) values.push("Food Inflammation Index · composition percentile "+Math.round(n.index)+"/100 per 100 g");
      else if (n.coverage[1008]>0 && n.coverage[1008]<n.count) values.push("Energy from "+n.coverage[1008]+" of "+n.count+" items · "+Math.round(n.nutrients[1008])+" kcal");
      if (e.foodLog.foods?.some(f=>f.basis==="Estimated eaten weight") && values.length) body+="<small>Nutrient estimates use the estimated amounts eaten.</small>";
      body+="<p>"+esc(values.join(" · ") || "Portion or reference needed for nutrient estimates.")+"</p>";
    }
  } else if (e.reportedFoods?.length)
    body += "<ul>" + e.reportedFoods.map(f => "<li>" + esc([f.amount,f.name].filter(Boolean).join(" ")) + "</li>").join("") + "</ul>";
  if (foodEntry) body=body.slice(0,logStart)+journalFoodLogs(e,body.slice(logStart));
  if (e.recipeSnapshot?.ingredients.length) {
    const recipe = e.recipeSnapshot;
    body += `<details class="history-card"><summary>Recipe used for this meal</summary>
      <p>${esc(recipe.name)} · ${esc(recipe.yield)} batch servings · ${esc(e.portion)} eaten${recipe.customized ? " · Adjusted for this meal" : ""}</p>
      <ul>${recipe.ingredients.map(ingredient => `<li>${esc(ingredient.name)}
        ${ingredient.amount == null ? "" : esc(" · " + ingredient.amount + " " + ingredient.unit)}</li>`).join("")}</ul>
    </details>`;
  }
  if (e.unmatched?.length)
    body +=
      '<p class="note">Partial estimate · ' +
      esc(e.unmatched.join(", ")) +
      " needs a match.</p>";
  if (e.rows)
    body += `<div class="paper"><p class="eyebrow">Food Inflammation Index</p><strong class="stat">${e.unmatched?.length ? "Pending" : Math.round(analyze(e.rows).rank.rank) + "<small>/100</small>"}</strong><p class="sub">Composition rank per 100 g · ${e.portion ?? 1} serving eaten</p>${btn("Ingredient contributions " + icon("right"), "recipe", { id: e.id, section: "chart" }, "link-btn")}</div>`;
  if (e.rows) body += mealHealthDetails(e, myEntries());
  if (e.returned) body += `<p><b>Bottle returned</b> · ${esc(e.returned)}</p>`;
  if (e.bottlePhoto?.src) body += `<img class="thumb" src="${esc(e.bottlePhoto.src)}" alt="Bottle at pickup">`;
  if (e.formula)
    body += `<p><b>Bottle consumed</b> · ${esc(e.formula)} · ${e.school ? "School lunch" : "Weekend lunch"}</p>`;
  if (e.trackerValues?.some(field => field.value != null) || e.labResults?.length)
    body += `<dl class="journal-values">${(e.labResults || e.trackerValues.filter(field => field.value != null)).map(item =>
      `<div><dt>${esc(item.label || item.name)}</dt><dd>${esc([item.value, item.unit].filter(part => part !== "" && part != null).join(" "))}</dd></div>`).join("")}</dl>`;
  else if (e.type === "Measurement")
    body += `<div class="paper"><strong class="stat">${esc(e.value)}</strong> ${esc(e.unit)}<p>${esc(e.source)}</p></div>`;
  if (e.labReport && /^data:(?:application\/pdf|image\/jpeg|image\/png);base64,[a-z0-9+/=]+$/i.test(e.labReport.src))
    body += `<p><a href="${esc(e.labReport.src)}" download="${esc(e.labReport.name)}">Download lab report</a></p>`;
  if (e.drink) body += `<p><b>Beverage</b> · ${esc(e.drink)}</p>`;
  if (e.ml)
    body += `<p><b>Amount</b> · ${e.ml} mL${Number.isFinite(e.sugar) ? " · "+e.sugar+" g sugar" : ""}${Number.isFinite(e.calories) ? " · " + Math.round(e.calories) + " kcal" : ""}</p>`;
  if (e.portion != null && !e.rows && !e.foodLog)
    body += `<p><b>Consumed</b> · ${e.portion} serving</p>`;
  if (e.before || e.after)
    body += `<div class="compact">${["before", "after"]
      .filter((k) => e[k])
      .map(
        (k) =>
          `<figure><img class="thumb" src="${esc(e[k].src)}" alt="${k} meal"><figcaption>${k}</figcaption></figure>`,
      )
      .join("")}</div>`;
  const linked = myEntries().filter((x) => x.meal === e.id || x.id === e.meal);
  if (linked.length)
    body += `<div><b>Linked entries</b>${sources(linked.map((x) => x.id))}</div>`;
  return (
    body +
    `<div class="compact">${!e.formula && (e.foodLog || trackerById(entryTrackerId(e))) ? btn("Log again", "log-again", { id: e.id }, "solid") : ""}
      ${btn(icon("edit") + " Edit entry", "edit", { id: e.id }, "outline")}
      ${e.type === "Meal" && !e.formula ? btn("Save as recipe", "new-recipe", { entry: e.id }, "outline") : ""}
      ${btn(icon("agent") + " Ask about this entry", "ask-entry", { id: e.id }, "outline")}</div>`
  );
}
function editForm(e) {
  return `<form id="editentry" class="stack"><div class="fields">${field("Entry name", input("title", e.title, "text", 'required maxlength="100"'), true)}${field("Date", input("date", e.date, "date", "required"))}${field("Time", input("time", e.time, "time", "required"))}${e.type === "Measurement" ? field("Measurement", input("value", e.value, "number", 'step="any" required')) : ""}${e.returned ? field("Bottle returned",select("returned",returnedOptions,e.returned)) : ""}${e.formula ? field("Bottle consumed", select("formula", ["All", "Half", "None", "Unknown"], e.formula)) : ""}${e.portion != null ? field("Servings eaten", input("portion", e.portion, "number", 'min="0" max="20" step="0.01" required')) : ""}</div>${field("Notes", `<textarea name="notes">${esc(e.notes)}</textarea>`)}<button class="solid">Save changes</button></form>`;
}
function nutrientSources(parts) {
  const nutrient = factors.findIndex(
    (f) => f[0] === (workMeal.nutrient || 1079),
  );
  const [, name, unit] = factors[nutrient];
  const values = parts
    .map((part, i) => ({
      i,
      name: part.food.name,
      value: (part.food.amounts[nutrient] * part.low) / 100,
    }))
    .sort((a, b) => b.value - a.value);
  const total = values.reduce((sum, v) => sum + v.value, 0);
  return (
    '<details class="paper nutrient-sources" ' +
    (workMeal.nutrientOpen ? "open" : "") +
    '><summary>Nutrient sources in this portion</summary><div class="stack edit-line"><label class="field">Component<select id="nutrient-choice">' +
    factors
      .map(
        (f) =>
          '<option value="' +
          f[0] +
          '" ' +
          (f[0] === factors[nutrient][0] ? "selected" : "") +
          ">" +
          esc(f[1]) +
          "</option>",
      )
      .join("") +
    "</select></label><p><strong>" +
    total.toFixed(2) +
    " " +
    esc(unit) +
    "</strong> " +
    esc(name) +
    " in matched ingredients</p>" +
    values
      .map((v) =>
        btn(
          '<span class="between"><span>' +
            esc(v.name.split(",")[0]) +
            "</span><strong>" +
            v.value.toFixed(2) +
            " " +
            esc(unit) +
            '</strong></span><span class="bandline"><i style="left:0;width:' +
            (total ? (v.value / total) * 100 : 0) +
            '%"></i></span>',
          "nutrient-ingredient",
          { i: v.i },
          "nutrient-row",
        ),
      )
      .join("") +
    "</div></details>"
  );
}
function recipeView() {
  const a = analyze(workMeal.rows);
  const max = Math.max(
    0.001,
    ...a.result.parts.map((p) => Math.abs(p.range[0])),
  );
  const i = Math.min(sourceIndex, workMeal.rows.length - 1);
  const [code, g] = workMeal.rows[i];
  const f = foodsByCode.get(code);
  return `<div class="between"><div><span class="eyebrow">Per 100 g · Recipe rank</span><span class="stat">${workMeal.unmatched.length ? "Partial estimate" : Math.round(a.rank.rank) + "/100"}</span></div><div class="sub">${a.rank.grams.toFixed(0)} g in this portion<br>${a.rank.portionRaw.toFixed(3)} total raw points</div></div><div class="framed-handoff"><a target="_top" href="?evidence=${encodeURIComponent(workMeal.id)}">Inspect this recipe in desktop view ↗</a></div><div class="desktop-trace"><div class="paper"><h3>Ingredient contributions</h3><p class="tiny">Raw points in the eaten portion · tap an ingredient</p>${a.result.parts
    .map((p, j) => {
      const v = p.range[0],
        w = (Math.abs(v) / max) * 48;
      return btn(
        `<span>${esc(p.food.name.split(",")[0])} · ${p.low} g</span><b>${v.toFixed(3)}</b><span class="line"><i class="${v >= 0 ? "positive" : ""}" style="left:${v < 0 ? 50 - w : 50}%;width:${w}%"></i></span>`,
        "ingredient",
        { i: j },
        "raw-bar",
      );
    })
    .join(
      "",
    )}</div><div class="paper stack"><p class="eyebrow">Source ingredient</p><strong>${esc(f.name)}</strong><p class="tiny">USDA FNDDS 2017–18 · ${code}${f.published ? " · Published coefficient" : ""}</p><label class="field">Amount in eaten portion (g)<input type="number" min=".1" max="3000" step=".1" id="grams" value="${g}"></label><div class="compact">${btn("Apply amount", "grams", {}, "soft")}${btn("Change food match", "match", {}, "outline")}</div><details class="history-card"><summary>39 composition terms</summary><div class="term-list">${factors.map((t, j) => `<div><span>${esc(t[1])} · ${esc(f.amounts[j])} ${esc(t[2])}/100 g</span><b>${f.terms[j].toFixed(4)}</b></div>`).join("")}</div></details></div></div>${nutrientSources(a.result.parts)}<div class="stack">${workMeal.unmatched.map((name, j) => btn(esc(name) + " · Needs a match", "resolve-food", { i: j }, "outline")).join("")}${btn("Add an unconfirmed ingredient", "unmatched-food", {}, "link-btn")}</div><div class="compact">${btn("Save recipe to entry", "save-recipe", {}, "solid")}${btn("Ask about this calculation", "ask-recipe", {}, "outline")}</div>`;
}
function drawSheet() {
  const { kind, data } = sheetState;
  let title = "",
    body = "";
  $("#sheet").classList.toggle(
    "wide",
    kind === "recipe" || kind === "situations" || kind === "new-recipe",
  );
  const t = getThread();
  switch (kind) {
    case "review-detail": {
      const context = reviewContext();
      const finding = reviewFinding(data.key, context);
      if (!finding) { title = "Finding unavailable"; break; }
      const ids = finding.evidenceIds.filter(id => getEntry(id)?.p === db.profile);
      ({ title, body } = reviewDetail(finding, { ...context, sources, ids }));
      break;
    }
    case "review-question": {
      const context = reviewContext();
      const finding = reviewFinding(data.key, context);
      const step = finding && nextStep(finding, context.report, context.entries);
      if (step?.action !== "review-question") { title = "Check-in already reviewed"; break; }
      title = "Was there bloating that evening?";
      body = `<form id="review-answer" class="stack"><p>${esc(step.meal.title)} · ${shortDate(step.meal.date)}</p>
        <fieldset class="home-feelings"><legend>Your check-in</legend>${[["yes","Yes, bloating"],["no","No bloating"],["unsure","I don’t remember"]].map(([value,label])=>`<label><input type="radio" name="answer" value="${value}" required> ${label}</label>`).join("")}</fieldset>
        <button class="solid">Save answer</button></form>`;
      break;
    }
    case "attachment-view": {
      const turn = t?.messages[data.i] || (activeReply?.thread === t && data.i === t.messages.length ? activeReply.turn : null);
      const media = data.extra === undefined ? turn?.media : turn?.additionalPhotos?.[data.extra];
      title =
        media?.sample === "label" ? "Grocery label" : "Attached reference";
      body = media?.src
        ? '<figure class="attachment-figure"><img src="' +
          esc(media.src) +
          '" alt="' +
          esc(media.name) +
          '"><figcaption>' +
          esc(media.name) +
          "</figcaption></figure>"
        : "";
      break;
    }
    case "link-view":
      title = "Link this image to a record";
      body =
        '<div class="list">' +
        myEntries()
          .filter((e) => ["Meal", "Measurement"].includes(e.type))
          .map((e) =>
            btn(
              "<span><strong>" +
                esc(e.title) +
                "</strong><small>" +
                shortDate(e.date) +
                " · " +
                clockTime(e.time) +
                "</small></span>",
              "link-record",
              { id: e.id },
              "row",
            ),
          )
          .join("") +
        "</div>";
      break;
    case "archive":
      title = "Conversation history";
      body =
        '<label class="field">Search questions, food or dates<input id="archive-query" type="search" placeholder="Chickpeas, school, Nov 29…"></label><div id="archive-results"></div>';
      break;
    case "account-name":
      title = "What should we call you?";
      body = `<form class="stack" id="account-name"><p>This name belongs to your access code and appears on your devices.</p>${field("Your name",input("name",storageClient.displayName,"text",'required maxlength="80" autocomplete="name"'))}<small data-name-status role="status"></small><button class="solid" type="submit">Save name</button></form>`;
      break;
    case "why-answer": {
      title = "Why this?";
      const passages = (data.knowledge || []).map(card => guidancePassage(card)).join("");
      const household = data.householdReason
        ? `<section class="guidance-passage"><h3>From your household</h3><p>${esc(data.householdReason)}</p></section>`
        : "";
      body = `<div class="stack">${passages}${household}</div>`;
      break;
    }
    case "answer-report":
      title = "Report this answer";
      body = `<form class="stack" id="answer-report-form">
        <label class="field">What was wrong?<textarea name="comment" rows="4" maxlength="2000" required></textarea></label>
        <label class="journal-check"><input type="checkbox" name="share"> Include this question and answer in the report</label>
        <p class="form-error" role="alert" hidden></p>
        <button class="solid">Send report</button>
      </form>`;
      break;
    case "settings": {
      const mem = household(db);
      title = "Settings";
      const viewControl = `<label class="settings-person" for="journal-view"><strong>View</strong><select id="journal-view">${viewOptions.map(([value, label]) =>
        `<option value="${value}" ${value === viewPreference ? "selected" : ""}>${label}</option>`).join("")}</select></label>`;
      body = `${hosted ? `<div class="settings-person"><div><small>Your account</small><strong>${esc(storageClient.displayName || "Name not set")}</strong></div>${btn("Edit name","account-name",{},"outline")}</div>` : ""}<label class="settings-person" for="appearance"><strong>Appearance</strong><select id="appearance">${[["system","Use device setting"],["light","Light"],["dark","Dark"]].map(([value,label]) => `<option value="${value}" ${value === document.documentElement.dataset.appearance ? "selected" : ""}>${label}</option>`).join("")}</select></label>${viewControl}
        <div class="settings-person"><div><small>Current profile</small><strong>${esc(profileName(db.profile))}</strong></div>${btn("Manage profiles", "profiles", {}, "outline")}</div>
        <form class="stack" id="household-form"><label class="field">Household memory<textarea name="memory" rows="4" maxlength="2400" placeholder="Foods we like, ingredients we keep, or routines worth remembering">${esc(mem.text)}</textarea></label><label class="memory-toggle"><input name="enabled" type="checkbox" ${mem.enabled ? "checked" : ""}> Use these notes in conversations</label><small>Saved ${hosted ? "in" : "on this device for"} ${esc(profileName(db.profile))}’s journal. Changes apply to future answers.</small><button class="solid">Save settings</button></form>${hosted ? '<a class="settings-person knowledge-settings" href="/knowledge"><strong>Knowledge &amp; sources</strong></a>' : ""}<details class="more-settings"><summary>Journal details</summary><p>${esc(hosted ? "Your entries are saved with this account." : "Your entries are saved on this device.")}</p>${btn("Browse sample questions", "situations", {}, "link-btn")}</details>${hosted ? btn("Sign out", "sign-out", {}, "outline") : ""}`;
      break;
    }
    case "switch-profile": {
      title = "Switch profile";
      const rows = Object.keys(db.profiles).map(id => {
        const current = id === db.profile;
        return `<li><button type="button" class="row profile-choice" data-a="profile" data-p="${esc(id)}"${current ? ' aria-current="true"' : ""}>
          <strong>${esc(profileName(id))}</strong>${current ? '<span class="end">Current profile</span>' : ""}
        </button></li>`;
      });
      body = `<ul class="list profile-list">${rows.join("")}</ul>`;
      break;
    }
    case "profiles": {
      title = "Profiles";
      const rows = Object.keys(db.profiles).map(p => {
        const name = esc(profileName(p));
        return `<li class="settings-person"><div class="profile-label"><strong>${name}</strong>${p === db.profile ? "<small>Current profile</small>" : ""}</div>
          <div class="compact"><button type="button" class="outline" data-a="profile" data-p="${esc(p)}" aria-label="View ${name}">View</button>
          <button type="button" class="outline" data-a="profile-editor" data-p="${esc(p)}" aria-label="Edit ${name}">Edit</button></div></li>`;
      });
      body = `<ul class="profile-list">${rows.join("")}</ul>${btn("Add profile", "profile-editor", {}, "solid")}`;
      break;
    }
    case "profile-editor": {
      const editing = hasProfile(db, data.p);
      title = editing ? "Edit profile" : "Add profile";
      body = `<form id="profile-form" class="stack">${field("Profile name", input("name", editing ? profileName(data.p) : "", "text", 'required maxlength="80" autofocus'))}
        <small class="form-error" role="alert" hidden></small><button class="solid" type="submit">${editing ? "Save changes" : "Add profile"}</button></form>
        ${editing ? Object.keys(db.profiles).length > 1
          ? btn("Delete profile", "profile-delete", { p: data.p }, "profile-delete link-btn")
          : '<p class="sub">Keep at least one profile in this account.</p>' : ""}`;
      break;
    }
    case "profile-delete":
      title = "Delete profile?";
      body = `<div class="stack"><p>This permanently deletes <strong>${esc(profileName(data.p))}</strong>’s journal entries, conversations, and saved recipes.</p>
        <div class="compact">${btn("Delete profile", "profile-delete-confirm", { p: data.p }, "solid")}${btn("Cancel", "sheet-back", {}, "outline")}</div></div>`;
      break;
    case "situations":
      title = "Sample questions";
      body = `<div class="stack">${Object.entries(examples).filter(([id]) => id !== "een" || hasProfile(db, "leo"))
        .map(([id, q]) =>
          btn(
            esc(q) + icon("chevron"),
            "scenario",
            { id },
            "suggested-question",
          ),
        )
        .join("")}</div>`;
      break;
    case "food-detail":
    case "food-nutrition":
    case "food-index":
    case "food-match": {
      const entry=profileEntry(data.id);
      if (!entry) {title="Entry unavailable";break;}
      ({title,body}=foodSheet(kind,data,entry,{esc,btn,icon,threads}));
      break;
    }
    case "entry": {
      const e = getEntry(data.id);
      title = isMealEntry(e) ? (e.type==="Drink"?"Drink details":"Meal details") : e.title;
      body = entryView(e);
      if (bloatingRating(e) && myEntries().some(other => other.id !== e.id && bloatingRating(other)))
        body += btn("See bloating over time","check-in-trend",{id:e.id},"checkin-link");
      break;
    }
    case "tracker-settings":
      title = "Trackers";
      body = trackerSettings();
      break;
    case "tracker-editor":
      title = data.tracker ? "Edit tracker" : "Create a tracker";
      body = trackerEditor(data.tracker);
      break;
    case "tracker-log":
      title = data.entry && !data.repeat ? "Edit entry" : "Log " + data.tracker.name.toLowerCase();
      body = trackerForm(data);
      break;
    case "edit":
      title = "Edit journal entry";
      body = editForm(getEntry(data.id));
      break;
    case "recipe":
      title = "Recipe evidence";
      body = recipeView();
      break;
    case "resolved-weight":
      title = "Amount in your portion";
      body =
        '<form id="resolve-form" class="stack"><p>' +
        esc(foodsByCode.get(data.code).name) +
        '</p><label class="field">Grams in this serving<input name="grams" type="number" min="0.1" max="3000" step="0.1" required></label><button class="solid">Use this match</button></form>';
      break;
    case "unmatched-food":
      title = "Unconfirmed ingredient";
      body =
        '<form id="unmatched-form" class="stack"><label class="field">Ingredient name<input name="food" required maxlength="80" placeholder="Dressing or sauce"></label><button class="solid">Keep as unknown</button></form>';
      break;
    case "match":
    case "match-label":
      title = "Find a USDA food match";
      body = `<label class="field">Food description or code<input class="search" id="match-query" placeholder="Try canned chickpeas"></label><div id="matches" class="ingredient-search"></div>`;
      break;
    case "food-log-edit":
      title="Edit your log"; body=logEditor(currentFoodTurn(data.i).mealDraft,esc); break;
    case "log":
      title = "Review your meal";
      body = mealForm();
      break;
    case "drink":
      title = "Log a beverage";
      body = `<form id="drink-form" class="stack">${field("Beverage", select("drink", ["Juice", "Sparkling water"], "Juice"))}${field("Amount (mL)", input("ml", data.ml || 250, "number", 'min="1" max="5000" required'))}<button class="solid">Save drink</button></form>`;
      break;
    case "new-recipe":
      title = data.id ? "Edit recipe" : "Save a recipe";
      body = recipeEditor(currentDraft(data.id), profileEntry(data.entry));
      break;
    case "home-ingredients": {
      const draft = currentDraft(data.id);
      if (!draft) break;
      title = "What’s in your kitchen?";
      body = `<form class="stack" id="kitchen-form"><p>${esc(draft.recipe)}</p>
        <input id="kitchen-photo" type="file" accept="image/*" data-kitchen-photo hidden>
        ${btn("Take or choose an ingredient photo", "pick-context-photo", { input: "kitchen-photo" }, "outline")}
        <div class="kitchen-preview">${data.media ? `<img class="thumb" src="${esc(data.media.src)}" alt="Ingredient photo for review">` : ""}</div>
        ${field("Confirm ingredients or changes",`<textarea name="kitchen" rows="2" maxlength="500" placeholder="e.g. Add spinach and finish with yogurt">${esc(data.kitchen ?? draft.kitchen ?? "")}</textarea>`)}
        <small>Your note will follow this recipe into the meal review.</small><button class="solid">Use in recipe</button></form>`;
      break;
    }
    case "home-checkin":
      title = "How did you feel after eating?";
      body = `<form id="home-checkin-form" class="stack">
        ${data.meal ? `<p>${esc(getEntry(data.meal)?.title)}</p>` : ""}
        <fieldset class="home-feelings"><legend>How you felt</legend>${["Comfortable","Uncomfortable","Not sure"].map(value => `<label><input type="radio" name="feeling" value="${value}" required> ${value}</label>`).join("")}</fieldset>
        ${field("Notes (optional)",'<textarea name="notes" maxlength="1000"></textarea>')}<button class="solid">Save check-in</button></form>`;
      break;
    case "home-bottle":
      title = "Lunch bottle check-in";
      body = `<form id="pickup-form" class="stack">${field("How much came back?", select("returned",["",...returnedOptions],data.returned || "").replace("<select ", "<select required ").replace('value=""></option>','value="">Choose an amount</option>'))}
        ${field("Amount consumed, if known",select("value",["Unknown","All","Half","None"],"Unknown"))}
        ${field("Setting",select("setting",["School lunch","Weekend lunch"],[0,6].includes(new Date().getDay())?"Weekend lunch":"School lunch"))}
        <input id="bottle-photo" type="file" accept="image/*" hidden>
        ${btn("Take or choose a bottle photo (optional)", "pick-context-photo", { input: "bottle-photo" }, "outline")}
        <div class="kitchen-preview"></div>${field("Pickup note (optional)",'<textarea name="notes" maxlength="1000"></textarea>')}
        <button class="solid">Save check-in</button></form>`;
      break;
    case "pickup-note": {
      const entry = getEntry(data.id);
      if (!entry || entry.p !== db.profile) break;
      title = "Pickup note";
      body = `<form class="stack" id="pickup-note-form">${field("What would you like to remember?",`<textarea name="notes" maxlength="1000">${esc(entry.notes)}</textarea>`)}<button class="solid">Save note</button></form>`;
      break;
    }
    case "formula":
      title = "Lunch bottle check-in";
      body = `<form id="formula-form" class="stack">${field("Setting", select("setting", ["School lunch", "Weekend lunch"], data.weekend ? "Weekend lunch" : "School lunch"))}${field("Bottle consumed", select("value", ["All", "Half", "None", "Unknown"], data.value))}${field("Anything that made this easier or harder?", '<textarea name="notes" placeholder="Optional note in your own words"></textarea>')}<button class="solid">Save check-in</button></form>`;
      break;
    case "meal-picker":
      title = "Log a meal";
      body = mealPicker();
      break;
    case "all-sources":
      title = "Entries behind this answer";
      body = rows(data.ids.split(",").map(getEntry).filter(Boolean));
      break;
    case "citation-sources":
      title = "Sources";
      body = `<ul class="citation-list">${data.sources.map(({ url, title, issuer }) =>
        `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span>${esc(title)}</span>${title !== issuer ? `<small>${esc(issuer)}</small>` : ""}</a></li>`).join("")}</ul>`;
      break;
    case "connections": {
      title = "Connections";
      const preview = connectionPreview;
      body = `<div class="stack"><p class="sub">Import exercise, sleep, glucose or other measurements with their dates, units and sources.</p>
        <label class="field">Choose a CSV file<input type="file" id="connection-file" accept=".csv,text/csv"></label>
        <details><summary>CSV format and sample</summary><p>Use local dates and times. Walking, exercise and sleep accept minutes or hours. Glucose uses mg/dL.</p>
        <pre class="csv-format">${connectionHeader}
2026-12-02,12:00,glucose,Glucose,108,mg/dL,Sample CGM
2026-12-02,12:30,walking,Walk,24,min,Sample activity
2026-12-02,17:30,exercise,Cycling,30,min,Sample activity
2026-12-02,07:00,sleep,Sleep duration,7.5,h,Sample sleep log
2026-12-02,08:00,measurement,Blood CRP,4.8,mg/L,Sample lab</pre></details>
        ${preview?.error ? `<p class="note" role="alert">${esc(preview.error)}</p>` : preview ? `<div class="paper stack"><h3>Review import</h3><p>${preview.records.length} new · ${preview.duplicates} already imported or repeated</p>
          ${preview.records.slice(0, 5).map((e) => `<small>${esc(e.date + " · " + e.time + " · " + e.title + " · " + e.value + " " + e.unit + " · " + e.source)}</small>`).join("")}
          ${preview.records.length ? btn("Import measurements", "import-measurements", {}, "solid") : ""}</div>` : ""}</div>`;
      break;
    }
    case "health-compare": {
      title = "Compare two meals";
      const records = metricPoints(myEntries(), "meal", ...healthBounds(health)).map((p) => p.entry);
      const first = records.find((entry) => entry.id === data.first) ?? records.at(-1);
      const second = records.find((entry) => entry.id === data.second) ?? records.at(-2);
      const options = (selected) => records.map((entry) => `<option value="${esc(entry.id)}" ${entry === selected ? "selected" : ""}>${shortDate(entry.date)} · ${esc(entry.title)}</option>`).join("");
      body = first && second ? `<div class="stack"><div class="health-compare-fields"><label class="field">First meal<select id="compare-first">${options(first)}</select></label><label class="field">Second meal<select id="compare-second">${options(second)}</select></label></div>${compareMealRows(first, second, esc)}</div>` : '<p class="empty">Choose a period with two estimated meals.</p>';
      break;
    }
    case "capture":
      title = "What would you like to log?";
      body = captureChoices();
      break;
  }
  $("#sheet-body").innerHTML =
    `<div class="sheet-head"><div>${sheetStack.length ? btn(icon("back") + " Back", "sheet-back", {}, "back") : ""}<h2 id="modal-title" tabindex="-1">${esc(title)}</h2></div><button class="icon-btn" aria-label="Close dialog" data-a="dismiss">${icon("close")}</button></div>${body}`;
  const sheetBody=$("#sheet-body"), foodEntry=data.id && profileEntry(data.id);
  if (kind==="entry" && foodEntry && isMealEntry(foodEntry)) bindJournalCards(sheetBody,foodEntry,loadItemFacts);
  if (foodEntry && ["food-nutrition","food-index","food-match"].includes(kind)) {
    const food=journalFoods(foodEntry)[Number(data.i)];
    if (food && kind==="food-match") {
      data.original=JSON.stringify(foodEntry);
      bindFoodSearch(sheetBody,food,foodEntry,{esc,save:choice=>saveFoodMatch(foodEntry,data,choice)});
    } else if (food) {
      bindFoodFacts(sheetBody,kind,food,foodEntry,{esc,load:loadItemFacts,chat:facts=>{
        const topic=kind==="food-index"?"Inflammation index":"Nutrition";
        const context=food.name+" · "+topic;
        const reference=food.reference?.name || "Unmatched";
        const info={item:Number(data.i),food:food.name,portion:food.amount,reference,grams:facts.grams,
          index:facts.index,indexReference:facts.estimate?.name,estimatedIndex:!!facts.estimate,
          servingLabel:facts.servingLabel?.label,rawPer100g:facts.raw ?? facts.estimate?.raw,nutrients:facts.values,units:facts.units};
        stageQuestion("Explain the "+topic.toLowerCase()+" for "+food.name+".","recipeQuestion",
          {entryId:foodEntry.id,date:foodEntry.date,foodDetail:info},context);
      }});
    }
  }
  $("#sheet").setAttribute("aria-labelledby", "modal-title");
  if (kind === "match" || kind === "match-label") matches("");
  if (kind === "archive") archiveResults("");
}
const threadActivity = t => t.messages.at(-1)?.stamp || t.recoveredAt || Date.parse(t.date) || 0;
function openDrawer() {
  const drawer = $("#journal-drawer");
  const recent = threads().sort((a, b) => threadActivity(b) - threadActivity(a));
  $("#drawer-chats").innerHTML = recent.map(thread =>
    btn(esc(thread.title || thread.messages[0]?.q), "thread", { id: thread.id }, "drawer-thread")
  ).join("") || '<p class="sub">No chats yet.</p>';
  drawer.showModal();
  drawer.querySelector(".drawer-scroll").scrollTop = 0;
}
function archiveResults(q) {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const found = threads().filter((t) =>
    words.every((w) =>
      (
        t.title +
        " " +
        scope(t) +
        " " +
        t.messages.map((m) => [m.q, m.text, m.catalogRecipe?.title].join(" ")).join(" ")
      )
        .toLowerCase()
        .includes(w),
    ),
  ).sort((a, b) => threadActivity(b) - threadActivity(a));
  $("#archive-results").innerHTML =
    found
      .map((t) =>
        btn(
          "<span><strong>" +
            esc(t.messages[0]?.q || t.title) +
            "</strong><small>" +
            esc([scope(t), t.messages.length > 1 && t.messages.at(-1)?.q?.slice(0,90)].filter(Boolean).join(" · ")) +
            "</small></span>",
          "thread",
          { id: t.id },
          "row",
        ),
      )
      .join("") ||
    '<p class="empty">No matching questions in this journal.</p>';
}
function matches(q) {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const result = Array.from(foodsByCode.values())
    .filter((f) =>
      words.length
        ? words.every((w) => (f.name.toLowerCase() + " " + f.code).includes(w))
        : Object.values(codes).includes(f.code),
    )
    .slice(0, 24);
  $("#matches").innerHTML =
    result
      .map((f) =>
        btn(
          `<span><strong>${esc(f.name)}</strong><small>USDA ${f.code}</small></span>`,
          "pick-match",
          { code: f.code },
          "row",
        ),
      )
      .join("") ||
    '<p class="empty">No matching food. Try another preparation or leave the estimate open.</p>';
}
function editLoggedComposition(id) {
  const e = profileEntry(id);
  if (!e?.rows) {
    toast("Choose a meal with matched ingredients.");
    return;
  }
  workMeal = {
    id: e.id,
    rows: e.rows.map((a) => [...a]),
    unmatched: [...(e.unmatched || [])],
  };
  sourceIndex = 0;
  showSheet("recipe", { id: e.id }, $("#sheet").open);
}
function addRecord(e, msg) {
  if (db.homeCards) delete db.homeCards[db.profile];
  db.entries.push({
    recordedAt: Date.now(),
    id: uid(),
    p: db.profile,
    date: localDay(),
    time: new Date().toTimeString().slice(0, 5),
    notes: "",
    ...e,
  });
  if (e.date) {
    if (e.date < range.start) range.start = e.date;
    if (e.date > range.end) range.end = e.date;
  }
  persist();
  closeSheet();
  render();
  toast(msg);
}
function chooseAction(a, d = {}) {
  switch (a) {
    case "open-drawer":
      openDrawer();
      break;
    case "new-chat":
      go("home");
      $("#question").focus();
      break;
    case "stop-reply":
      geminiRequest?.abort();
      break;
    case "chow-chow-photo":
      geminiLive?.camera?.take(true).catch(e=>toast(e.message));
      break;
    case "chow-chow-send-photo":
      geminiLive?.type("What foods are in this photo?",true).catch(e=>toast(e.message));
      break;
    case "chow-chow-camera-off":
      geminiLive?.camera?.stop();
      break;
    case "chow-chow-use-phone":
      geminiLive?.camera?.usePhone();
      break;
    case "chow-chow-live":
      startGemini().catch(e=>toast(e.message));
      break;
    case "retry-save":
      storageClient.flush();
      break;
    case "sign-out":
      endGemini();
      $("#sheet").close();
      Promise.resolve(storageClient.flush()).then(() => {
        if (!$("#save-status").hidden) {
          toast("Save pending changes before signing out.");
          return;
        }
        return fetch("/logout", { method: "POST" }).then((response) => {
          if (!response.ok) throw Error("Could not sign out.");
          location.replace("/join");
        });
      }).catch(() => toast("Could not sign out. Try again."));
      break;
    case "health-period":
      updateJournalPeriod({ period: d.period }, '[data-a="health-period"][aria-pressed="true"]');
      break;
    case "health-shift":
      updateJournalPeriod({ date: shiftHealthPeriod(health, Number(d.count)) }, `[data-a="health-shift"][data-count="${d.count}"]`, true);
      break;
    case "health-day":
      updateJournalPeriod({ date: d.date, period: "day" }, "#health-detail-title");
      break;
    case "health-back": {
      if (page === "entries") journalEntryView = "browse";
      else { health.metric = null; health.checkInRange = null; }
      health.focus = null;
      render();
      const category = d.key==="bloating" ? $('[data-a="check-in-trend"]') : $(`[data-a="health-metric"][data-key="${d.key}"]`);
      const accordion = category?.closest("details");
      if (accordion) accordion.open = true;
      category?.focus({ preventScroll: true });
      break;
    }
    case "health-metric":
      if (page === "entries") journalEntryView = d.key;
      else health.metric = d.key;
      health.focus = null;
      render();
      $("#health-detail-title")?.focus({ preventScroll: true });
      break;
    case "health-clear":
      health.focus = null;
      render();
      break;
    case "health-pin":
    case "health-first": {
      const enabled = timelineModel(myEntries(), health, currentLayout()).enabled;
      changeCharts(d.key, a === "health-first" ? "move" : enabled.includes(d.key) ? "remove" : "add", 0);
      break;
    }
    case "health-layout":
      changeCharts(d.key, d.action);
      break;
    case "health-compare":
      showSheet("health-compare");
      break;
    case "connections":
      connectionPreview = null;
      showSheet("connections");
      break;
    case "import-measurements": {
      const records = connectionPreview?.records.slice() ?? [];
      const added = newMeasurements(records, myEntries());
      for (const entry of added) db.entries.push({ id: uid(), p: db.profile, ...entry });
      if (added.length) persist();
      connectionPreview = null;
      closeSheet();
      render();
      toast(`${added.length} measurement${added.length === 1 ? "" : "s"} imported`);
      break;
    }
    case "answer-guidance": {
      const reply = getThread()?.messages[Number(d.i)];
      if (reply) showSheet("why-answer", reply);
      break;
    }
    case "library-prompt": {
      const provider = composerProvider();
      if (provider?.prompt && !provider.pending) {
        const field = $("#compose textarea");
        if (field.value.trim()) { field.focus(); break; }
        setLibraryComposerText(provider.prompt);
        renderComposer();
        field.form.requestSubmit();
        field.focus();
      }
      break;
    }
    case "library-sources": showCitationSources(composerProvider()?.note?.sources); break;
    case "library-guidance": showSheet("why-answer", composerProvider().note); break;
    case "library-report": openAnswerReport("library", composerProvider().note); break;
    case "report-answer": {
      const reply = getThread()?.messages[Number(d.i)];
      if (reply?.text) openAnswerReport("chat", { question: reply.q, text: reply.text });
      break;
    }
    case "settings":
      showSheet("settings");
      break;
    case "hide-forecast": {
      const today = localDay();
      if (db.homeCards) delete db.homeCards[db.profile];
      db.dismissed ||= {};
      db.dismissed[db.profile] ||= {};
      const ids = db.dismissed[db.profile][today] || [];
      db.dismissed[db.profile][today] = [...new Set([...ids, d.id])];
      persist();
      render();
      break;
    }
    case "restore-meal": {
      const dismissed = db.dismissed?.[db.profile], today = localDay();
      if (dismissed?.[today]) dismissed[today] = dismissed[today].filter(id => id !== d.id);
      persist(); render(); break;
    }
    case "restore-forecast":
      if (db.dismissed?.[db.profile]) delete db.dismissed[db.profile][localDay()];
      persist(); render(); break;
    case "new-recipe":
      showSheet(a, { id: d.id, entry: d.entry }, $("#sheet").open);
      break;
    case "home-bottle":
    case "pickup-note":
      showSheet(a, {...d});
      if (a === "home-bottle" && d.photo) $("#bottle-photo")?.click();
      break;
    case "home-recipe": {
      const draft = currentDraft(d.id);
      if (!draft) break;
      draft.touchedAt = Date.now();
      persist();
      openRecipePage({ type: "saved", id: draft.id });
      break;
    }
    case "home-ingredients":
      if (currentDraft(d.id)) {
        showSheet(a, { id: d.id }, $("#sheet").open);
        if (d.photo) $("[data-kitchen-photo]")?.click();
      }
      break;
    case "review-draft":
      if (currentDraft(d.id)) { buildLog({draftId:d.id}); showSheet("log", {}, $("#sheet").open); }
      break;
    case "save-food-log": void saveFoodLog(Number(d.i)); break;
    case "edit-food-log":
      if (currentFoodTurn(Number(d.i))) showSheet("food-log-edit",{i:Number(d.i)});
      break;
    case "new-meal":
    case "repeat-meal":
      if (hosted) {startFoodLog("Meal",profileEntry(d.id));break;}
      buildLog({suggested:true,entryId:d.id}); showSheet("log", {}, $("#sheet").open); break;
    case "home-symptom":
      showSheet("home-checkin",{meal:d.id || null}); break;
    case "attachment-view":
      showSheet("attachment-view", {i:Number(d.i),extra:d.extra});
      break;
    case "pick-date":
      if (page === "chart") {
        range = {start:d.date, end:d.date};
        render();
        $('[aria-controls="date-panel"]').focus({preventScroll:true});
      } else updateJournalPeriod({date:d.date, period:"day"}, '[aria-controls="date-panel"]');
      break;
    case "insights-tab":
      if (page !== d.page || health.metric) go(d.page);
      $('[data-a="insights-tab"][aria-pressed="true"]')?.focus({preventScroll:true});
      break;
    case "check-in-trend": {
      const context = reviewContext();
      const finding = d.key && reviewFinding(d.key,context);
      const entry = d.id && profileEntry(d.id);
      const date = entry?.aboutDate || entry?.date || (finding ? context.report.through : health.date);
      Object.assign(health, {period:entry || finding ? "week" : health.period, date, metric:"bloating", focus:null,
        checkInDay:entry ? date : null, checkInRange:finding ? { start:context.report.since, end:context.report.through, ids:finding.evidenceIds } : null});
      go("timeline",{keepTrendView:true});
      $("#health-detail-title")?.focus({preventScroll:true});
      break;
    }
    case "check-in-day":
      health.checkInDay = d.date;
      render();
      $('[data-a="check-in-day"][aria-pressed="true"]')?.focus({preventScroll:true});
      break;
    case "journal-day":
      openJournalDay(d.date);
      break;
    case "journal-categories":
      journalEntryView = "browse";
      journalCustomRange = null;
      go("entries");
      $("[data-a=journal-records]")?.focus({ preventScroll: true });
      break;
    case "journal-records":
      openJournalRecords();
      break;
    case "chat-back": {
      const t = getThread();
      const origin = chatOrigin(t);
      if (origin === "entries" && t.journal) {
        const { day, date, period, range: customRange, view } = t.journal;
        ({ filter, trackerFilter } = t.journal);
        journalEntryView = view || "records";
        journalCustomRange = day ? null : customRange;
        Object.assign(health, { date: day || date || health.date, period: day ? "day" : period || health.period, focus: null });
      }
      if (origin === "timeline" && t.trend) Object.assign(health, t.trend);
      go(origin, { keepTrendView: origin === "timeline" });
      break;
    }
    case "nav":
      if (trackerFilter) journalCustomRange = null;
      filter = "All";
      trackerFilter = "";
      if (d.page === "entries") { openJournalDay(localDay()); break; }
      go(d.page);
      break;
    case "log-tracker": {
      const tracker = trackerById(d.id);
      if (!tracker) break;
      if (tracker.id === "meal") {
        showSheet("meal-picker", {}, true);
      } else {
        const previous = tracker.id === "lab" ? null : myEntries().filter(entry => entryTrackerId(entry) === tracker.id)
          .sort(recentEntryFirst)[0];
        showSheet("tracker-log", { tracker, previous }, $("#sheet").open);
      }
      break;
    }
    case "tracker-settings":
      showSheet(a, {}, $("#sheet").open);
      break;
    case "tracker-editor": {
      const tracker = d.id ? trackerById(d.id) : null;
      if (d.id && !tracker?.p) break;
      showSheet(a, { tracker }, $("#sheet").open);
      break;
    }
    case "tracker-pin": {
      if (!trackerById(d.id)) break;
      const pins = (db.trackerPins ??= {})[db.profile] ??= [];
      const index = pins.indexOf(d.id);
      if (index === -1) pins.push(d.id);
      else pins.splice(index, 1);
      persist();
      drawSheet();
      $(`[data-a="tracker-pin"][data-id="${CSS.escape(d.id)}"]`)?.focus({ preventScroll: true });
      break;
    }
    case "tracker-history": {
      if (!trackerById(d.id)) break;
      filter = "All";
      trackerFilter = d.id;
      journalEntryView = "records";
      const dates = myEntries().filter(e => entryTrackerId(e) === d.id).map(e => e.date).sort();
      journalCustomRange = dates.length ? { start: dates[0], end: dates.at(-1) } : null;
      go("entries");
      break;
    }
    case "log-again": {
      const entry = profileEntry(d.id);
      if (!entry) break;
      if (hosted && (entry.foodLog || entry.type==="Drink" || (entry.reportedFoods && !entry.recipeSnapshot))) {startFoodLog(entry.type,entry);break;}
      const tracker = trackerById(entryTrackerId(entry));
      if (tracker?.id === "meal" && !entry.formula) {
        buildLog({ suggested: true, entryId: d.id });
        showSheet("log", {}, true);
      } else if (tracker) showSheet("tracker-log", { tracker, entry, repeat: true }, true);
      break;
    }
    case "retry-library": $("#main").replaceChildren(); render(); break;
    case "drafts":
      go("library"); break;
    case "capture":
      showSheet(a, {}, $("#sheet").open);
      break;
    case "link-view":
    case "archive":
    case "account-name":
    case "situations":
      showSheet(a);
      break;
    case "pick-composer-file":
      cancelDictation();
      document.getElementById(d.input)?.click();
      break;
    case "pick-context-photo":
      document.getElementById(d.input)?.click();
      break;
    case "voice":
      toggleDictation();
      break;
    case "cancel-dictation":
      cancelDictation();
      $('#compose [data-a="voice"]')?.focus({ preventScroll: true });
      break;
    case "switch-profile":
    case "profiles":
      showSheet(a, {}, $("#sheet").open);
      break;
    case "profile-editor":
      if (d.p && !hasProfile(db, d.p)) break;
      showSheet(a, {p:d.p}, true);
      $("#profile-form input").focus({ preventScroll: true });
      break;
    case "profile-delete":
      if (hasProfile(db, d.p) && Object.keys(db.profiles).length > 1) showSheet(a, {p:d.p}, true);
      break;
    case "profile-delete-confirm": {
      const active = db.profile === d.p;
      if (!deleteProfile(db, d.p)) break;
      reviewCache.delete(d.p);
      if (currentReview?.profileId === d.p) currentReview = null;
      if (active) {
        selectProfile(db.profile);
        go(profilePage());
        showSheet("profiles");
      } else {
        sheetStack.pop();
        sheetBack();
      }
      void saveProfileChange("Profile deleted");
      break;
    }
    case "profile": {
      if (!hasProfile(db, d.p)) break;
      if (db.profile === d.p) { closeSheet(); break; }
      const fromHeader = sheetState?.kind === "switch-profile";
      selectProfile(d.p);
      persist();
      go(profilePage());
      if (fromHeader) ($('[data-a="open-drawer"]') || $(".header-profile")).focus({ preventScroll: true });
      break;
    }
    case "scenario":
      startCase(d.id, d.q);
      break;
    case "thread": {
      const t = db.threads.find((x) => x.id === d.id);
      if (!t || !hasProfile(db, t.p)) break;
      if (t.p !== db.profile) { selectProfile(t.p); persist(); }
      if (t.topic === "discover") {
        if (discoveryThreadId !== t.id) {
          discoveryText = "";
          discoveryMedia = null;
        }
        discoveryThreadId = t.id;
        if (page === "library" && libraryAssistant && $("#chow-chow-recipe-workspace")?.dataset.profile === t.p) {
          closeSheet();
          if (recipeAt(location.hash)) {
            recipeOrigin = null;
            activeRecipeHash = "";
            history.replaceState(null, "", "#library");
            libraryAssistant.closeRecipe(false);
          }
          libraryAssistant.openConversation(t);
        } else go("library");
        break;
      }
      activeThread = t.id;
      pendingMedia = null;
      go("chat");
      break;
    }
    case "dismiss":
      closeSheet();
      break;
    case "sheet-back":
      sheetBack();
      break;
    case "ask-insight": {
      const finding = reviewFinding(d.key, reviewContext());
      if (finding) stageQuestion("What does this insight say, and how was it calculated?", "insight", {insightKey:finding.key}, finding.title);
      break;
    }
    case "retry-chat-turn": {
      const thread = getThread(), turn = thread?.messages[Number(d.i)];
      if (thread?.p === db.profile && turn?.answerUnavailable && !pendingTurns.has(turn.turnId)) {
        void requestAnswer(thread, turn);
        render();
      }
      break;
    }
    case "save-chat-meal": {
      const thread = getThread();
      const turn = thread?.messages[Number(d.i)];
      if (!currentFoodTurn(Number(d.i))) break;
      const meal = turn.mealDraft, id = "chat-meal-" + turn.turnId;
      if (getEntry(id)) break;
      const saved = currentDraft(turn.recipeId);
      const snapshot = turn.recipeSnapshot || (saved && recipeSnapshot(saved, foodName));
      turn.savedEntryId = id;
      turn.ids = [id];
      addRecord({id, type:"Meal", title:meal.title, date:meal.date, time:meal.time,
        reportedFoods:meal.foods, ...(meal.mealPeriod ? {mealPeriod:meal.mealPeriod} : {}), ...(meal.portion != null ? {portion:meal.portion} : {}),
        ...(snapshot ? {draftId:saved?.id,recipeSnapshot:snapshot,rows:recipePortion(snapshot,meal.portion)} : {})}, "Meal saved to Journal");
      break;
    }
    case "review-save-recipe": {
      const context = reviewContext();
      const finding = reviewFinding(d.key, context);
      const step = finding && nextStep(finding, context.report, context.entries, context.drafts);
      if (step?.action !== "review-save-recipe") break;
      db.drafts.unshift({id:uid(), p:db.profile, ...step.draft});
      const saved = persist();
      redrawReview();
      if (sheetState?.kind === "review-detail") drawSheet();
      if (saved) toast("Saved to your recipes");
      break;
    }
    case "food-detail":
    case "food-nutrition":
    case "food-index":
    case "food-match": {
      const entry=profileEntry(d.id);
      if (entry && isMealEntry(entry) && journalFoods(entry)[Number(d.i)]) showSheet(a,d,$("#sheet").open);
      break;
    }
    case "review-question":
    case "review-detail":
    case "entry":
    case "all-sources":
      showSheet(a, d, $("#sheet").open);
      break;
    case "citation-sources":
      showCitationSources(getThread()?.messages[Number(d.i)]?.catalogSources);
      break;
    case "edit": {
      const entry = profileEntry(d.id);
      if (!entry) break;
      const tracker = trackerById(entryTrackerId(entry));
      if (hosted && (entry.foodLog || entry.type==="Drink" || entry.reportedFoods?.length && !entry.recipeSnapshot)) {startFoodLog(entry.type,entry,true);break;}
      if (entry.trackerId && tracker && tracker.id !== "meal") showSheet("tracker-log", { tracker, entry }, true);
      else showSheet(a, d, $("#sheet").open);
      break;
    }
    case "recipe":
      {
        const entry = profileEntry(d.id || getThread()?.entryId);
        if (entry?.recipeSnapshot || entry?.rows?.length) {
          openRecipePage({ type: "meal", id: entry.id }, { section: d.section || (d.id ? "" : "chart") });
        } else toast("Choose a meal with recipe details.");
      }
      break;
    case "nutrient-ingredient":
      workMeal.nutrientOpen = true;
      sourceIndex = Number(d.i);
      drawSheet();
      break;
    case "ingredient":
      sourceIndex = Number(d.i);
      drawSheet();
      break;
    case "grams": {
      const n = Number($("#grams").value);
      if (!(n > 0 && n <= 3000)) {
        toast("Enter a weight above 0 and up to 3,000 g.");
        return;
      }
      workMeal.rows[sourceIndex][1] = n;
      drawSheet();
      break;
    }
    case "match":
    case "match-label":
      showSheet(a, {}, a === "match");
      break;
    case "unmatched-food":
      showSheet("unmatched-food", {}, true);
      break;
    case "resolve-food":
      showSheet("match", { unresolved: Number(d.i) }, true);
      break;
    case "pick-match":
      if (sheetState.kind === "match") {
        if (sheetState.data.unresolved !== undefined) {
          const j = sheetState.data.unresolved;
          sheetState = {
            kind: "resolved-weight",
            data: { j, code: Number(d.code) },
          };
          drawSheet();
        } else {
          workMeal.rows[sourceIndex][0] = Number(d.code);
          sheetBack();
        }
      } else {
        closeSheet();
        addTurn("Use " + foodsByCode.get(Number(d.code)).name, "matched", {
          code: Number(d.code),
          name: foodsByCode.get(Number(d.code)).name,
        });
        render();
      }
      break;
    case "save-recipe": {
      const e = getEntry(workMeal.id);
      e.rows = workMeal.rows.map((x) => [...x]);
      e.unmatched = [...workMeal.unmatched];
      e.revised = true;
      e.compositionAdjusted = true;
      persist();
      if (recipeAt(location.hash)?.type === "meal") {
        closeSheet();
        libraryAssistant?.updateRecipe();
      } else {
        showSheet("entry", { id: e.id });
        render();
      }
      toast("Ingredient changes saved");
      break;
    }
    case "ask-recipe": {
      const id = workMeal.id;
      stageQuestion("How was this recipe’s score calculated?", "evidence", { entryId: id }, getEntry(id)?.title);
      break;
    }
    case "ask-entry":
    case "ask-point":
    case "view-ask": {
      const e = getEntry(d.id);
      if (a === "view-ask" || a === "ask-point") {
        const svg = document.querySelector("svg.plot").cloneNode(true);
        svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        svg.setAttribute("width", "600");
        svg.setAttribute("height", "210");
        const label = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "title",
        );
        label.textContent = "Food Inflammation Index · " + shortDate(e.date);
        svg.prepend(label);
        pendingMedia = {
          name: `Chart selection · ${shortDate(e.date)} · ${e.title}`,
          src:
            "data:image/svg+xml;charset=utf-8," +
            encodeURIComponent(new XMLSerializer().serializeToString(svg)),
        };
      }
      const k =
        e.type === "Measurement"
          ? "measurement"
          : e.formula
            ? "formulaHistory"
            : e.type === "Symptom" && e.meal
              ? "chart"
              : e.rows
                ? "chart"
                : "record";
      stageQuestion(
        a === "ask-entry" ? "Tell me about this entry." : "What happened here?",
        k,
        {
          entryId: e.type === "Symptom" && e.meal ? e.meal : e.id,
          date: e.date,
        },
        e.title + " · " + shortDate(e.date),
      );
      break;
    }
    case "link-record": {
      const t = getThread(),
        e = getEntry(d.id);
      t.entryId = e.id;
      t.date = e.date;
      closeSheet();
      addTurn(
        "Use " + e.title + " on " + shortDate(e.date),
        e.type === "Measurement" ? "measurement" : e.rows ? "chart" : "record",
      );
      render();
      focusLast();
      break;
    }
    case "open-chart": {
      const t = getThread();
      if (t) {
        range = { start: t.start, end: t.end };
        selectedMealId = t.entryId;
        selectedDay = t.date;
      }
      go("chart");
      break;
    }
    case "dot-entry":
      showSheet("entry", { id: d.id });
      break;
    case "point":
      selectedMealId = d.id;
      selectedDay = getEntry(d.id).date;
      render();
      break;
    case "filter": {
      const fromPanel = $("#filter-panel")?.hidden === false;
      filter = d.value;
      if (trackerFilter) {
        journalCustomRange = null;
        history.replaceState(null, "", entriesHash());
      }
      trackerFilter = "";
      render();
      if (fromPanel) $('[aria-controls="filter-panel"]')?.focus({preventScroll:true});
      break;
    }
    case "recheck": {
      const t = getThread(),
        r = t.messages[Number(d.i)];
      addTurn(r.q, r.kind, r.data, t);
      render();
      focusLast();
      break;
    }
    case "choice": {
      const t = getThread(),
        r = t.messages[Number(d.i)],
        c = r.choices[Number(d.j)];
      if (c.act) {
        chooseAction(c.act, { ...c.data, i: Number(d.i) });
        return;
      }
      addTurn(c.label, c.intent, c.data);
      render();
      focusLast();
      break;
    }
    case "draft": {
      const recipe = d.recipe;
      const prior = db.drafts.find(
        (x) => x.recipe === recipe && x.p === db.profile,
      );
      if (!prior) {
        let rows;
        if (/bowl|dressing/i.test(recipe)) {
          rows = bowl();
          if (d.beanCode) rows[0][0] = Number(d.beanCode);
          else if (/white bean/i.test(recipe)) rows[0][0] = codes.white;
          if (/canola/i.test(recipe)) rows[3][0] = codes.canola;
          if (/lemon dressing/i.test(recipe)) rows = null;
        }
        db.drafts.unshift({ id: uid(), p: db.profile, recipe, rows, touchedAt:Date.now() });
        persist();
      }
      go("library");
      break;
    }
    case "log-form":
      if (hosted && !d.id) {startFoodLog("Meal");break;}
    case "log-draft":
      buildLog({ draftId: d.id });
      if (
        voiceText.match(/half/i) ||
        getThread()?.messages.at(-1)?.q.match(/half/i)
      )
        logDraft.portion = "0.5";
      showSheet("log");
      break;
    case "drink-log":
      if (hosted) {startFoodLog("Drink");break;}
      showSheet("drink", { ml: getThread()?.messages[d.i]?.data.ml || 250 });
      break;
    case "save-formula":
      showSheet("formula", { value: d.value });
      break;
    case "clear-question-context":
      stagedQuestion = null;
      pendingMedia = null;
      renderComposer();
      $("#question").focus({ preventScroll: true });
      break;
    case "remove-media":
      attachmentController?.abort();
      if (composerProvider()) discoveryMedia = null;
      else pendingMedia = null;
      renderComposer();
      $("#question").focus({ preventScroll: true });
      break;
    case "timeline":
      go("timeline");
      break;
  }
}
function focusLast() {
  requestAnimationFrame(() =>
    document
      .querySelector(".turn:last-of-type")
      ?.scrollIntoView({ block: "start", behavior: "auto" }),
  );
}
function updateDictationControls() {
  const form = $("#compose");
  if (!form) return;
  const controls = form.querySelector(".compose-dictation");
  controls.hidden = !dictation;
  controls.querySelector('[role="status"]').textContent = dictation?.status || "";
  const mic = form.querySelector('[data-a="voice"]');
  const label = dictation ? "Stop dictation" : "Dictate a voice note";
  mic.title = label;
  mic.setAttribute("aria-label", label);
  mic.disabled = dictation?.finishing ?? false;
  mic.innerHTML = icon(dictation ? "stop" : "mic");
  form.querySelector(".send").disabled = Boolean(dictation || composerMedia()?.reading ||
    (form.hasAttribute("data-discovery") && discoveryComposerState?.pending));
}
function cancelDictation() {
  if (!dictation) return;
  const { recognition } = dictation;
  dictation = null;
  recognition.abort();
  updateDictationControls();
}
function toggleDictation() {
  if (dictation) {
    if (dictation.finishing) return;
    dictation.finishing = true;
    dictation.status = "Finishing dictation…";
    updateDictationControls();
    dictation.recognition.stop();
    return;
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const fallback = "Dictation is unavailable. Type or use your keyboard’s microphone.";
  if (!Recognition) {
    $("#question").focus();
    toast(fallback);
    return;
  }
  const recognition = new Recognition();
  const session = { recognition, status: "Starting dictation…", finishing: false };
  const transcript = [];
  function finish(error) {
    if (dictation !== session) return;
    dictation = null;
    const text = transcript.join(" ").trim();
    if (text) {
      const field = $("#question");
      const draft = field.value.trimEnd();
      const value = draft ? draft + " " + text : text;
      if (field.form.hasAttribute("data-discovery")) setLibraryComposerText(value.slice(0, field.maxLength));
      else voiceText = value;
      field.value = field.form.hasAttribute("data-discovery") ? libraryComposerText(composerProvider()) : voiceText;
      rememberTab();
    }
    updateDictationControls();
    if (!text) {
      toast(error === "not-allowed" ? "Allow microphone access in your browser or use your keyboard’s microphone." :
        error && error !== "no-speech" ? fallback : "No speech was detected. Tap the mic to try again.");
    }
  }
  recognition.lang = document.documentElement.lang;
  recognition.continuous = true;
  recognition.onstart = () => {
    if (dictation !== session || session.finishing) return;
    session.status = "Listening…";
    updateDictationControls();
  };
  recognition.onresult = ({ resultIndex, results }) => {
    for (let i = resultIndex; i < results.length; i++) {
      if (results[i].isFinal) transcript[i] = results[i][0].transcript.trim();
    }
  };
  recognition.onerror = ({ error }) => finish(error);
  recognition.onend = () => finish();
  dictation = session;
  updateDictationControls();
  try {
    recognition.start();
  } catch {
    finish("unavailable");
  }
}
async function attachFile(file, isPhoto) {
  attachmentController?.abort();
  const controller = new AbortController();
  attachmentController = controller;
  const origin = { page, activeThread, profile: db.profile, provider: composerProvider() };
  const current = () => !controller.signal.aborted && origin.page === page &&
    origin.activeThread === activeThread && origin.profile === db.profile &&
    origin.provider?.send === composerProvider()?.send && origin.provider?.scope === composerProvider()?.scope;
  try {
    const media = isPhoto ? await imagePreview(file, hosted ? 1100 : 540) : await readDocument(file);
    if (!current()) return;
    if (isPhoto) attachedPhotos.set(media, file);
    if (composerProvider()) discoveryMedia = media;
    else pendingMedia = media;
    renderComposer();
    if (!$("#sheet").open) $("#question")?.focus();
  } catch (error) {
    if (current()) toast(isPhoto ? "Could not read this image. Try a JPEG or PNG." : error.message);
  }
}
async function readDocument(file) {
  if (!/\.(pdf|txt|csv|tsv)$/i.test(file.name)) {
    throw Error("Choose a PDF, TXT, CSV or TSV file.");
  }
  if (file.size > 1024 * 1024) throw Error("Choose a file up to 1 MB.");
  if (!file.size) throw Error("This file is empty.");
  if (/\.pdf$/i.test(file.name) && (await file.slice(0, 5).text()) !== "%PDF-") {
    throw Error("Choose a valid PDF file.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return { name: file.name.slice(0, 120), document: btoa(binary) };
}
async function readAttachedLabel(media, file, discovery = false) {
  media.capture = true;
  if (media.code || location.protocol === "file:") return;
  attachmentController?.abort();
  const controller = new AbortController();
  attachmentController = controller;
  media.reading = true;
  renderComposer();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const url = new URL("../../inflammation/menu-ocr.mjs", location.href).href;
    const { readMenuPhoto } = await import(url);
    media.code = labelMatch(await readMenuPhoto(file, () => {}, { signal: controller.signal }));
  } catch {
    // The answer can ask for the food's name when the label can't be read.
  } finally {
    clearTimeout(timer);
    media.reading = false;
    if ((discovery ? discoveryMedia : pendingMedia) === media) renderComposer();
  }
}
async function sendDiscoveryQuestion(form) {
  const active = composerProvider();
  const media = active?.textOnly ? null : discoveryMedia;
  if (!active || active.pending || dictation || media?.reading) return;
  const draft = form.querySelector("textarea").value.trim();
  if (active.textOnly) {
    if (!draft) return;
    dismissMobileKeyboard();
    setLibraryComposerText("", active);
    renderComposer();
    void active.send(draft);
    return;
  }
  let context = "";
  const photo = attachedPhotos.get(media);
  if (photo && (!draft || /\b(?:label|ingredient list)\b/i.test(draft))) {
    await readAttachedLabel(media, photo, true);
    if (discoveryMedia !== media || composerProvider()?.send !== active.send ||
        composerProvider()?.scope !== active.scope || dictation || form.querySelector("textarea").value.trim() !== draft) return;
  }
  const matchedFood = foodsByCode.get(media?.code)?.name;
  if (matchedFood) context = `Use ${matchedFood} in the recipe.`;
  if (media?.document && /\.(?:txt|csv|tsv)$/i.test(media.name)) {
    const bytes = Uint8Array.from(atob(media.document.slice(0, 360)), char => char.charCodeAt(0));
    context = new TextDecoder().decode(bytes).replace(/\s+/g, " ").trim();
  }
  if (!draft && !context) {
    if (media) toast(media.src ? "Type the food’s name so Chow Chow can find recipes for it." :
      "Tell Chow Chow which ingredients from the file to use.");
    $("#compose[data-discovery] textarea")?.focus();
    return;
  }
  dismissMobileKeyboard();
  const question = draft || "What could I cook with these ingredients?";
  discoveryText = "";
  discoveryMedia = null;
  renderComposer();
  void active.send(question, {context, media: media && {name:media.name, src:media.src}});
}
async function imagePreview(file, maxSide = 540) {
  if (!file || !file.type.startsWith("image/"))
    throw Error("Choose an image file.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * ratio));
    canvas.height = Math.max(1, Math.round(img.height * ratio));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return {
      name: file.name.slice(0, 90),
      src: canvas.toDataURL("image/jpeg", 0.68),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
document.addEventListener("click", event => {
  for (const menu of document.querySelectorAll(".reply-more[open]")) {
    if (!menu.contains(event.target) || event.target.closest(".reply-menu button")) menu.open = false;
  }
}, true);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
    const trigger = $('.journal-day-tools [aria-expanded="true"]');
    if (trigger) {
      togglePanel(trigger);
      trigger.focus();
      event.preventDefault();
    }
  }
  const menu = event.target.closest(".reply-more[open]");
  if (event.key === "Escape" && menu) {
    menu.open = false;
    menu.querySelector("summary").focus();
    event.preventDefault();
  }
});
document.addEventListener("click", (ev) => {
  const inflammationLink = ev.target.closest("[data-inflammation-link]");
  if (inflammationLink && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) {
    ev.preventDefault();
    const hash = inflammationLink.getAttribute("href");
    const recipe = recipeAt(hash);
    if (recipe) openRecipePage(recipe, {section: recipe.section, method: recipe.method});
    else openInflammationPage(inflammationAt(hash));
    return;
  }
  const recipeLink = ev.target.closest("[data-catalog-recipe]");
  if (recipeLink && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey) {
    ev.preventDefault();
    openRecipePage({ type: "catalog", id: recipeLink.dataset.catalogRecipe });
    return;
  }
  const addRow = ev.target.closest("[data-add-form-row]");
  if (addRow) {
    const root = addRow.closest("[data-form-rows]");
    const list = root.querySelector("[data-row-list]");
    if (list.children.length >= 30) { toast("You can add up to 30 rows."); return; }
    list.append(root.querySelector("template").content.cloneNode(true));
    list.lastElementChild.querySelector("input:not([type=hidden])")?.focus();
    return;
  }
  const removeRow = ev.target.closest("[data-remove-form-row]");
  if (removeRow) {
    const root = removeRow.closest("[data-form-rows]");
    const list = root.querySelector("[data-row-list]");
    removeRow.closest("[data-form-row]").remove();
    if (!list.children.length) list.append(root.querySelector("template").content.cloneNode(true));
    root.querySelector("[data-add-form-row]").focus();
    return;
  }
  const target = ev.target.closest("[data-a]");
  if (target) {
    if (target.dataset.a === "toggle-panel") { togglePanel(target); return; }
    if (target.dataset.a === "rate-answer") {
      rateAnswer(getThread()?.messages[Number(target.dataset.i)], target);
      return;
    }
    if (target.dataset.a === "rate-note") {
      const note = composerProvider()?.note;
      rateAnswer(note?.reply || note, target);
      return;
    }
    if (target.closest("#journal-drawer")) $("#journal-drawer").close();
    if (target.dataset.a === "dismiss-drawer") return;
    chooseAction(target.dataset.a, target.dataset);
    return;
  }
  if (ev.target === $("#journal-drawer")) {
    const rect = ev.target.getBoundingClientRect();
    if (ev.clientX < rect.left || ev.clientX > rect.right || ev.clientY < rect.top || ev.clientY > rect.bottom) ev.target.close();
    return;
  }
  const plot = ev.target.closest(".health-page [data-health-times]");
  if (plot) {
    const box = plot.getBoundingClientRect();
    const [start, end] = healthBounds(health);
    const piece = Math.max(0, Math.min(1, (ev.clientX - box.left) / box.width));
    const date = chartDayAt(plot.dataset.healthTimes, start + (end - start) * piece);
    if (date) openJournalDay(date);
    return;
  }
  const card = ev.target.closest("[data-health-card]");
  if (card && !ev.target.closest("button,summary,details,select,label,input,a")) {
    chooseAction("health-metric", { key: card.dataset.healthCard });
  }
});
enableCardDragging(document, (key, index) => changeCharts(key, "move", index));
document.addEventListener("keydown", (ev) => {
  if (ev.target.matches(".plot .dot") && ["Enter", " "].includes(ev.key)) {
    ev.preventDefault();
    chooseAction(ev.target.dataset.a, ev.target.dataset);
  }
  if (
    ev.target.id === "question" &&
    ev.key === "Enter" &&
    !ev.shiftKey &&
    !ev.isComposing
  ) {
    ev.preventDefault();
    ev.target.form.requestSubmit();
  }
});
document.addEventListener("input", (ev) => {
  if (ev.target.name === "ingredient-name") {
    const list = $("#recipe-foods");
    const terms = ev.target.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (list) list.innerHTML = terms.join("").length < 2 ? "" :
      [...foodsByCode.values()].filter(food => terms.every(term => food.name.toLowerCase().includes(term))).slice(0, 15)
        .map(food => `<option value="${esc(food.name)}"></option>`).join("");
  }
  if (ev.target.id === "archive-query") archiveResults(ev.target.value);
  if (ev.target.id === "match-query") matches(ev.target.value);
  if (ev.target.id === "question") {
    if (ev.target.form.hasAttribute("data-discovery")) setLibraryComposerText(ev.target.value);
    else voiceText = ev.target.value;
    sizeMobileDraft(ev.target);
    updateComposerAction(ev.target.form);
    rememberTab();
  }
  if (ev.target.id === "health-time") {
    const label = healthTimeText(Number(ev.target.value));
    $("#health-time-value").textContent = label;
    ev.target.setAttribute("aria-valuetext", label);
  }
});
document.addEventListener("change", async (ev) => {
  const el = ev.target;
  if (el.name === "field-kind") {
    for (const config of el.closest("[data-form-row]").querySelectorAll("[data-field-config]")) {
      config.hidden = config.dataset.fieldConfig !== el.value;
    }
    return;
  }
  if (el.id === "journal-view") {
    setView(el.value);
    return;
  }
  if (el.id === "health-add" && el.value) {
    changeCharts(el.value, "add");
    return;
  }
  if (el.id === "health-nutrient") {
    (db.timelineLayouts ??= {})[db.profile] = { ...currentLayout(), nutrient: el.value };
    persist();
    health.focus = null;
    render();
    $("#health-nutrient")?.focus({ preventScroll: true });
    return;
  }
  if (el.id === "health-time") {
    health.focus = Number(el.value);
    render();
    $("#health-time")?.focus({ preventScroll: true });
    return;
  }
  if (el.id === "health-date" && el.value) {
    updateJournalPeriod({ date: el.value }, "#health-date");
    return;
  }
  if ((el.id === "compare-first" || el.id === "compare-second") && sheetState?.kind === "health-compare") {
    sheetState.data = { first: $("#compare-first").value, second: $("#compare-second").value };
    drawSheet();
    $("#" + el.id).focus();
    return;
  }
  if (el.id === "connection-file" && el.files[0]) {
    const currentSheet = sheetState;
    const file = el.files[0];
    let preview;
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("Choose a CSV smaller than 2 MB.");
      const rows = readConnectionFile(await file.text());
      const records = newMeasurements(rows, myEntries());
      preview = { records, duplicates: rows.length - records.length };
    } catch (error) {
      preview = { error: error.message };
    }
    if (sheetState === currentSheet) {
      connectionPreview = preview;
      drawSheet();
    }
    return;
  }
  if (el.id === "lab-report-file") {
    const owner = sheetState;
    const form = el.form;
    const submit = form.querySelector('button[type="submit"]');
    const status = form.querySelector("[data-lab-report-name]");
    const file = el.files[0];
    if (!file) return;
    submit.disabled = true;
    owner.data.report = null;
    try {
      if (file.size > 1024 * 1024) throw Error("Choose a lab report smaller than 1 MB.");
      const signatures = {
        "application/pdf": [37, 80, 68, 70, 45], "image/jpeg": [255, 216, 255], "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
      };
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!signatures[file.type]?.every((byte, index) => bytes[index] === byte)) throw Error("Choose a valid PDF, JPEG or PNG report.");
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const report = { name: file.name.slice(0, 120), src: "data:" + file.type + ";base64," + btoa(binary) };
      if (sheetState === owner && el.files[0] === file) {
        owner.data.report = report;
        status.textContent = report.name;
      }
    } catch (error) {
      if (sheetState === owner && el.files[0] === file) status.textContent = error.message;
    } finally {
      if (el.files[0] === file) submit.disabled = false;
    }
    return;
  }
  if ((el.hasAttribute("data-kitchen-photo") || el.id === "bottle-photo") && el.files[0]) {
    const owner = sheetState, file = el.files[0];
    const form = el.form;
    const save = form.querySelector("button.solid");
    save.disabled = true;
    try {
      const media = await imagePreview(file);
      if (sheetState !== owner || !form.isConnected || el.files[0] !== file) return;
      owner.data.media = media;
      form.querySelector(".kitchen-preview").innerHTML = `<img class="thumb" src="${esc(media.src)}" alt="Selected photo for review">`;
    } catch { toast("Could not read that photo. Choose a JPEG or PNG."); }
    finally { if (el.files[0] === file) save.disabled = false; }
    return;
  }
  if (["attach-photo", "attach-file"].includes(el.id) && el.files?.[0]) {
    const file = el.files[0];
    el.value = "";
    await attachFile(file, el.id === "attach-photo");
    return;
  }
  if (el.dataset.keepLogRecipe!==undefined) {const turn=currentFoodTurn(Number(el.dataset.keepLogRecipe));if(turn){turn.mealDraft.keepRecipe=el.checked;persist();}return;}
  if (el.id === "nutrient-choice") {
    workMeal.nutrient = Number(el.value);
    workMeal.nutrientOpen = true;
    drawSheet();
    return;
  }
  if (el.id === "chart-entry") {
    selectedMealId = el.value;
    selectedDay = getEntry(el.value).date;
    render();
    return;
  }
  if (el.hasAttribute("data-meal-photo") && el.files?.[0]) {
    const owner = sheetState;
    const form = el.form;
    const meal = logDraft;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      const m = await imagePreview(el.files[0]);
      if (owner === sheetState && meal === logDraft && form.isConnected) {
        const photo = el.dataset.mealPhoto;
        meal[photo] = m;
        form.querySelector(`[data-photo-preview="${photo}"]`).innerHTML = `<img class="thumb" src="${esc(m.src)}" alt="${photo} photo">`;
      }
    } catch {
      toast("Could not read this image. Try a JPEG or PNG.");
    } finally { if (submit) submit.disabled = false; }
    return;
  }
  if (el.dataset.volume !== undefined) {
    getThread().messages[Number(el.dataset.volume)].data.ml = Number(el.value);
    persist();
    render();
  }
  if (el.closest("#logmeal") && !el.hasAttribute("data-meal-photo")) {
    const data = Object.fromEntries(new FormData(el.form));
    try {
      $("#kcal").textContent = mealEnergy(chosenMealRows(mealRecipe(el.form, data), Number(data.portion), data.title));
    } catch { $("#kcal").textContent = mealEnergy(null); }
  }
});
$("#sheet").addEventListener("cancel", () => {
  sheetStack = [];
  sheetState = null;
});
document.addEventListener("submit", async (ev) => {
  const form = ev.target;
  ev.preventDefault();
  if (!db) return;
  const d = Object.fromEntries(new FormData(form));
  const data = sheetState?.data || {};
  switch (form.id) {
    case "food-log-editor": {
      const turn=currentFoodTurn(data.i);
      if (!turn) {closeSheet();break;}
      const prev=turn.mealDraft;
      const foods=prev.foods.map((f,i)=>{
        const name=d["name-"+i].trim(),amount=d["amount-"+i].trim(),choice=d["ref-"+i];
        const amountEvidence=amount!==f.amount ? amount : f.amountEvidence;
        const scaleGrams=d["scale-"+i] ? Number(d["scale-"+i]) : null;
        if (name!==f.name) return {name,amount,amountEvidence,photoWeight:f.photoWeight,scaleGrams,known:true,query:name};
        const editedPortion=amount!==f.amount || scaleGrams!==(f.scaleGrams ?? null);
        return {...f,...(editedPortion ? {eatenGrams:undefined,eatenSource:undefined} : {}),amount,amountEvidence,scaleGrams,declinedReference:choice==="" && Boolean(f.options?.length),
          reference:choice==="" ? null : f.options?.[Number(choice)] || null};
      });
      turn.mealDraft={...prev,useSelectedRecipe:false,foods,mealPeriod:d.mealPeriod.trim(),title:d.title.trim(),type:d.type,date:d.date,time:d.time,
        keepRecipe:prev.keepRecipe,declinedDish:prev.declinedDish || Boolean(prev.dishReference && !d.useDish),
        dishReference:d.useDish ? prev.dishReference : null};
      closeSheet();persist();render();
      if (foods.some((f,i)=>f.name!==prev.foods[i].name)) {
        addTurn("Use my edited foods and amounts and find their Food DB matches.","mealCapture");render();
      }
      break;
    }
    case "answer-report-form": {
      const submit = form.querySelector("button");
      if (submit.disabled) break;
      submit.disabled = true;
      form.querySelector(".form-error").hidden = true;
      const report = { id: data.id, surface: data.surface, comment: d.comment };
      if (d.share) report.sharedReply = {
        question: data.question.slice(0, 2000), answer: data.answer.slice(0, 4000),
      };
      try {
        const response = await fetch("/api/knowledge/answer-report", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify(report), signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) {
          const problem = await response.json().catch(() => ({}));
          throw Error(problem.error || "Your report could not be sent. Try again.");
        }
        if (form.isConnected) closeSheet();
        toast("Your report was sent for review.");
      } catch (error) {
        if (form.isConnected) formError(form, error instanceof TypeError || error.name === "TimeoutError"
          ? "Your report could not be sent. Try again." : error.message);
      } finally {
        submit.disabled = false;
      }
      break;
    }
    case "tracker-editor-form": {
      try {
        const name = d.name.trim();
        if (!name || !Object.hasOwn(trackerGroups, d.group)) throw Error("Enter a tracker name and choose a group.");
        const fields = readRows(form, "fields", (get, checked) => {
          const label = get("field-label").trim(), kind = get("field-kind");
          const options = [...new Set(get("field-options").split(",").map(value => value.trim()).filter(Boolean))];
          if (!label || !Object.hasOwn(fieldKinds, kind)) throw Error("Give each field a name and type.");
          if (kind === "choice" && options.length < 2) throw Error("Enter at least two choices for " + label + ".");
          const old = data.tracker?.fields.find(field => field.id === get("field-id"));
          const unit = kind === "duration" ? "min" : kind === "number" ? get("field-unit").trim() : "";
          return {
            id: old && old.kind === kind && (old.unit || "") === unit ? old.id : uid(),
            label, kind, repeat: checked("field-repeat"), optional: checked("field-optional"),
            ...(unit ? { unit } : {}), ...(kind === "choice" ? { options } : {}),
            ...(kind === "duration" ? { min: 0.01 } : {}),
          };
        });
        const tracker = { id: data.tracker?.id || uid(), p: db.profile, name, group: d.group,
          version: (data.tracker?.version || 0) + 1, fields };
        if (data.tracker) Object.assign(data.tracker, tracker);
        else (db.trackers ??= []).push(tracker);
        persist();
        if (sheetStack.at(-1)?.kind === "tracker-settings") sheetBack();
        else showSheet("tracker-settings");
        toast("Tracker saved");
      } catch (error) { formError(form, error.message); }
      break;
    }
    case "tracker-log-form": {
      const { tracker, entry, repeat } = data;
      const editing = entry && !repeat;
      try {
        const fields = editing && entry.trackerValues ? entry.trackerValues : tracker.fields;
        const values = readTrackerFields(fields, Object.fromEntries(fields.map(field => [field.id, d["value-" + field.id]])));
        const labResults = tracker.id === "lab" ? readLabResults(readRows(form, "lab", get => ({
          name: get("lab-name"), value: get("lab-value"), unit: get("lab-unit"),
        }))) : null;
        const record = trackerRecord(tracker, values, { name: d.name?.trim(), notes: d.notes.trim(), date: d.date, time: d.time, labResults });
        if (tracker.id === "lab") record.labReport = data.report || (editing && !d.removeReport ? entry.labReport : null);
        if (editing) {
          if (tracker.p) record.title = entry.title;
          Object.assign(entry, record, { revised: true, trackerVersion: entry.trackerVersion, trackerName: entry.trackerName, trackerGroup: entry.trackerGroup });
          persist();
          showSheet("entry", { id: entry.id });
          render();
          toast("Entry updated");
        } else addRecord(record, "Entry saved to Journal");
      } catch (error) { formError(form, error.message); }
      break;
    }
    case "account-name": {
      const name = d.name.trim(), status = form.querySelector("[data-name-status]");
      if (!name) { status.textContent = "Enter your name."; return; }
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true;
      try {
        const firstName = !storageClient.displayName && db.profiles[db.profile] === "My profile";
        await storageClient.saveName(name);
        if (firstName) { db.profiles[db.profile] = name; persist(); }
        if (form.isConnected && $("#sheet").open && sheetState?.kind === "account-name") closeSheet();
        render();
        toast("Name saved");
      } catch (error) { status.textContent = error.message; }
      finally { submit.disabled = false; }
      break;
    }
    case "profile-form": {
      const name = profileNameFromInput(d.name);
      if (!name) { formError(form, "Enter a profile name of 1 to 80 characters."); break; }
      if (data.p && !hasProfile(db, data.p)) break;
      db.profiles[data.p || "profile-" + uid()] = name;
      render();
      sheetBack();
      void saveProfileChange(data.p ? "Profile updated" : "Profile added");
      break;
    }
    case "new-recipe-form": {
      try {
        const name = d.name.trim(), previous = currentDraft(data.id), entry = profileEntry(data.entry);
        if (!name) throw Error("Enter a recipe name.");
        const base = previous ? recipeSnapshot(previous, foodName) : entry ? recipeFromEntry(entry, foodName) : null;
        const draft = saveRecipeVersion(previous, {
          name, yield: Number(d.yield), ingredients: readIngredients(form, base?.ingredients || []),
          steps: d.steps.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
        });
        persist();
        closeSheet();
        openRecipePage({ type: "saved", id: draft.id }, { restoreSheet: false });
        toast("Recipe saved");
      } catch (error) { formError(form, error.message); }
      break;
    }
    case "kitchen-form": {
      const draft = currentDraft(data.id);
      if (!draft) return;
      draft.kitchen = d.kitchen.trim();
      draft.touchedAt = Date.now();
      persist();
      closeSheet();
      openRecipePage({ type: "saved", id: draft.id });
      libraryAssistant?.updateRecipe();
      break;
    }
    case "review-answer": {
      const context = reviewContext();
      const finding = reviewFinding(data.key, context);
      const step = finding && nextStep(finding, context.report, context.entries);
      if (step?.action !== "review-question" || !["yes","no","unsure"].includes(d.answer)) break;
      addRecord({
        type: d.answer === "unsure" ? "Check-in" : "Symptom",
        title: {yes:"Bloating",no:"No bloating",unsure:"Couldn’t recall bloating"}[d.answer],
        meal:step.meal.id, aboutDate:step.meal.date, bloatingRecall:d.answer,
        notes: "Evening after " + step.meal.title + " on " + step.meal.date,
      }, "Answer saved to Journal");
      break;
    }
    case "home-checkin-form":
      addRecord({type:"Symptom",title:d.feeling,notes:d.notes.trim(),...(data.meal ? {meal:data.meal} : {})},"Check-in saved to Journal");
      break;
    case "pickup-form":
      if (data.fromComposer) voiceText = "";
      addRecord({type:"Meal",title:"Lunch bottle check-in",returned:d.returned,formula:d.value,school:d.setting==="School lunch",
        notes:d.notes.trim(),bottlePhoto:data.media || null}, "Lunch check-in saved to Journal");
      break;
    case "pickup-note-form": {
      const entry = getEntry(data.id);
      if (!entry || entry.p !== db.profile) return;
      entry.notes = d.notes.trim(); persist(); closeSheet(); render(); toast("Pickup note saved"); break;
    }
    case "household-form":
      db.households ||= {};
      db.households[db.profile] = {
        text: d.memory.trim(),
        enabled: d.enabled === "on",
      };
      persist();
      closeSheet();
      render();
      toast("Household settings saved");
      break;
    case "compose": {
      const snapshot = attachedPhotos.get(composerMedia());
      if (hosted && snapshot && /^(?:please )?(?:save|import|add)\b.{0,50}\brecipe\b/i.test($("#question").value)) {
        pendingMedia = discoveryMedia = null;
        voiceText = discoveryText = "";
        if (page === "library" && libraryAssistant) libraryAssistant.openSnapshot(snapshot);
        else go("library", {snapshotFile:snapshot});
        return;
      }
      if (useGeminiChat()) { await typeGemini(); return; }
      const previous = page === "chat" ? getThread()?.messages.at(-1) : null;
      if (previous?.kind==="mealCapture" && pendingTurns.has(previous.turnId)) {toast("Your draft is updating. Send your answer in a moment.");break;}
      const currentRecipe = composerProvider()?.recipe;
      const task = hosted && !stagedQuestion && composerTask($("#question").value, previous, {
        photo:Boolean(snapshot), recipe:Boolean(currentRecipe), insights:page === "insights" || previous?.kind === "insight",
      });
      let mealContext = {};
      const request = $("#question").value.trim();
      if (currentRecipe && task === "mealCapture" && !/\binstead\b/i.test(request) &&
          (/\b(?:this|that) (?:recipe|dish|meal)\b|\b(?:of (?:this|that|it)|(?:log|record) (?:this|that|it))[.!?]?$/i.test(request) ||
           request.toLowerCase().includes(currentRecipe.title.toLowerCase()))) {
        mealContext = {recipeSnapshot:libraryMealRecord(currentRecipe, null, "").recipeSnapshot};
      }
      const handlesInLibrary = composerProvider()?.scopedSearch ||
        (composerProvider()?.scope === "discover" && task === "knowledge" && !/knowledge base|reviewed guidance/i.test(request));
      if (form.hasAttribute("data-discovery") && !handlesInLibrary && !dictation &&
          ["mealCapture", "insight", "knowledge", "foodPhoto"].includes(task)) {
        pendingMedia = composerMedia();
        voiceText = libraryComposerText(composerProvider());
        setLibraryComposerText("");
        discoveryMedia = null;
      } else if (form.hasAttribute("data-discovery")) {
        await sendDiscoveryQuestion(form);
        return;
      }
      if (dictation || pendingMedia?.reading) return;
      const draft = $("#question").value.trim();
      let q = draft;
      const fileOnly = !q && Boolean(pendingMedia?.document);
      if (fileOnly) q = "Attached a file.";
      else if (!q && pendingMedia)
        q =
          "What can you tell me about this " +
          (pendingMedia.capture || pendingMedia.name.includes("label") ? "label" : pendingMedia.src ? "photo" : "view") +
          "?";
      if (!draft && pendingMedia?.src && task === "mealCapture") q = previous?.kind === "mealCapture" ? "Log what is in this photo." : "Photo only. What is visible here?";
      if (!q) {
        $("#question").focus();
        return;
      }
      if ((task === "knowledge" || stagedQuestion?.kind === "knowledge") && q.length > 2000) {
        toast("Enter a question of up to 2,000 characters.");
        return;
      }
      dismissMobileKeyboard();
      if (stagedQuestion) {
        const { kind, data, context, recipeInfo } = stagedQuestion;
        makeThread(kind, q + recipeInfo, { ...data, subject: context });
        focusLast();
        return;
      }
      const t = page === "chat" ? getThread() : null;
      if (!t && !pendingMedia && db.profile === "leo" && /bottle/i.test(q) && /came back|returned/i.test(q)) {
        const returned = /half/i.test(q) ? "About half" : /empty/i.test(q) ? "Empty bottle" : /full|unopened/i.test(q) ? "Full bottle" : "";
        showSheet("home-bottle", {returned, fromComposer:true});
        return;
      }
      if (!hosted && !t && !pendingMedia && /\bi ate\b/i.test(q)) {
        const draft = homeContext(db).draft;
        if (referencesRecipe(q, draft)) buildLog({draftId:draft.id});
        else { buildLog({suggested:true}); logDraft.notes = q; }
        if (/\bhalf\b/i.test(q)) logDraft.portion = "0.5";
        showSheet("log", {fromComposer:true});
        return;
      }
      if (task) {
        voiceText = "";
        if (t) { addTurn(q, task, mealContext, t); render(); }
        else makeThread(task, q, mealContext);
        focusLast();
        return;
      }
      const media = pendingMedia;
      const photo = attachedPhotos.get(media);
      if (photo && /\b(?:label|ingredient list|nutrition facts)\b/i.test(q)) {
        const owner = db.profile, origin = page;
        await readAttachedLabel(media, photo);
        if (pendingMedia !== media || db.profile !== owner || page !== origin ||
            (page === "chat" && getThread() !== t) || dictation || $("#question").value.trim() !== draft) return;
      }
      let intent = fileOnly ? "file" : findIntent(q, t, db.profile);
      if (
        pendingMedia?.src &&
        pendingMedia.src !== hero &&
        pendingMedia.sample !== "label" &&
        ["shop", "canSource", "free"].includes(intent)
      )
        intent = "labelGap";
      if (
        pendingMedia?.src &&
        pendingMedia.src !== hero &&
        pendingMedia.sample !== "label" &&
        /screenshot|what happened|chart|graph/.test(q.toLowerCase())
      )
        intent = "imageContext";
      if (pendingMedia?.name.startsWith("Sample label") && intent === "free")
        intent = "shop";
      let foodData =
        intent === "swap" && t ? { alternativeCode: labelMatch(q) } : {};
      if (
        pendingMedia &&
        (pendingMedia.capture || pendingMedia.sample === "label") &&
        ![
          "outsideScope",
          "imageContext",
          "log",
          "pattern",
          "memory",
        ].includes(intent)
      ) {
        const code = labelMatch(q) || pendingMedia.code;
        intent = code ? "matched" : "labelGap";
        foodData = { code };
      } else if (t?.messages.at(-1)?.kind === "labelGap" && labelMatch(q)) {
        intent = "matched";
        foodData = { code: labelMatch(q) };
      }
      if (
        !pendingMedia &&
        !t?.entryId &&
        ["shop", "swap", "matched", "free", "labelGap"].includes(intent) &&
        /\b(score|index|rank)\b/i.test(q)
      ) {
        const named = labelMatch(q);
        if (named) {
          intent = "matched";
          foodData = { code: named };
        } else if (!t?.messages.some((m) => m.data?.base || m.data?.code))
          intent = "labelGap";
      }
      if (db.profile !== "leo" && intent === "een") intent = "free";
      if (
        pendingMedia &&
        ["free", "log", "chart"].includes(intent) &&
        !/log|ate/i.test(q)
      ) {
        if (db.profile === "leo") intent = "een";
      }
      voiceText = "";
      if (t && db.profile === t.p) {
        addTurn(q, intent, foodData);
        render();
        focusLast();
      } else {
        makeThread(intent, q, { ...foodData, p: db.profile });
        focusLast();
      }
      break;
    }
    case "unmatched-form":
      workMeal.unmatched.push(d.food.trim());
      sheetBack();
      break;
    case "resolve-form":
      workMeal.rows.push([data.code, Number(d.grams)]);
      workMeal.unmatched.splice(data.j, 1);
      sourceIndex = workMeal.rows.length - 1;
      sheetBack();
      break;
    case "range-form":
      if (d.start > d.end) {
        toast("Choose an end date on or after the start.");
        return;
      }
      if (page === "entries") {
        journalCustomRange = { start: d.start, end: d.end };
        history.replaceState(null, "", entriesHash());
      } else range = { start: d.start, end: d.end };
      render();
      $('[aria-controls="date-panel"]')?.focus({ preventScroll: true });
      break;
    case "logmeal": {
      try {
        const title = d.title.trim();
        if (!title) throw Error("Enter a name for the meal.");
        if (data.fromComposer) voiceText = "";
        const draft = currentDraft(logDraft.draftId);
        const portion = Number(d.portion);
        let snapshot = mealRecipe(form, d);
        if (snapshot && d.saveVariation) {
          if (snapshot.needsConfirmation) throw Error("Confirm the ingredients before saving this recipe version.");
          const previous = currentDraft(snapshot.id);
          const version = saveRecipeVersion(previous, {
            ...snapshot, name: previous?.recipe || snapshot.name, steps: previous?.steps,
          });
          snapshot = recipeSnapshot(version, foodName);
        }
        const scaled = chosenMealRows(snapshot, portion, title);
        if (draft) delete draft.step;
        addRecord({
          type: "Meal", title, date: d.date, time: d.time, drink: d.drink, notes: d.notes.trim(), portion,
          rows: scaled, recipeSnapshot: snapshot && {
            ...snapshot, ...(draft ? { steps: cookingSteps(draft), source: draft.library?.source } : {}),
          }, draftId: snapshot?.id || logDraft.draftId,
          before: logDraft.before, after: logDraft.after,
        }, "Eaten meal saved to Journal");
      } catch (error) { formError(form, error.message); }
      break;
    }
    case "drink-form":
      addRecord(
        {
          type: "Drink",
          title: d.drink,
          ml: Number(d.ml),
          sugar: d.drink === "Juice" ? Number(d.ml) / 10 : 0,
          calories: d.drink === "Juice" ? Number(d.ml) * 0.42 : 0,
        },
        "Beverage saved to Journal",
      );
      break;
    case "formula-form":
      addRecord(
        {
          type: "Meal",
          title: "Lunch formula check-in",
          formula: d.value,
          school: d.setting === "School lunch",
          notes: d.notes,
        },
        "Lunch check-in saved to Journal",
      );
      break;
    case "editentry": {
      const e = getEntry(data.id);
      if (d.portion !== undefined) {
        d.portion = Number(d.portion);
        if (d.portion !== Number(e.portion)) {
          if(e.nutritionSnapshot && e.recipeSnapshot && hosted && d.portion>0){
            try {e.nutritionSnapshot=await calculateServing(e.recipeSnapshot,d.portion);}
            catch {formError(form,"Could not recalculate the portion. Try again.");return;}
          }else if(e.nutritionSnapshot){delete e.nutritionSnapshot;}
          if (e.rows && e.portion > 0) {
            const mult = d.portion / e.portion;
            e.rows = mult > 0 ? e.rows.map(([c, g]) => [c, g * mult]) : null;
          } else if (e.recipeSnapshot && !e.recipeSnapshot.needsConfirmation) {
            e.rows = recipePortion(e.recipeSnapshot, d.portion);
          }
        }
      }
      Object.assign(e, d, { revised: true });
      persist();
      showSheet("entry", { id: e.id });
      render();
      toast("Entry updated");
      break;
    }
  }
});
let homeGate;
const pendingTurns = new Set();
const replyQueue = new Map();
const tabKey = () => "avocado-return:" + storageClient.journalKey;
function rememberTab() {
  if (!homeGate || !storageClient.journalKey) return;
  try {
    sessionStorage.setItem(tabKey(), JSON.stringify({profile:db.profile, last:homeGate.lastActivity,
      page, thread:activeThread, discoveryThread:discoveryThreadId, draft:stagedQuestion ? "" : voiceText,
      discoveryDraft:discoveryText}));
  } catch { /* The current tab can continue without storage. */ }
}
function canUpdateHome() {
  return page === "home" && !document.hidden && !$("#sheet")?.open && !voiceText &&
    !pendingMedia && !dictation && !document.activeElement?.closest("#compose,#home-brief");
}
async function roleRequest(role, input, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await storageClient.flush();
    if (!storageClient.synced || signal?.aborted) throw Error("Snapshot unavailable");
    const revision = storageClient.revision;
    const response = await fetch("/api/assistant/" + role, {method:"POST", signal,
      headers:{"content-type":"application/json"}, body:JSON.stringify({...input, revision})});
    if (response.ok) return response.json();
    if (response.status !== 409 || storageClient.revision === revision) break;
  }
  throw Error("Assistant unavailable");
}
async function considerHome() {
  if (!hosted || !homeGate || !db || page !== "home" || mobileChat()) return;
  const signal = homeGate.arrive(canUpdateHome());
  if (!signal) return;
  const profile = db.profile, now = new Date(), day = localDay(now);
  const current = visibleHome(now).suggestion?.id || null;
  const localTime = day + "T" + now.toTimeString().slice(0,5);
  try {
    const result = await roleRequest("home-card", {profile, localTime, current}, signal);
    if (signal.aborted || mobileChat() || !canUpdateHome() || profile !== db.profile || day !== localDay() ||
        (visibleHome().suggestion?.id || null) !== current || result.decision === "keep") return;
    const id = result.decision === "clear" ? null : result.id;
    if (id !== null && !homeContext(db).candidates.some(c => c.id === id)) return;
    db.homeCards ||= {};
    db.homeCards[profile] = {day, id, reason:result.reason || ""};
    persist();
    const brief = $("#home-brief"), context = visibleHome();
    brief.dataset.item = context.suggestion?.id || "";
    brief.innerHTML = homeHero(context);
  } catch { /* Keep the locally available card. */ }
}
function requestAnswer(thread, turn) {
  pendingTurns.add(turn.turnId);
  // A later turn reads the completed conversation, even when the user sends it immediately.
  const task = (replyQueue.get(thread.id) || Promise.resolve()).then(async () => {
    try {
      const result = await roleRequest("personal-agent", {profile:thread.p, thread:thread.id, turn:turn.turnId});
      if (!db.threads.includes(thread) || !thread.messages.includes(turn)) return;
      delete turn.answerUnavailable;
      turn.text = result.text;
      if (result.reviewScope) Object.assign(thread, result.reviewScope);
      if (result.needsMealDetails) turn.needsMealDetails = true;
      if (["mealCapture","foodPhoto","foodQuestion","ingredientSwap","insight","knowledge"].includes(turn.kind)) {
        turn.choices = [];
        turn.visual = "";
        turn.ids = [];
      }
      if (result.mealDraft) {
        turn.mealDraft = result.mealDraft;
        const previous = thread.messages[thread.messages.indexOf(turn)-1];
        if (previous?.mealDraft && !previous.savedEntryId) {
          previous.superseded=true;
          turn.recipeSnapshot ||= previous.recipeSnapshot;
          if (previous.mealDraft.keepRecipe) turn.mealDraft.keepRecipe=true;
        }
      }
      if (result.catalogQuestion) turn.catalogQuestion = result.catalogQuestion;
      if (result.sources) turn.catalogSources = result.sources;
      if (result.knowledge) turn.knowledge = result.knowledge;
      if (result.inflammationSearch) turn.inflammationSearch = result.inflammationSearch;
      if (result.inflammationItems) turn.inflammationItems = result.inflammationItems;
      if (result.householdReason) turn.householdReason = result.householdReason;
      if (result.catalogRecipe && /^[a-z0-9-]{1,180}$/.test(result.catalogRecipe.slug)) turn.catalogRecipe = result.catalogRecipe;
      turn.ids = [...new Set([...turn.ids, ...result.ids])];
      turn.sourceVersions = turn.ids.map(id => JSON.stringify(getEntry(id)));
      turn.answeredBy = "personal-agent";
      persist();
    } catch {
      turn.answerUnavailable = true;
      persist();
    }
    finally {
      pendingTurns.delete(turn.turnId);
      if (page === "chat" && activeThread === thread.id) {
        const index = thread.messages.indexOf(turn);
        const reply = document.getElementById("turn-" + index)?.querySelector(".reply");
        if (reply) reply.innerHTML = chatReply(turn,index);
        const previous = thread.messages[index-1];
        const earlierReply = previous?.superseded && document.getElementById("turn-" + (index-1))?.querySelector(".reply");
        if (earlierReply) earlierReply.innerHTML = chatReply(previous,index-1);
      }
    }
  });
  replyQueue.set(thread.id, task);
  void task.finally(() => { if (replyQueue.get(thread.id) === task) replyQueue.delete(thread.id); });
}
function refreshToday() {
  if (!db || !canUpdateHome()) return;
  if (mobileChat()) {
    const now = new Date(), latest = $("#latest-meal");
    $(".home-heading h1").textContent = greeting(homeName(), now);
    if (latest && latest.dataset.day !== localDay(now)) {
      latest.dataset.day = localDay(now);
      latest.innerHTML = latestMealCard(latest.dataset.day);
    }
    return;
  }
  const brief = $("#home-brief");
  if (!brief) return;
  const now = new Date(), context = visibleHome(now);
  if (brief.dataset.item !== (context.suggestion?.id || "")) {
    brief.dataset.item = context.suggestion?.id || "";
    brief.innerHTML = homeHero(context);
  }
  $(".home-heading h1").textContent = greeting(homeName(), now);
  const date = $(".home-date");
  if (date) date.textContent = now.toLocaleDateString("en-US", {weekday:"long",month:"long",day:"numeric"});
}
function returnedToApp() {
  if (document.hidden) { homeGate?.interrupt(); rememberTab(); return; }
  refreshToday();
  void considerHome();
}
for (const event of ["pointerdown","keydown","input","wheel"]) {
  document.addEventListener(event, () => homeGate?.activity(), {capture:true,passive:true});
}
document.addEventListener("focusin", e => {
  if (e.target.closest("#compose, #sheet")) homeGate?.activity();
});
document.addEventListener("visibilitychange", returnedToApp);
window.addEventListener("focus", returnedToApp);
window.addEventListener("pagehide", rememberTab);
window.setInterval(refreshToday, 60000);
async function startJournal() {
  try {
    db = await storageClient.read();
  } catch {
    if (hosted) {
      $("#main").innerHTML = '<p role="alert">Your journal could not load. <a href="">Try again</a></p>';
      return;
    }
  }
  if (!db?.entries) db = personalJournal();
  else if (isUntouchedExample(db, storageClient.revision)) {
    db = { ...personalJournal(), archivedSample: db };
    persist();
  }
  initializeProfiles(db);
  if (hosted && storageClient.journalKey) {
    try {
      liveTranscripts = liveHistory(window.localStorage,storageClient.journalKey);
      transcriptsToAcknowledge.push(...liveTranscripts.restore(db));
      if (transcriptsToAcknowledge.length) persist();
    } catch { /* The journal can load without local recovery storage. */ }
  }

  for (const thread of db.threads) {
    if (!hasProfile(db, thread.p)) continue;
    for (const turn of thread.messages) {
      if (turn.kind === "profileExample" &&
        turn.choices.some((choice) => choice.act === "scenario" &&
          (!situations.some(([id]) => id === choice.data?.id) || (choice.data?.id === "een" && !hasProfile(db, "leo"))))) {
        turn.kind = "outsideScope";
        turn.text = "This example is archived. You can ask a new question about your journal.";
        turn.choices = [];
      }
    }
  }
  let session;
  try { session = JSON.parse(sessionStorage.getItem(tabKey())); } catch {}
  if (session?.profile !== db.profile) session = null;
  discoveryThreadId = discoverThread(db, db.profile, session?.discoveryThread)?.id ?? null;
  discoveryText = session?.discoveryDraft || "";
  homeGate = homeReturns({lastActivity:session?.last || 0});
  const url = new URL(window.location.href);
  if (url.hash === "#library" || url.hash.startsWith("#library/")) page = "library";
  if (url.hash === "#insights") page = "insights";
  const journalRoute = url.hash.match(journalEntriesRoute);
  if (journalRoute) {
    page = "entries";
    restoreEntriesRoute(journalRoute[1]);
  }
  if (url.hash === "#journal") {
    page = "entries";
    restoreEntriesRoute(localDay());
  } else if (journalTrendsRoutes.includes(url.hash)) page = "timeline";
  const requestedEntry = getEntry(url.searchParams.get("evidence"));
  if (requestedEntry?.rows) {
    if (db.profile !== requestedEntry.p) selectProfile(requestedEntry.p);
    page = "library";
    url.searchParams.delete("evidence");
    url.hash = recipeHash({ type: "meal", id: requestedEntry.id });
    history.replaceState({ section: "chart" }, "", url);
    recipeOrigin = { page: "timeline", scroll: 0, voiceText: "", stack: [] };
  }
  if (page === "home" && !url.hash && !requestedEntry && session) {
    if (session.page === "chat" && db.threads.some(t => t.id === session.thread && t.p === db.profile)) {
      activeThread = session.thread;
      page = "chat";
    }
  }
  if (session?.page !== "chat" || page === "chat") voiceText = session?.draft || "";
  render();
  if (hosted && url.hash.startsWith("#ask-knowledge?")) {
    const params = new URLSearchParams(url.hash.slice("#ask-knowledge?".length));
    const id = params.get("article"), version = params.get("version");
    stageQuestion((params.get("q") || "").slice(0,2000), "knowledge",
      id && version ? {guidanceScope:{id,version}} : {}, id && version ? "Ask about this article" : "Ask the knowledge base");
    history.replaceState(null,"",url.pathname + url.search);
  }
  if (recipeAt(location.hash) || inflammationAt(location.hash)) displayRecipeLocation();
  if (!requestedEntry && hosted && !storageClient.displayName) showSheet("account-name");
  if (page === "home") void considerHome();
  if (window.self !== window.top) root.classList.add("framed");
  else if (hosted && window.webkit?.messageHandlers?.avoLive) {
    window.avocadoLive = {start() {
      if (document.hidden) return false;
      // A second shortcut invocation must never stop an existing conversation.
      if (geminiLive) return true;
      if (geminiRequest) {
        toast("Finish the current reply before starting Live.");
        return true;
      }
      startGemini().catch(e=>toast(e.message));
      return true;
    }};
    const announceLive = () => window.webkit.messageHandlers.avoLive.postMessage({action:"ready"}).catch(()=>{});
    window.addEventListener("pageshow", event => {if (event.persisted) announceLive();});
    announceLive();
  }
}
startJournal();
