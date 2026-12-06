const FACE_ORDER = ["U", "R", "F", "D", "L", "B"];
const FACE_NAMES = { U: "Mặt trên", R: "Mặt phải", F: "Mặt trước", D: "Mặt dưới", L: "Mặt trái", B: "Mặt sau" };
const COLORS = {
  W: { name: "trắng", value: "#ffffff" },
  R: { name: "đỏ", value: "#e9585d" },
  B: { name: "xanh dương", value: "#4b72de" },
  Y: { name: "vàng", value: "#f3c64f" },
  O: { name: "cam", value: "#ef944c" },
  G: { name: "xanh lá", value: "#4eaf79" },
};
const COLOR_CHARS = Object.keys(COLORS);
const faceState = Object.fromEntries(FACE_ORDER.map((face) => [face, []]));
const photos = Object.fromEntries(FACE_ORDER.map((face) => [face, []]));
let cubeSize = 3;
let selectedColor = "W";
let activeFace = "U";
let currentMove = -1;
let solutionMoves = [];
let cameraStream = null;
let toastTimer;

const faceGrid = document.querySelector("#face-grid");
const entryMessage = document.querySelector("#entry-message");
const solutionSection = document.querySelector("#solution-section");
const fileInput = document.querySelector("#photo-upload");
const cameraDialog = document.querySelector("#camera-dialog");
const recognitionDialog = document.querySelector("#recognition-dialog");
const recognitionCanvas = document.querySelector("#recognition-canvas");
const recognitionSource = document.createElement("canvas");
const video = document.querySelector("#camera-video");
const cameraCanvas = document.querySelector("#camera-canvas");
let pendingPhoto = null;
let cropRect = null;
let cropStart = null;
let photoQueue = [];

document.querySelectorAll(".color-choice").forEach((button) => {
  const color = button.dataset.color;
  button.style.setProperty("--swatch", COLORS[color].value);
  button.addEventListener("click", () => selectColor(color));
});

document.querySelectorAll('input[name="cube-size"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    cubeSize = Number(radio.value);
    resetState();
    renderFaces();
    hideSolution();
    document.querySelector("#orientation-note").hidden = false;
    setEntryMessage(`Đã chọn khối ${cubeSize}×${cubeSize}. Nhập hoặc nhận diện màu theo đúng thứ tự sáu mặt; ứng dụng sẽ kiểm tra trạng thái trước khi giải.`);
  });
});

