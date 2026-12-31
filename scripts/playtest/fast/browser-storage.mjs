// Every fresh world is "season-1" to the client, so what the browser saved in the last one (the guide's progress, tips
// seen, the explored map) would pass for this one's: run 2's new Houses were handed the guide at step 13 and 19.
export const freshStorageScript = (world) => `(() => {
  const world = ${JSON.stringify(world)};
  if (!world || localStorage.getItem("playtest-world") === world) return;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("playtest-world", world);
})();`;
