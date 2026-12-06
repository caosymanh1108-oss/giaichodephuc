const FACE_ORDER = ["U", "R", "F", "D", "L", "B"];
const FACE_NAMES = { U: "Mặt trên", R: "Mặt phải", F: "Mặt trước", D: "Mặt dưới", L: "Mặt trái", B: "Mặt sau" };
const COLORS = {
  W: { name: "trắng", value: "#f7f8fb" },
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
const video = document.querySelector("#camera-video");
const cameraCanvas = document.querySelector("#camera-canvas");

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
    document.querySelector("#orientation-note").hidden = cubeSize !== 3;
    setEntryMessage(cubeSize === 3
      ? "Đã chọn khối 3×3. Nhập màu đúng như trên khối thực tế; lời giải sẽ chỉ chạy sau khi trạng thái được kiểm tra."
      : `Đã chọn khối ${cubeSize}×${cubeSize}. Bạn có thể nhập màu và lưu ảnh tham khảo; tính lời giải tự động hiện chỉ hỗ trợ 3×3.`);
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
        activeFace = face;
        faceState[face][index] = selectedColor;
        renderFaces();
        updateProgress();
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
    image.title = "Ảnh tham khảo — màu sticker chưa được tự nhận diện";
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

function setActiveFace(face) {
  activeFace = face;
  renderFaces();
}

function updateProgress() {
  const filled = FACE_ORDER.filter((face) => faceState[face]?.length === cubeSize * cubeSize && faceState[face].every(Boolean)).length;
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

  if (cubeSize === 3) {
    const centerColors = Object.fromEntries(FACE_ORDER.map((face) => [face, faceState[face][4]]));
    if (new Set(Object.values(centerColors)).size !== 6) {
      return { error: "Sáu ô tâm cần có sáu màu khác nhau. Hãy kiểm tra màu ở chính giữa mỗi mặt." };
    }
    const colorToFace = Object.fromEntries(FACE_ORDER.map((face) => [centerColors[face], face]));
    const state = FACE_ORDER.map((face) => faceState[face].map((color) => colorToFace[color]).join("")).join("");
    return { state, counts };
  }

  return { counts };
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
    setEntryMessage(`Màu đã nhập đủ và cân bằng cho khối ${cubeSize}×${cubeSize}. Hiện ứng dụng chưa có bộ giải cho kích thước này, nên sẽ không tạo lời giải giả. Bạn vẫn có thể lưu ảnh và chỉnh màu ở trên.`, "success");
    return;
  }
  await solveThreeByThree(result.state);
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

let solverReady = false;

function renderSolution() {
  solutionSection.hidden = false;
  document.querySelector("#solution-summary").textContent = "Xoay theo mũi tên; bấm “Bước tiếp theo” sau mỗi lượt.";
  document.querySelector("#solution-count").textContent = `${solutionMoves.length} lượt xoay`;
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
  const faceName = move ? FACE_NAMES[move[0]].toLowerCase() : "";
  const degrees = move?.includes("2") ? "180°" : "90°";
  arrow.textContent = atEnd ? "✓" : move.includes("'") ? "↺" : "↻";
  angle.textContent = atEnd ? "" : degrees;
  token.setAttribute("aria-label", atEnd ? "Đã hoàn tất" : `${arrow.textContent}, ${degrees}`);
  caption.textContent = atEnd ? "Bạn đã hoàn thành!" : `Xoay ${faceName}`;
  detail.textContent = atEnd ? "Nếu khối chưa hoàn chỉnh, hãy kiểm tra màu đã nhập rồi thử lại." : `Nhìn thẳng vào ${faceName}, xoay ${degrees} theo mũi tên.`;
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

function setPhoto(face, file) {
  if (!file || !file.type.startsWith("image/")) {
    showToast("Vui lòng chọn tệp ảnh có định dạng được hỗ trợ.");
    return;
  }
  photos[face].push({ url: URL.createObjectURL(file), name: file.name });
  activeFace = face;
  renderFaces();
  showToast(`Đã lưu ảnh tham khảo cho ${FACE_NAMES[face]}. Ảnh không tự điền màu.`);
}

fileInput.addEventListener("change", () => {
  const files = [...fileInput.files];
  if (!files.length) return;
  const face = activeFace;
  files.forEach((file) => setPhoto(face, file));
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
    setPhoto(activeFace, new File([blob], `rubik-${activeFace.toLowerCase()}-${Date.now()}.jpg`, { type: "image/jpeg" }));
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