function selectColor(color) {
  selectedColor = color;
  document.querySelectorAll(".color-choice").forEach((button) => {
    const selected = button.dataset.color === color;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function isFaceComplete(face) {
  return faceState[face]?.length === cubeSize * cubeSize && faceState[face].every((color) => COLOR_CHARS.includes(color));
}

function nextIncompleteFace(afterFace) {
  const start = FACE_ORDER.indexOf(afterFace);
  for (let offset = 1; offset < FACE_ORDER.length; offset += 1) {
    const face = FACE_ORDER[(start + offset) % FACE_ORDER.length];
    if (!isFaceComplete(face)) return face;
  }
  return null;
}

function focusActiveFace() {
  faceGrid.querySelector(`[data-face="${activeFace}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderFaces() {
  faceGrid.replaceChildren();
  for (const face of FACE_ORDER) {
    const panel = document.createElement("section");
    panel.className = `face-panel${activeFace === face ? " active-face" : ""}`;
    panel.dataset.face = face;
    const head = document.createElement("div");
    head.className = "face-panel-head";
    const label = document.createElement("div");
    label.className = "face-label";
    const chip = document.createElement("span");
    chip.className = "face-chip";
    chip.style.setProperty("--swatch", faceState[face][Math.floor(cubeSize * cubeSize / 2)] ? COLORS[faceState[face][Math.floor(cubeSize * cubeSize / 2)]].value : "#edf0f5");
    const title = document.createElement("span");
    title.textContent = FACE_NAMES[face];
    label.append(chip, title);
    const tools = document.createElement("div");
    tools.className = "face-tools";
    const activeButton = document.createElement("button");
    activeButton.type = "button";
    activeButton.className = "face-tool";
    activeButton.textContent = activeFace === face ? "Đang nhập" : "Chọn mặt";
    activeButton.setAttribute("aria-pressed", String(activeFace === face));
    activeButton.addEventListener("click", () => setActiveFace(face));
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "face-tool";
    clearButton.textContent = "Xóa";
    clearButton.setAttribute("aria-label", `Xóa màu ${FACE_NAMES[face]}`);
    clearButton.addEventListener("click", () => {
      hideSolution();
      setEntryMessage("");
      faceState[face] = Array(cubeSize * cubeSize).fill(null);
      renderFaces();
      updateProgress();
    });
    tools.append(activeButton, clearButton);
    head.append(label, tools);

    const stickers = document.createElement("div");
    stickers.className = "face-stickers";
    stickers.style.setProperty("--size", cubeSize);
    for (let index = 0; index < cubeSize * cubeSize; index += 1) {
      const sticker = document.createElement("button");
      sticker.type = "button";
      const value = faceState[face][index] || null;
      sticker.className = `sticker${cubeSize === 3 && index === 4 ? " center-sticker" : ""}`;
      if (value) {
        sticker.dataset.color = value;
        sticker.style.backgroundColor = COLORS[value].value;
      }
      const isCenter = cubeSize === 3 && index === 4;
      sticker.setAttribute("aria-label", `${FACE_NAMES[face]}${isCenter ? ", ô tâm" : `, ô ${index + 1}`}: màu ${value ? COLORS[value].name : "chưa nhập"}. Chạm để tô ${COLORS[selectedColor].name}.`);
      sticker.title = isCenter ? `Ô tâm — mốc màu của mặt này. Chạm để tô ${COLORS[selectedColor].name}.` : `Chạm để tô màu ${COLORS[selectedColor].name}`;
      sticker.addEventListener("click", () => {
        hideSolution();
        setEntryMessage("");
        const wasComplete = isFaceComplete(face);
        faceState[face][index] = selectedColor;
        const completedNow = !wasComplete && isFaceComplete(face);
        const nextFace = completedNow ? nextIncompleteFace(face) : null;
        activeFace = nextFace || face;
        renderFaces();
        updateProgress();
        if (completedNow) {
          setEntryMessage(nextFace
            ? `Đã nhập xong ${FACE_NAMES[face]}. Đang chuyển sang ${FACE_NAMES[nextFace]}.`
            : "Đã nhập đủ màu cả 6 mặt. Nhấn kiểm tra để xem lời giải.", "success");
          focusActiveFace();
          if (photoQueue.length && nextFace) window.setTimeout(openNextQueuedPhoto, 0);
          else if (photoQueue.length) {
            const remaining = photoQueue.length;
            photoQueue = [];
            updatePhotoQueueNote();
            showToast(`Đã nhập đủ 6 mặt; còn ${remaining} ảnh chưa dùng.`);
          }
        }
      });
      stickers.append(sticker);
    }

    panel.append(head, stickers);
    if (photos[face].length) panel.append(renderPhoto(face));
    faceGrid.append(panel);
  }
}

function renderPhoto(face) {
  const photoBox = document.createElement("div");
  photoBox.className = "face-photo";
  photos[face].forEach((item, index) => {
    const image = document.createElement("img");
    image.src = item.url;
    image.alt = `Ảnh tham khảo ${FACE_NAMES[face]}, ảnh ${index + 1}`;
    image.title = "Ảnh mặt đã dùng để nhận diện màu; hãy kiểm tra các ô";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "photo-remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Xóa ảnh tham khảo ${index + 1} của ${FACE_NAMES[face]}`);
    remove.addEventListener("click", () => {
      URL.revokeObjectURL(item.url);
      photos[face].splice(index, 1);
      renderFaces();
    });
    photoBox.append(image, remove);
  });
  return photoBox;
}

function openRecognition(file, face) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Vui lòng chọn tệp ảnh có định dạng được hỗ trợ.");
    return;
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    recognitionSource.width = Math.max(1, Math.round(image.naturalWidth * scale));
    recognitionSource.height = Math.max(1, Math.round(image.naturalHeight * scale));
    recognitionSource.getContext("2d", { willReadFrequently: true }).drawImage(image, 0, 0, recognitionSource.width, recognitionSource.height);
    pendingPhoto = { face, url, name: file.name };
    cropRect = defaultCrop();
    cropStart = null;
    document.querySelector("#recognition-face-label").textContent = FACE_NAMES[face];
    setRecognitionMessage("");
    updatePhotoQueueNote();
    drawRecognitionCanvas();
    if (typeof recognitionDialog.showModal === "function") recognitionDialog.showModal();
    else {
      URL.revokeObjectURL(url);
      pendingPhoto = null;
      photoQueue = [];
      updatePhotoQueueNote();
      showToast("Trình duyệt này chưa hỗ trợ nhận diện ảnh. Hãy nhập màu thủ công.");
    }
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    photoQueue = [];
    updatePhotoQueueNote();
    showToast("Không mở được ảnh. Hãy thử tệp JPG, PNG hoặc WebP khác.");
  };
  image.src = url;
}

function updatePhotoQueueNote() {
  const note = document.querySelector("#photo-queue-note");
  note.textContent = photoQueue.length
    ? `Còn ${photoQueue.length} ảnh trong hàng đợi; ảnh tiếp theo mở sau khi mặt này đủ màu.`
    : "Ảnh này sẽ được nhập vào mặt đang chọn.";
}

function openNextQueuedPhoto() {
  if (!photoQueue.length || recognitionDialog.open) return;
  const file = photoQueue.shift();
  updatePhotoQueueNote();
  openRecognition(file, activeFace);
}

