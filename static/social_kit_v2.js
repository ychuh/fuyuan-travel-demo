/* ==========================================================================
   富元旅行社 Social Kit v2 日系旅遊誌十頁輪播與底片濾鏡渲染引擎 (static/social_kit_v2.js)
   - 四款封面骨架：L01 滿版直排 / L02 留白相框 / L03 分割書封 / L04 雜誌刊首
   - 五款像素級色彩曲線濾鏡：F01 琥珀底片 / F02 暗調奢華 / F03 雪國霧藍 / F04 森系墨綠 / F05 奶油日光
   - 三種輸出規格：IG 十頁輪播 (1080×1350) / LINE 方圖 (1080×1080) / IG 限時動態 (1080×1920・上下 250px 安全區)
   - 出版合規門檻自動連動：草稿或未核准項目自動標示「行程提案・待確認」與「團費歡迎洽詢」
   ========================================================================== */

const SK2 = {
  styleSys: null,
  studioState: null,
  imgCache: {},
  gradedCache: {},

  state: {
    sourceKey: "",
    layoutId: "L03",
    filterId: "F01",
    formatMode: "ig_carousel", // ig_carousel | line_square | ig_story
    slideIdx: 0, // 0..9
    showSafeZone: false,
    isConfirmed: false,
    volNo: "05",
    primaryPhotoUrl: "./static/images/tours/nagoya.jpg",
    destShort: "名古屋・白川鄉",
    themeSub: "合掌村冬日溫泉・五日",
    fullTitle: "名古屋昇龍道・白川鄉合掌村與飛驒高山古街溫泉五日",
    region: "日本中部",
    daysCount: 5,
    dateLabel: "適遊檔期：11–4 月",
    priceLabel: "團費歡迎洽詢",
    approvedPriceVal: 0,
    luodongPickup: true,
    opMode: "富元自組企劃",
    highlights: [
      "白川鄉合掌村世界遺產漫步",
      "飛驒高山三町古街與朝市巡禮",
      "犬山城國寶天守與城下町散策",
      "下呂或奧飛驒名湯溫泉旅宿",
    ],
    days: [],
    slides: [], // length 10: { role, heading, body, sub }
    copyIg: "",
    copyLine: "",
    copyStory: "",
  },

  SERIF: '"Noto Serif CJK TC", "Noto Serif TC", "PMingLiU", "Georgia", serif',
  SANS: '"Noto Sans CJK TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif',

  async init() {
    try {
      const [sysRes, stRes] = await Promise.all([
        fetch("./static/social-kit/style-system.json").then((r) => r.json()),
        ADM.api("/api/social-kit/state"),
      ]);
      this.styleSys = sysRes;
      this.studioState = stRes;
      if (stRes?.rotation) {
        this.state.layoutId = stRes.rotation.recommended_layout || "L03";
        this.state.filterId = stRes.rotation.recommended_filter || "F01";
      }
      this.populateControls();
      this.onSourceChange();
    } catch (err) {
      console.warn("SK2 init deferred:", err);
    }
  },

  populateControls() {
    const srcSel = document.getElementById("sk2SourceSelect");
    if (srcSel) {
      const opts = [];
      (ADM.state.tours || []).forEach((t) => {
        opts.push(
          `<option value="GT:${t.id}">[3.確定開團] ${ADM.esc(t.tour_code)}｜${ADM.esc(t.tour_name)}</option>`
        );
      });
      (ADM.state.itineraries || []).forEach((it) => {
        const tag = it.stage === "draft" ? "1.草稿提案(未核准)" : "2.精選路線";
        opts.push(
          `<option value="ITN:${it.id}">[${tag}] ${ADM.esc(it.code)}｜${ADM.esc(it.title)}</option>`
        );
      });
      srcSel.innerHTML = opts.join("");
      const ngoOpt = (ADM.state.itineraries || []).find((x) => x.code === "ITN-JP-NGO05");
      if (ngoOpt) srcSel.value = `ITN:${ngoOpt.id}`;
    }

    const photoSel = document.getElementById("sk2PhotoSelect");
    if (photoSel && this.studioState?.licensed_photos) {
      photoSel.innerHTML = this.studioState.licensed_photos
        .map((p) => `<option value="${ADM.esc(p.url)}">${ADM.esc(p.label)}</option>`)
        .join("");
    }

    this.syncLayoutFilterButtons();
    this.renderRotationHint();
  },

  renderRotationHint() {
    const el = document.getElementById("sk2RotationBanner");
    if (!el || !this.studioState?.rotation) return;
    const r = this.studioState.rotation;
    const lutObj = (this.studioState.cube_luts || []).find((x) => x.id === this.state.filterId);
    const lutLink = lutObj
      ? `<a href="${ADM.esc(lutObj.url)}" download class="btn btn-sm" style="margin-left:auto;">下載 ${ADM.esc(lutObj.id)} .cube 調色檔</a>`
      : "";
    el.innerHTML = `
      <div>
        <strong>輪替記憶與季節建議：</strong>上一篇貼文使用 <code>${ADM.esc(r.last_layout)} × ${ADM.esc(r.last_filter)}</code> ｜
        系統推薦本篇採用 <code>${ADM.esc(r.recommended_layout)} × ${ADM.esc(r.recommended_filter)}</code>（${ADM.esc(r.reason)}）
      </div>
      ${lutLink}
    `;
  },

  syncLayoutFilterButtons() {
    document.querySelectorAll("[data-sk2-layout]").forEach((btn) => {
      btn.classList.toggle("btn-navy", btn.dataset.sk2Layout === this.state.layoutId);
    });
    document.querySelectorAll("[data-sk2-filter]").forEach((btn) => {
      btn.classList.toggle("btn-terra", btn.dataset.sk2Filter === this.state.filterId);
    });
    document.querySelectorAll("[data-sk2-fmt]").forEach((btn) => {
      btn.classList.toggle("btn-navy", btn.dataset.sk2Fmt === this.state.formatMode);
    });
  },

  async onSourceChange() {
    const srcVal = document.getElementById("sk2SourceSelect")?.value || "";
    this.state.sourceKey = srcVal;

    let title = "名古屋昇龍道・白川鄉合掌村與飛驒高山古街溫泉五日";
    let region = "日本中部";
    let days = 5;
    let months = "11,12,1,2,3,4";
    let isConfirmed = false;
    let priceVal = 0;
    let dateStr = "預計檔期歡迎洽詢";
    let coverUrl = "./static/images/tours/nagoya.jpg";
    let highlights = [];
    let dailyPlan = [];
    let opMode = "富元自組企劃";
    let luodong = true;

    if (srcVal.startsWith("GT:")) {
      const tid = Number(srcVal.slice(3));
      const t = (ADM.state.tours || []).find((x) => x.id === tid);
      if (t) {
        const it = (ADM.state.itineraries || []).find((x) => x.id === t.itinerary_id);
        title = t.tour_name.replace(/^【.*?】\s*/, "");
        region = t.region;
        isConfirmed = Number(t.is_published ?? 1) === 1;
        priceVal = Number(t.early_bird_price || t.unit_price || 0);
        dateStr = `${t.departure_date} 出發`;
        opMode = t.operation_mode || "富元自組團體";
        luodong = Boolean(t.luodong_pickup);
        if (it) {
          days = it.days || 5;
          months = it.departure_months || "";
          coverUrl = it.cover_image_url || this.guessPhotoByRegion(region);
          dailyPlan = it.daily_plan || [];
          highlights = this.extractHighlightsFromItn(it);
        }
      }
    } else if (srcVal.startsWith("ITN:")) {
      const iid = Number(srcVal.slice(4));
      const it = (ADM.state.itineraries || []).find((x) => x.id === iid);
      if (it) {
        title = it.title;
        region = it.region;
        days = it.days || 5;
        months = it.departure_months || "";
        isConfirmed = it.stage === "featured" && Number(it.is_published) === 1;
        priceVal = Number(it.early_bird_price || it.price_plan_a || 0);
        const cleanM = String(months || "").replace(/月$/g, "").trim();
        dateStr = isConfirmed && cleanM ? `適遊月份：${cleanM} 月` : "出發日期依包團指定";
        coverUrl = it.cover_image_url || this.guessPhotoByRegion(region);
        dailyPlan = it.daily_plan || [];
        highlights = this.extractHighlightsFromItn(it);
        opMode = it.operation_mode || "富元自組訂房地接";
        luodong = Boolean(it.luodong_transfer);
      }
    }

    // 向後端請求針對此行程之防連續重複推薦組合
    try {
      const rec = await ADM.api(
        `/api/social-kit/recommend?region=${encodeURIComponent(region)}&title=${encodeURIComponent(title)}&months=${encodeURIComponent(months)}`
      );
      if (rec?.rotation) {
        this.studioState.rotation = rec.rotation;
        this.state.layoutId = rec.rotation.recommended_layout;
        this.state.filterId = rec.rotation.recommended_filter;
      }
    } catch (_) {}

    this.state.fullTitle = title;
    this.state.region = region;
    this.state.daysCount = days;
    this.state.isConfirmed = isConfirmed;
    this.state.approvedPriceVal = priceVal;
    this.state.dateLabel = dateStr;
    this.state.primaryPhotoUrl = coverUrl;
    this.state.opMode = opMode;
    this.state.luodongPickup = luodong;
    this.state.destShort = this.makeShortDest(title, region);
    this.state.themeSub = `${this.makeThemePhrase(title)}・${this.numToZh(days)}日`;
    this.state.highlights = highlights.length >= 3 ? highlights : [
      "順路不趕路之慢旅節奏安排",
      "嚴選在地特色溫泉與市區旅宿",
      "優先安排洋室雙床房與飲食照護",
      "宜蘭羅東一樓門市專人證件服務",
    ];
    this.state.days = dailyPlan;

    const chk = document.getElementById("sk2ConfirmedToggle");
    if (chk) {
      chk.checked = isConfirmed;
      chk.disabled = srcVal.startsWith("ITN:") && (ADM.state.itineraries || []).find((x) => x.id === Number(srcVal.slice(4)))?.stage === "draft";
    }
    const pSel = document.getElementById("sk2PhotoSelect");
    if (pSel && coverUrl) pSel.value = coverUrl;

    this.rebuildSlidesAndCopy();
    this.syncLayoutFilterButtons();
    this.renderRotationHint();
    this.renderSlideTabs();
    this.syncSlideEditorInputs();
    await this.renderCurrentCanvas();
  },

  extractHighlightsFromItn(it) {
    const raw = `${it.plan_a_highlights || ""}、${it.selling_points || ""}`;
    return raw
      .split(/[、，,；;]/)
      .map((s) => s.trim().replace(/。$/, ""))
      .filter((s) => s.length >= 4 && s.length <= 26)
      .slice(0, 4);
  },

  guessPhotoByRegion(region) {
    if (region.includes("九州")) return "./static/images/tours/kumamoto.jpg";
    if (region.includes("中部") || region.includes("北陸")) return "./static/images/tours/nagoya.jpg";
    if (region.includes("關東")) return "./static/images/tours/tokyo.jpg";
    return "./static/images/tours/hokkaido.jpg";
  },

  makeShortDest(title, region) {
    if (title.includes("名古屋") && title.includes("合掌村")) return "名古屋・白川鄉";
    if (title.includes("熊本") && title.includes("阿蘇")) return "熊本・阿蘇山";
    if (title.includes("富士山") || title.includes("河口湖")) return "富士山・河口湖";
    if (title.includes("函館") || title.includes("小樽")) return "北海道・小樽";
    if (title.includes("奧入瀨")) return "奧入瀨・十和田";
    if (title.includes("由布院")) return "九州・由布院";
    if (title.includes("立山")) return "立山・合掌村";
    if (title.includes("峴港")) return "中越・峴港會安";
    return title.slice(0, 7) || region;
  },

  makeThemePhrase(title) {
    if (title.includes("溫泉")) return "山城名湯慢旅";
    if (title.includes("破冰")) return "流冰雪見紀行";
    if (title.includes("海濱")) return "古鎮海濱慢旅";
    return "深度季節慢旅";
  },

  numToZh(n) {
    return { 4: "四", 5: "五", 6: "六", 7: "七", 8: "八" }[n] || String(n);
  },

  onToggleConfirmed(checked) {
    this.state.isConfirmed = Boolean(checked);
    this.rebuildSlidesAndCopy();
    this.syncSlideEditorInputs();
    this.renderCurrentCanvas();
  },

  setLayout(lid) {
    this.state.layoutId = lid;
    this.syncLayoutFilterButtons();
    this.renderCurrentCanvas();
  },

  setFilter(fid) {
    this.state.filterId = fid;
    this.syncLayoutFilterButtons();
    this.renderRotationHint();
    this.renderCurrentCanvas();
  },

  setFormatMode(fmt) {
    this.state.formatMode = fmt;
    const tabsWrap = document.getElementById("sk2SlideTabsWrap");
    if (tabsWrap) tabsWrap.style.display = fmt === "ig_carousel" ? "block" : "none";
    this.syncLayoutFilterButtons();
    this.renderCurrentCanvas();
  },

  setPhoto(url) {
    this.state.primaryPhotoUrl = url;
    this.renderCurrentCanvas();
  },

  setSlideIdx(idx) {
    this.state.slideIdx = idx;
    this.renderSlideTabs();
    this.syncSlideEditorInputs();
    this.renderCurrentCanvas();
  },

  toggleSafeZone(checked) {
    this.state.showSafeZone = Boolean(checked);
    this.renderCurrentCanvas();
  },

  rebuildSlidesAndCopy() {
    const s = this.state;
    const confirmed = s.isConfirmed && s.approvedPriceVal > 0;
    s.priceLabel = confirmed ? `NT$ ${s.approvedPriceVal.toLocaleString("en-US")} 元起／人` : "團費歡迎洽詢";
    const gateNote = confirmed
      ? `富元旅行社有限公司（交觀甲第 5968 號・註冊編號 596800）｜${s.opMode.includes("併團") ? "精選同業聯營保證出團梯次" : "富元企劃辦理"}`
      : "行程提案・待確認｜價格、團位、航班與出團主體以正式回覆確認為準";

    const gateBadge = document.getElementById("sk2GateStatusBadge");
    if (gateBadge) {
      gateBadge.className = `status-text ${confirmed ? "s-green" : "s-amber"}`;
      gateBadge.innerHTML = `<span class="s-dot"></span>${confirmed ? `已核准公開商品（顯示售價 ${s.priceLabel}）` : "草稿／未核准保護生效：自動標示「行程提案・待確認」與「團費歡迎洽詢」"}`;
    }

    const d = s.days || [];
    const getDay = (i, fallbackTitle, fallbackBody) => {
      const item = d[i];
      if (!item) return { title: fallbackTitle, body: fallbackBody, sub: "住宿與餐食依正式行程表為準" };
      const cleanT = String(item.title || fallbackTitle).replace(/\s*—\s*/g, " → ");
      const cleanB = String(item.desc || `早餐：${item.breakfast || "飯店內用"}｜晚餐：${item.dinner || "當地風味料理"}`);
      const cleanS = `宿：${item.hotel || "精選當地飯店"}`;
      return { title: cleanT, body: cleanB, sub: cleanS };
    };

    const d1 = getDay(0, "啟程前往日本・抵達首站漫步", "從宜蘭羅東集合出發，展開從容不趕路的風景。");
    const d2 = getDay(1, "古街木造町家・山間名湯時光", "放慢腳步走訪歷史街區，傍晚入住溫泉旅宿歇息。");
    const d3 = getDay(2, "旅程核心絕景・山林與湖畔巡禮", "預留充裕時間停留拍照，細細感受當季山海層次。");
    const d4 = getDay(3, "在地旬味御膳・城市文化散策", "品嚐當令地方料理，午後安排平緩舒適的市區採買。");
    const d5 = getDay(4, "滿載回憶賦歸・平安返回蘭陽", "整理行囊前往國際機場搭機返台，專車接返宜蘭羅東。");

    const routeStops = d.length
      ? d.slice(0, 5).map((x, idx) => {
          const segs = String(x.title || `Day ${idx + 1}`).split(/[—\->→｜|]/).map((z) => z.trim()).filter(Boolean);
          return segs[Math.min(1, segs.length - 1)] || segs[0] || `Day ${idx + 1}`;
        })
      : ["桃園出發", s.destShort.split("・")[0], s.destShort.split("・")[1] || "溫泉鄉", "市區散策", "平安返台"];

    s.slides = [
      { role: "01 封面", heading: s.destShort, body: s.themeSub, sub: confirmed ? "富元旅行社" : "行程提案・待確認" },
      { role: "02 行程亮點", heading: "旅程亮點", body: s.highlights.slice(0, 4).join("｜"), sub: `${s.destShort} ${s.themeSub}` },
      { role: "03 路線概覽", heading: `${this.numToZh(s.daysCount)}天行程一覽`, body: routeStops.join(" → "), sub: `${s.destShort}・順路慢遊動線` },
      { role: "04 DAY 1", heading: d1.title, body: d1.body, sub: d1.sub },
      { role: "05 DAY 2", heading: d2.title, body: d2.body, sub: d2.sub },
      { role: "06 DAY 3", heading: d3.title, body: d3.body, sub: d3.sub },
      { role: "07 DAY 4", heading: d4.title, body: d4.body, sub: d4.sub },
      { role: "08 DAY 5", heading: d5.title, body: d5.body, sub: d5.sub },
      {
        role: "09 出發資訊",
        heading: "出發資訊",
        body: `${s.daysCount}天${Math.max(1, s.daysCount - 1)}夜｜${s.luodongPickup ? "桃園出發（含羅東專車接機）" : "桃園國際機場出發"}｜滿 6 人可洽詢包團`,
        sub: `${s.dateLabel}｜${s.priceLabel}`,
      },
      {
        role: "10 品牌結尾",
        heading: "下一段旅程，從這裡開始",
        body: "富元旅行社有限公司｜誠信第一・服務第一・品質第一",
        sub: `03-961-6980｜LINE @rcl4844i｜${gateNote}`,
      },
    ];

    // 同步依 02_copy/templates 規範產出三組零 Emoji 純文字文案
    const hlBullets = s.highlights.slice(0, 4).map((h) => `・${h}`).join("\n");
    const regionTag = s.region.replace(/^日本/, "");
    s.copyIg = [
      `【${s.destShort}｜${s.themeSub}】`,
      `把趕路的時間省下來，留給山城晨霧、古街茶屋與一晚好眠的溫泉旅宿。從宜蘭羅東出發，陪家人走一趟步調從容的風景。`,
      ``,
      `行程亮點`,
      hlBullets,
      ``,
      `出發：${s.dateLabel}｜${s.daysCount}天${Math.max(1, s.daysCount - 1)}夜｜桃園出發${s.luodongPickup ? "（含羅東門市專車接機）" : ""}`,
      `團費：${s.priceLabel}`,
      gateNote,
      `想了解完整旅程？歡迎私訊富元旅行社。`,
      `03-961-6980｜https://page.line.me/rcl4844i`,
      ``,
      `#富元旅行社 #${regionTag} #${s.destShort.replace(/・/g, " #")} #日本慢旅 #宜蘭旅行社`,
    ].join("\n");

    s.copyLine = [
      `【${s.fullTitle}】`,
      `${s.dateLabel}｜${s.daysCount}天${Math.max(1, s.daysCount - 1)}夜｜桃園出發${s.luodongPickup ? "・羅東接機" : ""}`,
      ...s.highlights.slice(0, 3).map((h) => `・${h}`),
      `團費：${s.priceLabel}`,
      `想看完整六段式行程表？歡迎直接回覆本官方帳號。`,
      `富元旅行社｜03-961-6980｜傳真 03-9610583`,
      `https://page.line.me/rcl4844i`,
      gateNote,
    ].join("\n");

    s.copyStory = [
      `${s.destShort}・${s.themeSub}`,
      `${s.dateLabel}｜${s.daysCount}天${Math.max(1, s.daysCount - 1)}夜`,
      `${s.highlights[0] || "精選慢旅"}・${s.highlights[1] || "溫泉名宿"}`,
      s.priceLabel,
      `私訊了解行程｜富元旅行社 (@rcl4844i)`,
      confirmed ? "交觀甲第 5968 號・03-961-6980" : "行程提案・待確認",
    ].join("\n");

    const igEl = document.getElementById("sk2CopyIg");
    const lnEl = document.getElementById("sk2CopyLine");
    const stEl = document.getElementById("sk2CopyStory");
    if (igEl) igEl.value = s.copyIg;
    if (lnEl) lnEl.value = s.copyLine;
    if (stEl) stEl.value = s.copyStory;
  },

  renderSlideTabs() {
    const wrap = document.getElementById("sk2SlideTabsRow");
    if (!wrap) return;
    wrap.innerHTML = this.state.slides
      .map(
        (sl, idx) =>
          `<button type="button" class="slide-tab-btn ${idx === this.state.slideIdx ? "active" : ""}" onclick="SK2.setSlideIdx(${idx})">${ADM.esc(sl.role)}</button>`
      )
      .join("");
  },

  syncSlideEditorInputs() {
    const sl = this.state.slides[this.state.slideIdx];
    if (!sl) return;
    const hEl = document.getElementById("sk2SlideHeadInput");
    const bEl = document.getElementById("sk2SlideBodyInput");
    const sEl = document.getElementById("sk2SlideSubInput");
    if (hEl) hEl.value = sl.heading || "";
    if (bEl) bEl.value = sl.body || "";
    if (sEl) sEl.value = sl.sub || "";
  },

  onSlideTextEdit() {
    const sl = this.state.slides[this.state.slideIdx];
    if (!sl) return;
    sl.heading = document.getElementById("sk2SlideHeadInput")?.value || "";
    sl.body = document.getElementById("sk2SlideBodyInput")?.value || "";
    sl.sub = document.getElementById("sk2SlideSubInput")?.value || "";
    if (this.state.slideIdx === 0) {
      this.state.destShort = sl.heading;
      this.state.themeSub = sl.body;
    }
    this.renderCurrentCanvas();
  },

  // =========================================================================
  // 圖片載入與 style-system.json 像素級色彩曲線濾鏡 (F01–F05)
  // =========================================================================
  loadImage(url) {
    if (this.imgCache[url]) return Promise.resolve(this.imgCache[url]);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        this.imgCache[url] = img;
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  },

  getFilterSpec(fid) {
    const list = this.styleSys?.filters || [];
    return (
      list.find((f) => f.id === fid) || {
        id: "F01",
        name: "琥珀底片",
        palette: ["#9B502D", "#D6A168", "#F1E0C7"],
        saturation: 0.87,
        contrast: 1.04,
        rgb_gain: [1.06, 1.0, 0.9],
        rgb_offset: [0.025, 0.008, -0.009],
        black_lift: 0.025,
      }
    );
  },

  async getGradedCanvas(url, fid, targetW, targetH) {
    const cacheKey = `${url}|${fid}|${targetW}x${targetH}`;
    if (this.gradedCache[cacheKey]) return this.gradedCache[cacheKey];

    const off = document.createElement("canvas");
    off.width = targetW;
    off.height = targetH;
    const octx = off.getContext("2d");
    const spec = this.getFilterSpec(fid);
    const img = await this.loadImage(url);

    if (img && img.naturalWidth > 0) {
      const ir = img.naturalWidth / img.naturalHeight;
      const tr = targetW / targetH;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      let sx = 0;
      let sy = 0;
      if (ir > tr) {
        sw = img.naturalHeight * tr;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / tr;
        sy = (img.naturalHeight - sh) / 2;
      }
      octx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
    } else {
      const g = octx.createLinearGradient(0, 0, targetW, targetH);
      g.addColorStop(0, spec.palette?.[0] || "#18364A");
      g.addColorStop(1, spec.palette?.[1] || "#81705D");
      octx.fillStyle = g;
      octx.fillRect(0, 0, targetW, targetH);
    }

    // 套用 style-system.json 像素級色彩曲線 (saturation, contrast, rgb_gain, rgb_offset, black_lift)
    const imgData = octx.getImageData(0, 0, targetW, targetH);
    const d = imgData.data;
    const sat = Number(spec.saturation ?? 0.85);
    const con = Number(spec.contrast ?? 1.0);
    const [gr, gg, gb] = spec.rgb_gain || [1, 1, 1];
    const [or, og, ob] = spec.rgb_offset || [0, 0, 0];
    const lift = Number(spec.black_lift ?? 0.02);

    for (let i = 0; i < d.length; i += 4) {
      let r = d[i] / 255;
      let g = d[i + 1] / 255;
      let b = d[i + 2] / 255;

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + (r - lum) * sat;
      g = lum + (g - lum) * sat;
      b = lum + (b - lum) * sat;

      r = (r - 0.5) * con + 0.5;
      g = (g - 0.5) * con + 0.5;
      b = (b - 0.5) * con + 0.5;

      r = r * gr + or;
      g = g * gg + og;
      b = b * gb + ob;

      r = lift + Math.max(0, Math.min(1, r)) * (1 - lift);
      g = lift + Math.max(0, Math.min(1, g)) * (1 - lift);
      b = lift + Math.max(0, Math.min(1, b)) * (1 - lift);

      d[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
    }
    octx.putImageData(imgData, 0, 0);

    if (Object.keys(this.gradedCache).length > 36) {
      this.gradedCache = {};
    }
    this.gradedCache[cacheKey] = off;
    return off;
  },

  getAlternatingPhotoUrls() {
    const all = [
      this.state.primaryPhotoUrl,
      "./static/images/tours/nagoya.jpg",
      "./static/images/tours/kumamoto.jpg",
      "./static/images/tours/tokyo.jpg",
      "./static/images/tours/hokkaido.jpg",
    ];
    const uniq = [];
    all.forEach((u) => {
      if (u && !uniq.includes(u)) uniq.push(u);
    });
    return uniq;
  },

  // =========================================================================
  // 主畫布渲染器（支援 1080×1350 十頁輪播 / 1080×1080 LINE / 1080×1920 Story）
  // =========================================================================
  async renderCurrentCanvas() {
    const cvs = document.getElementById("sk2PreviewCanvas");
    if (!cvs) return;
    await this.renderToTargetCanvas(cvs, this.state.formatMode, this.state.slideIdx);
  },

  async renderToTargetCanvas(cvs, formatMode, slideIdx) {
    const ctx = cvs.getContext("2d");
    const fid = this.state.filterId;
    const spec = this.getFilterSpec(fid);
    const photos = this.getAlternatingPhotoUrls();
    const isDraft = !(this.state.isConfirmed && this.state.approvedPriceVal > 0);

    if (formatMode === "line_square") {
      cvs.width = 1080;
      cvs.height = 1080;
      cvs.style.aspectRatio = "1 / 1";
      await this.drawLineSquare1080(ctx, spec, photos[0], isDraft);
      return;
    }

    if (formatMode === "ig_story") {
      cvs.width = 1080;
      cvs.height = 1920;
      cvs.style.aspectRatio = "9 / 16";
      await this.drawIgStory1920(ctx, spec, photos[0], isDraft);
      return;
    }

    // IG Carousel 1080 × 1350 (P01..P10)
    cvs.width = 1080;
    cvs.height = 1350;
    cvs.style.aspectRatio = "4 / 5";
    const sl = this.state.slides[slideIdx] || this.state.slides[0];

    if (slideIdx === 0) {
      await this.drawCoverL01toL04(ctx, this.state.layoutId, spec, photos[0], sl, isDraft);
    } else if (slideIdx === 1) {
      await this.drawPage02Highlights(ctx, spec, photos, sl, isDraft);
    } else if (slideIdx === 2) {
      await this.drawPage03TimelineRoute(ctx, spec, photos, sl, isDraft);
    } else if (slideIdx === 3) {
      await this.drawPage04PhotoTop(ctx, spec, photos[1 % photos.length], sl, 1, isDraft);
    } else if (slideIdx === 4) {
      await this.drawPage05SplitStory(ctx, spec, photos[2 % photos.length], sl, 2, isDraft);
    } else if (slideIdx === 5) {
      await this.drawPage06FullBleedHero(ctx, spec, photos[0], sl, 3, isDraft);
    } else if (slideIdx === 6) {
      await this.drawPage07FramedStory(ctx, spec, photos[3 % photos.length], sl, 4, isDraft);
    } else if (slideIdx === 7) {
      await this.drawPage08OnsenDining(ctx, spec, photos[1 % photos.length], sl, 5, isDraft);
    } else if (slideIdx === 8) {
      await this.drawPage09DepartureInfo(ctx, spec, photos[0], sl, isDraft);
    } else {
      await this.drawPage10ClosingCta(ctx, spec, photos[2 % photos.length], sl, isDraft);
    }
  },

  drawVerticalText(ctx, text, centerX, startY, stepY, fontSize) {
    ctx.save();
    ctx.font = `600 ${fontSize}px ${this.SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const chars = Array.from(String(text || "").slice(0, 8));
    chars.forEach((ch, i) => {
      const y = startY + i * stepY;
      if (ch === "—" || ch === "ー" || ch === "-") {
        ctx.save();
        ctx.translate(centerX, y);
        ctx.rotate(Math.PI / 2);
        ctx.fillText("—", 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(ch, centerX, y);
      }
    });
    ctx.restore();
  },

  drawWrappedLines(ctx, text, x, startY, maxWidth, lineHeight, maxLines = 4) {
    const chars = Array.from(String(text || ""));
    let line = "";
    let y = startY;
    let count = 0;
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] === "\n") {
        ctx.fillText(line, x, y);
        line = "";
        y += lineHeight;
        count++;
        if (count >= maxLines) return y;
        continue;
      }
      const test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        line = chars[i];
        y += lineHeight;
        count++;
        if (count >= maxLines - 1) {
          // 最後一行截斷
          const rest = chars.slice(i).join("").replace(/\n/g, " ");
          let tail = rest;
          while (ctx.measureText(tail + "…").width > maxWidth && tail.length > 1) {
            tail = tail.slice(0, -1);
          }
          ctx.fillText(tail.length < rest.length ? tail + "…" : tail, x, y);
          return y + lineHeight;
        }
      } else {
        line = test;
      }
    }
    if (line && count < maxLines) {
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
    return y;
  },

  drawDraftStampIfNeeded(ctx, isDraft, x, y, lightText = false) {
    if (!isDraft) return;
    ctx.save();
    ctx.font = `600 24px ${this.SANS}`;
    const label = "行程提案・待確認";
    const w = ctx.measureText(label).width + 36;
    ctx.strokeStyle = lightText ? "rgba(248, 247, 242, 0.78)" : "rgba(82, 60, 49, 0.55)";
    ctx.fillStyle = lightText ? "rgba(24, 37, 48, 0.48)" : "rgba(247, 244, 237, 0.88)";
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, x, y, w, 42, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = lightText ? "#F8F7F2" : "#523C31";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 18, y + 21);
    ctx.restore();
  },

  drawPageFooterRule(ctx, pageNum, enLabel, inkColor = "#523C31") {
    ctx.save();
    ctx.strokeStyle = inkColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(290, 1282);
    ctx.lineTo(410, 1282);
    ctx.moveTo(670, 1282);
    ctx.lineTo(790, 1282);
    ctx.stroke();
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = inkColor;
    ctx.font = `italic 26px Georgia, ${this.SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`Page ${String(pageNum).padStart(2, "0")} / ${enLabel}`, 540, 1282);
    ctx.restore();
  },

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  // --- P01：L01–L04 四款封面骨架 ---
  async drawCoverL01toL04(ctx, lid, spec, photoUrl, sl, isDraft) {
    const fid = spec.id;
    const accent = spec.palette?.[0] || "#18364A";
    const headTxt = sl.heading || this.state.destShort;
    const subTxt = sl.body || this.state.themeSub;

    if (lid === "L02") {
      // L02 留白相框 (1080×1350, photo: 90,195,900×755)
      ctx.fillStyle = "#F7F4ED";
      ctx.fillRect(0, 0, 1080, 1350);
      const graded = await this.getGradedCanvas(photoUrl, fid, 900, 755);
      ctx.drawImage(graded, 90, 195);

      ctx.fillStyle = "#523C31";
      ctx.textAlign = "center";
      ctx.font = `600 38px ${this.SERIF}`;
      ctx.fillText("富 元 旅 行 社", 540, 122);

      ctx.font = `700 84px ${this.SERIF}`;
      ctx.fillText(headTxt.slice(0, 10), 540, 1072);

      ctx.font = `500 36px ${this.SANS}`;
      ctx.fillStyle = accent;
      ctx.fillText(subTxt, 540, 1158);

      ctx.font = `600 26px Georgia, serif`;
      ctx.fillStyle = "#7D6B5D";
      ctx.fillText("FUHYUAN TRAVEL · LUODONG", 540, 1265);
      this.drawDraftStampIfNeeded(ctx, isDraft, 90, 72, false);
      return;
    }

    if (lid === "L03") {
      // L03 分割書封 (Left 324px cream + Right 756×1350 photo)
      ctx.fillStyle = "#F8F7F2";
      ctx.fillRect(0, 0, 1080, 1350);
      const graded = await this.getGradedCanvas(photoUrl, fid, 756, 1350);
      ctx.drawImage(graded, 324, 0);

      ctx.fillStyle = accent;
      ctx.textAlign = "center";
      ctx.font = `600 32px ${this.SERIF}`;
      ctx.fillText("富元旅行社", 162, 120);

      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(162, 175);
      ctx.lineTo(162, 255);
      ctx.stroke();

      const cleanVert = headTxt.replace(/\s+/g, "");
      const step = cleanVert.length > 6 ? 94 : 108;
      this.drawVerticalText(ctx, cleanVert, 162, 345, step, cleanVert.length > 6 ? 76 : 86);

      ctx.font = `500 30px ${this.SANS}`;
      ctx.fillStyle = "#4A5568";
      this.drawWrappedLines(ctx, subTxt, 162, 1065, 250, 42, 2);

      ctx.font = `600 23px Georgia, serif`;
      ctx.fillStyle = accent;
      ctx.fillText("FUHYUAN", 162, 1250);
      this.drawDraftStampIfNeeded(ctx, isDraft, 360, 64, true);
      return;
    }

    if (lid === "L04") {
      // L04 雜誌刊首 (Masthead + bottom 72,530,936×700 photo)
      ctx.fillStyle = "#E8E3D5";
      ctx.fillRect(0, 0, 1080, 1350);
      const graded = await this.getGradedCanvas(photoUrl, fid, 936, 700);
      ctx.drawImage(graded, 72, 530);

      ctx.fillStyle = "#253B32";
      ctx.textAlign = "left";
      ctx.font = `700 30px Georgia, serif`;
      ctx.fillText("FUHYUAN TRAVEL JOURNAL", 72, 102);

      ctx.textAlign = "right";
      ctx.font = `600 28px Georgia, serif`;
      ctx.fillText(`VOL. ${this.state.volNo}`, 1008, 102);

      ctx.strokeStyle = "#819077";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(72, 138);
      ctx.lineTo(1008, 138);
      ctx.stroke();

      const parts = headTxt.split(/[・·／/]/);
      ctx.textAlign = "left";
      ctx.fillStyle = "#253B32";
      ctx.font = `700 104px ${this.SERIF}`;
      ctx.fillText((parts[0] || headTxt).slice(0, 6), 72, 282);
      ctx.font = `600 88px ${this.SERIF}`;
      ctx.fillText((parts[1] || subTxt.split("・")[0] || "季節慢旅").slice(0, 7), 72, 405);

      ctx.textAlign = "right";
      ctx.font = `500 34px ${this.SANS}`;
      ctx.fillStyle = accent;
      ctx.fillText(subTxt, 1008, 476);

      ctx.textAlign = "left";
      ctx.fillStyle = "#253B32";
      ctx.font = `600 26px Georgia, serif`;
      ctx.fillText(`${this.state.region} · @rcl4844i`, 72, 1290);
      ctx.textAlign = "right";
      ctx.font = `600 30px ${this.SERIF}`;
      ctx.fillText("富元旅行社", 1008, 1290);
      this.drawDraftStampIfNeeded(ctx, isDraft, 96, 558, true);
      return;
    }

    // 預設 L01 滿版直排（重現 原始風格參考.png 電影感滿版直排）
    const graded = await this.getGradedCanvas(photoUrl, fid, 1080, 1350);
    ctx.drawImage(graded, 0, 0);
    ctx.fillStyle = "rgba(24, 37, 48, 0.28)";
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.fillStyle = "#F8F7F2";
    ctx.textAlign = "center";
    ctx.font = `600 40px ${this.SERIF}`;
    ctx.fillText("富 元 旅 行 社", 540, 128);

    ctx.strokeStyle = "rgba(248, 247, 242, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(540, 182);
    ctx.lineTo(540, 268);
    ctx.stroke();

    const cleanVert = headTxt.replace(/\s+/g, "").replace(/・/g, "／");
    const step = cleanVert.length > 6 ? 92 : 104;
    this.drawVerticalText(ctx, cleanVert, 540, 355, step, cleanVert.length > 6 ? 78 : 86);

    ctx.font = `500 38px ${this.SERIF}`;
    ctx.fillText(subTxt, 540, 1068);

    ctx.font = `600 26px Georgia, serif`;
    ctx.fillStyle = "rgba(248, 247, 242, 0.9)";
    ctx.fillText("FUHYUAN TRAVEL · EST. 1998", 540, 1252);
    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 72, true);
  },

  // --- P02：旅程亮點（米白留白＋四格實景圖文） ---
  async drawPage02Highlights(ctx, spec, photos, sl, isDraft) {
    ctx.fillStyle = "#F7F4ED";
    ctx.fillRect(0, 0, 1080, 1350);
    const accent = spec.palette?.[0] || "#523C31";

    ctx.fillStyle = "#523C31";
    ctx.textAlign = "center";
    ctx.font = `600 30px ${this.SERIF}`;
    ctx.fillText("──  富 元 旅 行 社  ──", 540, 96);

    ctx.font = `700 76px ${this.SERIF}`;
    ctx.fillText(sl.heading || "旅程亮點", 540, 198);

    ctx.font = `500 32px ${this.SANS}`;
    ctx.fillStyle = accent;
    ctx.fillText(sl.sub || `${this.state.destShort} ${this.state.themeSub}`, 540, 258);

    const items = String(sl.body || "").split(/[｜|、\n]/).map((x) => x.trim()).filter(Boolean);
    while (items.length < 4) items.push("宜蘭羅東一樓門市專人服務");

    const coords = [
      [72, 315],
      [556, 315],
      [72, 775],
      [556, 775],
    ];
    for (let i = 0; i < 4; i++) {
      const [cx, cy] = coords[i];
      const pUrl = photos[i % photos.length];
      const gImg = await this.getGradedCanvas(pUrl, spec.id, 452, 310);

      ctx.save();
      this.roundRect(ctx, cx, cy, 452, 418, 12);
      ctx.fillStyle = "#EFE9DC";
      ctx.fill();
      ctx.clip();
      ctx.drawImage(gImg, cx, cy);
      ctx.restore();

      ctx.fillStyle = "#3E2E24";
      ctx.textAlign = "center";
      ctx.font = `600 31px ${this.SERIF}`;
      this.drawWrappedLines(ctx, items[i], cx + 226, cy + 366, 410, 38, 2);
    }

    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 64, false);
    this.drawPageFooterRule(ctx, 2, "Highlights", "#523C31");
  },

  // --- P03：五天行程一覽（左側時間軸縮圖 ＋ 右側極簡路線曲線圖） ---
  async drawPage03TimelineRoute(ctx, spec, photos, sl, isDraft) {
    ctx.fillStyle = "#F7F4ED";
    ctx.fillRect(0, 0, 1080, 1350);
    const accent = spec.palette?.[0] || "#9B502D";

    ctx.fillStyle = "#3E2E24";
    ctx.textAlign = "center";
    ctx.font = `600 30px ${this.SERIF}`;
    ctx.fillText("──  富 元 旅 行 社  ──", 540, 96);

    ctx.font = `700 74px ${this.SERIF}`;
    ctx.fillText(sl.heading || "五天行程一覽", 540, 198);

    ctx.font = `500 31px ${this.SANS}`;
    ctx.fillStyle = accent;
    ctx.fillText(sl.sub || `${this.state.destShort}・順路慢遊動線`, 540, 258);

    const stops = String(sl.body || "").split(/\s*→\s*/).filter(Boolean);
    while (stops.length < 5) stops.push(`Day ${stops.length + 1} 精選漫步`);

    // 垂直時間軸線
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(334, 340);
    ctx.lineTo(334, 1160);
    ctx.stroke();

    for (let i = 0; i < 5; i++) {
      const yTop = 328 + i * 176;
      const thumb = await this.getGradedCanvas(photos[i % photos.length], spec.id, 216, 132);
      ctx.save();
      this.roundRect(ctx, 82, yTop, 216, 132, 10);
      ctx.clip();
      ctx.drawImage(thumb, 82, yTop);
      ctx.restore();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(334, yTop + 66, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.font = `700 26px Georgia, serif`;
      ctx.fillStyle = accent;
      ctx.fillText(`DAY 0${i + 1}`, 368, yTop + 44);

      ctx.font = `600 35px ${this.SERIF}`;
      ctx.fillStyle = "#2A2420";
      ctx.fillText(stops[i].slice(0, 11), 368, yTop + 94);
    }

    // 右側極簡 ROUTE 示意面板
    ctx.strokeStyle = "#D8D0C1";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(710, 330);
    ctx.lineTo(710, 1160);
    ctx.stroke();

    ctx.fillStyle = "#6B5B4E";
    ctx.textAlign = "center";
    ctx.font = `600 24px Georgia, serif`;
    ctx.fillText("──  R O U T E  ──", 885, 375);

    const routePts = [
      [855, 880],
      [895, 760],
      [920, 635],
      [865, 510],
      [905, 430],
    ];
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    routePts.forEach(([rx, ry], idx) => {
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.quadraticCurveTo(rx - 32, (ry + routePts[idx - 1][1]) / 2, rx, ry);
    });
    ctx.stroke();
    ctx.restore();

    routePts.forEach(([rx, ry], idx) => {
      ctx.fillStyle = idx === 0 ? accent : "#3E2E24";
      ctx.beginPath();
      ctx.arc(rx, ry, idx === 0 ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = "left";
      ctx.font = `600 25px ${this.SERIF}`;
      ctx.fillText(stops[idx].slice(0, 5), rx + 16, ry + 8);
    });

    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 64, false);
    this.drawPageFooterRule(ctx, 3, "Itinerary", "#523C31");
  },

  // --- P04：DAY 1（上方 60% 照片主導 ＋ 下方米白故事卡） ---
  async drawPage04PhotoTop(ctx, spec, photoUrl, sl, dayNum, isDraft) {
    ctx.fillStyle = "#F7F4ED";
    ctx.fillRect(0, 0, 1080, 1350);
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 1080, 770);
    ctx.drawImage(graded, 0, 0);

    const accent = spec.palette?.[0] || "#9B502D";
    ctx.fillStyle = accent;
    ctx.textAlign = "left";
    ctx.font = `700 28px Georgia, serif`;
    ctx.fillText(`DAY 0${dayNum}  ｜  FUHYUAN TRAVEL`, 78, 848);

    ctx.fillStyle = "#2A2420";
    ctx.font = `700 48px ${this.SERIF}`;
    const nextY = this.drawWrappedLines(ctx, sl.heading, 78, 918, 924, 62, 2);

    ctx.fillStyle = "#4A433D";
    ctx.font = `400 33px ${this.SANS}`;
    this.drawWrappedLines(ctx, sl.body, 78, nextY + 26, 924, 48, 3);

    ctx.fillStyle = accent;
    ctx.font = `600 29px ${this.SANS}`;
    ctx.fillText(sl.sub || "", 78, 1205);

    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 64, true);
    this.drawPageFooterRule(ctx, 4, "Day 01", "#523C31");
  },

  // --- P05：DAY 2（左圖右文雜誌分割） ---
  async drawPage05SplitStory(ctx, spec, photoUrl, sl, dayNum, isDraft) {
    ctx.fillStyle = "#F8F7F2";
    ctx.fillRect(0, 0, 1080, 1350);
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 480, 1180);
    ctx.drawImage(graded, 0, 0);

    const accent = spec.palette?.[0] || "#405A70";
    ctx.fillStyle = accent;
    ctx.fillRect(536, 150, 6, 95);

    ctx.textAlign = "left";
    ctx.font = `700 30px Georgia, serif`;
    ctx.fillText(`DAY 0${dayNum}`, 564, 186);
    ctx.font = `500 25px ${this.SERIF}`;
    ctx.fillStyle = "#71685E";
    ctx.fillText("山城街景與溫泉款待", 564, 228);

    ctx.fillStyle = "#232A31";
    ctx.font = `700 46px ${this.SERIF}`;
    const yAfterHead = this.drawWrappedLines(ctx, sl.heading, 536, 330, 472, 62, 3);

    ctx.fillStyle = "#4A525A";
    ctx.font = `400 32px ${this.SANS}`;
    this.drawWrappedLines(ctx, sl.body, 536, yAfterHead + 36, 472, 48, 5);

    ctx.strokeStyle = "#DCD5C7";
    ctx.beginPath();
    ctx.moveTo(536, 1070);
    ctx.lineTo(1008, 1070);
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = `600 29px ${this.SANS}`;
    this.drawWrappedLines(ctx, sl.sub || "", 536, 1120, 472, 40, 2);

    this.drawDraftStampIfNeeded(ctx, isDraft, 536, 72, false);
    this.drawPageFooterRule(ctx, 5, "Day 02", "#523C31");
  },

  // --- P06：DAY 3 核心景點（滿版主視覺＋底部漸層電影感字幕） ---
  async drawPage06FullBleedHero(ctx, spec, photoUrl, sl, dayNum, isDraft) {
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 1080, 1350);
    ctx.drawImage(graded, 0, 0);

    const grad = ctx.createLinearGradient(0, 640, 0, 1350);
    grad.addColorStop(0, "rgba(18, 26, 34, 0)");
    grad.addColorStop(0.55, "rgba(18, 26, 34, 0.72)");
    grad.addColorStop(1, "rgba(18, 26, 34, 0.92)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 640, 1080, 710);

    ctx.fillStyle = "#E8D5B5";
    ctx.textAlign = "left";
    ctx.font = `700 28px Georgia, serif`;
    ctx.fillText(`DAY 0${dayNum}  ·  CORE SCENERY`, 78, 880);

    ctx.fillStyle = "#F8F7F2";
    ctx.font = `700 54px ${this.SERIF}`;
    const y2 = this.drawWrappedLines(ctx, sl.heading, 78, 955, 924, 68, 2);

    ctx.fillStyle = "rgba(248, 247, 242, 0.9)";
    ctx.font = `400 33px ${this.SANS}`;
    this.drawWrappedLines(ctx, sl.body, 78, y2 + 22, 924, 48, 2);

    ctx.fillStyle = "#D6A168";
    ctx.font = `600 28px ${this.SANS}`;
    ctx.fillText(sl.sub || "", 78, 1210);

    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 72, true);
    this.drawPageFooterRule(ctx, 6, "Feature", "#F8F7F2");
  },

  // --- P07：DAY 4（留白相框與雙欄生活感記述） ---
  async drawPage07FramedStory(ctx, spec, photoUrl, sl, dayNum, isDraft) {
    ctx.fillStyle = "#F7F4ED";
    ctx.fillRect(0, 0, 1080, 1350);
    const accent = spec.palette?.[0] || "#523C31";

    const graded = await this.getGradedCanvas(photoUrl, spec.id, 936, 580);
    ctx.save();
    this.roundRect(ctx, 72, 130, 936, 580, 10);
    ctx.clip();
    ctx.drawImage(graded, 72, 130);
    ctx.restore();

    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.font = `700 28px Georgia, serif`;
    ctx.fillText(`DAY 0${dayNum}  ｜  CULTURE & STROLL`, 72, 782);

    ctx.fillStyle = "#2A2420";
    ctx.font = `700 48px ${this.SERIF}`;
    const yNext = this.drawWrappedLines(ctx, sl.heading, 72, 852, 936, 62, 2);

    ctx.fillStyle = "#4A433D";
    ctx.font = `400 33px ${this.SANS}`;
    this.drawWrappedLines(ctx, sl.body, 72, yNext + 26, 936, 48, 3);

    ctx.fillStyle = accent;
    ctx.font = `600 29px ${this.SANS}`;
    ctx.fillText(sl.sub || "", 72, 1196);

    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 58, false);
    this.drawPageFooterRule(ctx, 7, "Day 04", "#523C31");
  },

  // --- P08：DAY 5 與餐宿特色（上方文字卡 ＋ 下方橫幅照片） ---
  async drawPage08OnsenDining(ctx, spec, photoUrl, sl, dayNum, isDraft) {
    ctx.fillStyle = "#E8E3D5";
    ctx.fillRect(0, 0, 1080, 1350);
    const accent = spec.palette?.[0] || "#253B32";

    ctx.fillStyle = "#F8F7F2";
    this.roundRect(ctx, 72, 120, 936, 500, 10);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.font = `700 28px Georgia, serif`;
    ctx.fillText(`DAY 0${dayNum}  ｜  FINALE & HOSPITALITY`, 118, 195);

    ctx.fillStyle = "#253B32";
    ctx.font = `700 46px ${this.SERIF}`;
    const y2 = this.drawWrappedLines(ctx, sl.heading, 118, 268, 844, 60, 2);

    ctx.fillStyle = "#454F4B";
    ctx.font = `400 32px ${this.SANS}`;
    this.drawWrappedLines(ctx, sl.body, 118, y2 + 26, 844, 46, 3);

    ctx.fillStyle = accent;
    ctx.font = `600 28px ${this.SANS}`;
    ctx.fillText("貼心細節：優先安排洋室雙床房・不吃牛與素食逐餐確認", 118, 565);

    const graded = await this.getGradedCanvas(photoUrl, spec.id, 936, 550);
    ctx.save();
    this.roundRect(ctx, 72, 665, 936, 550, 10);
    ctx.clip();
    ctx.drawImage(graded, 72, 665);
    ctx.restore();

    this.drawDraftStampIfNeeded(ctx, isDraft, 72, 54, false);
    this.drawPageFooterRule(ctx, 8, "Day 05", "#253B32");
  },

  // --- P09：出發／費用資訊（重現 09_departure_information.png 五列圓角資訊框） ---
  async drawPage09DepartureInfo(ctx, spec, photoUrl, sl, isDraft) {
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 1080, 1350);
    ctx.drawImage(graded, 0, 0);
    ctx.fillStyle = "rgba(22, 30, 36, 0.72)";
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.fillStyle = "#F8F7F2";
    ctx.textAlign = "center";
    ctx.font = `600 30px ${this.SERIF}`;
    ctx.fillText("──  富 元 旅 行 社  ──", 540, 112);

    ctx.font = `700 76px ${this.SERIF}`;
    ctx.fillText(sl.heading || "出發資訊", 540, 248);

    const s = this.state;
    const rows = [
      ["行程天數", `${s.daysCount} 天 ${Math.max(1, s.daysCount - 1)} 夜（${s.dateLabel}）`],
      ["出發地點", s.luodongPickup ? "桃園機場出發（含羅東公正路門市專車接機）" : "桃園國際機場集合出發"],
      ["成團彈性", "可報名確定梯次，或滿 6 人／公會 16 人獨立包團"],
      ["參考團費", isDraft ? "團費歡迎洽詢（售價與團位依實際回覆為準）" : s.priceLabel],
      ["專人諮詢", "03-961-6980 ｜ 官方 LINE：@rcl4844i"],
    ];

    rows.forEach(([tag, val], idx) => {
      const ry = 355 + idx * 146;
      ctx.save();
      this.roundRect(ctx, 130, ry, 820, 116, 18);
      ctx.fillStyle = "rgba(32, 36, 38, 0.76)";
      ctx.fill();
      ctx.strokeStyle = "rgba(214, 161, 104, 0.62)";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = "#E8D5B5";
      ctx.font = `700 28px ${this.SERIF}`;
      ctx.fillText(tag, 232, ry + 66);

      ctx.strokeStyle = "rgba(248, 247, 242, 0.32)";
      ctx.beginPath();
      ctx.moveTo(328, ry + 28);
      ctx.lineTo(328, ry + 88);
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#F8F7F2";
      ctx.font = `500 31px ${this.SERIF}`;
      ctx.fillText(val.slice(0, 24), 360, ry + 66);
      ctx.restore();
    });

    this.drawDraftStampIfNeeded(ctx, isDraft, 130, 290, true);
    this.drawPageFooterRule(ctx, 9, "Info", "#F8F7F2");
  },

  // --- P10：品牌與洽詢 CTA（真實 @rcl4844i / 03-9610583 / 596800） ---
  async drawPage10ClosingCta(ctx, spec, photoUrl, sl, isDraft) {
    ctx.fillStyle = "#F7F4ED";
    ctx.fillRect(0, 0, 1080, 1350);
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 936, 470);
    ctx.save();
    this.roundRect(ctx, 72, 96, 936, 470, 12);
    ctx.clip();
    ctx.drawImage(graded, 72, 96);
    ctx.restore();

    const accent = spec.palette?.[0] || "#18364A";
    ctx.textAlign = "center";
    ctx.fillStyle = "#232A31";
    ctx.font = `700 58px ${this.SERIF}`;
    ctx.fillText(sl.heading || "下一段旅程，從這裡開始", 540, 675);

    ctx.fillStyle = accent;
    ctx.font = `600 34px ${this.SERIF}`;
    ctx.fillText("富元旅行社有限公司 ｜ 誠信第一・服務第一・品質第一", 540, 752);

    ctx.strokeStyle = "#BC945B";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(360, 795);
    ctx.lineTo(720, 795);
    ctx.stroke();

    ctx.fillStyle = "#18364A";
    this.roundRect(ctx, 140, 840, 800, 255, 12);
    ctx.fill();

    ctx.fillStyle = "#F8F7F2";
    ctx.font = `700 36px ${this.SANS}`;
    ctx.fillText("官方 LINE 專人諮詢：@rcl4844i", 540, 912);
    ctx.font = `500 28px Georgia, ${this.SANS}`;
    ctx.fillStyle = "#E8D5B5";
    ctx.fillText("https://page.line.me/rcl4844i", 540, 962);
    ctx.fillStyle = "#F8F7F2";
    ctx.font = `500 29px ${this.SANS}`;
    ctx.fillText("電話：03-961-6980  ｜  傳真：03-9610583", 540, 1018);
    ctx.font = `400 26px ${this.SANS}`;
    ctx.fillText("宜蘭縣羅東鎮公正路 353 號 1 樓（羅東高中正對面）", 540, 1064);

    ctx.fillStyle = "#6B5B4E";
    ctx.font = `500 24px ${this.SANS}`;
    ctx.fillText(
      isDraft
        ? "行程提案・待確認 ｜ 價格、團位、航班與出團主體以正式契約回覆確認為準"
        : "甲種旅行社・交觀甲第 5968 號・註冊編號 596800 ｜ 投保 500 萬旅責險暨履約保證保險",
      540,
      1182
    );

    this.drawPageFooterRule(ctx, 10, "Contact", "#523C31");
  },

  // --- LINE 官方帳號方圖 (1080 × 1080) ---
  async drawLineSquare1080(ctx, spec, photoUrl, isDraft) {
    ctx.fillStyle = "#F7F4ED";
    ctx.fillRect(0, 0, 1080, 1080);
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 936, 480);
    ctx.save();
    this.roundRect(ctx, 72, 72, 936, 480, 12);
    ctx.clip();
    ctx.drawImage(graded, 72, 72);
    ctx.restore();

    const s = this.state;
    const accent = spec.palette?.[0] || "#18364A";
    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.font = `600 28px ${this.SERIF}`;
    ctx.fillText(`富元旅行社  ｜  ${s.dateLabel}`, 72, 612);

    ctx.fillStyle = "#1E2933";
    ctx.font = `700 54px ${this.SERIF}`;
    ctx.fillText(`${s.destShort}・${s.themeSub}`.slice(0, 15), 72, 686);

    ctx.fillStyle = "#3E4C59";
    ctx.font = `500 31px ${this.SANS}`;
    s.highlights.slice(0, 3).forEach((h, i) => {
      ctx.fillText(`・${h}`, 72, 754 + i * 48);
    });

    ctx.fillStyle = "#18364A";
    this.roundRect(ctx, 72, 918, 936, 102, 10);
    ctx.fill();

    ctx.fillStyle = "#F4D39B";
    ctx.font = `700 34px ${this.SANS}`;
    ctx.fillText(isDraft ? "團費歡迎洽詢" : s.priceLabel, 104, 980);

    ctx.textAlign = "right";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 28px ${this.SANS}`;
    ctx.fillText("LINE @rcl4844i ｜ 03-961-6980", 976, 980);

    this.drawDraftStampIfNeeded(ctx, isDraft, 96, 96, true);
  },

  // --- IG 限時動態 (1080 × 1920，嚴格遵守上下 250px 安全邊距) ---
  async drawIgStory1920(ctx, spec, photoUrl, isDraft) {
    const graded = await this.getGradedCanvas(photoUrl, spec.id, 1080, 1920);
    ctx.drawImage(graded, 0, 0);
    ctx.fillStyle = "rgba(20, 28, 36, 0.38)";
    ctx.fillRect(0, 0, 1080, 1920);

    // 所有重要文字嚴格置於 y = 270 .. 1650 安全區內 (預留上下 250px)
    const s = this.state;
    ctx.fillStyle = "#F8F7F2";
    ctx.textAlign = "center";
    ctx.font = `600 38px ${this.SERIF}`;
    ctx.fillText("富 元 旅 行 社", 540, 330);

    ctx.strokeStyle = "rgba(248, 247, 242, 0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(540, 375);
    ctx.lineTo(540, 465);
    ctx.stroke();

    const cleanVert = s.destShort.replace(/\s+/g, "").replace(/・/g, "／");
    this.drawVerticalText(ctx, cleanVert, 540, 560, 106, 86);

    ctx.save();
    this.roundRect(ctx, 110, 1260, 860, 360, 18);
    ctx.fillStyle = "rgba(24, 38, 52, 0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(214, 161, 104, 0.7)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#F8F7F2";
    ctx.font = `700 42px ${this.SERIF}`;
    ctx.fillText(s.themeSub, 540, 1340);

    ctx.fillStyle = "#E8D5B5";
    ctx.font = `500 32px ${this.SANS}`;
    ctx.fillText(`${s.dateLabel} ｜ ${isDraft ? "團費歡迎洽詢" : s.priceLabel}`, 540, 1412);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 32px ${this.SANS}`;
    ctx.fillText("私訊了解行程 ｜ 官方 LINE @rcl4844i", 540, 1488);

    ctx.fillStyle = "rgba(248, 247, 242, 0.82)";
    ctx.font = `400 26px ${this.SANS}`;
    ctx.fillText(
      isDraft ? "行程提案・待確認 ｜ 03-961-6980" : "交觀甲第 5968 號 ｜ 羅東鎮公正路 353 號 1 樓",
      540,
      1558
    );
    ctx.restore();

    if (this.state.showSafeZone) {
      ctx.save();
      ctx.fillStyle = "rgba(220, 38, 38, 0.18)";
      ctx.fillRect(0, 0, 1080, 250);
      ctx.fillRect(0, 1670, 1080, 250);
      ctx.strokeStyle = "#FCA5A5";
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(0, 250); ctx.lineTo(1080, 250);
      ctx.moveTo(0, 1670); ctx.lineTo(1080, 1670);
      ctx.stroke();
      ctx.restore();
    }
  },

  // =========================================================================
  // PNG 圖檔、TXT 文案下載與寫入社群排程看板（同步記錄 L/F 輪替碼）
  // =========================================================================
  async downloadCurrentPng() {
    const cvs = document.getElementById("sk2PreviewCanvas");
    if (!cvs) return;
    await this.renderCurrentCanvas();
    const s = this.state;
    let fname = `富元_${s.destShort}_${s.layoutId}_${s.filterId}_P${String(s.slideIdx + 1).padStart(2, "0")}.png`;
    if (s.formatMode === "line_square") fname = `富元_${s.destShort}_${s.filterId}_LINE_1080x1080.png`;
    if (s.formatMode === "ig_story") fname = `富元_${s.destShort}_${s.filterId}_Story_1080x1920.png`;
    this.triggerCanvasDownload(cvs, fname.replace(/[\/\\:*?"<>|]/g, "_"));
    ADM.notify(`已下載高清 PNG 圖檔：${fname}`);
  },

  async downloadAllTenCarouselPngs() {
    const off = document.createElement("canvas");
    off.width = 1080;
    off.height = 1350;
    const s = this.state;
    ADM.notify("正在依序渲染並匯出 IG 十頁輪播 (1080×1350) 全套 10 張 PNG...");
    for (let i = 0; i < 10; i++) {
      await this.renderToTargetCanvas(off, "ig_carousel", i);
      const fname = `富元_${s.destShort}_${s.layoutId}_${s.filterId}_P${String(i + 1).padStart(2, "0")}.png`.replace(/[\/\\:*?"<>|]/g, "_");
      this.triggerCanvasDownload(off, fname);
      await new Promise((r) => setTimeout(r, 140));
    }
    ADM.notify(`已完成 ${s.layoutId}×${s.filterId} 十頁輪播 PNG 匯出。`);
  },

  triggerCanvasDownload(canvas, filename) {
    const a = document.createElement("a");
    a.download = filename;
    a.href = canvas.toDataURL("image/png");
    document.body.appendChild(a);
    a.click();
    a.remove();
  },

  downloadTxtFile(kind) {
    const map = {
      ig: ["IG-caption.txt", document.getElementById("sk2CopyIg")?.value || this.state.copyIg],
      line: ["LINE.txt", document.getElementById("sk2CopyLine")?.value || this.state.copyLine],
      story: ["IG-story.txt", document.getElementById("sk2CopyStory")?.value || this.state.copyStory],
    };
    const [fname, content] = map[kind] || map.ig;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    ADM.notify(`已下載標準文案檔：${fname}`);
  },

  copyTxt(kind) {
    const map = {
      ig: document.getElementById("sk2CopyIg")?.value || this.state.copyIg,
      line: document.getElementById("sk2CopyLine")?.value || this.state.copyLine,
      story: document.getElementById("sk2CopyStory")?.value || this.state.copyStory,
    };
    ADM.copyTextToClipboard(map[kind] || "", "已複製平實零 Emoji 社群文案至剪貼簿。");
  },

  async saveToSocialSchedule() {
    const s = this.state;
    const d = new Date();
    d.setDate(d.getDate() + 2);
    const payload = {
      slot_day: "週五固定欄目",
      scheduled_date: `${d.toISOString().slice(0, 10)} 19:30`,
      platform: "IG 十頁輪播 + LINE + 限動",
      topic_axis: "日本秘境與微包團招牌",
      proposer: ADM.state.user?.display_name || "社群工作台",
      column_theme: `Social Kit v2 (${s.layoutId}×${s.filterId})`,
      linked_ref: s.sourceKey,
      approval_status: "草稿待家人審核",
      title: `【${s.destShort}｜${s.themeSub}】${s.layoutId}×${s.filterId} 十頁日系旅遊誌`,
      idea_notes: `版型濾鏡組合：${s.layoutId} × ${s.filterId}｜狀態：${s.isConfirmed ? "已核准商品" : "行程提案・待確認"}`,
      ig_copy: document.getElementById("sk2CopyIg")?.value || s.copyIg,
      fb_copy: document.getElementById("sk2CopyIg")?.value || s.copyIg,
      line_copy: document.getElementById("sk2CopyLine")?.value || s.copyLine,
      visual_prompt: document.getElementById("sk2CopyStory")?.value || s.copyStory,
      carousel_slides: s.slides,
      layout_code: s.layoutId,
      filter_code: s.filterId,
      is_confirmed_product: s.isConfirmed ? 1 : 0,
    };
    const res = await ADM.api("/api/social-posts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    ADM.notify(`已寫入社群議題看板（#${res.item?.id}）並記錄 ${s.layoutId}×${s.filterId} 輪替記憶，下一篇將自動避開相同封面。`);
    await Promise.all([ADM.loadSocialPosts(), ADM.loadOverview(), this.init()]);
  },
};
