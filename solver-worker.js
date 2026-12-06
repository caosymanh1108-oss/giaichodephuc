import { CubeState, solveCube } from "./solver-core.mjs?v=nxn-solvers-1";

self.addEventListener("message", (event) => {
  const { id, n, stickers } = event.data;
  if (event.data.type !== "solve") return;

  try {
    const state = new CubeState(n, new Uint8Array(stickers));
    const result = solveCube(state, (stage, label) => {
      self.postMessage({ id, type: "progress", stage, label });
    });
    if (!result.verified) throw new Error("The solver could not verify its solution.");
    self.postMessage({ id, type: "done", result });
  } catch (error) {
    self.postMessage({
      id,
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});