function defaultCrop() {
  const side = Math.round(Math.min(recognitionSource.width, recognitionSource.height) * .82);
  return {
    x: Math.round((recognitionSource.width - side) / 2),
    y: Math.round((recognitionSource.height - side) / 2),
    width: side,
    height: side,
  };
}

function drawRecognitionCanvas() {
  const width = recognitionSource.width;
  const height = recognitionSource.height;
  if (!width || !height) return;
  recognitionCanvas.width = width;
  recognitionCanvas.height = height;
  const context = recognitionCanvas.getContext("2d");
  context.drawImage(recognitionSource, 0, 0);
  if (!cropRect) return;
  context.save();
  context.beginPath();
  context.rect(0, 0, width, height);
  context.rect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
  context.fillStyle = "rgba(10, 17, 30, .58)";
  context.fill("evenodd");
  context.restore();
  context.strokeStyle = "#fff";
  context.lineWidth = Math.max(2, width / 400);
  context.strokeRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
  context.beginPath();
  for (let index = 1; index < cubeSize; index += 1) {
    const x = cropRect.x + cropRect.width * index / cubeSize;
    const y = cropRect.y + cropRect.height * index / cubeSize;
    context.moveTo(x, cropRect.y);
    context.lineTo(x, cropRect.y + cropRect.height);
    context.moveTo(cropRect.x, y);
    context.lineTo(cropRect.x + cropRect.width, y);
  }
  context.strokeStyle = "rgba(255,255,255,.62)";
  context.lineWidth = Math.max(1, width / 900);
  context.stroke();
}

function cropPoint(event) {
  const bounds = recognitionCanvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(recognitionCanvas.width, (event.clientX - bounds.left) * recognitionCanvas.width / bounds.width)),
    y: Math.max(0, Math.min(recognitionCanvas.height, (event.clientY - bounds.top) * recognitionCanvas.height / bounds.height)),
  };
}

recognitionCanvas.addEventListener("pointerdown", (event) => {
  if (!recognitionSource.width) return;
  event.preventDefault();
  cropStart = cropPoint(event);
  cropRect = { x: cropStart.x, y: cropStart.y, width: 0, height: 0 };
  recognitionCanvas.setPointerCapture(event.pointerId);
  drawRecognitionCanvas();
});
recognitionCanvas.addEventListener("pointermove", (event) => {
  if (!cropStart) return;
  const point = cropPoint(event);
  const dx = point.x - cropStart.x;
  const dy = point.y - cropStart.y;
  cropRect = {
    x: Math.min(cropStart.x, point.x),
    y: Math.min(cropStart.y, point.y),
    width: Math.abs(dx),
    height: Math.abs(dy),
  };
  drawRecognitionCanvas();
});
function finishCrop() {
  cropStart = null;
}
recognitionCanvas.addEventListener("pointerup", finishCrop);
recognitionCanvas.addEventListener("pointercancel", finishCrop);
document.querySelector("#crop-reset").addEventListener("click", () => {
  cropRect = defaultCrop();
  drawRecognitionCanvas();
});

function median(values) {
  values.sort((first, second) => first - second);
  return values[Math.floor(values.length / 2)];
}

function sampleStickerColor(context, centerX, centerY, cellWidth, cellHeight) {
  const cellSize = Math.min(cellWidth, cellHeight);
  const insetSide = Math.max(2, Math.floor(cellSize * .16));
  const centerSide = Math.max(2, Math.floor(cellSize * .18));
  const offsetX = cellWidth * .14;
  const offsetY = cellHeight * .14;
  const sampleAt = (sampleX, sampleY, side) => {
    const x = Math.max(0, Math.min(recognitionSource.width - side, Math.round(sampleX - side / 2)));
    const y = Math.max(0, Math.min(recognitionSource.height - side, Math.round(sampleY - side / 2)));
    const pixels = context.getImageData(x, y, side, side).data;
    const red = [];
    const green = [];
    const blue = [];
    for (let index = 0; index < pixels.length; index += 4) {
      red.push(pixels[index]);
      green.push(pixels[index + 1]);
      blue.push(pixels[index + 2]);
    }
    return classifyStickerColor([median(red), median(green), median(blue)]);
  };
  const votes = [sampleAt(centerX, centerY, centerSide)];
  for (const directionX of [-1, 1]) {
    for (const directionY of [-1, 1]) {
      votes.push(sampleAt(centerX + directionX * offsetX, centerY + directionY * offsetY, insetSide));
    }
  }
  const counts = Object.fromEntries(COLOR_CHARS.map((color) => [color, votes.filter((vote) => vote === color).length]));
  const best = COLOR_CHARS.reduce((winner, color) => counts[color] > counts[winner] ? color : winner, COLOR_CHARS[0]);
  const secondBest = COLOR_CHARS.reduce((count, color) => color === best ? count : Math.max(count, counts[color]), 0);
  const unknownCount = votes.filter((vote) => !vote).length;
  return counts[best] >= 2 && counts[best] > Math.max(secondBest, unknownCount) ? best : null;
}

