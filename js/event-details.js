(function ($) {
  "use strict";

  const API_BASE  = "http://192.168.0.222:7777/api/v1";
  const JOIN_BASE = "http://192.168.0.222:9999/join"//http://192.168.0.222:9999/join"; // adjust to your join host if needed
  const token = () => sessionStorage.getItem("accessToken") || "";

  // ---- utils ----
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const fmtDateShort = (dt) => {
    if (!dt) return "—";
    const d = new Date(dt);
    if (isNaN(d.getTime())) return esc(dt);
    return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit" });
  };

  const fmtDateFull = (dt) => {
    if (!dt) return "—";
    const d = new Date(dt);
    if (isNaN(d.getTime())) return esc(dt);
    return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  };

  const statusBadge = (ev) => {
    const s = (ev.processing_status || ev.status || "").toString().toLowerCase();
    if (["completed", "complete", "done", "success"].includes(s)) {
      return `<span class="badge-status completed"><i class="ph ph-check-circle"></i> Completed</span>`;
    }
    const dt = ev.event_date ? new Date(ev.event_date) : null;
    if (dt && !isNaN(dt.getTime())) {
      if (dt.getTime() <= Date.now()) {
        return `<span class="badge-status completed"><i class="ph ph-check-circle"></i> Completed</span>`;
      }
      return `<span class="badge-status pending"><i class="ph ph-clock"></i> Pending</span>`;
    }
    return `<span class="badge-status pending"><i class="ph ph-clock"></i> Pending</span>`;
  };

  const processedPair = (ev) => {
    const p = ev.processed_photos ?? null;
    const t = ev.total_photos ?? null;
    if (p != null && t != null) return `${p} / ${t} processed`;
    if (t != null) return `${t} total`;
    return "—";
  };

  // ---- template ----
  function buildDetailHTML(ev) {
    const title   = esc(ev.name ?? "Untitled");
    const sub     = esc(ev.description ?? "");
    const created = fmtDateFull(ev.created_at);
    const when    = fmtDateFull(ev.event_date);
    const photos  = processedPair(ev);
    const badge   = statusBadge(ev);
    const total   = ev.total_photos ?? null;
    const photosTabText = total != null ? `Photos (${total})` : `Photos`;

    const joinToken = ev.access_token || "";
    const shareLink = joinToken ? `${JOIN_BASE}/${encodeURIComponent(joinToken)}` : "";

    return `
      <section class="detail-wrap mb-3">
        <div class="detail-header">
          <div>
            <h3 class="detail-title">${title}</h3>
            <div class="detail-sub">${sub}</div>
            <div class="detail-tabs mt-3">
              <div class="detail-tab active">Overview</div>
              <div class="detail-tab" id="ed-tab-photos">${photosTabText}</div>
              <div class="detail-tab" id="ed-tab-participants">Participants</div>
              <div class="detail-tab">Dashboard</div>
            </div>
          </div>
          <div class="detail-right">
            ${badge}
            <button class="btn btn-pill" id="ed-edit"><i class="ph ph-pencil-simple"></i> Edit</button>
            <button class="btn btn-pill danger" id="ed-delete"><i class="ph ph-trash"></i> Delete</button>
            <button class="btn btn-pill" id="ed-close"><i class="ph ph-x"></i> Close</button>
          </div>
        </div>

        <div class="detail-card">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <div class="fw-bold">Event Details</div>
          </div>

          <div class="mini-grid">
            <div class="col-6of12">
              <div class="muted-label">Status</div>
              <div class="value-strong">${esc(ev.processing_status ?? ev.status ?? "Pending")}</div>
            </div>
            <div class="col-6of12">
              <div class="muted-label">Event Date</div>
              <div class="value-strong">${when}</div>
            </div>
            <div class="col-6of12">
              <div class="muted-label">Created</div>
              <div class="value-strong">${created}</div>
            </div>
            <div class="col-6of12">
              <div class="muted-label">Photos</div>
              <div class="value-strong">${photos}</div>
            </div>
            <div class="col-12of12">
              <div class="muted-label">Description</div>
              <div class="value-strong" style="white-space:pre-wrap;">${sub || "—"}</div>
            </div>
          </div>
        </div>

        <div class="detail-card">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <div class="fw-bold"><i class="ph ph-link-simple"></i> Share Link</div>
          </div>
          <p class="text-secondary">Share this link with customers so they can join the event and find their photos.</p>
          <div class="d-flex gap-2">
            <input class="share-input" id="ed-share" readonly value="${esc(shareLink)}">
            <button class="btn btn-pill" id="ed-copy"><i class="ph ph-copy-simple"></i> Copy Link</button>
          </div>
        </div>
      </section>
    `;
  }

  function mountDetail(ev) {
    const $mount = $("#eventDetailMount");
    if (!$mount.length) return;
    $mount.empty().html(buildDetailHTML(ev));

    $("#ed-close").on("click", () => {
      $("#eventDetailMount").empty();
      document.querySelector("#eventsGrid")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    $("#ed-copy").on("click", function () {
      const v = $("#ed-share").val();
      if (!v) return;
      navigator.clipboard?.writeText(v).then(() => {
        $(this).text("Copied!").addClass("btn-success");
        setTimeout(() => $(this).html('<i class="ph ph-copy-simple"></i> Copy Link').removeClass("btn-success"), 1200);
      });
    });

    $("#ed-edit").on("click", () => console.log("Edit clicked"));
    $("#ed-delete").on("click", () => console.log("Delete clicked"));

    document.querySelector("#eventDetailMount")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function fetchEventDetail(eventId) {
    return $.ajax({
      url: `${API_BASE}/events/${encodeURIComponent(eventId)}`,
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token()
      }
    });
  }

  // Delegate clicks
  $(document).on("click", ".event-card.clickable", function () {
    const id = $(this).data("id");
    if (!id) return;
    fetchEventDetail(id)
      .done((ev) => mountDetail(ev))
      .fail(() => alert("Failed to load event details."));
  });

})(jQuery);