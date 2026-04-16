$(document).ready(function () {
    // ---------- Config ----------
    const API_BASE = 'http://192.168.0.222:7777/api/v1';
    const PAGE_SIZE = 20;

    // ---------- Auth / header ----------
    const storedUser = sessionStorage.getItem('loggedInUser');
    let user = null;
    try { user = storedUser ? JSON.parse(storedUser) : null; } catch (e) { user = null; }

    // Initials avatar (topbar)
    function getAvatarInitials(name) {
      if (!name || typeof name !== "string") return "U";
      const words = name.trim().split(/\s+/);
      let initials = words[0]?.charAt(0).toUpperCase() || 'U';
      if (words.length > 1) initials += words[1].charAt(0).toUpperCase();
      return initials;
    }
    function renderTopbarAvatar({ name, avatarUrl } = {}) {
      const $wrap = $("#navAvatarWrap");
      if (!$wrap.length) return;
      if (avatarUrl) {
        $wrap.html(`<img src="${avatarUrl}" alt="avatar" class="rounded-circle border" width="36" height="36" style="object-fit:cover;">`);
        return;
      }
      const initials = getAvatarInitials(name);
      $wrap.html(`
        <div class="topbar-avatar" aria-label="avatar" title="${name ? String(name).replace(/"/g, '&quot;') : 'User'}"
             style="width:36px;height:36px;border-radius:50%;background:#f97316;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;line-height:1;border:1px solid rgba(255,255,255,.15);">
          ${initials}
        </div>
      `);
    }

    const full_name = user?.full_name ?? 'Unknown';
    const roleTop = user?.role ?? 'Customer';
    $("#navName").text(full_name);
    $("#navHandle").text(roleTop === "studio_admin" ? "Studio Admin" : roleTop === "studio_member" ? "Studio Member" : "Customer");
    renderTopbarAvatar({ name: full_name, avatarUrl: user?.avatar_url || user?.avatar || '' });

    // ---------- Utilities ----------
    const esc = (s) => String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    function roleChip(role) {
      const r = String(role || '').toLowerCase();
      if (r === 'studio_admin') return `<span class="chip studio_admin"><i class="ph ph-shield-star"></i> Admin</span>`;
      if (r === 'studio_member') return `<span class="chip studio_member"><i class="ph ph-user-gear"></i> Member</span>`;
      return `<span class="chip customer"><i class="ph ph-user"></i> customer</span>`;
    }

    function statusPill(on) {
      return on
        ? `<span class="pill on"><i class="ph ph-check-circle"></i> Active</span>`
        : `<span class="pill off"><i class="ph ph-x-circle"></i> Deactivated</span>`;
    }


    // ---------- Pagination state ----------
    let currentPage = 1;
    let totalItems = 0;

    function buildQuery(page, limit) {
      const role = $('#myDropdown').val();
      const search = $('#searchInput').val().trim();
      const parts = [
        `page=${encodeURIComponent(page)}`,
        `limit=${encodeURIComponent(limit)}`
      ];
      if (role) parts.push(`role=${encodeURIComponent(role)}`);
      if (search) parts.push(`search=${encodeURIComponent(search)}`);
      return parts.join('&');
    }

    function setSkeleton() {
      $("#empty-state").addClass("d-none");
      $("#table-body").html(`
        <tr>
          <td><div class="skeleton" style="width:52%"></div></td>
          <td><div class="skeleton" style="width:40%"></div></td>
          <td><div class="skeleton" style="width:70%"></div></td>
          <td><div class="skeleton" style="width:35%"></div></td>
          <td class="text-end"><div class="skeleton" style="width:60px;margin-left:auto;"></div></td>
        </tr>
        <tr>
          <td><div class="skeleton" style="width:30%"></div></td>
          <td><div class="skeleton" style="width:45%"></div></td>
          <td><div class="skeleton" style="width:55%"></div></td>
          <td><div class="skeleton" style="width:35%"></div></td>
          <td class="text-end"><div class="skeleton" style="width:60px;margin-left:auto;"></div></td>
        </tr>
      `);
    }

    function renderPaginationUI() {
      const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
      const $p = $("#pagination-container");

      if (totalPages <= 1) { $p.html(""); return; }

      let html = `<div class="pagination-wrap">`;

      // Prev
      html += `
        <button class="pg-btn" ${currentPage === 1 ? "disabled" : ""} onclick="goPage(${currentPage - 1})" aria-label="Previous">
          <i class="fa-solid fa-chevron-left"></i>
        </button>
      `;

      // Page indexes with smart ellipsis
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) {
          html += `<button class="pg-btn ${i === currentPage ? "active" : ""}" onclick="goPage(${i})">${i}</button>`;
        } else if (i === currentPage - 2 || i === currentPage + 2) {
          html += `<span class="pg-dots">...</span>`;
        }
      }

      // Next
      html += `
        <button class="pg-btn" ${currentPage === totalPages ? "disabled" : ""} onclick="goPage(${currentPage + 1})" aria-label="Next">
          <i class="fa-solid fa-chevron-right"></i>
        </button>
      `;

      html += `</div>`;
      $p.html(html);
    }

    // Expose for onclick
    window.goPage = function (page) {
      const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
      if (page < 1 || page > totalPages) return;
      loadPageData(page);
    };

    // ---------- Data fetch & render (Server-side pagination + filters) ----------
    function loadPageData(pageNumber = 1) {
      const token = sessionStorage.getItem('accessToken');
      currentPage = pageNumber;

      setSkeleton();

      const qs = buildQuery(currentPage, PAGE_SIZE);
      const url = `${API_BASE}/users?${qs}`;

      $.ajax({
        url,
        method: "GET",
        contentType: "application/json",
        headers: { Authorization: `Bearer ${token}` },
        success: function (res) {
          const users = res?.users ?? [];

          totalItems = res?.total;

          const $tbody = $("#table-body");
          $tbody.empty();

          if (!users.length) {
            $("#empty-state").removeClass("d-none");
            $("#pagination-container").html("");
            return;
          }

          users.forEach(u => {
            $tbody.append(`
            <tr>
                <td>${esc(u.full_name)}</td>
                <td>${roleChip(u.role)}</td>
                <td>${esc(u.email)}</td>
                <td>${statusPill(!!u.is_active)}</td>
                <td class="text-end">
                <button class="action-btn" title="Edit" data-action="edit" data-id="${esc(u.id)}">
                    <i class="ph ph-pencil-simple"></i>
                </button>
                <button class="action-btn" title="Delete" data-action="delete" data-id="${esc(u.id)}" data-name="${esc(u.full_name)}">
                    <i class="ph ph-trash"></i>
                </button>
                </td>
            </tr>
            `);
          });

          renderPaginationUI();

          // Keep page users in memory for Edit fill
          window.__pageUsersById = {};
          users.forEach(u => { window.__pageUsersById[u.id] = u; });
        },
        error: function (xhr) {
          $("#table-body").empty();
          $("#empty-state").addClass("d-none");
          $("#pagination-container").html("");
          const errorMsg = xhr.responseJSON?.detail || "Something went wrong!";
          Swal.fire({ icon: "error", title: "Fetch Failed", text: errorMsg });
        }
      });
    }

    (function () {
      // ---- Validation helpers ----
      function showErr(id, msg) { $('#' + id).text(msg || ''); }
      function clearErrors() {
        ['errFullName', 'errEmail', 'errPassword', 'errRole', 'errGeneral'].forEach(id => showErr(id, ''));
      }
      function validateName(v) {
        if (!v || v.trim().length < 3) { showErr('errFullName', 'Full name must be at least 3 characters'); return false; }
        if (v.trim().length > 60) { showErr('errFullName', 'Full name must be ≤ 60 characters'); return false; }
        showErr('errFullName', ''); return true;
      }
      function validateEmail(v) {
        const rx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!rx.test(v)) { showErr('errEmail', 'Enter a valid email address'); return false; }
        showErr('errEmail', ''); return true;
      }
      function validatePassword(v) {
        if (!v || v.length < 6) { showErr('errPassword', 'Password must be at least 6 characters'); return false; }
        showErr('errPassword', ''); return true;
      }
      function validateRole(v) {
        const ok = ['customer', 'studio_member', 'studio_admin'].includes(String(v));
        if (!ok) { showErr('errRole', 'Select a valid role'); return false; }
        showErr('errRole', ''); return true;
      }

      // ---- Reset on open ----
      const addUserModalEl = document.getElementById('addUserModal');
      if (addUserModalEl) {
        addUserModalEl.addEventListener('show.bs.modal', () => {
          $('#cuFullName').val('');
          $('#cuEmail').val('');
          $('#cuPassword').val('');
          $('#cuRole').val('customer');
          $('#cuActive').prop('checked', true);
          clearErrors();
          $('#btnCreateUser').prop('disabled', false).text('Create');
        });
      }

      // ---- Password toggle ----
      $('#togglePwd').on('click', function () {
        const $pwd = $('#cuPassword');
        const t = $pwd.attr('type') === 'password' ? 'text' : 'password';
        $pwd.attr('type', t);
        $(this).find('i').toggleClass('bi-eye bi-eye-slash');
      });

      // ---- Submit handler ----
      $('#createUserForm').on('submit', function (e) {
        e.preventDefault();
        clearErrors();

        const full_name = $('#cuFullName').val().trim();
        const email = $('#cuEmail').val().trim();
        const password = $('#cuPassword').val();
        const role = $('#cuRole').val();
        const is_active = $('#cuActive').is(':checked');

        const v1 = validateName(full_name);
        const v2 = validateEmail(email);
        const v3 = validatePassword(password);
        const v4 = validateRole(role);
        if (!(v1 && v2 && v3 && v4)) return;

        const payload = { email, password, full_name, role, is_active };

        const $btn = $('#btnCreateUser');
        $btn.prop('disabled', true).html(`<span class="spinner-border spinner-border-sm me-2"></span>Creating...`);

        $.ajax({
          url: `${API_BASE}/auth/register`,
          method: 'POST',
          contentType: 'application/json',
          headers: { 'Authorization': `Bearer ${sessionStorage.getItem('accessToken')}` },
          data: JSON.stringify(payload),
          success: function (res) {
            // Close modal
            const modal = bootstrap.Modal.getInstance(addUserModalEl);
            modal?.hide();

            // Optional: toast
            Swal.fire({ icon: 'success', title: 'User created', timer: 1200, showConfirmButton: false });

            // Reload first page so new user is visible at top
            if (typeof loadPageData === 'function') { loadPageData(1); }
            // Reset button
            $btn.prop('disabled', false).text('Create');
          },
          error: function (xhr) {
            const msg = xhr?.responseJSON?.detail || xhr?.responseJSON?.message || 'Failed to create user.';
            if ((xhr.status === 409 || xhr.status === 400) && /email/i.test(String(msg))) {
              showErr('errEmail', msg);
            } else {
              showErr('errGeneral', msg);
            }
            $btn.prop('disabled', false).text('Create');
          }
        });
      });
    })();

    // ======================= EDIT / DELETE =======================
    // Toggle password visibility in Edit modal
    $('#togglePwdEdit').on('click', function () {
    const $pwd = $('#euPassword');
    const t = $pwd.attr('type') === 'password' ? 'text' : 'password';
    $pwd.attr('type', t);
    $(this).find('i').toggleClass('bi-eye bi-eye-slash');
    });

    // Open Edit modal, prefill fields
    function openEditModal(userId) {
    const u = window.__pageUsersById?.[userId];
    if (!u) {
        Swal.fire({ icon:'error', title:'Not found', text:'User not present in current page cache.' });
        return;
    }

    $('#euId').val(u.id);
    $('#euFullName').val(u.full_name || '');
    $('#euEmail').val(u.email || '');
    $('#euPassword').val('');
    $('#euRole').val(String(u.role || 'customer').toLowerCase());
    $('#euActive').prop('checked', !!u.is_active);

    // Clear previous errors and set button state
    ['eErrFullName','eErrEmail','eErrPassword','eErrRole','eErrGeneral'].forEach(id => $('#'+id).text(''));
    $('#btnUpdateUser').prop('disabled', false).text('Update');

    const modalEl = document.getElementById('editUserModal');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
    }

    // Edit validations
    function eShowErr(id, msg){ $('#'+id).text(msg||''); }
    function eValidateName(v){
    if(!v || v.trim().length < 3){ eShowErr('eErrFullName','Full name must be at least 3 characters'); return false; }
    if(v.trim().length > 60){ eShowErr('eErrFullName','Full name must be ≤ 60 characters'); return false; }
    eShowErr('eErrFullName',''); return true;
    }
    function eValidateEmail(v){
    const rx=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if(!rx.test(v)){ eShowErr('eErrEmail','Enter a valid email address'); return false; }
    eShowErr('eErrEmail',''); return true;
    }
    function eValidatePasswordOptional(v){
    if(!v){ eShowErr('eErrPassword',''); return true; }
    if(v.length < 6){ eShowErr('eErrPassword','Password must be at least 6 characters'); return false; }
    eShowErr('eErrPassword',''); return true;
    }
    function eValidateRole(v){
    const ok=['customer','studio_member','studio_admin'].includes(String(v));
    if(!ok){ eShowErr('eErrRole','Select a valid role'); return false; }
    eShowErr('eErrRole',''); return true;
    }

    // Submit Edit
    $('#editUserForm').on('submit', function(e){
    e.preventDefault();

    const id        = $('#euId').val();
    const full_name = $('#euFullName').val().trim();
    const email     = $('#euEmail').val().trim();
    const password  = $('#euPassword').val();
    const role      = $('#euRole').val();
    const is_active = $('#euActive').is(':checked');

    const v1=eValidateName(full_name);
    const v2=eValidateEmail(email);
    const v3=eValidatePasswordOptional(password);
    const v4=eValidateRole(role);
    if(!(v1 && v2 && v3 && v4)) return;

    const body = { 
       id: id,
       name : full_name,
       email : email,
       role :  role,
       is_active: is_active 
      };
    if (password) body.password = password;

    const $btn = $('#btnUpdateUser');
    $btn.prop('disabled', true).html(`<span class="spinner-border spinner-border-sm me-2"></span>Updating...`);

    $.ajax({
        url: `${API_BASE}/users`,
        method: 'POST',
        contentType:'application/json',
        headers:{ 'Authorization': `Bearer ${sessionStorage.getItem('accessToken')}` },
        data: JSON.stringify({
          id: id,
          full_name : full_name,
          email : email,
          role :  role,
          is_active: is_active 
    }),
        success: function(updated){
        // Close
        const modalEl = document.getElementById('editUserModal');
        const modal = bootstrap.Modal.getInstance(modalEl);
        modal?.hide();

        Swal.fire({ icon:'success', title:'User updated', timer:1200, showConfirmButton:false });

        // Reload current page to reflect update
        if (typeof loadPageData === 'function') { loadPageData(currentPage); }
        $btn.prop('disabled', false).text('Update');
        },
        error: function(xhr){
        const msg = xhr?.responseJSON?.detail || xhr?.responseJSON?.message || 'Failed to update user.';
        if (/email/i.test(String(msg))) eShowErr('eErrEmail', msg);
        else eShowErr('eErrGeneral', msg);
        $btn.prop('disabled', false).text('Update');
        }
    });
    });

    // Delegated click for Edit/Delete
    $(document).on('click', '.action-btn', function(){
    const action = $(this).data('action');
    const id = $(this).data('id');
    const name = $(this).data('name') || '';

    if(action === 'edit'){
        openEditModal(id);
    }
    if(action === 'delete'){
        // Confirm delete (hard delete)
        Swal.fire({
        icon: 'warning',
        title: 'Delete user?',
        html: `<div class="text-secondary">Are you sure you want to delete <b>${name || 'this user'}</b>?</div>`,
        showCancelButton: true,
        confirmButtonText: 'Delete',
        cancelButtonText: 'Cancel',
        confirmButtonColor: '#ef4444',
        reverseButtons: true
        }).then((r)=>{
        if(!r.isConfirmed) return;

        $.ajax({
            url: `${API_BASE}/users/${encodeURIComponent(id)}?hard_delete=true`,
            method: 'DELETE',
            headers:{ 'Authorization': `Bearer ${sessionStorage.getItem('accessToken')}` },
            success: function(){
            Swal.fire({ icon:'success', title:`${name || 'User'} deleted successfully`, timer:1300, showConfirmButton:false });
            // Try to reload same page; if empty, go back one page
            const prevPage = currentPage;
            loadPageData(prevPage);
            },
            error: function(xhr){
            const msg = xhr?.responseJSON?.detail || xhr?.responseJSON?.message || 'Delete failed.';
            Swal.fire({ icon:'error', title:'Delete failed', text: msg });
            }
        });
        });
    }
    });

    // ---------- Events ----------
    $(document).ready(function () {
      // Filters reload page 1
      $('#myDropdown').on('change', function () { loadPageData(1); });
      $('#searchInput').on('keypress', function (e) { if (e.which === 13) loadPageData(1); });

      // Initial load
      loadPageData(1);
    });
})();