function classifyStickerColor([red, green, blue]) {
  const maximum = Math.max(red, green, blue) / 255;
  const minimum = Math.min(red, green, blue) / 255;
  const delta = maximum - minimum;
  if (maximum < .26) return null;
  const saturation = delta / maximum;
  if (saturation < .48) return maximum > .53 ? "W" : null;
  if (saturation < .52) return null;
  let hue;
  if (maximum === red / 255) hue = 60 * (((green - blue) / 255 / delta) % 6);
  else if (maximum === green / 255) hue = 60 * ((blue - red) / 255 / delta + 2);
  else hue = 60 * ((red - green) / 255 / delta + 4);
  hue = (hue + 360) % 360;
  if (hue >= 348 || hue < 8) return "R";
  if (hue >= 18 && hue < 38) return "O";
  if (hue >= 42 && hue < 67) return "Y";
  if (hue >= 75 && hue < 165) return "G";
  if (hue >= 170 && hue < 260) return "B";
  return null;
}

function setRecognitionMessage(message, type = "") {
  const node = document.querySelector("#recognition-message");
  node.textContent = message;
  node.className = `status-message${type ? ` ${type}` : ""}`;
}

document.querySelector("#recognize-face").addEventListener("click", () => {
  if (!pendingPhoto || !cropRect || cropRect.width < cubeSize * 12 || cropRect.height < cubeSize * 12) {
    setRecognitionMessage("Khung quá nhỏ. Kéo lại khung đủ lớn để bao trọn mặt Rubik.", "error");
    return;
  }
  const cellWidth = cropRect.width / cubeSize;
  const cellHeight = cropRect.height / cubeSize;
  const sourceContext = recognitionSource.getContext("2d", { willReadFrequently: true });
  const detected = [];
  for (let row = 0; row < cubeSize; row += 1) {
    for (let column = 0; column < cubeSize; column += 1) {
      detected.push(sampleStickerColor(
        sourceContext,
        cropRect.x + (column + .5) * cellWidth,
        cropRect.y + (row + .5) * cellHeight,
        cellWidth,
        cellHeight,
      ));
    }
  }
  const face = pendingPhoto.face;
  const photo = { url: pendingPhoto.url, name: pendingPhoto.name };
  faceState[face] = detected;
  photos[face].push(photo);
  pendingPhoto = null;
  const nextFace = isFaceComplete(face) ? nextIncompleteFace(face) : null;
  activeFace = nextFace || face;
  hideSolution();
  renderFaces();
  updateProgress();
  const count = detected.filter(Boolean).length;
  const continueQueue = count === detected.length && Boolean(nextFace && photoQueue.length);
  closeRecognitionDialog(continueQueue);
  if (count === detected.length) {
    setEntryMessage(nextFace
      ? `Đã nhận diện ${count}/${detected.length} ô ở ${FACE_NAMES[face]}. Kiểm tra màu rồi tiếp tục với ${FACE_NAMES[nextFace]}.`
      : `Đã nhận diện ${count}/${detected.length} ô ở ${FACE_NAMES[face]}. Hãy kiểm tra màu và sửa ô nào chưa đúng.`, "success");
    if (nextFace) focusActiveFace();
    if (photoQueue.length && !nextFace) {
      const remaining = photoQueue.length;
      photoQueue = [];
      updatePhotoQueueNote();
      setEntryMessage(`Đã nhận diện đủ cả 6 mặt. Còn ${remaining} ảnh chưa dùng; hãy kiểm tra màu rồi tiếp tục.`, "success");
    }
  } else {
    setEntryMessage(`Nhận diện được ${count}/${detected.length} ô ở ${FACE_NAMES[face]}. Tô các ô còn trống hoặc chưa rõ rồi kiểm tra lại.`, "error");
  }
});

document.querySelector("#recognition-close").addEventListener("click", cancelRecognition);
document.querySelector("#recognition-cancel").addEventListener("click", cancelRecognition);
recognitionDialog.addEventListener("click", (event) => {
  if (event.target === recognitionDialog) cancelRecognition();
});
recognitionDialog.addEventListener("cancel", () => {
  photoQueue = [];
  updatePhotoQueueNote();
});
recognitionDialog.addEventListener("close", () => {
  if (pendingPhoto) URL.revokeObjectURL(pendingPhoto.url);
  pendingPhoto = null;
  cropRect = null;
  cropStart = null;
  updatePhotoQueueNote();
});
function closeRecognitionDialog(continueQueue = false) {
  if (continueQueue) recognitionDialog.addEventListener("close", openNextQueuedPhoto, { once: true });
  if (recognitionDialog.open) recognitionDialog.close();
}
function cancelRecognition() {
  photoQueue = [];
  updatePhotoQueueNote();
  closeRecognitionDialog();
}

