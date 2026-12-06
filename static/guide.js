/* ==========================================================================
   富元旅行社 雙層級公開隨身手冊與航點乾貨指南前端邏輯 (static/guide.js)
   路由：/guide/<高熵隨機通行碼> -> 呼叫 /api/public/guide/<token>
   嚴格遵守：0 Emoji（純向量 SVG 線條圖示）、0 驚嘆號、零內部成本外洩
   ========================================================================== */

const VEC_ICONS = {
  calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>`,
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5z"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>`,
  print: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  line: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5c0 4.4-4 8-9 8-1.3 0-2.6-.2-3.7-.7L3 20.5l1.4-3.8C3.5 15.3 3 13.5 3 11.5c0-4.4 4-8 9-8s9 3.6 9 8z"/></svg>`,
};

const GDE = {
  state: {
    token: "",
    guide: null,
    company: {},
    tab: "itinerary", // itinerary | map | budget | handbook
    regionFilter: "ALL",
    selectedDayNum: 1,
    weatherBackupOn: false,
    variantChoice: "A",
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
    const el = document.getElementById("guideToast");
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 2600);
  },

  mapsUrl(q) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q || "")}`;
  },

  async init() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const token = parts.length >= 2 ? parts[1] : "";
    this.state.token = token;

    if (!token) {
      this.renderNotFound("手冊連結無效或缺少安全通行碼。");
      return;
    }

    const res = await fetch(`/api/public/guide/${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok || !data.ok) {
      this.renderNotFound(data.error || "此份專屬手冊連結已停用或不存在，請洽富元旅行社門市專員。");
      return;
    }

    this.state.guide = data.guide;
    this.state.company = data.company || {};
    document.title = `${data.guide.title}｜富元旅行社 FUHYUAN TRAVEL`;

    if (data.guide.guide_tier === "VIP_WEB") {
      const days = data.guide.content?.days || [];
      if (days.length) this.state.selectedDayNum = days[0].day;
      this.renderVipWeb();
    } else {
      this.renderLitePdf();
    }
  },

  renderNotFound(msg) {
    document.getElementById("guideAppRoot").innerHTML = `
      <div style="max-width:560px; margin:5rem auto; background:#FFF; border:1px solid var(--gd-border); border-radius:12px; padding:2.2rem; text-align:center;">
        <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅行社" style="width:60px; height:60px; margin-bottom:0.8rem;" />
        <h2 style="font-family:var(--gd-serif); color:var(--gd-navy); margin:0 0 0.6rem;">無法開啟此份旅客手冊</h2>
        <p style="color:var(--gd-muted); margin:0 0 1.3rem;">${this.esc(msg)}</p>
        <a href="/" class="pill-action" style="background:var(--gd-navy); color:#FFF; border-color:var(--gd-navy);">返回富元旅行社官方網站</a>
      </div>
    `;
  },

  copyShareUrl(suffix = "") {
    const url = window.location.origin + window.location.pathname + suffix;
    const fallbackCopy = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        this.toast(ok ? "已複製手冊連結，可直接貼上 LINE 分享給同行親友。" : "手冊分享網址：" + url);
      } catch (_err) {
        this.toast("手冊分享網址：" + url);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => {
          this.toast("已複製手冊連結，可直接貼上 LINE 分享給同行親友。");
        })
        .catch(() => {
          fallbackCopy();
        });
    } else {
      fallbackCopy();
    }
  },

  // =========================================================================
  // 第一層級 (LITE_PDF)：2 至 3 頁輕量航點乾貨指南（機票訂房散客贈品）
  // =========================================================================
  renderLitePdf() {
    const g = this.state.guide;
    const c = g.content || {};
    const comp = this.state.company;
    const lineUrl = comp.line_official_url || "https://page.line.me/rcl4844i";
    const lineId = comp.line_official_id || "@rcl4844i";

    const transfersRows = (c.airport_transfers || [])
      .map(
        (t) => `
        <tr>
          <td style="font-weight:700; color:var(--gd-navy); width:26%;">${this.esc(t.method)}</td>
          <td style="width:20%;">${this.esc(t.duration)}</td>
          <td style="width:22%; font-weight:600; color:#8F5B14;">${this.esc(t.fare)}</td>
          <td>${this.esc(t.tips)}</td>
        </tr>`
      )
      .join("");

    const spotsRows = (c.must_eat_and_spots || [])
      .map(
        (s, idx) => `
        <tr>
          <td style="font-weight:700; color:var(--gd-navy); width:30%;">${idx + 1}. ${this.esc(s.name)}</td>
          <td style="width:16%; white-space:nowrap;">${this.esc(s.hours)}</td>
          <td style="width:24%;">${this.esc(s.access)}</td>
          <td>${this.esc(s.note)}</td>
        </tr>`
      )
      .join("");

    const tipsList = (c.entry_and_practical_tips || [])
      .map((tip) => `<li style="margin-bottom:0.45rem;">${this.esc(tip)}</li>`)
      .join("");

    document.getElementById("guideAppRoot").innerHTML = `
      <header class="lite-toolbar no-print">
        <div style="display:flex; align-items:center; gap:0.75rem;">
          <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅遊" style="width:36px; height:36px; background:#FFF; border-radius:6px; padding:2px;" />
          <div>
            <div style="font-weight:700;">富元旅遊 · 旅客專屬航點乾貨指南（可另存 A4 PDF 傳送 LINE）</div>
            <div style="font-size:0.78rem; color:#CBD8E6;">文件編號：${this.esc(g.guide_code)} · 專為 ${this.esc(g.customer_name || "貴賓")} 準備</div>
          </div>
        </div>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
          <button type="button" class="pill-action" onclick="GDE.copyShareUrl()">${VEC_ICONS.share}<span>複製手冊連結</span></button>
          <button type="button" class="pill-action" style="background:#B84527; color:#FFF; border-color:#B84527;" onclick="window.print()">${VEC_ICONS.print}<span>一鍵列印／另存 PDF 傳 LINE</span></button>
        </div>
      </header>

      <main class="lite-sheet">
        <!-- 第 1 頁：旅客專屬抬頭、報到行李提醒、機場進市區交通比較表 -->
        <div class="lite-masthead">
          <div style="display:flex; align-items:center; gap:0.9rem;">
            <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅遊標誌" style="width:56px; height:56px;" />
            <div>
              <div style="font-family:var(--gd-serif); font-size:1.45rem; font-weight:700; color:var(--gd-navy);">富元旅行社有限公司 · 航點交通美食與入境乾貨指南</div>
              <div style="font-size:0.82rem; color:var(--gd-muted);">1998 宜蘭羅東創立 · 交觀甲第 5968 號 · 羅東鎮公正路 353 號 1 樓（羅東高中正對面） · 電話：${this.esc(comp.phone || "03-9616980")}</div>
            </div>
          </div>
          <div style="text-align:right; font-size:0.82rem; color:var(--gd-muted);">
            編號：${this.esc(g.guide_code)}<br />出發日期：${this.esc(g.departure_date || "近期出發")}
          </div>
        </div>

        <div style="background:#F7F4EE; border:1px solid var(--gd-border); border-radius:8px; padding:1rem 1.25rem; margin-bottom:1.2rem;">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.4rem;">
            <div style="font-size:1.08rem; font-weight:700; color:var(--gd-navy);">致　${this.esc(g.customer_name || "富元貴賓")}：祝您旅途平安順心</div>
            <div style="font-size:0.88rem; font-weight:700; color:#8F5B14;">目的地：${this.esc(c.city_label || g.title)}</div>
          </div>
          <div style="font-size:0.9rem; color:var(--gd-ink); margin-bottom:0.35rem;"><strong>參考航班／航線：</strong>${this.esc(g.flight_or_route || c.flight_info || "")}</div>
          <div style="font-size:0.86rem; color:var(--gd-muted);"><strong>報到與託運行李提醒：</strong>${this.esc(c.luggage_checkin_note || "")}</div>
        </div>

        <h2 class="lite-sec-title">一、機場進市區最佳交通方式比較表</h2>
        <table class="lite-table">
          <thead>
            <tr>
              <th>交通方式</th>
              <th>預估時間</th>
              <th>參考車資</th>
              <th>搭乘月台與行李實用重點</th>
            </tr>
          </thead>
          <tbody>${transfersRows}</tbody>
        </table>

        <!-- 第 2 頁：在地必吃代表名店與順遊清單、最新入境申報提醒、底部順勢導購說明卡 -->
        <div class="print-page-break"></div>
        <h2 class="lite-sec-title">二、在地代表美食名店與平緩順遊建議清單</h2>
        <table class="lite-table">
          <thead>
            <tr>
              <th>精選名店／景點</th>
              <th>參考營業時間</th>
              <th>交通站點</th>
              <th>推薦餐點與順遊重點</th>
            </tr>
          </thead>
          <tbody>${spotsRows}</tbody>
        </table>

        <h2 class="lite-sec-title">三、最新入境申報與旅途實用提醒</h2>
        <ul style="margin:0; padding-left:1.25rem; font-size:0.9rem; color:var(--gd-ink);">
          ${tipsList}
        </ul>

        <div class="upsell-footer-card">
          <div style="flex:1; min-width:260px;">
            <div style="font-weight:700; color:var(--gd-navy); font-size:0.98rem; margin-bottom:0.25rem;">富元門市專屬加購與深度客製服務說明</div>
            <div style="font-size:0.88rem; color:var(--gd-ink);">
              尚未預訂住宿、機場包車或鐵路周遊券嗎？歡迎透過富元官方 LINE 洽詢同業優惠代訂；如需專屬多天數深度自由行互動手冊規劃，本門市提供付費客製服務，規劃費可全額折抵後續機加酒或包車代訂。
            </div>
          </div>
          <a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="btn-upsell-line no-print">
            ${VEC_ICONS.line}
            <span>洽富元官方 LINE（${this.esc(lineId)}）</span>
          </a>
        </div>
      </main>
    `;
  },

  // =========================================================================
  // 第二層級 (VIP_WEB)：VIP 多天數互動隨身手冊網頁（復刻高質感設計・0 Emoji）
  // =========================================================================
  setVipTab(tab) {
    this.state.tab = tab;
    this.renderVipWeb();
  },

  setVipRegion(reg) {
    this.state.regionFilter = reg;
    const allDays = this.state.guide?.content?.days || [];
    const filtered = reg === "ALL" ? allDays : allDays.filter((d) => d.region === reg);
    if (filtered.length && !filtered.some((d) => d.day === this.state.selectedDayNum)) {
      this.state.selectedDayNum = filtered[0].day;
    }
    this.renderVipWeb();
  },

  selectVipDay(dayNum) {
    this.state.selectedDayNum = dayNum;
    this.state.tab = "itinerary";
    this.renderVipWeb();
  },

  toggleWeatherBackup() {
    this.state.weatherBackupOn = !this.state.weatherBackupOn;
    this.renderVipWeb();
  },

  setVariant(v) {
    this.state.variantChoice = v;
    this.renderVipWeb();
  },

  renderVipWeb() {
    const g = this.state.guide;
    const c = g.content || {};
    const comp = this.state.company;
    const lineUrl = comp.line_official_url || "https://page.line.me/rcl4844i";
    const lineId = comp.line_official_id || "@rcl4844i";
    const allDays = c.days || [];
    const stats = c.stats || {};

    const topNavHtml = `
      <header class="vip-topbar">
        <div class="vip-topbar-inner">
          <a href="/" class="vip-brand">
            <img src="./brand/logo-1998-gold-revival.svg" alt="富元旅遊" class="vip-brand-logo" />
            <div>
              <div class="vip-brand-title">
                <span>富元旅遊</span>
                <span class="since-pill">SINCE 1998</span>
              </div>
              <div class="vip-brand-sub">${this.esc(c.date_range_label || g.flight_or_route)}</div>
            </div>
          </a>

          <nav class="vip-nav-track" aria-label="手冊分頁切換">
            <button type="button" class="vip-nav-btn ${this.state.tab === "itinerary" ? "active" : ""}" onclick="GDE.setVipTab('itinerary')">${VEC_ICONS.calendar}<span>行程</span></button>
            <button type="button" class="vip-nav-btn ${this.state.tab === "map" ? "active" : ""}" onclick="GDE.setVipTab('map')">${VEC_ICONS.map}<span>地圖點位</span></button>
            <button type="button" class="vip-nav-btn ${this.state.tab === "budget" ? "active" : ""}" onclick="GDE.setVipTab('budget')">${VEC_ICONS.home}<span>住宿預算</span></button>
            <button type="button" class="vip-nav-btn ${this.state.tab === "handbook" ? "active" : ""}" onclick="GDE.setVipTab('handbook')">${VEC_ICONS.book}<span>行前手冊</span></button>
          </nav>

          <div class="vip-top-actions">
            <span class="pill-action" style="cursor:default;"><span class="sync-dot"></span><span>已同步 ${this.esc(stats.maps_sync_label || "點位")}</span></span>
            <button type="button" class="pill-action" onclick="GDE.copyShareUrl()">${VEC_ICONS.share}<span>分享</span></button>
            <button type="button" class="pill-action" onclick="window.print()">${VEC_ICONS.print}<span>列印長輩版</span></button>
          </div>
        </div>
      </header>
    `;

    const heroCardHtml = `
      <section class="vip-hero-card">
        <div class="hero-badges-row">
          <span class="h-badge-gold">${this.esc(c.badge_type || "富元專屬客製行程")}</span>
          <span class="h-badge-code">行程編號 ${this.esc(c.plan_code || g.guide_code)}</span>
        </div>
        <h1 class="vip-hero-title">${this.esc(c.hero_title || g.title)}</h1>
        <div class="vip-hero-dates">${this.esc(c.date_range_label || "")}</div>
        <div class="vip-hero-tagline">${this.esc(c.hero_tagline || "深耕二十八載 · 為您策劃有溫度的專屬旅程")}</div>
        <div class="hero-stats-row">
          <div class="stat-glass-pill">行程天數 <strong>${this.esc(stats.days_label || `${allDays.length} 天`)}</strong></div>
          <div class="stat-glass-pill">每人預估 <strong>${this.esc(stats.budget_label || "專案報價")}</strong></div>
          <div class="stat-glass-pill">精選地點 <strong>${this.esc(stats.spots_label || "精選")}</strong></div>
          <div class="stat-glass-pill">Google Maps 點位 <strong>${this.esc(stats.maps_sync_label || "已定位")}</strong></div>
        </div>
      </section>
    `;

    let bodySectionHtml = "";
    if (this.state.tab === "itinerary") {
      bodySectionHtml = this.renderVipItineraryTab(c, allDays, lineUrl, lineId);
    } else if (this.state.tab === "map") {
      bodySectionHtml = this.renderVipMapTab(allDays);
    } else if (this.state.tab === "budget") {
      bodySectionHtml = this.renderVipBudgetTab(c, allDays, lineUrl, lineId);
    } else {
      bodySectionHtml = this.renderVipHandbookTab(c, allDays, comp, lineUrl, lineId);
    }

    document.getElementById("guideAppRoot").innerHTML = `
      ${topNavHtml}
      <main class="vip-container">
        ${heroCardHtml}
        ${bodySectionHtml}
      </main>
    `;
  },

  renderVipItineraryTab(c, allDays, lineUrl, lineId) {
    const regions = c.regions || [{ key: "ALL", label: `全部 ${allDays.length} 天` }];
    const regionPills = regions
      .map(
        (r) =>
          `<button type="button" class="reg-pill ${this.state.regionFilter === r.key ? "active" : ""}" onclick="GDE.setVipRegion('${this.esc(r.key)}')">${this.esc(r.label)}</button>`
      )
      .join("");

    const rv = c.route_variant;
    const variantHtml = rv
      ? `<div class="variant-group">
           <span>${this.esc(rv.day_label)}</span>
           <button type="button" class="var-btn ${this.state.variantChoice === "A" ? "active" : ""}" onclick="GDE.setVariant('A')">${this.esc(rv.option_a)}</button>
           <button type="button" class="var-btn ${this.state.variantChoice === "B" ? "active" : ""}" onclick="GDE.setVariant('B')">${this.esc(rv.option_b)}</button>
         </div>`
      : "";

    const filteredDays =
      this.state.regionFilter === "ALL"
        ? allDays
        : allDays.filter((d) => d.region === this.state.regionFilter);

    const stripHtml = filteredDays
      .map(
        (d) => `
        <div class="day-chip ${d.day === this.state.selectedDayNum ? "active" : ""}" onclick="GDE.selectVipDay(${d.day})">
          <div class="dc-date">${this.esc(d.date_short)}</div>
          <div class="dc-week">${this.esc(d.weekday)}</div>
          <div class="dc-city">${this.esc(d.city)}</div>
        </div>`
      )
      .join("");

    const curDay = allDays.find((d) => d.day === this.state.selectedDayNum) || filteredDays[0] || allDays[0];
    if (!curDay) return "";

    const backupBox = this.state.weatherBackupOn
      ? `<div class="backup-alert-box">
           <strong>雨雪天／大眾運輸室內替代備案（已開啟）：</strong>${this.esc(curDay.rain_snow_backup || "可彈性調整為車站直結百貨與室內文化展館動線。")}
         </div>`
      : "";

    const variantBanner =
      rv && (curDay.city.includes("美瑛") || curDay.day === 4)
        ? `<div class="backup-alert-box" style="background:#FDF9EE; border-color:#DFC48C; border-left-color:#B68236; color:#6E4B12;">
             <strong>已選擇彈性動線（${this.esc(this.state.variantChoice === "A" ? rv.option_a : rv.option_b)}）：</strong>
             ${this.esc(this.state.variantChoice === "A" ? rv.note_a : rv.note_b)}
           </div>`
        : "";

    const hotelActionHtml = curDay.hotel_booked
      ? `<span class="pill-action" style="background:#EAF5F0; border-color:#A8D5C2; color:#1B5E44; cursor:default;">富元已確認住宿安排</span>
         <a href="${this.esc(this.mapsUrl(curDay.map_query || curDay.hotel_name))}" target="_blank" rel="noopener noreferrer" class="btn-map-outline">Google Maps 定位</a>
         <a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="pill-action">洽官方 LINE 加購專車／票券</a>`
      : `<a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="btn-upsell-line">
           ${VEC_ICONS.line}
           <span>請富元同業優惠代訂此飯店／加購專車</span>
         </a>
         <a href="${this.esc(this.mapsUrl(curDay.map_query || curDay.hotel_name))}" target="_blank" rel="noopener noreferrer" class="btn-map-outline">Google Maps 定位</a>`;

    const spotsHtml = (curDay.spots || [])
      .map(
        (sp) => `
        <div class="spot-item">
          <div>
            <div style="font-weight:700; color:var(--gd-navy);">${this.esc(sp.name)}</div>
            <div style="font-size:0.8rem; color:var(--gd-muted);">${this.esc(sp.note)}</div>
          </div>
          <a href="${this.esc(this.mapsUrl(sp.map_query || sp.name))}" target="_blank" rel="noopener noreferrer" class="btn-map-outline" style="padding:0.3rem 0.65rem; font-size:0.78rem;">開啟地圖</a>
        </div>`
      )
      .join("");

    return `
      <div class="region-pills-row">${regionPills}</div>
      <div class="controls-sub-row">
        ${variantHtml}
        <div class="weather-toggle-pill ${this.state.weatherBackupOn ? "on" : ""}" onclick="GDE.toggleWeatherBackup()">
          <div class="w-switch"><div class="w-knob"></div></div>
          <span>雨雪天／大眾運輸室內備案</span>
        </div>
      </div>

      <div class="days-strip">${stripHtml}</div>

      <article class="day-detail-card">
        <div class="dd-top-row">
          <span class="dd-date-pill">${this.esc(curDay.date_short)}（${this.esc(curDay.weekday)}） · ${this.esc(curDay.region)}</span>
          <div style="display:flex; gap:0.45rem;">
            <a href="${this.esc(this.mapsUrl(curDay.map_query || curDay.city))}" target="_blank" rel="noopener noreferrer" class="pill-action">在地圖看今日</a>
            <button type="button" class="pill-action" onclick="GDE.copyShareUrl('#day-${curDay.day}')">分享這天</button>
          </div>
        </div>

        <h2 class="dd-city-title">${this.esc(curDay.city)}</h2>
        <p class="dd-summary">${this.esc(curDay.summary)}</p>
        <div class="dd-tip-line">
          ${VEC_ICONS.pin}
          <span>${this.esc(curDay.luggage_tip)}</span>
        </div>

        ${backupBox}
        ${variantBanner}

        <div class="dd-two-col">
          <div class="dd-subcard">
            <div class="dd-subhead">
              <span>交通與移動</span>
              <span class="dd-est-cost">當日預估 ${this.esc(curDay.transport_cost_est)}</span>
            </div>
            <div style="font-size:0.93rem;">${this.esc(curDay.transport)}</div>
          </div>

          <div class="dd-subcard">
            <div class="dd-subhead">
              <span>餐食建議</span>
            </div>
            <div style="font-size:0.93rem;">${this.esc(curDay.meals)}</div>
          </div>
        </div>

        <div class="dd-hotel-card">
          <div>
            <div style="font-size:0.78rem; font-weight:700; color:var(--gd-muted); margin-bottom:0.15rem;">今晚住宿</div>
            <div style="font-size:1.1rem; font-weight:700; color:var(--gd-ink);">${this.esc(curDay.hotel_name)}</div>
            <div style="font-size:0.84rem; color:var(--gd-muted); margin-top:0.15rem;">${this.esc(curDay.hotel_note)}</div>
          </div>
          <div class="hotel-actions no-print">${hotelActionHtml}</div>
        </div>

        <div>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:var(--gd-navy);">當日地點與順遊定位備註</strong>
            <span style="font-size:0.82rem; color:var(--gd-muted);">共 ${(curDay.spots || []).length} 處</span>
          </div>
          <div class="spots-list">${spotsHtml}</div>
        </div>
      </article>
    `;
  },

  renderVipMapTab(allDays) {
    const cards = allDays
      .map(
        (d) => `
        <div class="day-detail-card" style="margin-bottom:0.9rem; padding:1.25rem 1.5rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.55rem;">
            <strong style="color:var(--gd-navy); font-size:1.05rem;">${this.esc(d.date_short)}（${this.esc(d.weekday)}）｜${this.esc(d.city)}</strong>
            <button type="button" class="pill-action" onclick="GDE.selectVipDay(${d.day})">切回當日行程</button>
          </div>
          <div class="spots-list">
            ${(d.spots || [])
              .map(
                (s) => `
                <div class="spot-item">
                  <div>
                    <div style="font-weight:700;">${this.esc(s.name)}</div>
                    <div style="font-size:0.8rem; color:var(--gd-muted);">${this.esc(s.note)}</div>
                  </div>
                  <a href="${this.esc(this.mapsUrl(s.map_query || s.name))}" target="_blank" rel="noopener noreferrer" class="btn-map-outline" style="padding:0.3rem 0.65rem; font-size:0.78rem;">Google Maps</a>
                </div>`
              )
              .join("")}
          </div>
        </div>`
      )
      .join("");
    return `<div>${cards}</div>`;
  },

  renderVipBudgetTab(c, allDays, lineUrl, lineId) {
    const rows = allDays
      .map(
        (d) => `
        <tr>
          <td style="white-space:nowrap; font-weight:700;">${this.esc(d.date_short)} (${this.esc(d.weekday)})</td>
          <td>${this.esc(d.city)}</td>
          <td>
            <div style="font-weight:700; color:var(--gd-navy);">${this.esc(d.hotel_name)}</div>
            <div style="font-size:0.78rem; color:var(--gd-muted);">${this.esc(d.hotel_note)}</div>
          </td>
          <td>${this.esc(d.transport_cost_est)}</td>
          <td>
            ${
              d.hotel_booked
                ? `<span style="color:#1E6F50; font-weight:700; font-size:0.84rem;">已確認安排</span>`
                : `<a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="btn-upsell-line" style="padding:0.3rem 0.7rem; font-size:0.78rem;">洽富元同業優惠代訂</a>`
            }
          </td>
        </tr>`
      )
      .join("");

    return `
      <section class="day-detail-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.8rem; margin-bottom:1rem;">
          <div>
            <h2 style="font-family:var(--gd-serif); margin:0; color:var(--gd-navy);">全程住宿清單與每日交通預算總覽</h2>
            <div style="font-size:0.86rem; color:var(--gd-muted);">每人預估總預算區間：${this.esc(c.stats?.budget_label || "依選配飯店而定")}（客製規劃費可全額折抵富元代訂飯店或包車）</div>
          </div>
          <a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="btn-upsell-line">${VEC_ICONS.line}<span>一鍵聯繫富元官方 LINE（${this.esc(lineId)}）整批代訂</span></a>
        </div>
        <div style="overflow-x:auto;">
          <table class="lite-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>住宿城市</th>
                <th>推薦／預定下榻飯店</th>
                <th>當日交通預估</th>
                <th>訂房與包車狀態</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  },

  renderVipHandbookTab(c, allDays, comp, lineUrl, lineId) {
    const notes = (c.handbook_notes || [])
      .map((n) => `<li style="margin-bottom:0.55rem;">${this.esc(n)}</li>`)
      .join("");

    const fullPrintDays = allDays
      .map(
        (d) => `
        <div style="border-bottom:1px solid var(--gd-border); padding:0.75rem 0;">
          <div style="font-weight:700; color:var(--gd-navy);">${this.esc(d.date_short)}（${this.esc(d.weekday)}）｜${this.esc(d.city)} — 宿：${this.esc(d.hotel_name)}</div>
          <div style="font-size:0.9rem;">${this.esc(d.summary)}</div>
          <div style="font-size:0.84rem; color:var(--gd-muted);">交通：${this.esc(d.transport)} ｜ 餐食：${this.esc(d.meals)}</div>
        </div>`
      )
      .join("");

    return `
      <section class="day-detail-card">
        <h2 style="font-family:var(--gd-serif); margin:0 0 0.8rem; color:var(--gd-navy);">行前準備手冊與緊急聯絡資訊</h2>
        <ul style="padding-left:1.25rem; margin:0 0 1.4rem;">${notes}</ul>

        <div style="background:#FAF6EE; border:1px solid #DEC99F; border-radius:10px; padding:1rem 1.25rem; margin-bottom:1.5rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.8rem;">
          <div>
            <div style="font-weight:700; color:var(--gd-navy);">富元旅行社有限公司（交觀甲第 5968 號）專屬服務窗口</div>
            <div style="font-size:0.86rem; color:var(--gd-muted);">門市地址：${this.esc(comp.address || "宜蘭縣羅東鎮公正路 353 號 1 樓")} ｜ 服務專線：${this.esc(comp.phone || "03-9616980")}</div>
          </div>
          <a href="${this.esc(lineUrl)}" target="_blank" rel="noopener noreferrer" class="btn-upsell-line no-print">${VEC_ICONS.line}<span>官方 LINE 線上支援（${this.esc(lineId)}）</span></a>
        </div>

        <h3 style="font-family:var(--gd-serif); color:var(--gd-navy); margin:0 0 0.5rem;">全程逐日簡表（適合列印紙本供同行長輩翻閱）</h3>
        <div>${fullPrintDays}</div>
      </section>
    `;
  },
};

window.addEventListener("DOMContentLoaded", () => {
  GDE.init();
});
