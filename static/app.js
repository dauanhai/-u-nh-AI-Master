(() => {
  "use strict";

  const els = {
    gateOverlay: document.getElementById("gateOverlay"),
    gateForm: document.getElementById("gateForm"),
    gateCodeInput: document.getElementById("gateCodeInput"),
    gateStatus: document.getElementById("gateStatus"),
    appRoot: document.getElementById("appRoot"),

    apiKeyField: document.getElementById("apiKeyField"),
    apiKeyManagedNote: document.getElementById("apiKeyManagedNote"),

    settingsToggle: document.getElementById("settingsToggle"),
    settingsPanel: document.getElementById("settingsBody"),
    settingsBanner: document.getElementById("settingsBanner"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    badgeDefaultInput: document.getElementById("badgeDefaultInput"),
    saveSettingsBtn: document.getElementById("saveSettingsBtn"),
    clearKeyBtn: document.getElementById("clearKeyBtn"),
    settingsStatus: document.getElementById("settingsStatus"),

    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("fileInput"),
    photoPreview: document.getElementById("photoPreview"),
    photoThumb: document.getElementById("photoThumb"),
    photoName: document.getElementById("photoName"),
    changePhotoBtn: document.getElementById("changePhotoBtn"),

    contentInput: document.getElementById("contentInput"),
    extractBtn: document.getElementById("extractBtn"),
    extractSpinner: document.getElementById("extractSpinner"),
    extractStatus: document.getElementById("extractStatus"),

    headlineInput: document.getElementById("headlineInput"),
    keywordInput: document.getElementById("keywordInput"),
    badgeInput: document.getElementById("badgeInput"),
    headlineLive: document.getElementById("headlineLive"),

    previewFrame: document.getElementById("previewFrame"),
    previewEmpty: document.getElementById("previewEmpty"),
    previewImg: document.getElementById("previewImg"),
    previewLoading: document.getElementById("previewLoading"),
    renderStatus: document.getElementById("renderStatus"),
    downloadBtn: document.getElementById("downloadBtn"),
    resetBtn: document.getElementById("resetBtn"),
  };

  const state = {
    photoFile: null,
    hasApiKey: false,
    keyManagedByHost: false,
    renderToken: 0,
    lastBlob: null,
  };

  function setStatus(el, message, kind) {
    if (!message) {
      el.classList.remove("show", "error", "info");
      el.textContent = "";
      return;
    }
    el.textContent = message;
    el.className = "status-msg show " + (kind || "info");
  }

  function updateHeadlineLive() {
    const headline = els.headlineInput.value.trim();
    const keyword = els.keywordInput.value.trim();
    if (!headline) {
      els.headlineLive.style.display = "none";
      return;
    }
    els.headlineLive.style.display = "block";
    if (keyword) {
      const idx = headline.toLowerCase().indexOf(keyword.toLowerCase());
      if (idx !== -1) {
        const before = escapeHtml(headline.slice(0, idx));
        const match = escapeHtml(headline.slice(idx, idx + keyword.length));
        const after = escapeHtml(headline.slice(idx + keyword.length));
        els.headlineLive.innerHTML = `${before}<mark>${match}</mark>${after}`;
        return;
      }
    }
    els.headlineLive.textContent = headline;
  }

  function escapeHtml(s) {
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  // ---------- Access gate ----------
  function showGate() {
    els.gateOverlay.classList.add("show");
    els.appRoot.style.display = "none";
  }

  function hideGate() {
    els.gateOverlay.classList.remove("show");
    els.appRoot.style.display = "";
  }

  els.gateForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = els.gateCodeInput.value.trim();
    if (!code) return;
    setStatus(els.gateStatus, "Đang kiểm tra...", "info");
    try {
      const res = await fetch("/api/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatus(els.gateStatus, data.message || "Mã không đúng.", "error");
        return;
      }
      setStatus(els.gateStatus, "");
      hideGate();
      loadSettings();
    } catch (err) {
      setStatus(els.gateStatus, "Lỗi kết nối: " + err.message, "error");
    }
  });

  // ---------- Settings ----------
  async function loadSettings() {
    try {
      const res = await fetch("/api/settings");
      if (res.status === 401) {
        showGate();
        return;
      }
      const data = await res.json();
      if (data.access_required && !data.unlocked) {
        showGate();
        return;
      }
      hideGate();
      state.hasApiKey = !!data.has_api_key;
      state.keyManagedByHost = !!data.key_managed_by_host;
      els.badgeDefaultInput.value = data.badge_text || "phongmenlyai.com";
      els.badgeInput.value = data.badge_text || "phongmenlyai.com";
      if (state.keyManagedByHost) {
        els.apiKeyField.style.display = "none";
        els.apiKeyManagedNote.style.display = "block";
        els.clearKeyBtn.style.display = "none";
      }
      renderSettingsBanner();
    } catch (e) {
      hideGate();
      renderSettingsBanner();
    }
  }

  function renderSettingsBanner() {
    if (state.hasApiKey) {
      els.settingsBanner.className = "settings-banner ok";
      els.settingsBanner.textContent = "Đã cài API key — sẵn sàng dùng AI để tự lấy từ khoá.";
      els.settingsPanel.classList.remove("open");
    } else {
      els.settingsBanner.className = "settings-banner";
      els.settingsBanner.textContent = "Chưa có API key. Cài trước để dùng tính năng tự lấy từ khoá bằng AI.";
      els.settingsPanel.classList.add("open");
    }
  }

  els.settingsToggle.addEventListener("click", () => {
    els.settingsPanel.classList.toggle("open");
  });

  els.saveSettingsBtn.addEventListener("click", async () => {
    setStatus(els.settingsStatus, "Đang lưu...", "info");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          api_key: els.apiKeyInput.value.trim(),
          badge_text: els.badgeDefaultInput.value.trim(),
        }),
      });
      const data = await res.json();
      state.hasApiKey = !!data.has_api_key;
      els.apiKeyInput.value = "";
      if (!els.badgeInput.value.trim()) {
        els.badgeInput.value = els.badgeDefaultInput.value.trim();
      }
      renderSettingsBanner();
      setStatus(els.settingsStatus, "Đã lưu cài đặt.", "info");
      setTimeout(() => setStatus(els.settingsStatus, ""), 2500);
    } catch (e) {
      setStatus(els.settingsStatus, "Không lưu được cài đặt: " + e, "error");
    }
  });

  els.clearKeyBtn.addEventListener("click", async () => {
    setStatus(els.settingsStatus, "Đang xoá key...", "info");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clear_api_key: true }),
      });
      const data = await res.json();
      state.hasApiKey = !!data.has_api_key;
      renderSettingsBanner();
      setStatus(els.settingsStatus, "Đã xoá API key.", "info");
      setTimeout(() => setStatus(els.settingsStatus, ""), 2500);
    } catch (e) {
      setStatus(els.settingsStatus, "Lỗi: " + e, "error");
    }
  });

  // ---------- Photo upload ----------
  function handleFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    state.photoFile = file;
    const url = URL.createObjectURL(file);
    els.photoThumb.src = url;
    els.photoName.textContent = file.name;
    els.photoPreview.classList.add("show");
    els.dropzone.style.display = "none";
    scheduleRender();
  }

  els.dropzone.addEventListener("click", () => els.fileInput.click());
  els.dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      els.fileInput.click();
    }
  });
  els.fileInput.addEventListener("change", (e) => handleFile(e.target.files[0]));

  ["dragenter", "dragover"].forEach((evt) =>
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.add("drag");
    })
  );
  ["dragleave", "drop"].forEach((evt) =>
    els.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove("drag");
    })
  );
  els.dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    handleFile(file);
  });

  els.changePhotoBtn.addEventListener("click", () => {
    state.photoFile = null;
    els.fileInput.value = "";
    els.photoPreview.classList.remove("show");
    els.dropzone.style.display = "";
    showEmptyPreview();
  });

  // ---------- AI extraction ----------
  els.extractBtn.addEventListener("click", async () => {
    const content = els.contentInput.value.trim();
    if (!content) {
      setStatus(els.extractStatus, "Dán nội dung vào ô bên trên trước đã.", "error");
      return;
    }
    if (!state.hasApiKey) {
      setStatus(els.extractStatus, "Chưa cài API key — mở Cài đặt ở góc trên để thêm key.", "error");
      els.settingsPanel.classList.add("open");
      return;
    }
    els.extractBtn.disabled = true;
    els.extractSpinner.classList.add("show");
    setStatus(els.extractStatus, "", "");
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Lỗi không rõ.");
      }
      els.headlineInput.value = data.headline || "";
      els.keywordInput.value = data.keyword || "";
      updateHeadlineLive();
      setStatus(
        els.extractStatus,
        `AI đã chọn: "${data.headline}"${data.keyword ? " — từ khoá: " + data.keyword : ""}. Sửa lại nếu chưa đúng ý.`,
        "info"
      );
      scheduleRender();
    } catch (e) {
      setStatus(els.extractStatus, "Không lấy được từ khoá: " + e.message, "error");
    } finally {
      els.extractBtn.disabled = false;
      els.extractSpinner.classList.remove("show");
    }
  });

  [els.headlineInput, els.keywordInput, els.badgeInput].forEach((el) => {
    el.addEventListener("input", () => {
      updateHeadlineLive();
      scheduleRender();
    });
  });

  // ---------- Live render (debounced) ----------
  let renderTimer = null;
  function scheduleRender() {
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(doRender, 450);
  }

  function showEmptyPreview() {
    els.previewImg.style.display = "none";
    els.previewEmpty.style.display = "block";
    els.downloadBtn.disabled = true;
  }

  async function doRender() {
    const headline = els.headlineInput.value.trim();
    if (!state.photoFile || !headline) {
      showEmptyPreview();
      return;
    }
    const myToken = ++state.renderToken;
    els.previewLoading.classList.add("show");
    setStatus(els.renderStatus, "", "");

    const fd = new FormData();
    fd.append("photo", state.photoFile);
    fd.append("headline", headline);
    fd.append("keyword", els.keywordInput.value.trim());
    fd.append("badge", els.badgeInput.value.trim());

    try {
      const res = await fetch("/api/render", { method: "POST", body: fd });
      if (myToken !== state.renderToken) return; // a newer render superseded this one
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Không tạo được ảnh.");
      }
      const blob = await res.blob();
      if (myToken !== state.renderToken) return;
      state.lastBlob = blob;
      const url = URL.createObjectURL(blob);
      els.previewImg.src = url;
      els.previewImg.style.display = "block";
      els.previewImg.style.animation = "none";
      // restart reveal animation
      void els.previewImg.offsetWidth;
      els.previewImg.style.animation = "";
      els.previewEmpty.style.display = "none";
      els.downloadBtn.disabled = false;
    } catch (e) {
      if (myToken !== state.renderToken) return;
      setStatus(els.renderStatus, e.message, "error");
    } finally {
      if (myToken === state.renderToken) {
        els.previewLoading.classList.remove("show");
      }
    }
  }

  els.downloadBtn.addEventListener("click", () => {
    if (!state.lastBlob) return;
    const url = URL.createObjectURL(state.lastBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "phong-branded-photo.jpg";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  els.resetBtn.addEventListener("click", () => {
    state.photoFile = null;
    state.lastBlob = null;
    els.fileInput.value = "";
    els.photoPreview.classList.remove("show");
    els.dropzone.style.display = "";
    els.contentInput.value = "";
    els.headlineInput.value = "";
    els.keywordInput.value = "";
    els.headlineLive.style.display = "none";
    setStatus(els.extractStatus, "");
    setStatus(els.renderStatus, "");
    showEmptyPreview();
  });

  loadSettings();
})();
