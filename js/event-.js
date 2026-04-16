$(document).ready(function () {
  (function () {
    // ---- helpers ----
    function setErr(id, msg) {
      $("#" + id).text(msg || "");
    }
    function clearErrors() {
      ["errEventName", "errDesc", "errDate", "errGeneral"].forEach((id) => setErr(id, ""));
    }

    // ---- Edit mode flags ----
    window.__eventEditMode   = false;
    window.__editingEventId  = null;
    window.__currentEvent    = null; 

    function isoToLocalDatetimeInputValue(dt) {
    if (!dt) return "";
    const d = new Date(dt);
    if (isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    function validateEventName() {
      const v = $("#cuEventName").val().trim();
      if (!v) return (setErr("errEventName", "Please enter an event name."), false);
      if (v.length < 3) return (setErr("errEventName", "Event name must be at least 3 characters."), false);
      if (v.length > 120) return (setErr("errEventName", "Event name must be ≤ 120 characters."), false);
      setErr("errEventName", ""); return true;
    }
    function validateDesc() {
      const v = $("#cuDesc").val().trim();
      if (!v) return (setErr("errDesc", "Please enter a description."), false);
      if (v.length < 3) return (setErr("errDesc", "Description must be at least 3 characters."), false);
      if (v.length > 500) return (setErr("errDesc", "Description must be ≤ 500 characters."), false);
      setErr("errDesc", ""); return true;
    }
    function validateDateTime() {
      const v = $("#cuDateTime").val().trim();
      if (!v) return (setErr("errDate", "Please pick a date & time."), false);
      const d = new Date(v);
      if (isNaN(d.getTime())) return (setErr("errDate", "Invalid date/time."), false);
      setErr("errDate", ""); return true;
    }

    // Reset on open
    const addEventsModalEl = document.getElementById("addEventsModal");
    if (addEventsModalEl) {
    addEventsModalEl.addEventListener("show.bs.modal", () => {
        clearErrors();

        if (window.__eventEditMode) {
        // Edit mode: fields are prefilled before showing
        $("#addEventLabel").text("Edit Event");
        $(".modal-header .muted").text("Update event details.");
        $("#btnCreateEvent").prop("disabled", false).text("Save changes");
        } else {
        // Create mode: clear fields and reset labels
        $("#cuEventName, #cuDesc, #cuDateTime").val("");
        $("#addEventLabel").text("Create Event");
        $(".modal-header .muted").text("Create a new photography event.");
        $("#btnCreateEvent").prop("disabled", false).text("Create");
        }
    });

    addEventsModalEl.addEventListener("hidden.bs.modal", () => {
        window.__eventEditMode  = false;
        window.__editingEventId = null;
        $("#addEventLabel").text("Create Event");
        $("#btnCreateEvent").text("Create");
        $(".modal-header .muted").text("Create a new photography event.");
    });
    }

    // Submit
    $("#createEventForm").on("submit", function (e) {
      e.preventDefault();
      clearErrors();

      const okName = validateEventName();
      const okDesc = validateDesc();
      const okDt   = validateDateTime();
      if (!(okName && okDesc && okDt)) return;

      const payload = {
        name: $("#cuEventName").val().trim(),
        description: $("#cuDesc").val().trim(),
        event_date: new Date($("#cuDateTime").val().trim()).toISOString(),
      };

      const $btn = $("#btnCreateEvent");
      $btn.prop("disabled", true).html(`<span class="spinner-border spinner-border-sm me-2"></span>Creating...`);

      $.ajax({
        url: "http://192.168.0.222:7777/api/v1/events",
        method: "POST",
        contentType: "application/json",
        headers: { Authorization: `Bearer ${sessionStorage.getItem("accessToken")}` },
        data: JSON.stringify(payload),
        success: function (_ev) {
          if (typeof window.addEventToTop === "function") window.addEventToTop(_ev);
          const modal = bootstrap.Modal.getInstance(addEventsModalEl);
          modal?.hide();
          Swal.fire({ icon: "success", title: "Event created", timer: 1200, showConfirmButton: false });
          $btn.prop("disabled", false).text("Create");
        },
        error: function (xhr) {
          const msg = xhr?.responseJSON?.detail || xhr?.responseJSON?.message || "Failed to create event.";
          setErr("errGeneral", msg);
          $btn.prop("disabled", false).text("Create");
        },
      });
    });
  })();

  // Delete current event
    $("#btnDelete").on("click", function () {
    const id = window.__currentEventId;
    if (!id) {
        Swal.fire("Error", "No event selected.", "error");
        return;
    }

    const token = sessionStorage.getItem("accessToken") || "";

    const doDelete = () => {
        const $b = $("#btnDelete");
        const oldHtml = $b.html();
        $b.prop("disabled", true).html('<i class="ph ph-spinner-gap spinner-rotate"></i> Deleting...');

        $.ajax({
        url: `http://192.168.0.222:7777/api/v1/events/${encodeURIComponent(id)}`,
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        success: function (res) {
            Swal.fire({
            icon: "success",
            title: res?.detail || "Event deleted",
            timer: 1200,
            showConfirmButton: false
            });
            hideDetailPanel();
            loadEventsPage(1); // go to first page to avoid empty page after deletion
        },
        error: function (xhr) {
            const msg = xhr?.responseJSON?.detail || xhr?.responseJSON?.message || "Failed to delete event.";
            Swal.fire("Delete failed", msg, "error");
        },
        complete: function () {
            $b.prop("disabled", false).html(oldHtml);
        }
        });
    };

    Swal.fire({
        icon: "warning",
        title: "Delete event?",
        text: "This action cannot be undone.",
        showCancelButton: true,
        confirmButtonText: "Delete",
        confirmButtonColor: "#ef4444",
    }).then((r) => { if (r.isConfirmed) doDelete(); });
    });

    

  // ---------- Pagination state ----------
  let currentPage = 1;
  let totalItems  = 0;

  // Fixed page size for Events
  const PAGE_SIZE = 12;

  function buildEventQuery(page, limit) {
    const search = $('#searchInput').val()?.trim();
    const parts = [
      `page=${encodeURIComponent(page)}`,
      `limit=${encodeURIComponent(limit)}`
    ];
    if (search) parts.push(`search=${encodeURIComponent(search)}`);
    return parts.join('&');
  }

  // ====== EVENTS LIST & DETAILS ======
  $(function () {
    const API_BASE  = "http://192.168.0.222:7777/api/v1";
    const JOIN_BASE = "http://192.168.0.222:9999";
    const token     = sessionStorage.getItem("accessToken");

    // ---------- Auth / header ----------
    const storedUser = sessionStorage.getItem("loggedInUser");
    let user = null; try { user = storedUser ? JSON.parse(storedUser) : null; } catch { user = null; }

    function getAvatarInitials(name) {
      if (!name || typeof name !== "string") return "U";
      const words = name.trim().split(/\s+/);
      let initials = words[0]?.charAt(0).toUpperCase() || "U";
      if (words.length > 1) initials += words[1].charAt(0).toUpperCase();
      return initials;
    }
    function renderTopbarAvatar({ name, avatarUrl } = {}) {
      const $wrap = $("#navAvatarWrap");
      if (!$wrap.length) return;
      if (avatarUrl) { $wrap.html(`${avatarUrl}`); return; }
      const initials = getAvatarInitials(name);
      $wrap.html(`<div class="topbar-avatar" aria-label="avatar" title="${name ? String(name).replace(/"/g,"&quot;") : "User"}">${initials}</div>`);
    }
    const full_name = user?.full_name ?? "Unknown";
    const roleText  = user?.role === "studio_admin" ? "Studio Admin" : user?.role === "studio_member" ? "Studio Member" : "Customer";
    $("#navName").text(full_name);
    $("#navHandle").text(roleText);
    renderTopbarAvatar({ name: full_name, avatarUrl: user?.avatar_url || user?.avatar || "" });

    // ---------- Utilities ----------
    const esc = (s) =>
      String(s ?? "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;")
        .replace(/'/g,"&#39;");
    function formatDateNice(dt) {
      if (!dt) return "—"; const d = new Date(dt); if (isNaN(d.getTime())) return esc(dt);
      return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "2-digit" });
    }
    function formatDateFull(dt) {
      if (!dt) return "—"; const d = new Date(dt); if (isNaN(d.getTime())) return esc(dt);
      return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    }
    function processedPair(ev) {
      const p = ev.processed_photos ?? null, t = ev.total_photos ?? null;
      if (p != null && t != null) return `${p} / ${t} processed`;
      if (t != null) return `${t} total`;
      return "—";
    }
    function badgeFrom(ev) {
      const s = (ev.processing_status || ev.status || "").toString().toLowerCase();
      if (["completed"].includes(s)) return `<span class="badge-status completed"><i class="ph ph-check-circle"></i> Completed</span>`;
      const dt = ev.event_date ? new Date(ev.event_date) : null;
      if (dt && !isNaN(dt.getTime())) {
        if (dt.getTime() <= Date.now()) return `<span class="badge-status completed"><i class="ph ph-check-circle"></i> Completed</span>`;
        return `<span class="badge-status pending"><i class="ph ph-clock"></i> Pending</span>`;
      }
      return `<span class="badge-status pending"><i class="ph ph-clock"></i> Pending</span>`;
    }
    function setSkeletonCards(count = PAGE_SIZE) {
      const $grid = $("#eventsGrid");
      const sk = Array.from({ length: count }, () => `
        <div class="event-skel">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <div class="skeleton" style="width:40%"></div>
            <div class="skeleton" style="width:20%"></div>
          </div>
          <div class="skeleton" style="width:90%;height:12px;margin-bottom:6px;"></div>
          <div class="skeleton" style="width:70%;height:12px;margin-bottom:12px;"></div>
          <div class="d-flex gap-3">
            <div class="skeleton" style="width:20%;height:12px;"></div>
            <div class="skeleton" style="width:20%;height:12px;"></div>
            <div class="skeleton" style="width:20%;height:12px;"></div>
          </div>
        </div>
      `).join("");
      $grid.html(sk);
      $("#eventsEmpty").addClass("d-none");
    }

    // ---------- List: fetch & render ----------
    let allEvents = [];

    // After create, refresh page 1 to show newest
    window.addEventToTop = function (_ev) {
      try {
        currentPage = 1;
        loadEventsPage(1);
        document.querySelector("#eventsGrid")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch {}
    };

    function renderEventsGrid(events) {
      const $grid = $("#eventsGrid");
      $grid.empty();
      if (!events || !events.length) { $("#eventsEmpty").removeClass("d-none"); return; }
      $("#eventsEmpty").addClass("d-none");

      const cards = events.map((ev) => {
        const name = esc(ev.name ?? "Untitled");
        const desc = esc(ev.description ?? "");
        const badge = badgeFrom(ev);
        const dateNice = formatDateNice(ev.event_date);
        const photos = ev.photos_count ?? ev.total_photos ?? ev.photos;
        const people = (ev.processed_photos != null && ev.total_photos != null) ? `${ev.processed_photos}/${ev.total_photos}` : null;

        return `
          <div class="event-card clickable" data-id="${esc(ev.id)}" title="Open details">
            <div class="event-head">
              <div class="event-title" title="${name}">${name}</div>
              ${badge}
            </div>
            <div class="event-desc mt-4">${desc || ""}</div>
            <div class="event-meta">
              <span><i class="ph ph-calendar-dots"></i>${dateNice}</span>
              ${typeof photos === "number" ? `<span><i class="ph ph-camera"></i>${photos} photo${photos===1?"":"s"}</span>` : ""}
              ${people != null ? `<span><i class="ph ph-users"></i>${people}</span>` : ""}
            </div>
          </div>
        `;
      }).join("");
      $grid.html(cards);
    }

    function loadEventsPage(pageNumber = 1, showSkeleton = true) {
      currentPage = pageNumber;
      if (showSkeleton) setSkeletonCards(PAGE_SIZE);

      const qs = buildEventQuery(currentPage, PAGE_SIZE);
      const url = `${API_BASE}/events?${qs}`;

      $.ajax({
        url,
        method: "GET",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        success: function (data, _textStatus, xhr) {
          const headerTotal = parseInt(xhr?.getResponseHeader?.("X-Total-Count")) || null;

          if (Array.isArray(data)) {
            const searchQ = $('#searchInput').val()?.trim()?.toLowerCase() || "";
            let full = data;
            if (searchQ) {
              full = full.filter(ev => {
                const name = (ev.name || "").toLowerCase();
                const desc = (ev.description || "").toLowerCase();
                return name.includes(searchQ) || desc.includes(searchQ);
              });
            }
            totalItems = headerTotal || full.length;
            const start = (currentPage - 1) * PAGE_SIZE;
            const pageSlice = full.slice(start, start + PAGE_SIZE);

            renderEventsGrid(pageSlice);
            $("#eventsEmpty").toggleClass("d-none", pageSlice.length > 0);
            renderEventsPaginationUI();
            allEvents = full;
          } else {
            const events = data?.events ?? [];
            totalItems = typeof data?.total === "number" ? data.total : (headerTotal || events.length);

            renderEventsGrid(events);
            $("#eventsEmpty").toggleClass("d-none", events.length > 0);
            renderEventsPaginationUI();
            allEvents = events;
          }
        },
        error: function () {
          $("#eventsGrid").empty();
          $("#eventsEmpty").removeClass("d-none").text("Failed to load events.");
          $("#eventsPagination").html("");
        }
      });
    }

    function renderEventsPaginationUI() {
      const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
      const $p = $("#eventsPagination");
      if (totalPages <= 1) { $p.html(""); return; }

      let html = `<div class="pagination-wrap">`;

      // Prev
      html += `
        <button class="pg-btn" ${currentPage === 1 ? "disabled" : ""} onclick="goEventPage(${currentPage - 1})" aria-label="Previous">
          <i class="fa-solid fa-chevron-left"></i>
        </button>
      `;

      // Page indexes with smart ellipsis
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) {
          html += `<button class="pg-btn ${i === currentPage ? "active" : ""}" onclick="goEventPage(${i})">${i}</button>`;
        } else if (i === currentPage - 2 || i === currentPage + 2) {
          html += `<span class="pg-dots">...</span>`;
        }
      }

      // Next
      html += `
        <button class="pg-btn" ${currentPage === totalPages ? "disabled" : ""} onclick="goEventPage(${currentPage + 1})" aria-label="Next">
          <i class="fa-solid fa-chevron-right"></i>
        </button>
      `;

      html += `</div>`;
      $p.html(html);
    }

    // Global for onclick
    window.goEventPage = function (page) {
      const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
      if (page < 1 || page > totalPages) return;
      loadEventsPage(page);
    };

    // ---------- Detail: show/hide ----------
    function enterDetailMode() { $("#pageHeaderBar, #filtersRow").addClass("d-none"); }
    function exitDetailMode()  { $("#pageHeaderBar, #filtersRow").removeClass("d-none"); }

    function showDetailPanel() {
      $("#eventDetailWrap").removeClass("d-none");
      $("#eventsGrid").addClass("d-none");
      $("#eventsPagination").addClass("d-none"); // hide pagination in detail view
      enterDetailMode();
    }
    function hideDetailPanel() {
      $("#eventDetailWrap").addClass("d-none");
      $("#eventsGrid").removeClass("d-none");
      $("#eventsPagination").removeClass("d-none"); // show pagination back
      exitDetailMode();
    }
    $("#btnBack").on("click", hideDetailPanel);

    // ---------- Detail: fill + tabs ----------
    function renderEventDetail(ev) {
      // Title + subtitle
      $("#detailTitle").text(ev.name ?? "Untitled");
      $("#detailSubtitle").text(ev.description ?? "");

      // Status pill (header + overview)
      const s = (ev.processing_status || ev.status || "pending").toString().toLowerCase();
      const isCompleted = ["completed","complete","done","success"].includes(s);
      const pillHTML = `
        <span class="pill ${isCompleted ? "completed" : "pending"}" id="detailStatusPill">
          <i class="ph ${isCompleted ? "ph-check-circle" : "ph-clock"}"></i>
          ${isCompleted ? "Completed" : "Pending"}
        </span>`;
      $("#detailStatusPill").replaceWith(pillHTML);
      $("#detStatusText").html(`
        <span class="pill ${isCompleted ? "completed" : "pending"}">
          <i class="ph ${isCompleted ? "ph-check-circle" : "ph-clock"}"></i>
          ${isCompleted ? "Completed" : "Pending"}
        </span>
      `);

      // Overview values
      $("#detEventDate").text(formatDateFull(ev.event_date));
      $("#detCreated").text(formatDateFull(ev.created_at));
      $("#detPhotos").text(processedPair(ev));
      $("#detDesc").text(ev.description ?? "—");

      // Share link
      const share = ev.access_token ? `${JOIN_BASE}/${encodeURIComponent(ev.access_token)}` : "";
      $("#shareLink").val(share);

      const total = ev.total_photos ?? 0;
      const done  = ev.processed_photos ?? 0;
      const prog  = total > 0 ? Math.round((done/total)*100) : 0;
      $("#detProgressBar").css("width", `${prog}%`);
      $("#detProgressText").text(`${done} of ${total} photos processed (${prog}%)`);

      // Dashboard summary: populate with any fields returned on the event
      $("#dashStatPhotos").text(ev.total_photos ?? 0);
      $("#dashStatFaces").text(ev.total_faces ?? 0);
      $("#dashStatMatches").text(ev.total_matches ?? 0);
      $("#dashStatParticipants").text(ev.total_participants ?? 0);
      $("#dashHighMatches").text(ev.high_confidence_matches ?? 0);
      $("#dashMedMatches").text(ev.medium_confidence_matches ?? 0);
      $("#dashLowMatches").text(ev.low_confidence_matches ?? 0);

      // prefer explicit processing_progress if provided, else compute fallback
      const progressVal = (typeof ev.processing_progress === "number") ? ev.processing_progress : ((ev.total_photos ?? 0) > 0 ? Math.round(((ev.processed_photos ?? 0) / (ev.total_photos ?? 0)) * 100) : 0);
      $("#dashProgressBar").css("width", `${progressVal}%`);
      $("#dashProgressText").text(`${ev.processed_photos ?? 0} of ${ev.total_photos ?? 0} photos processed (${progressVal}%)`);

      // Try fetching the authoritative admin dashboard endpoint for richer data
      fetchAndRenderEventDashboard(ev.id);

      // Tab badges
      $("#tabPhotosCount").text(total ? `(${total})` : "");
      $("#tabParticipantsCount").text("");
      $("#dashStatParticipants").text("");

      // Reset lazy flags & reset per-event photos caches
      window.__currentEventId      = ev.id;
      window.__photosLoaded        = false;
      window.__participantsLoaded  = false;
      window.__photosHandlersBound = false;
      window.__eventPhotosCache    = [];
      window.__objUrlCache         = new Map();
      window.__localPreviews       = new Map();

      // Ensure Overview tab is active on open
      const first = document.querySelector('#tab-overview');
      if (first) new bootstrap.Tab(first).show();
    }

    function loadEventDetail(id) {
      $.ajax({
        url: `${API_BASE}/events/${encodeURIComponent(id)}`,
        method: "GET",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        success: function (ev) {
          renderEventDetail(ev);
          showDetailPanel();
        },
        error: Swal.fire({ icon: "error", title: "Not Authenticated",text: "You do not have access to view other user's this event.", timer: 1200, showConfirmButton: false })
      });
    }

    function loadEventDetail(id) {
      $.ajax({
        url: `${API_BASE}/events/${encodeURIComponent(id)}`,
        method: "GET",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        success: function (ev) {
          renderEventDetail(ev);
          showDetailPanel();
        },
        error: function () { alert("Failed to load event details."); }
      });
    }

    // Open Create modal as Edit modal with prefilled values
    $("#btnEdit").on("click", function () {
    const ev = window.__currentEvent;
    if (!ev) {
        Swal.fire("Error", "No event loaded.", "error");
        return;
    }

    window.__eventEditMode  = true;
    window.__editingEventId = ev.id || window.__currentEventId || null;

    // Prefill fields
    $("#cuEventName").val(ev.name || "");
    $("#cuDesc").val(ev.description || "");
    $("#cuDateTime").val(isoToLocalDatetimeInputValue(ev.event_date));

    // Open modal
    const modal = new bootstrap.Modal(document.getElementById("addEventsModal"));
    modal.show();
    });

    function fetchAndRenderEventDashboard(eid) {
      if (!eid) return;
      const accessToken = sessionStorage.getItem("accessToken") || "";
      $.ajax({
        url: `${API_BASE}/admin/events/${encodeURIComponent(eid)}/dashboard`,
        method: "GET",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
        success: function (d) {
          const total = d?.total_photos ?? 0;
          const processed = d?.processed_photos ?? 0;
          const faces = d?.faces_extracted ?? 0;
          const participants = d?.total_participants ?? 0;
          const totalMatches = d?.total_matches ?? 0;
          const high = d?.high_confidence_matches ?? 0;
          const med = d?.medium_confidence_matches ?? 0;
          const low = d?.low_confidence_matches ?? 0;
          const prog = (typeof d?.processing_progress === "number") ? d.processing_progress : (total > 0 ? Math.round((processed / total) * 100) : 0);

          $("#dashStatPhotos").text(total);
          $("#dashStatParticipants").text(participants);
          $("#dashStatFaces").text(faces);
          $("#dashStatMatches").text(totalMatches);
          $("#dashHighMatches").text(high);
          $("#dashMedMatches").text(med);
          $("#dashLowMatches").text(low);
          $("#dashProgressBar").css("width", `${prog}%`);
          $("#dashProgressText").text(`${processed} of ${total} photos processed (${prog}%)`);
        },
        error: function () {
          // silently ignore - keep optimistic values already shown
        }
      });
    }

    // Copy share link
    $("#btnCopyLink").on("click", function () {
      const link = $("#shareLink").val(); if (!link) return;
      navigator.clipboard?.writeText(link).then(() => {
        $(this).text("Copied!").addClass("btn-success");
        setTimeout(() => {
          $(this).html('<i class="ph ph-copy-simple"></i> Copy').removeClass("btn-success");
        }, 1200);
      });
    });

    // Card click -> details
    $(document).on("click", ".event-card", function () {
      const id = $(this).data("id");
      if (id) loadEventDetail(id);
    });

    // Search (debounced)
    let __eventsSearchDebounce;
    $("#searchInput").on("input", function () {
      clearTimeout(__eventsSearchDebounce);
      __eventsSearchDebounce = setTimeout(() => { loadEventsPage(1); }, 300);
    });

    /* ==================== PHOTOS TAB (Upload + Download + Display) ==================== */

    const PHOTO_MAX_SIZE = 2 * 1024 * 1024; // 10MB per file (change if you want)
    const ACCEPT_TYPES   = /image\/(jpeg|png|webp)/i;

    // Endpoints
    const LIST_EVENT_PHOTOS   = (eid)   => `${API_BASE}/events/${encodeURIComponent(eid)}/photos`;
    const UPLOAD_EVENT_PHOTO  = (eid)   => `http://192.168.0.222:7777/api/v1/events/${encodeURIComponent(eid)}/photos`;
    const DELETE_EVENT_PHOTO  = (eid,p) => `${API_BASE}/events/${encodeURIComponent(eid)}/photos/${encodeURIComponent(p)}`;
    const DOWNLOAD_PHOTO_BLOB = (pid)   => `${API_BASE}/photos/${encodeURIComponent(pid)}/download`;
    const GET_EVENT           = (eid)   => `${API_BASE}/events/${encodeURIComponent(eid)}`;

    // Ensure upload UI is present inside Photos pane (one-time per page)
    function ensurePhotosUploadUI() {
      const $card = $("#pane-photos .detail-card");
      if (!$card.length) return;

      if (!document.getElementById("photoUploadBox")) {
        const uploadHtml = `
            <div class="mb-3 d-flex align-items-center justify-content-between gap-2" id="photosToolbar">
              <div id="photoUploadBox"
                  class="upload-box upload-content text-center"
                  role="button" tabindex="0"
                  aria-label="Drag & drop or click to upload">
                <i class="ph ph-upload-simple upload-icon"></i>
                <p class="fw-semibold mb-1">Drag &amp; drop or click to upload</p>
                <small class="text-secondary">JPEG or PNG, max 2MB each</small>
              </div>

              <button id="photosRefreshBtn" class="btn btn-outline-light" title="Refresh" aria-label="Refresh photos">
                <i class="ph ph-arrow-clockwise"></i>
              </button>
            </div>

            <input type="file" id="eventPhotoInput" multiple accept="image/*" hidden>
        `;
        // Insert the upload toolbar just before the photos grid
        $("#photosGrid").before(uploadHtml);
      }

      if (!window.__photosHandlersBound) {
        bindPhotoUploadHandlers();
        window.__photosHandlersBound = true;
      }
    }

    // Bind click/drag handlers once
    function bindPhotoUploadHandlers() {
      const $uploadBox = $("#photoUploadBox");
      const $fileInput = $("#eventPhotoInput");

      // Click / keyboard
      $uploadBox.on("click keydown", function (e) {
        if (e.type === "click" || (e.type === "keydown" && (e.key === "Enter" || e.key === " "))) {
          $fileInput.trigger("click");
        }
      });

      // Drag & drop
      // Prevent doc navigation
      $(document).on("dragover drop", function (e) { e.preventDefault(); e.stopPropagation(); });
      $uploadBox.on("dragover", function (e) { e.preventDefault(); $(this).addClass("dragover"); });
      $uploadBox.on("dragleave", function () { $(this).removeClass("dragover"); });
      $uploadBox.on("drop", function (e) {
        e.preventDefault(); $(this).removeClass("dragover");
        const files = e.originalEvent.dataTransfer.files;
        handleEventPhotoUpload(files);
      });

      // Input change
      $fileInput.on("change", function (e) {
        handleEventPhotoUpload(e.target.files);
        $(this).val("");
      });

      // Manual refresh
      $("#photosRefreshBtn").on("click", function () {
        if (!window.__currentEventId) return;
        const eid = window.__currentEventId;
        fetchAndRenderEventPhotos(eid);
        refreshPhotoProgress(eid);
      });
    }

    function validateFiles(files) {
      const valid = [];
      for (const f of files) {
        if (!ACCEPT_TYPES.test(f.type)) {
          Swal.fire("Invalid file", "Only JPEG/PNG/WebP images are allowed.", "warning");
          continue;
        }
        if (f.size > PHOTO_MAX_SIZE) {
          Swal.fire("Too large", "Max allowed size is 2MB per photo.", "warning");
          continue;
        }
        valid.push(f);
      }
      return valid;
    }

    // Optimistic preview + upload
    function handleEventPhotoUpload(fileList) {
      if (!fileList || !fileList.length) return;
      const eid = window.__currentEventId;
      const accessToken = sessionStorage.getItem("accessToken") || "";
      if (!eid || !accessToken) return;

      let files = Array.from(fileList);
      files = validateFiles(files);
      if (!files.length) return;

      files.forEach((file) => {
        // Optimistic card
        const tempId = crypto.randomUUID();
        const reader = new FileReader();
        reader.onload = () => {
          window.__localPreviews.set(tempId, reader.result);
          // push a temp record
          window.__eventPhotosCache.push({
            id: tempId,
            original_filename: file.name,
            file_size: file.size,
            mime_type: file.type,
            width: null,
            height: null,
            faces_detected: 0,
            processing_status: "pending",
            uploaded_at: new Date().toISOString()
          });
          renderEventPhotosGrid(window.__eventPhotosCache);
        };
        reader.readAsDataURL(file);

        // Upload to event
        const fd = new FormData();
        fd.append("files", file);

        $.ajax({
          url: UPLOAD_EVENT_PHOTO(eid),
          method: "POST",
          headers: { Authorization: "Bearer " + accessToken },
          processData: false,
          contentType: false,
          data: fd,
          success: function (res) {
            if (res?.photo) {
              window.__eventPhotosCache = window.__eventPhotosCache.filter(p => p.id !== tempId);
              const real = res.photo;
              window.__eventPhotosCache.unshift(real); 
              if (window.__localPreviews.has(tempId)) {
                window.__localPreviews.set(real.id, window.__localPreviews.get(tempId));
                window.__localPreviews.delete(tempId);
              }
              renderEventPhotosGrid(window.__eventPhotosCache);
              refreshPhotoProgress(eid);
            } else {
              fetchAndRenderEventPhotos(eid);
            }
          },
          error: function () {
            // Remove temp on error
            window.__eventPhotosCache = window.__eventPhotosCache.filter(p => p.id !== tempId);
            window.__localPreviews.delete(tempId);
            renderEventPhotosGrid(window.__eventPhotosCache);
            Swal.fire("Error", "Upload failed", "error");
          }
        });
      });
    }

    // Download blob once and cache objectURL
    async function ensureDownloadedObjectUrl(photoId) {
      if (window.__objUrlCache.has(photoId)) return window.__objUrlCache.get(photoId);
      const accessToken = sessionStorage.getItem("accessToken") || "";
      const resp = await fetch(DOWNLOAD_PHOTO_BLOB(photoId), {
        headers: { Authorization: "Bearer " + accessToken }
      });
      if (!resp.ok) throw new Error("Download failed: " + resp.status);
      const blob = await resp.blob();
      const url  = URL.createObjectURL(blob);
      window.__objUrlCache.set(photoId, url);
      return url;
    }

    // Render distinct photo cards (not the same as reference)
    function renderEventPhotosGrid(photos) {
      const $grid = $("#photosGrid");
      $grid.empty();
      // Use a 4-column CSS grid so cards align like the reference (4 per row)
      $grid.css({ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', alignItems: 'start' });

      if (!photos || !photos.length) {
        $("#photosEmpty").removeClass("d-none");
        return;
      }
      $("#photosEmpty").addClass("d-none");

      const placeholder = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(`
        <svg xmlns='http://www.w3.org/2000/svg' width='640' height='480'>
          <rect width='100%' height='100%' fill='#1f2025'/>
          <g fill='#9ca3af' font-family='Poppins, Arial' font-size='14'>
            <text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle'><i class="ph ph-spinner-gap"></i>Loading…</text>
          </g>
        </svg>
      `);

      const cards = photos.map(p => {
        const status     = (p?.processing_status || 'processing').toLowerCase();
        const statusCls  = status === 'completed' ? 'completed' : 'pending';
        const sizeKB     = p?.file_size ? (p.file_size / 1024).toFixed(1) : '—';
        const dim        = (p?.width && p?.height) ? `${p.width}×${p.height}` : '—';
        const faces      = p?.faces_detected ?? 0;
        const filename   = esc(p?.original_filename || "photo");
        const initialSrc = (window.__localPreviews?.get?.(p.id)) || placeholder;

        return `
            <div class="ev-card" title="${filename}"
              style="border:1px solid rgba(255,255,255,.06); border-radius:14px; overflow:hidden; background:rgba(255,255,255,.02);">
            <div class="ev-thumb" style="position:relative; width:100%; aspect-ratio:4/3; background:#15161b;">
              <img data-phid="${esc(p.id)}"
                  src="${initialSrc}"
                  alt="${filename}"
                  style="width:100%;height:100%;object-fit:cover;display:block;">
              <span class="badge-status ${statusCls}" style="position:absolute;left:10px;top:10px;">
                ${esc(p?.processing_status || 'Processing')}
              </span>
              <span style="position:absolute;right:10px;top:10px;background:Black;
                          backdrop-filter:blur(4px);padding:2px 8px;border-radius:9999px;font-size:12px;color:#fff;">
                <i class="ph ph-user"></i> ${faces}
              </span>
            </div>
            <div class="ev-meta" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;">
              <div class="text-truncate" style="min-width:0;">
                <div class="text-truncate" style="font-weight:600;">${filename}</div>
                <div class="text-secondary small">Size: ${sizeKB} KB • Dim: ${dim}</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <button class="btn btn-quiet btn-sm download-photo" data-id="${esc(p.id)}" title="Download">
                  <i class="ph ph-eye"></i>
                </button>
                <button class="btn btn-quiet btn-sm delete-photo" data-id="${esc(p.id)}" title="Delete">
                  <i class="ph ph-trash"></i>
                </button>
              </div>
            </div>
          </div>
        `;
      }).join("");

      $grid.html(cards);

  photos.forEach(async (p) => {
    if (window.__localPreviews?.has?.(p.id)) return; 
    try {
      const url = await ensureDownloadedObjectUrl(p.id); 
      const imgEl = $grid.find(`img[data-phid="${CSS.escape(p.id)}"]`).get(0);
      if (imgEl) imgEl.src = url;
    } catch {
    }
  });
}


    function fetchAndRenderEventPhotos(eid) {
      $("#photosGrid").html(`
        <div class="event-skel">
          <div class="skeleton" style="width:60%;height:14px;margin-bottom:12px;"></div>
          <div class="skeleton" style="width:90%;height:12px;margin-bottom:6px;"></div>
          <div class="skeleton" style="width:70%;height:12px;"></div>
        </div>
      `);

      $.ajax({
        url: LIST_EVENT_PHOTOS(eid),
        method: "GET",
        headers: { "Authorization": "Bearer " + (sessionStorage.getItem("accessToken") || "") },
        success: function (res) {
          const photos = res?.photos ?? res ?? [];
          window.__eventPhotosCache = photos;
          renderEventPhotosGrid(photos);
          $("#tabPhotosCount").text(photos.length ? `(${photos.length})` : "");
          refreshPhotoProgress(eid);
        },
        error: function () {
          $("#photosGrid").html(`<div class="text-danger">Failed to load photos.</div>`);
        }
      });
    }

    // Update photos progress bar/text from event detail
    function refreshPhotoProgress(eid) {
      $.ajax({
        url: GET_EVENT(eid),
        method: "GET",
        headers: { "Authorization": "Bearer " + (sessionStorage.getItem("accessToken") || "") },
        success: function(ev) {
          const total = ev.total_photos ?? 0;
          const done  = ev.processed_photos ?? 0;
          const prog  = total > 0 ? Math.round((done/total)*100) : 0;
          $("#photosProgressBar").css("width", `${prog}%`);
          $("#photosProgressText").text(`${done} of ${total} photos processed (${prog}%)`);
          $("#tabPhotosCount").text(total ? `(${total})` : "");
        }
      });
    }

    // Delete (optional; remove this block if you do not support deleting event photos)
    $(document).on("click", ".delete-photo", function () {
      const pid = $(this).data("id");
      const eid = window.__currentEventId;
      if (!pid || !eid) return;

      const doDelete = () => {
        $.ajax({
          url: DELETE_EVENT_PHOTO(eid, pid),
          method: "DELETE",
          headers: { "Authorization": "Bearer " + (sessionStorage.getItem("accessToken") || "") },
          success: function () {
            // revoke object url if any
            if (window.__objUrlCache.has(pid)) {
              URL.revokeObjectURL(window.__objUrlCache.get(pid));
              window.__objUrlCache.delete(pid);
            }
            window.__localPreviews.delete(pid);
            // remove from cache and re-render
            window.__eventPhotosCache = window.__eventPhotosCache.filter(p => p.id !== pid);
            renderEventPhotosGrid(window.__eventPhotosCache);
            refreshPhotoProgress(eid);
            if (window.Swal && Swal.fire) Swal.fire({ icon:"success", title:"Deleted", timer:900, showConfirmButton:false });
          },
          error: function () {
            Swal.fire("Error", "Failed to delete photo", "error");
          }
        });
      };

      if (window.Swal && Swal.fire) {
        Swal.fire({
          icon: "warning",
          title: "Delete photo?",
          text: "This action cannot be undone.",
          showCancelButton: true,
          confirmButtonText: "Delete",
          confirmButtonColor: "#ef4444"
        }).then((r) => { if (r.isConfirmed) doDelete(); });
      } else {
        if (confirm("Delete this photo?")) doDelete();
      }
    });

    // Download (saveAs)
    $(document).on("click", ".download-photo", async function () {
      const pid = $(this).data("id");
      if (!pid) return;
      try {
        const url = await ensureDownloadedObjectUrl(pid);
        // open in new tab (or you can trigger download via <a download>)
        window.open(url, "_blank", "noopener,noreferrer");
      } catch {
        Swal.fire("No Access", "You do not have access to view this image.", "error");
      }
    });

    function loadPhotosOnce() {
      if (window.__photosLoaded) return;
      const id = window.__currentEventId; if (!id) return;

      $("#photosProgressText").html(`<i class="ph ph-spinner-gap"></i>`);
      $("#photosGrid").html(`
        <div class="event-skel">
          <div class="skeleton" style="width:60%;height:14px;margin-bottom:12px;"></div>
          <div class="skeleton" style="width:90%;height:12px;margin-bottom:6px;"></div>
          <div class="skeleton" style="width:70%;height:12px;"></div>
        </div>
      `);

      ensurePhotosUploadUI();       
      fetchAndRenderEventPhotos(id);

      window.__photosLoaded = true;
    }

    function loadParticipantsOnce() {
      if (window.__participantsLoaded) return;
      const id = window.__currentEventId; if (!id) return;

      $("#participantsBody").html(`<tr><td colspan="5" class="text-secondary" style="padding:16px;">Loading…</td></tr>`);

      $.ajax({
        url: `${API_BASE}/events/${encodeURIComponent(id)}/participants`,
        method: "GET",
        headers: { "Authorization": "Bearer " + (sessionStorage.getItem("accessToken") || "") },
        success: function (res) {
          const list = res?.participants ?? res ?? [];
          if (!list.length) {
            $("#participantsBody").html(`<tr><td colspan="6" class="text-secondary" style="padding:16px;">No participants yet.</td></tr>`);
          } else {
            const rows = list.map(p => {
              const nm = esc(p?.customer_name  || 'N/A');
              const em = esc(p?.customer_email || 'N/A');
              const dt = formatDateNice(p?.joined_at);
              const matches = p?.matches_found ?? 0;
              return `
                <tr>
                  <td>${nm}</td>
                  <td>${em}</td>
                  <td>${dt}</td>
                  <td>
                    <span style="background-color: rgba(34,197,94,.15); color:#22c55e; padding:4px 8px; border-radius:25px; font-size:12px; font-weight:600;">
                      <i class="ph ph-check-circle me-1"></i>Completed
                    </span>
                  </td>
                  <td>${matches}</td>
                  <td>
                    <button class="action-btn" title="Delete" data-action="delete" data-id="${esc(p.id)}" data-name="${esc(p.customer_name)}">
                      <i class="ph ph-trash"></i>
                    </button>
                  </td>
                </tr>
              `;
            }).join('');
            $("#participantsBody").html(rows);
          }

          $("#tabParticipantsCount").text(list.length ? `(${list.length})` : "");
          $("#dashStatParticipants").text(list.length || 0);

          window.__participantsLoaded = true;
        },
        error: function () {
          $("#participantsBody").html(`<tr><td colspan="5" class="text-danger" style="padding:16px;">Failed to load participants.</td></tr>`);
        }
      });
    }

    // ====== DELETE PARTICIPANT (Participants tab) ======
    $(document).on("click", 'button.action-btn[data-action="delete"]', function () {
      const $btn = $(this);
      const participantId = $btn.data("id");
      const participantName = $btn.data("name") || "this participant";
      const eventId = window.__currentEventId;
      const token = sessionStorage.getItem("accessToken") || "";

      if (!eventId || !participantId) {
        $("#participantsBody").prepend(`<tr><td colspan="6" class="text-danger" style="padding:16px;">Missing event or participant id.</td></tr>`);
        return;
      }

      const doDelete = () => {
        const originalHtml = $btn.html();
        $btn.prop("disabled", true).html('<i class="ph ph-spinner-gap spinner-rotate"></i>');

        $.ajax({
          url: `${API_BASE}/events/${encodeURIComponent(eventId)}/participants/${encodeURIComponent(participantId)}`,
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
          success: function (res) {
            const msg = res?.detail || "Participant removed successfully";
            if (window.Swal && Swal.fire) {
              Swal.fire({ icon: "success", title: msg, timer: 1200, showConfirmButton: false });
            }
            window.__participantsLoaded = false;
            loadParticipantsOnce();
          },
          error: function (xhr) {
            const errMsg = xhr?.responseJSON?.detail || xhr?.responseJSON?.message || "Failed to delete participant.";
            if (window.Swal && Swal.fire) {
              Swal.fire({ icon: "error", title: "Delete failed", text: errMsg });
            } else {
              alert(errMsg);
            }
          },
          complete: function () {
            $btn.prop("disabled", false).html(originalHtml);
          }
        });
      };

      if (window.Swal && Swal.fire) {
        Swal.fire({
          icon: "warning",
          title: "Remove participant?",
          html: `Are you sure you want to remove <b>${$("<div>").text(participantName).html()}</b> from this event?`,
          showCancelButton: true,
          confirmButtonText: "Yes, remove",
          cancelButtonText: "Cancel",
          confirmButtonColor: "#ef4444"
        }).then((r) => { if (r.isConfirmed) doDelete(); });
      } else {
        if (confirm(`Remove ${participantName}?`)) doDelete();
      }
    });

    document.getElementById('eventTabs')?.addEventListener('shown.bs.tab', function (e) {
      const target = e.target.getAttribute('data-bs-target');
      if (target === '#pane-photos')       loadPhotosOnce();
      if (target === '#pane-participants') loadParticipantsOnce();
      // '#pane-dashboard' is prefilled in renderEventDetail
    });

    loadEventsPage(1);

    setInterval(() => loadEventsPage(currentPage, false), 60000);
  });
});