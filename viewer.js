import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.mjs";
import { FaceLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.worker.mjs";

// ---------- PDF rendering ----------

const params = new URLSearchParams(window.location.search);
const pieceId = params.get("piece_id");

let pdfDoc = null;
let currentPage = 1;
const canvas = document.getElementById("pdf-canvas");
const ctx = canvas.getContext("2d");

async function loadPdf() {
  if (!pieceId) {
    document.getElementById("piece-heading").textContent = "No piece selected";
    return;
  }

  const res = await fetch(`/pieces/${pieceId}/pdf`);
  if (!res.ok) {
    document.getElementById("piece-heading").textContent = "PDF not found for this piece";
    return;
  }
  const buf = await res.arrayBuffer();
  pdfDoc = await pdfjsLib.getDocument({ data: buf }).promise;
  currentPage = 1;
  await renderPage(currentPage);
}

async function renderPage(pageNum) {
  if (!pdfDoc) return;
  if (pageNum < 1 || pageNum > pdfDoc.numPages) return;

  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale: 1.4 });
  canvas.width = viewport.width;
  canvas.height = viewport.height;

  await page.render({ canvasContext: ctx, viewport }).promise;
  currentPage = pageNum;
  document.getElementById("page-indicator").textContent = `Page ${currentPage} / ${pdfDoc.numPages}`;
}

function nextPage() {
  if (!pdfDoc) return;
  renderPage(Math.min(currentPage + 1, pdfDoc.numPages));
}

function prevPage() {
  if (!pdfDoc) return;
  renderPage(Math.max(currentPage - 1, 1));
}

document.getElementById("next-page").addEventListener("click", nextPage);
document.getElementById("prev-page").addEventListener("click", prevPage);

loadPdf();

// ---------- Wink detection ----------
//
// Approach: mediapipe FaceLandmarker gives blendshape scores per frame,
// including "eyeBlinkLeft" / "eyeBlinkRight" (0-1, how closed each eye is).
// A regular blink closes both eyes together, so we deliberately ignore that
// case. A wink is: one eye's score is high (closed) while the other's stays
// low (open) — i.e. the two scores diverge — sustained for a number of
// consecutive frames (avoids false triggers from a single noisy frame), then
// both eyes must return to "open" before the next wink can fire (avoids one
// wink triggering multiple page turns).

const CLOSED_THRESHOLD = 0.5; // eye counts as "closed" above this
const OPEN_THRESHOLD = 0.25; // eye counts as "open" below this — the other eye must stay under this during a wink
const REQUIRED_CONSECUTIVE_FRAMES = 3;
const REOPEN_THRESHOLD = 0.3; // both eyes must drop below this before the next wink can trigger

let consecutiveClosedFrames = 0;
let awaitingReopen = false;
let faceLandmarker = null;
let webcamStream = null;
let detectionLoopHandle = null;

const video = document.getElementById("webcam-video");
const statusEl = document.getElementById("blink-status");
const toggleBtn = document.getElementById("toggle-blink");

async function setupFaceLandmarker() {
  const filesetResolver = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
      delegate: "GPU",
    },
    outputFaceBlendshapes: true,
    runningMode: "VIDEO",
    numFaces: 1,
  });
}

async function startBlinkDetection() {
  statusEl.textContent = "Loading model...";
  try {
    if (!faceLandmarker) await setupFaceLandmarker();

    webcamStream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = webcamStream;
    await video.play();

    statusEl.textContent = "Wink detection on — wink to turn page";
    toggleBtn.textContent = "Disable wink page-turn";
    detectionLoop();
  } catch (err) {
    statusEl.textContent = `Could not start: ${err.message}`;
    console.error(err);
  }
}

function stopBlinkDetection() {
  if (detectionLoopHandle) cancelAnimationFrame(detectionLoopHandle);
  if (webcamStream) webcamStream.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  statusEl.textContent = "Wink detection off";
  toggleBtn.textContent = "Enable wink page-turn";
}

function detectionLoop() {
  if (!faceLandmarker || video.readyState < 2) {
    detectionLoopHandle = requestAnimationFrame(detectionLoop);
    return;
  }

  const result = faceLandmarker.detectForVideo(video, performance.now());

  if (result.faceBlendshapes && result.faceBlendshapes.length > 0) {
    const shapes = result.faceBlendshapes[0].categories;
    const leftBlink = shapes.find((c) => c.categoryName === "eyeBlinkLeft")?.score ?? 0;
    const rightBlink = shapes.find((c) => c.categoryName === "eyeBlinkRight")?.score ?? 0;

    processWinkSignal(leftBlink, rightBlink);
  }

  detectionLoopHandle = requestAnimationFrame(detectionLoop);
}

function processWinkSignal(leftScore, rightScore) {
  if (awaitingReopen) {
    if (leftScore < REOPEN_THRESHOLD && rightScore < REOPEN_THRESHOLD) {
      awaitingReopen = false;
    }
    return;
  }

  //  wink is exactly one eye closed while the other stays open — this is
  // what excludesblink, which closes both together
  const leftClosedRightOpen = leftScore > CLOSED_THRESHOLD && rightScore < OPEN_THRESHOLD;
  const rightClosedLeftOpen = rightScore > CLOSED_THRESHOLD && leftScore < OPEN_THRESHOLD;
  const isWinking = leftClosedRightOpen || rightClosedLeftOpen;

  if (isWinking) {
    consecutiveClosedFrames += 1;
    if (consecutiveClosedFrames >= REQUIRED_CONSECUTIVE_FRAMES) {
      onWinkDetected();
      consecutiveClosedFrames = 0;
      awaitingReopen = true;
    }
  } else {
    consecutiveClosedFrames = 0;
  }
}

function onWinkDetected() {
  nextPage();
  statusEl.textContent = "Wink detected — page turned";
  setTimeout(() => {
    if (webcamStream) statusEl.textContent = "Wink detection on — wink to turn page";
  }, 800);
}

toggleBtn.addEventListener("click", () => {
  if (webcamStream) {
    stopBlinkDetection();
  } else {
    startBlinkDetection();
  }
});
