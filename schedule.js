const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

async function loadPieceOptions() {
  const pieces = await apiGet("/pieces");
  const select = document.getElementById("piece-select");
  select.innerHTML = pieces
    .map((p) => `<option value="${p.id}">${escapeHtml(p.title)} (${escapeHtml(p.composer)})</option>`)
    .join("");
}

async function loadSchedule() {
  const entries = await apiGet("/schedule");
  const container = document.getElementById("schedule-container");
  container.innerHTML = "";

  for (const day of DAYS) {
    const dayEntries = entries.filter((e) => e.day_of_week === day);
    const group = document.createElement("div");
    group.className = "day-group";

    const rows = dayEntries.length
      ? dayEntries
          .map(
            (e) => `
        <div class="tickbox-row">
          <input type="checkbox" data-entry-id="${e.id}" class="done-checkbox" ${e.done ? "checked" : ""} />
          <span>${escapeHtml(e.piece_title)} — ${escapeHtml(e.piece_composer)}</span>
          <button class="danger" data-delete-entry="${e.id}" style="margin-left:auto;">Remove</button>
        </div>`
          )
          .join("")
      : `<div style="color:#999; font-size:0.85rem;">Nothing scheduled.</div>`;

    group.innerHTML = `<h3>${day}</h3>${rows}`;
    container.appendChild(group);
  }

  container.querySelectorAll(".done-checkbox").forEach((cb) => {
    cb.addEventListener("change", async (e) => {
      await apiPatch(`/schedule/${e.target.dataset.entryId}`, { done: e.target.checked });
    });
  });

  container.querySelectorAll("[data-delete-entry]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      await apiDelete(`/schedule/${e.target.dataset.deleteEntry}`);
      loadSchedule();
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

document.getElementById("add-schedule-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pieceId = parseInt(document.getElementById("piece-select").value, 10);
  const day = document.getElementById("day-select").value;
  await apiPostJson("/schedule", { piece_id: pieceId, day_of_week: day });
  loadSchedule();
});

loadPieceOptions();
loadSchedule();
