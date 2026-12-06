/* ==========================================================================
   富元旅行社 V4.5 完團專屬回憶劇場與客製動態短片播放器 (static/album.js)
   - Ken Burns 電影緩慢縮放運鏡 + 富元品牌片頭與每日景點字幕
   - WebAudio 原生溫馨鋼琴／音樂盒和弦配樂（零版權爭議、零外部音檔相依）
   - Canvas + MediaRecorder 瀏覽器端直接錄製匯出 .webm 紀念影片（NT$ 0 伺服器成本）
   - 全團共享 <-> 各組家庭個人專屬一鍵即時切換
   ========================================================================== */

const ALB_ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
  music: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  video: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>`,
};

const ALB = {
  state: {
    token: "",
    album: null,
    photos: [],
    company: {},
    selectedGroup: "ALL",
    loadedImages: {},
    playing: false,
    musicEnabled: true,
    recording: false,
    slideDurationMs: 3600,
    introDurationMs: 2400,
    playStartTs: 0,
    pauseElapsedMs: 0,
    rafId: null,
    audioCtx: null,
    audioDest: null,
    chordTimer: null,
  },

  esc(s) {
    if (s === null || s === undefined) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  },

  toast(msg) {
    const el = document.getElementById("albToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2800);
  },

  async init() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const token = parts.length >= 2 ? parts[1] : "";
    this.state.token = token;
    if (!token) {
      this.renderNotFound("相簿連結無效或缺少安全通行碼。");
      return;
    }

    const hashGrp = window.location.hash.replace("#", "").trim();
    const res = await fetch(`/api/public/album/${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok || !data.ok) {
      this.renderNotFound(data.error || "此份完團回憶相簿連結已停用或不存在，請洽富元旅行社門市專員。");
      return;
    }

    this.state.album = data.album;
    this.state.photos = data.photos || [];
    this.state.company = data.company || {};
    if (hashGrp && (data.album.groups || []).some((g) => g.key === hashGrp)) {
      this.state.selectedGroup = hashGrp;
    }
    document.title = `${data.album.title}｜富元旅行社專屬回憶劇場`;

    await this.preloadImages();
    this.renderPage();
    this.drawTheaterFrame(0);
  },

  renderNotFound(msg) {
    document.getElementById("albumAppRoot").innerHTML = `
      <div style="max-width:560px; margin:5rem auto; background:#FFF; border:1px solid var(--ab-border); border-radius:12px; padding:2.2rem; text-align:center;">
        <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社" style="width:58px; height:58px; margin-bottom:0.8rem;" />
        <h2 style="font-family:var(--ab-serif); color:var(--ab-navy); margin:0 0 0.6rem;">無法開啟此份完團回憶相簿</h2>
        <p style="color:var(--ab-muted); margin:0 0 1.3rem;">${this.esc(msg)}</p>
        <a href="/" class="alb-btn alb-btn-navy">返回富元旅行社官方網站</a>
      </div>
    `;
  },

  preloadImages() {
    const urls = Array.from(new Set(this.state.photos.map((p) => p.photo_url)));
    return Promise.all(
      urls.map(
        (u) =>
          new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              this.state.loadedImages[u] = img;
              resolve();
            };
            img.onerror = () => resolve();
            img.src = u;
          })
      )
    );
  },

  getFilteredPhotos() {
    const grp = this.state.selectedGroup;
    return this.state.photos.filter((p) => {
      if (grp === "ALL") return true;
      const keys = String(p.group_keys || "")
        .split(",")
        .map((k) => k.trim());
      return keys.includes(grp);
    });
  },

  getCurrentGroupLabel() {
    const groups = this.state.album?.groups || [];
    const found = groups.find((g) => g.key === this.state.selectedGroup);
    return found ? found.label : "全團精選精華";
  },

  selectGroup(grpKey) {
    this.stopPlayback();
    this.state.selectedGroup = grpKey;
    this.state.pauseElapsedMs = 0;
    this.renderPage();
    this.drawTheaterFrame(0);
    this.toast(`已切換至「${this.getCurrentGroupLabel()}」專屬短片與照片集`);
  },

  copyAlbumUrl() {
    const suffix = this.state.selectedGroup !== "ALL" ? `#${this.state.selectedGroup}` : "";
    const url = window.location.origin + window.location.pathname + suffix;
    const fallback = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        this.toast(ok ? "已複製此組專屬回憶相簿連結，可直接傳送給親友。" : "相簿網址：" + url);
      } catch (_e) {
        this.toast("相簿網址：" + url);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => this.toast("已複製此組專屬回憶相簿連結，可直接傳送給親友。"))
        .catch(() => fallback());
    } else {
      fallback();
    }
  },

  // =========================================================================
  // WebAudio 原生溫馨鋼琴／音樂盒和弦配樂（零版權問題、支援錄入 MediaRecorder）
  // =========================================================================
  ensureAudioContext() {
    if (!this.state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.state.audioCtx = new Ctx();
      this.state.audioDest = this.state.audioCtx.createMediaStreamDestination();
    }
    if (this.state.audioCtx.state === "suspended") {
      this.state.audioCtx.resume().catch(() => {});
    }
    return this.state.audioCtx;
  },

  startGentleMusic() {
    this.stopGentleMusic();
    if (!this.state.musicEnabled) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const chords = [
      [261.63, 329.63, 392.0, 523.25], // Cmaj
      [220.0, 261.63, 329.63, 440.0],  // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [196.0, 246.94, 293.66, 392.0],  // G6
    ];
    let step = 0;

    const playArpNote = () => {
      if (!this.state.playing || !this.state.musicEnabled) return;
      const chord = chords[Math.floor(step / 4) % chords.length];
      const freq = chord[step % chord.length];
      step += 1;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      if (this.state.audioDest) {
        gain.connect(this.state.audioDest);
      }
      osc.start(now);
      osc.stop(now + 1.4);
    };

    playArpNote();
    this.state.chordTimer = setInterval(playArpNote, 480);
  },

  stopGentleMusic() {
    if (this.state.chordTimer) {
      clearInterval(this.state.chordTimer);
      this.state.chordTimer = null;
    }
  },

  toggleMusic() {
    this.state.musicEnabled = !this.state.musicEnabled;
    if (this.state.playing) {
      if (this.state.musicEnabled) this.startGentleMusic();
      else this.stopGentleMusic();
    }
    const btn = document.getElementById("btnToggleMusic");
    if (btn) {
      btn.innerHTML = `${ALB_ICONS.music}<span>配樂：${this.state.musicEnabled ? "溫馨鋼琴開啟" : "靜音"}</span>`;
    }
  },

  // =========================================================================
  // Ken Burns 電影級緩慢縮放運鏡 Canvas 渲染與 WebM 短片錄製匯出
  // =========================================================================
  getTotalDurationMs(slides) {
    return this.state.introDurationMs + slides.length * this.state.slideDurationMs + 1800;
  },

  togglePlayback() {
    if (this.state.playing) {
      this.stopPlayback();
    } else {
      this.startPlayback();
    }
  },

  startPlayback(fromBeginning = false) {
    const slides = this.getFilteredPhotos();
    if (!slides.length) {
      this.toast("此分組目前尚無照片可播放。");
      return;
    }
    if (fromBeginning) {
      this.state.pauseElapsedMs = 0;
    }
    this.state.playing = true;
    this.state.playStartTs = performance.now() - this.state.pauseElapsedMs;
    this.startGentleMusic();
    this.updatePlayBtnLabel();

    const totalMs = this.getTotalDurationMs(slides);
    const tick = (now) => {
      if (!this.state.playing) return;
      const elapsed = now - this.state.playStartTs;
      if (elapsed >= totalMs) {
        this.drawTheaterFrame(totalMs - 10);
        this.stopPlayback();
        this.state.pauseElapsedMs = 0;
        return;
      }
      this.state.pauseElapsedMs = elapsed;
      this.drawTheaterFrame(elapsed);
      this.state.rafId = requestAnimationFrame(tick);
    };
    this.state.rafId = requestAnimationFrame(tick);
  },

  stopPlayback() {
    this.state.playing = false;
    if (this.state.rafId) {
      cancelAnimationFrame(this.state.rafId);
      this.state.rafId = null;
    }
    this.stopGentleMusic();
    this.updatePlayBtnLabel();
  },

  updatePlayBtnLabel() {
    const btn = document.getElementById("btnPlayPause");
    if (!btn) return;
    btn.innerHTML = this.state.playing
      ? `${ALB_ICONS.pause}<span>暫停播放</span>`
      : `${ALB_ICONS.play}<span>播放客製動態回憶短片</span>`;
  },

  drawTheaterFrame(elapsedMs) {
    const canvas = document.getElementById("albTheaterCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const alb = this.state.album;
    const slides = this.getFilteredPhotos();
    const grpLabel = this.getCurrentGroupLabel();

    ctx.fillStyle = "#081C2E";
    ctx.fillRect(0, 0, W, H);

    const introMs = this.state.introDurationMs;
    const slideMs = this.state.slideDurationMs;
    const totalSlidesMs = slides.length * slideMs;

    // 1. 富元品牌片頭卡 (0 ~ introMs)
    if (elapsedMs < introMs || !slides.length) {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, "#092238");
      grad.addColorStop(1, "#174368");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = "rgba(200, 138, 54, 0.65)";
      ctx.lineWidth = 3;
      ctx.strokeRect(38, 38, W - 76, H - 76);

      ctx.fillStyle = "#F3D39C";
      ctx.font = "700 22px 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`富元旅行社 FUHYUAN TRAVEL · 1998 宜蘭羅東創立`, W / 2, H / 2 - 95);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 42px 'Noto Serif TC', 'PMingLiU', serif";
      ctx.fillText(alb.title.slice(0, 26), W / 2, H / 2 - 22);

      ctx.fillStyle = "#D2E2F0";
      ctx.font = "600 24px 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(`${grpLabel} ｜ 出發日期：${alb.departure_date} ｜ 隨團服務：${alb.guide_name}`, W / 2, H / 2 + 38);

      ctx.fillStyle = "#C88A36";
      ctx.font = "600 18px 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(`共收錄 ${slides.length} 幀高清晰度精選回憶畫面`, W / 2, H / 2 + 92);
      return;
    }

    // 2. 中段 Ken Burns 緩慢縮放運鏡照片 + 每日景點字幕
    const bodyElapsed = elapsedMs - introMs;
    if (bodyElapsed < totalSlidesMs) {
      const idx = Math.min(slides.length - 1, Math.floor(bodyElapsed / slideMs));
      const progress = (bodyElapsed % slideMs) / slideMs; // 0.0 -> 1.0
      const curPhoto = slides[idx];
      const img = this.state.loadedImages[curPhoto.photo_url];

      if (img && img.width > 0) {
        const zoom = 1.02 + progress * 0.1;
        const dir = idx % 2 === 0 ? 1 : -1;
        const panX = dir * (progress - 0.5) * 32;
        const panY = (0.5 - progress) * 18;

        const scale = Math.max(W / img.width, H / img.height) * zoom;
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = (W - dw) / 2 + panX;
        const dy = (H - dh) / 2 + panY;
        ctx.drawImage(img, dx, dy, dw, dh);
      }

      // 底部漸層字幕帶
      const btmGrad = ctx.createLinearGradient(0, H - 185, 0, H);
      btmGrad.addColorStop(0, "rgba(5, 16, 28, 0)");
      btmGrad.addColorStop(1, "rgba(5, 16, 28, 0.86)");
      ctx.fillStyle = btmGrad;
      ctx.fillRect(0, H - 185, W, 185);

      ctx.textAlign = "left";
      ctx.fillStyle = "#F3D39C";
      ctx.font = "700 20px 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(`Day ${curPhoto.day_num} · ${grpLabel}`, 54, H - 86);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 30px 'Noto Serif TC', 'PMingLiU', serif";
      ctx.fillText(curPhoto.spot_caption.slice(0, 34), 54, H - 44);

      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.font = "600 17px 'PingFang TC', sans-serif";
      ctx.fillText(`富元旅遊 · ${idx + 1} / ${slides.length}`, W - 50, H - 46);
      return;
    }

    // 3. 溫馨片尾感謝卡
    ctx.fillStyle = "#092238";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(200, 138, 54, 0.65)";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(42, 42, W - 84, H - 84);

    ctx.textAlign = "center";
    ctx.fillStyle = "#F3D39C";
    ctx.font = "700 22px 'PingFang TC', sans-serif";
    ctx.fillText("感謝與富元旅行社共度美好時光", W / 2, H / 2 - 40);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 34px 'Noto Serif TC', serif";
    ctx.fillText("期待下回再陪您與家人走訪四季風景", W / 2, H / 2 + 16);
    ctx.fillStyle = "#BDD0E2";
    ctx.font = "600 19px 'PingFang TC', sans-serif";
    ctx.fillText("宜蘭縣羅東鎮公正路 353 號 1 樓（羅東高中正對面） · 03-9616980", W / 2, H / 2 + 68);
  },

  async exportWebmVideo() {
    if (this.state.recording) return;
    const canvas = document.getElementById("albTheaterCanvas");
    const slides = this.getFilteredPhotos();
    if (!canvas || !slides.length) return;
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      this.toast("您目前的瀏覽器不支援直接匯出 WebM，建議使用 Chrome 或 Edge 瀏覽器。");
      return;
    }

    this.stopPlayback();
    this.state.recording = true;
    const btn = document.getElementById("btnExportWebm");
    if (btn) btn.textContent = "正在錄製合成專屬紀念短片...";

    this.ensureAudioContext();
    const videoStream = canvas.captureStream(30);
    if (this.state.audioDest && this.state.musicEnabled) {
      this.state.audioDest.stream.getAudioTracks().forEach((tr) => videoStream.addTrack(tr));
    }

    const mimeCandidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const recorder = new MediaRecorder(videoStream, mimeType ? { mimeType } : {});
    const chunks = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    recorder.onstop = () => {
      this.state.recording = false;
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `富元回憶短片_${this.state.album.album_code}_${this.state.selectedGroup}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (btn) btn.innerHTML = `${ALB_ICONS.video}<span>匯出下載紀念短片 (.webm)</span>`;
      this.toast("已成功匯出專屬紀念短片 (.webm)，可直接儲存或傳送 LINE 留念。");
    };

    recorder.start(250);
    this.startPlayback(true);
    const totalMs = this.getTotalDurationMs(slides);
    setTimeout(() => {
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      this.stopPlayback();
    }, totalMs + 250);
  },

  downloadAllPhotos() {
    const slides = this.getFilteredPhotos();
    slides.forEach((p, idx) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = p.photo_url;
        a.download = `${this.state.album.album_code}_Day${p.day_num}_${idx + 1}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 240);
    });
    this.toast(`已開始依序下載本組共 ${slides.length} 張高畫質精選照片。`);
  },

  renderPage() {
    const alb = this.state.album;
    const comp = this.state.company;
    const lineUrl = comp.line_official_url || "https://page.line.me/rcl4844i";
    const lineId = comp.line_official_id || "@rcl4844i";
    const reviewUrl = alb.google_review_url || "https://www.google.com/maps/search/?api=1&query=富元旅行社+羅東鎮公正路353號";
    const slides = this.getFilteredPhotos();

    const groupPillsHtml = (alb.groups || [])
      .map(
        (g) =>
          `<button type="button" class="grp-pill ${this.state.selectedGroup === g.key ? "active" : ""}" onclick="ALB.selectGroup('${this.esc(g.key)}')">${this.esc(g.label)}</button>`
      )
      .join("");

    const photosHtml = slides
      .map(
        (p, idx) => `
        <article class="photo-card">
          <div class="photo-thumb-wrap">
            <img src="${this.esc(p.photo_url)}" alt="${this.esc(p.spot_caption)}" class="photo-thumb" loading="lazy" />
            <span class="photo-day-tag">Day ${p.day_num}</span>
          </div>
          <div class="photo-body">
            <div style="font-weight:700; color:var(--ab-navy); font-size:0.95rem;">${this.esc(p.spot_caption)}</div>
            <div style="font-size:0.8rem; color:var(--ab-muted); flex:1;">拍攝紀錄：${this.esc(p.taken_at)} · 清晰度 ${Number(p.sharpness_score || 90).toFixed(0)} 分</div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding-top:0.35rem; border-top:1px solid #EFECE4;">
              <span style="font-size:0.76rem; color:var(--ab-muted);">編號 #${idx + 1}</span>
              <a href="${this.esc(p.photo_url)}" download="${this.esc(alb.album_code)}_Day${p.day_num}_${idx + 1}.jpg" class="alb-btn" style="padding:0.28rem 0.7rem; font-size:0.78rem;">${ALB_ICONS.download}<span>下載原圖</span></a>
            </div>
          </div>
        </article>`
      )
      .join("");

    document.getElementById("albumAppRoot").innerHTML = `
      <header class="alb-topbar">
        <div class="alb-topbar-inner">
          <a href="/" style="display:flex; align-items:center; gap:0.75rem; color:#FFF; text-decoration:none;">
            <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社" style="width:38px; height:38px; background:#FFF; border-radius:6px; padding:2px;" />
            <div>
              <div style="font-weight:700;">富元旅遊 · 完團貴賓私密回憶劇場</div>
              <div style="font-size:0.76rem; color:#C4D4E3;">高熵加密私密連結保護 · 僅限本團貴賓閱覽留念</div>
            </div>
          </a>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
            <button type="button" class="alb-btn" onclick="ALB.copyAlbumUrl()">${ALB_ICONS.share}<span>分享此組專屬連結</span></button>
            <button type="button" class="alb-btn alb-btn-gold" onclick="ALB.downloadAllPhotos()">${ALB_ICONS.download}<span>整組照片打包下載 (${slides.length} 張)</span></button>
          </div>
        </div>
      </header>

      <main class="alb-main">
        <section class="alb-hero">
          <span class="alb-kicker">富元專屬完團紀念相簿 · 編號 ${this.esc(alb.album_code)}</span>
          <h1 class="alb-title">${this.esc(alb.title)}</h1>
          <div class="alb-meta">${this.esc(alb.subtitle || "")} ｜ 出發檔期：${this.esc(alb.departure_date)} ｜ 隨團服務：${this.esc(alb.guide_name)}</div>
        </section>

        <section class="alb-group-bar" aria-label="切換全團共享或個人專屬相簿">
          <div style="font-size:0.88rem; font-weight:700; color:var(--ab-navy);">切換觀看模式（全團共享 ↔ 個人／家庭專屬短片）：</div>
          <div class="alb-group-pills">${groupPillsHtml}</div>
        </section>

        <section class="theater-card">
          <div class="theater-stage-wrap">
            <canvas id="albTheaterCanvas" class="theater-canvas" width="1280" height="720"></canvas>
          </div>
          <div class="theater-controls">
            <div style="display:flex; gap:0.55rem; flex-wrap:wrap;">
              <button type="button" id="btnPlayPause" class="alb-btn alb-btn-gold" onclick="ALB.togglePlayback()">${ALB_ICONS.play}<span>播放客製動態回憶短片</span></button>
              <button type="button" id="btnToggleMusic" class="alb-btn" onclick="ALB.toggleMusic()">${ALB_ICONS.music}<span>配樂：${this.state.musicEnabled ? "溫馨鋼琴開啟" : "靜音"}</span></button>
            </div>
            <button type="button" id="btnExportWebm" class="alb-btn alb-btn-line" onclick="ALB.exportWebmVideo()">${ALB_ICONS.video}<span>匯出下載紀念短片 (.webm)</span></button>
          </div>
        </section>

        <section>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.9rem; flex-wrap:wrap; gap:0.5rem;">
            <h2 style="font-family:var(--ab-serif); color:var(--ab-navy); margin:0;">${this.esc(this.getCurrentGroupLabel())} — 精選清晰照片集（共 ${slides.length} 張）</h2>
            <span style="font-size:0.82rem; color:var(--ab-muted);">已由本機視覺引擎自動濾除模糊手震畫面並依行程天數排序</span>
          </div>
          <div class="photos-grid">${photosHtml}</div>
        </section>

        <section class="alb-word-of-mouth">
          <div style="flex:1; min-width:260px;">
            <div style="font-family:var(--ab-serif); font-size:1.15rem; font-weight:700; color:var(--ab-navy); margin-bottom:0.25rem;">感謝您把珍貴的家族與社團假期交給富元旅行社</div>
            <div style="font-size:0.9rem; color:var(--ab-ink);">
              若這趟旅程與隨團服務讓您與家人感到安心愉快，誠摯邀請您於 Google 地圖為羅東富元門市留下一則真實鼓勵；日後親友滿 6 人想規劃日本溫泉小包團或代訂機票，也歡迎隨時聯繫我們。
            </div>
          </div>
          <div style="display:flex; gap:0.6rem; flex-wrap:wrap;">
            <a href="${this.esc(reviewUrl)}" target="_blank" rel="noopener noreferrer" class="alb-btn alb-btn-navy">${ALB_ICONS.star}<span>前往 Google 地圖留下鼓勵評論</span></a>
            <a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="alb-btn alb-btn-line"><span>洽官方 LINE（${this.esc(lineId)}）規劃下趟親友小包團</span></a>
          </div>
        </section>
      </main>
    `;
  },
};

window.addEventListener("DOMContentLoaded", () => {
  ALB.init();
});