function setActiveFace(face) {
  activeFace = face;
  renderFaces();
}

function updateProgress() {
  const filled = FACE_ORDER.filter(isFaceComplete).length;
  document.querySelector("#face-progress").textContent = `${filled}/6 đã nhập`;
}

function setEntryMessage(message, type = "") {
  entryMessage.textContent = message;
  entryMessage.className = `status-message${type ? ` ${type}` : ""}`;
}

function resetState() {
  for (const face of FACE_ORDER) faceState[face] = Array(cubeSize * cubeSize).fill(null);
  activeFace = "U";
  updateProgress();
  setEntryMessage("");
}

function hideSolution() {
  solutionSection.hidden = true;
  currentMove = -1;
  solutionMoves = [];
  updateStepper(1);
}

function updateStepper(activeStep) {
  document.querySelectorAll(".step[data-step-label]").forEach((step) => {
    const index = Number(step.dataset.stepLabel);
    step.classList.toggle("active", index === activeStep);
    step.classList.toggle("done", index < activeStep);
  });
}

function readCubeState() {
  const missing = [];
  for (const face of FACE_ORDER) {
    if (!faceState[face] || faceState[face].length !== cubeSize * cubeSize) {
      missing.push(FACE_NAMES[face]);
      continue;
    }
    for (let index = 0; index < faceState[face].length; index += 1) {
      if (!COLOR_CHARS.includes(faceState[face][index])) {
        missing.push(FACE_NAMES[face]);
        break;
      }
    }
  }
  if (missing.length) {
    return { error: `Còn ô chưa nhập ở ${[...new Set(missing)].join(", ")}. Chọn màu rồi chạm vào các ô còn trống nhé.` };
  }

  const counts = Object.fromEntries(COLOR_CHARS.map((color) => [color, 0]));
  for (const face of FACE_ORDER) {
    for (const color of faceState[face]) counts[color] += 1;
  }
  const expected = cubeSize * cubeSize;
  const wrongCounts = COLOR_CHARS.filter((color) => counts[color] !== expected);
  if (wrongCounts.length) {
    return { error: `Mỗi màu cần xuất hiện ${expected} lần. Hiện tại ${wrongCounts.map((color) => `${COLORS[color].name}: ${counts[color]}`).join(", ")}.` };
  }
  const solverStickers = new Uint8Array(FACE_ORDER.flatMap((face) => faceState[face].map((color) => COLOR_CHARS.indexOf(color))));

  if (cubeSize === 3) {
    const centerColors = Object.fromEntries(FACE_ORDER.map((face) => [face, faceState[face][4]]));
    if (new Set(Object.values(centerColors)).size !== 6) {
      return { error: "Sáu ô tâm cần có sáu màu khác nhau. Hãy kiểm tra màu ở chính giữa mỗi mặt." };
    }
    const colorToFace = Object.fromEntries(FACE_ORDER.map((face) => [centerColors[face], face]));
    const state = FACE_ORDER.map((face) => faceState[face].map((color) => colorToFace[color]).join("")).join("");
    return { state, counts, solverStickers };
  }

  return { counts, solverStickers };
}

