async function loadPieces() {
  const composer = document.getElementById("filter-composer").value.trim();
  const status = document.getElementById("filter-status").value;
  const sortBy = document.getElementById("sort-by").value;

  const params = new URLSearchParams();
  if (composer) params.set("composer", composer);
  if (status) params.set("status", status);
  params.set("sort_by", sortBy);

  const pieces = await apiGet(`/pieces?${params.toString()}`);
  renderPieces(pieces);
}

function renderPieces(pieces) {
  const tbody = document.getElementById("pieces-tbody");
  tbody.innerHTML = "";

  if (pieces.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="color:#999;">No pieces yet.</td></tr>`;
    return;
  }

  for (const piece of pieces) {
    const tr = document.createElement("tr");

    const statusOptions = ["to-learn", "learning", "learned"]
      .map(
        (s) =>
          `<option value="${s}" ${s === piece.status ? "selected" : ""}>${s}</option>`
      )
      .join("");

    tr.innerHTML = `
      <td>${escapeHtml(piece.title)}</td>
      <td>${escapeHtml(piece.composer)}</td>
      <td>${piece.difficulty ? escapeHtml(piece.difficulty) : "—"}</td>
      <td>
        <select data-piece-id="${piece.id}" class="status-select">
          ${statusOptions}
        </select>
      </td>
      <td>
        ${
          piece.pdf_filename
            ? `<a href="/pieces/${piece.id}/pdf" target="_blank">View</a> ·
               <a href="/viewer.html?piece_id=${piece.id}">Practice</a>`
            : "—"
        }
      </td>
      <td><button class="danger" data-delete-id="${piece.id}">Delete</button></td>
    `;
    tbody.appendChild(tr);
  }

  tbody.querySelectorAll(".status-select").forEach((select) => {
    select.addEventListener("change", async (e) => {
      const pieceId = e.target.dataset.pieceId;
      await apiPatch(`/pieces/${pieceId}`, { status: e.target.value });
      loadPieces();
    });
  });

  tbody.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const pieceId = e.target.dataset.deleteId;
      if (!confirm("Delete this piece?")) return;
      await apiDelete(`/pieces/${pieceId}`);
      loadPieces();
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

document.getElementById("add-form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const formData = new FormData();
  formData.set("title", document.getElementById("title").value);
  formData.set("composer", document.getElementById("composer").value);
  formData.set("difficulty", document.getElementById("difficulty").value);
  formData.set("status", document.getElementById("status").value);

  const pdfFile = document.getElementById("pdf").files[0];
  if (pdfFile) formData.set("pdf", pdfFile);

  await apiPostForm("/pieces", formData);
  e.target.reset();
  loadPieces();
});

document.getElementById("filter-composer").addEventListener("input", debounce(loadPieces, 300));
document.getElementById("filter-status").addEventListener("change", loadPieces);
document.getElementById("sort-by").addEventListener("change", loadPieces);

function debounce(fn, ms) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), ms);
  };
}

loadPieces();