document.querySelector("#check-entry").addEventListener("click", async () => {
  hideSolution();
  const result = readCubeState();
  if (result.error) {
    setEntryMessage(result.error, "error");
    document.querySelector("#entry-title").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (cubeSize !== 3) {
    await solveNxN(result.solverStickers, cubeSize);
  } else {
    await solveThreeByThree(result.state);
  }
});

async function solveThreeByThree(state) {
  const button = document.querySelector("#check-entry");
  button.disabled = true;
  button.innerHTML = 'Đang kiểm tra khối <span aria-hidden="true">…</span>';
  setEntryMessage("Đang tải bộ giải 3×3 và kiểm tra xem các màu có tạo thành trạng thái hợp lệ không.");
  let solverLoaded = false;
  try {
    const module = await import("https://esm.sh/cubejs@1.3.2");
    const Cube = module.default || module.Cube;
    if (!Cube || typeof Cube.fromString !== "function") throw new Error("Không tải được bộ giải.");
    solverLoaded = true;
    const cube = Cube.fromString(state);
    if (cube.asString() !== state) {
      throw new Error("The facelet colors do not describe a valid cube state.");
    }
    let algorithm = "";
    if (!cube.isSolved()) {
      if (!solverReady) {
        Cube.initSolver();
        solverReady = true;
      }
      algorithm = cube.solve();
    }
    if (typeof algorithm !== "string") throw new Error("Trạng thái này không tạo được lời giải hợp lệ.");
    const verification = Cube.fromString(state);
    if (algorithm.trim()) verification.move(algorithm);
    const solvedState = FACE_ORDER.map((face) => face.repeat(9)).join("");
    if (!verification.isSolved() || verification.asString() !== solvedState) {
      throw new Error("The returned move sequence did not solve the entered facelet state.");
    }
    solutionMoves = algorithm.trim() ? algorithm.trim().split(/\s+/) : [];
    renderSolution();
    setEntryMessage(solutionMoves.length
      ? `Trạng thái 3×3 hợp lệ. Đã tìm thấy dãy ${solutionMoves.length} lượt xoay; hãy làm chậm từng bước và kiểm tra lại màu bạn đã nhập.`
      : "Khối của bạn đã ở trạng thái hoàn thành rồi! Không cần xoay thêm.", "success");
    solutionSection.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    console.error("Rubik solver failed:", error);
    const detail = !solverLoaded
      ? "Chưa tải được bộ giải 3×3. Hãy kiểm tra kết nối mạng rồi thử lại; ảnh và màu bạn nhập vẫn được giữ trên trang."
      : "Không thể tạo hoặc xác minh lời giải cho trạng thái này. Có thể màu đã nhập chưa chính xác hoặc trạng thái không thể có; hãy kiểm tra lại các mặt và ô tâm.";
    setEntryMessage(detail, "error");
  } finally {
    button.disabled = false;
    button.innerHTML = 'Kiểm tra trạng thái <span aria-hidden="true">→</span>';
  }
}

async function solveNxN(stickers, size) {
  const button = document.querySelector("#check-entry");
  button.disabled = true;
  button.innerHTML = `Đang giải khối ${size}×${size} <span aria-hidden="true">…</span>`;
  setEntryMessage(`Đang kiểm tra trạng thái khối ${size}×${size}...`);
  try {
    const result = await runNxNSolver(size, stickers, (stage) => {
      setEntryMessage(nxnProgressMessage(stage, size));
    });
    if (result.n !== size || result.verified !== true || !Array.isArray(result.moves)) {
      throw new Error("Bộ giải không xác minh được kết quả.");
    }
    solutionMoves = result.moves.map((move) => describeNxNMove(move, size));
    if (solutionMoves.length) {
      renderSolution(`Lời giải ${size}×${size} đã được kiểm tra. Thực hiện từng bước; các lượt có thể xoay lớp trong.`);
      setEntryMessage(`Đã tìm lời giải hợp lệ cho khối ${size}×${size} gồm ${solutionMoves.length} bước.`, "success");
    } else {
      renderSolution();
      setEntryMessage("Khối của bạn đã ở trạng thái hoàn thành rồi! Không cần xoay thêm.", "success");
    }
    solutionSection.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    console.error(`Rubik ${size}×${size} solver failed:`, error);
    const detail = error instanceof Error ? error.message : String(error);
    const guidance = detail.includes("color scheme")
      ? "Màu tâm hoặc thứ tự các mặt chưa khớp. Hãy kiểm tra đúng U, R, F, D, L, B và màu các ô tâm."
      : "Màu có thể đủ số lượng nhưng cách sắp xếp không tạo thành trạng thái Rubik hợp lệ. Hãy kiểm tra hướng sáu mặt và các ô đã nhận diện.";
    setEntryMessage(`Không thể giải khối ${size}×${size}: ${guidance} Chi tiết: ${detail}`, "error");
  } finally {
    button.disabled = false;
    button.innerHTML = "Kiểm tra trạng thái <span aria-hidden=\"true\">→</span>";
  }
}

function nxnProgressMessage(stage, size) {
  const messages = {
    validate: `Đang kiểm tra các màu và tính hợp lệ của khối ${size}×${size}...`,
    parity: "Đang xử lý trường hợp parity của khối lớn...",
    centers: "Đang giải các ô tâm...",
    edges: "Đang ghép các cạnh...",
    reduce: "Đang rút gọn về trạng thái 3×3...",
    solve3: "Đang giải phần 3×3 cuối cùng...",
    solve2: "Đang tìm lời giải cho khối 2×2...",
  };
  return messages[stage] || `Đang tính lời giải khối ${size}×${size}...`;
}

function runNxNSolver(size, stickers, onProgress) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./solver-worker.js?v=nxn-solvers-1", import.meta.url), { type: "module" });
    const requestId = 1;
    let finished = false;
    const timeout = window.setTimeout(() => fail(new Error("Bộ giải đã hết thời gian chờ. Hãy thử lại.")), 120000);
    const finish = (callback, value) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      worker.terminate();
      callback(value);
    };
    const fail = (error) => finish(reject, error);

    worker.addEventListener("message", (event) => {
      const message = event.data;
      if (message.id !== requestId) return;
      if (message.type === "progress") onProgress(message.stage);
      else if (message.type === "done") finish(resolve, message.result);
      else if (message.type === "error") fail(new Error(message.message));
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      fail(new Error(event.message || "Không thể khởi động bộ giải."));
    });
    try {
      worker.postMessage({ type: "solve", id: requestId, n: size, stickers }, [stickers.buffer]);
    } catch (error) {
      fail(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function describeNxNMove(move, size) {
  const positiveFaces = ["R", "U", "F"];
  const negativeFaces = ["L", "D", "B"];
  const touchesPositive = move.hi === size - 1;
  const touchesNegative = move.lo === 0;
  const positive = touchesPositive && !touchesNegative
    ? true
    : touchesNegative && !touchesPositive
      ? false
      : size - 1 - move.hi <= move.lo;
  const face = (positive ? positiveFaces : negativeFaces)[move.axis];
  const faceName = FACE_NAMES[face].replace(/^Mặt\s+/, "").toLowerCase();
  const layerCount = move.hi - move.lo + 1;
  const firstLayer = positive ? size - 1 - move.hi : move.lo;
  const target = layerCount === 1 && firstLayer === 0
    ? `mặt ${faceName}`
    : firstLayer === 0
      ? `${layerCount} lớp ngoài cùng`
      : layerCount === 1
        ? `lớp thứ ${firstLayer + 1} tính từ mặt ${faceName}`
        : `${layerCount} lớp từ lớp thứ ${firstLayer + 1} tính từ mặt ${faceName}`;
  const turns = positive || move.turns === 2 ? move.turns : 4 - move.turns;
  const degrees = turns === 2 ? "180°" : "90°";
  const turnText = turns === 2
    ? `${degrees} theo mũi tên`
    : `${degrees} ${turns === 3 ? "ngược chiều kim đồng hồ" : "theo chiều kim đồng hồ"} theo mũi tên`;
  const detailTarget = target === `mặt ${faceName}` ? "" : `; ${target}`;
  return {
    arrow: turns === 3 ? "↺" : "↻",
    degrees,
    caption: `Xoay ${target}`,
    detail: `Nhìn thẳng vào mặt ${faceName}${detailTarget}. Xoay ${turnText}.`,
  };
}

function describeNxNFaceMove(move) {
  const faceName = FACE_NAMES[move[0]].toLowerCase();
  const turns = move.includes("2") ? 2 : move.includes("'") ? 3 : 1;
  const degrees = turns === 2 ? "180°" : "90°";
  const turnText = turns === 2
    ? `${degrees} theo mũi tên`
    : `${degrees} ${turns === 3 ? "ngược chiều kim đồng hồ" : "theo chiều kim đồng hồ"} theo mũi tên`;
  return {
    arrow: turns === 3 ? "↺" : "↻",
    degrees,
    caption: `Xoay ${faceName}`,
    detail: `Nhìn thẳng vào ${faceName}, xoay ${turnText}.`,
  };
}

let solverReady = false;

function renderSolution(summary = "Xoay theo mũi tên; bấm “Bước tiếp theo” sau mỗi lượt.") {
  solutionSection.hidden = false;
  document.querySelector("#solution-summary").textContent = summary;
  document.querySelector("#solution-count").textContent = `${solutionMoves.length} bước`;
  currentMove = solutionMoves.length ? 0 : -1;
  updateMoveDisplay();
  updateStepper(solutionMoves.length ? 3 : 2);
}

function updateMoveDisplay() {
  const token = document.querySelector("#move-token");
  const arrow = document.querySelector("#move-arrow");
  const angle = document.querySelector("#move-angle");
  const caption = document.querySelector("#move-caption");
  const detail = document.querySelector("#move-detail");
  const progress = document.querySelector("#move-progress");
  const bar = document.querySelector("#move-progress-bar");
  const previous = document.querySelector("#prev-move");
  const next = document.querySelector("#next-move");
  if (!solutionMoves.length) {
    arrow.textContent = "✓";
    angle.textContent = "";
    token.setAttribute("aria-label", "Khối đã được giải");
    caption.textContent = "Khối đã được giải";
    detail.textContent = "Trạng thái màu bạn nhập đã hoàn thành.";
    progress.textContent = "HOÀN TẤT";
    bar.style.width = "100%";
    previous.disabled = true;
    next.disabled = true;
    next.textContent = "Đã xong ✓";
    return;
  }
  const atEnd = currentMove >= solutionMoves.length;
  const move = atEnd ? null : solutionMoves[currentMove];
  const instruction = move
    ? typeof move === "string"
      ? describeNxNFaceMove(move)
      : move
    : null;
  arrow.textContent = atEnd ? "✓" : instruction.arrow;
  angle.textContent = atEnd ? "" : instruction.degrees;
  token.setAttribute("aria-label", atEnd ? "Đã hoàn tất" : `${arrow.textContent}, ${instruction.degrees}`);
  caption.textContent = atEnd ? "Bạn đã hoàn thành!" : instruction.caption;
  detail.textContent = atEnd ? "Nếu khối chưa hoàn chỉnh, hãy kiểm tra màu đã nhập rồi thử lại." : instruction.detail;
  progress.textContent = atEnd ? "HOÀN TẤT" : `BƯỚC ${currentMove + 1} / ${solutionMoves.length}`;
  bar.style.width = `${(currentMove / solutionMoves.length) * 100}%`;
  previous.disabled = currentMove <= 0;
  next.disabled = false;
  next.innerHTML = atEnd ? "Làm lại từ đầu <span aria-hidden=\"true\">↻</span>" : currentMove === solutionMoves.length - 1 ? "Hoàn thành <span aria-hidden=\"true\">✓</span>" : "Bước tiếp theo <span aria-hidden=\"true\">→</span>";
}

document.querySelector("#prev-move").addEventListener("click", () => {
  if (currentMove > 0) currentMove -= 1;
  updateMoveDisplay();
});
document.querySelector("#next-move").addEventListener("click", () => {
  if (currentMove >= solutionMoves.length) currentMove = 0;
  else currentMove += 1;
  updateMoveDisplay();
});

document.querySelector("#clear-entry").addEventListener("click", () => {
  resetState();
  hideSolution();
  renderFaces();
});

fileInput.addEventListener("change", () => {
  const files = [...fileInput.files];
  if (files.length) {
    photoQueue = files;
    openNextQueuedPhoto();
  }
  fileInput.value = "";
});

document.querySelector("#camera-open").addEventListener("click", () => {
  document.querySelector("#camera-message").textContent = "";
  if (typeof cameraDialog.showModal === "function") cameraDialog.showModal();
  else showToast("Trình duyệt này chưa hỗ trợ giao diện camera. Hãy thử tải ảnh lên.");
});
document.querySelector("#camera-close").addEventListener("click", closeCameraDialog);
cameraDialog.addEventListener("click", (event) => {
  if (event.target === cameraDialog) closeCameraDialog();
});
cameraDialog.addEventListener("close", () => {
  stopCamera();
  document.querySelector("#camera-capture").disabled = true;
  document.querySelector("#camera-start").disabled = false;
  document.querySelector("#camera-start").textContent = "Bật camera";
  document.querySelector("#camera-placeholder").hidden = false;
  video.srcObject = null;
});
document.querySelector("#camera-start").addEventListener("click", async () => {
  const message = document.querySelector("#camera-message");
  if (!navigator.mediaDevices?.getUserMedia) {
    message.textContent = "Không thể mở camera trong trình duyệt này. Hãy dùng HTTPS hoặc localhost, cho phép truy cập camera, hoặc tải ảnh lên.";
    message.className = "status-message error";
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    video.srcObject = cameraStream;
    document.querySelector("#camera-placeholder").hidden = true;
    document.querySelector("#camera-capture").disabled = false;
    document.querySelector("#camera-start").textContent = "Camera đang bật";
    document.querySelector("#camera-start").disabled = true;
    message.textContent = "Camera đang bật trên thiết bị của bạn. Chụp khi khối nằm gọn trong khung hình.";
    message.className = "status-message success";
  } catch (error) {
    console.warn("Camera permission or device error:", error);
    message.textContent = error.name === "NotAllowedError"
      ? "Bạn chưa cấp quyền camera. Hãy cho phép trong cài đặt trình duyệt rồi thử lại, hoặc chọn “Tải ảnh lên”."
      : error.name === "NotFoundError"
        ? "Không tìm thấy camera trên thiết bị này. Bạn có thể chọn “Tải ảnh lên”."
        : "Camera không mở được. Hãy kiểm tra quyền truy cập và thử dùng HTTPS hoặc localhost; bạn cũng có thể tải ảnh lên.";
    message.className = "status-message error";
  }
});
document.querySelector("#camera-capture").addEventListener("click", () => {
  if (!video.videoWidth || !video.videoHeight) {
    const message = document.querySelector("#camera-message");
    message.textContent = "Camera chưa sẵn sàng. Đợi một chút rồi thử chụp lại.";
    message.className = "status-message error";
    return;
  }
  cameraCanvas.width = video.videoWidth;
  cameraCanvas.height = video.videoHeight;
  cameraCanvas.getContext("2d").drawImage(video, 0, 0, cameraCanvas.width, cameraCanvas.height);
  cameraCanvas.toBlob((blob) => {
    if (!blob) {
      showToast("Không lưu được ảnh. Vui lòng thử chụp lại.");
      return;
    }
    openRecognition(new File([blob], `rubik-${activeFace.toLowerCase()}-${Date.now()}.jpg`, { type: "image/jpeg" }), activeFace);
    closeCameraDialog();
  }, "image/jpeg", .9);
});

function closeCameraDialog() {
  stopCamera();
  if (cameraDialog.open) cameraDialog.close();
  document.querySelector("#camera-capture").disabled = true;
  document.querySelector("#camera-start").disabled = false;
  document.querySelector("#camera-start").textContent = "Bật camera";
  document.querySelector("#camera-placeholder").hidden = false;
  video.srcObject = null;
}
function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }
}
function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

for (const face of FACE_ORDER) faceState[face] = Array(cubeSize * cubeSize).fill(null);
renderFaces();
updateProgress();
